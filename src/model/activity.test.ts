import { describe, expect, it } from 'vitest';
import type { CommitDetail, CommitSummary, Comparison } from '../github/types.ts';
import { computeActivity, isFixCommit } from './activity.ts';

function summary(sha: string, date: string, message = 'chore: work'): CommitSummary {
  return { sha, treeSha: `t-${sha}`, message, date, author: 'dev' };
}

function detail(
  sha: string,
  date: string,
  message: string,
  files: CommitDetail['files'],
): CommitDetail {
  return { ...summary(sha, date, message), files };
}

describe('isFixCommit', () => {
  it.each([
    ['fix: crash on empty input', true],
    ['fix(parser): handle BOM', true],
    ['Fixes #123', true],
    ['fixed typo', true],
    ['Bugfix for login', true],
    ['hotfix: revert', true],
    ['squash a bug in layout', true],
    ['debug logging', false],
    ['add prefix option', false],
    ['update fixtures', false],
    ['feat: new map', false],
  ])('%s → %s', (message, expected) => {
    expect(isFixCommit(message)).toBe(expected);
  });
});

describe('computeActivity', () => {
  const commits = [
    summary('c3', '2026-12-03T10:00:00Z'),
    summary('c2', '2026-12-02T10:00:00Z'),
    summary('c1', '2026-11-01T10:00:00Z'),
  ];
  const comparison: Comparison = {
    base: 'c1',
    head: 'c3',
    totalCommits: 2,
    files: [
      { path: 'src/a.ts', status: 'modified', changes: 30 },
      { path: 'src/b.ts', status: 'modified', changes: 4 },
      { path: 'old.txt', status: 'removed', changes: 10 },
    ],
  };
  const details = [
    detail('c3', '2026-12-03T10:00:00Z', 'fix: overflow in a', [
      { path: 'src/a.ts', status: 'modified', changes: 10 },
    ]),
    detail('c2', '2026-12-02T10:00:00Z', 'feat: grow a and delete old', [
      { path: 'src/a.ts', status: 'modified', changes: 25 },
      { path: 'old.txt', status: 'removed', changes: 10 },
    ]),
  ];
  const activity = computeActivity(commits, details, comparison);

  it('records exact last changes, messages and counts from sampled commits', () => {
    const a = activity.byPath.get('src/a.ts');
    expect(a?.lastChange).toBe(Date.parse('2026-12-03T10:00:00Z'));
    expect(a?.lastMessage).toBe('fix: overflow in a');
    expect(a?.commits).toBe(2);
    expect(a?.fixes).toBe(1);
    expect(a?.churn).toBe(35);
  });

  it('uses the window comparison for files outside the sample', () => {
    const b = activity.byPath.get('src/b.ts');
    expect(b?.lastChange).toBeNull();
    expect(b?.changedSince).toBe(Date.parse('2026-11-01T10:00:00Z'));
    expect(b?.churn).toBe(4);
    expect(activity.windowStart).toBe(Date.parse('2026-11-01T10:00:00Z'));
    expect(activity.windowCommits).toBe(3);
  });

  it('keeps the sampled commits, newest first, with their files', () => {
    expect(
      activity.commits?.map((commit) => [commit.sha, commit.fix, commit.files.length]),
    ).toEqual([
      ['c3', true, 1],
      ['c2', false, 2],
    ]);
    expect(activity.commits?.[1]).toMatchObject({
      date: Date.parse('2026-12-02T10:00:00Z'),
      message: 'feat: grow a and delete old',
      author: 'dev',
      files: [
        { path: 'src/a.ts', status: 'modified', changes: 25 },
        { path: 'old.txt', status: 'removed', changes: 10 },
      ],
    });
  });

  it('collects deleted files with their deletion commit when known', () => {
    expect(activity.removed).toEqual([
      {
        path: 'old.txt',
        date: Date.parse('2026-12-02T10:00:00Z'),
        exact: true,
        message: 'feat: grow a and delete old',
      },
    ]);
    expect(activity.byPath.has('old.txt')).toBe(false);
  });

  it('does not show a restored file as a ruin, even for unordered input', () => {
    const restore = detail('c3', '2026-12-03T10:00:00Z', 'restore old', [
      { path: 'old.txt', status: 'added', changes: 2 },
    ]);
    const result = computeActivity(commits, [...details.slice(1), restore], null);
    expect(result.removed).toEqual([]);
    expect(result.byPath.get('old.txt')?.lastMessage).toBe('restore old');
    expect(result.commits?.[1]?.files).toContainEqual({
      path: 'old.txt',
      status: 'removed',
      changes: 10,
    });
  });

  it('does not bring back an older edit after a more recent deletion', () => {
    const edit = detail('c1', '2026-11-01T10:00:00Z', 'edit old', [
      { path: 'old.txt', status: 'modified', changes: 1 },
    ]);
    const result = computeActivity(commits, [edit, ...details], null);
    expect(result.byPath.has('old.txt')).toBe(false);
    expect(result.removed).toMatchObject([{ path: 'old.txt', exact: true }]);
  });

  it('uses the window end state when the newest change was not sampled', () => {
    const partial = detail('c2', '2026-12-02T10:00:00Z', 'edit old and delete b', [
      { path: 'old.txt', status: 'modified', changes: 2 },
      { path: 'src/b.ts', status: 'removed', changes: 8 },
    ]);
    const result = computeActivity(commits, [partial], comparison);
    expect(result.byPath.has('old.txt')).toBe(false);
    expect(result.byPath.get('src/b.ts')?.churn).toBe(4);
    expect(result.removed).toMatchObject([{ path: 'old.txt', exact: false }]);
  });

  it('does not count unchanged entries as file activity', () => {
    const files: CommitDetail['files'] = [{ path: 'kept.ts', status: 'unchanged', changes: 0 }];
    const sample = detail('c3', '2026-12-03T10:00:00Z', 'unchanged', files);
    const result = computeActivity(commits, [sample], { ...comparison, files });
    expect(result.byPath.size).toBe(0);
    expect(result.commits?.[0]?.files).toEqual(files);
  });

  it('counts sampled fix commits', () => {
    expect(activity.sampledCommits).toBe(2);
    expect(activity.fixCommitsSampled).toBe(1);
  });

  it('treats deletions seen only in the window comparison as a lower bound', () => {
    const windowOnly = computeActivity(commits, [], comparison);
    expect(windowOnly.removed).toEqual([
      { path: 'old.txt', date: Date.parse('2026-11-01T10:00:00Z'), exact: false, message: null },
    ]);
  });

  it('works without a comparison', () => {
    const onlyDetails = computeActivity(commits, details, null);
    expect(onlyDetails.windowStart).toBe(Date.parse('2026-12-02T10:00:00Z'));
    expect(onlyDetails.byPath.get('src/a.ts')?.commits).toBe(2);
  });
});
