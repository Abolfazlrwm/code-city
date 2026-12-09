import { describe, expect, it } from 'vitest';
import type { RepoData } from '../app/loadRepository.ts';
import type { CommitSummary, RepoInfo } from '../github/types.ts';
import type { SnapshotInput } from './snapshot.ts';
import { createSnapshot, decodePaths, encodePaths, readSnapshot } from './snapshot.ts';

const info: RepoInfo = {
  owner: 'octo',
  name: 'city',
  fullName: 'octo/city',
  description: 'A test city',
  defaultBranch: 'main',
  stars: 42,
  forks: 1,
  openIssues: 0,
  htmlUrl: 'https://github.com/octo/city',
  createdAt: '2020-01-01T00:00:00Z',
  pushedAt: '2026-12-01T00:00:00Z',
  sizeKb: 10,
  isPrivate: false,
  isFork: false,
  isArchived: false,
  primaryLanguage: 'TypeScript',
};
const head: CommitSummary = {
  sha: 'h1',
  treeSha: 't1',
  message: 'feat: everything',
  date: '2026-12-01T00:00:00Z',
  author: 'octo',
};
const data: RepoData = {
  ref: { owner: 'octo', name: 'city' },
  info,
  head,
  recentCommits: [head],
  commitPages: 1,
  tree: {
    sha: 't1',
    truncated: false,
    files: [
      { path: 'src/a.ts', size: 320, sha: 'aaa' },
      { path: 'src/b.ts', size: 640, sha: 'bbb' },
    ],
  },
  languages: { TypeScript: 960 },
  probe: null,
  apiRequests: 6,
};

const input: SnapshotInput = {
  data,
  ghosts: [{ path: 'old/gone.ts', size: 100, sha: '' }],
  analysis: {
    lines: new Map([['src/a.ts', 12]]),
    branches: new Map([['src/a.ts', 3]]),
    edges: [['src/a.ts', 'src/b.ts']],
    analyzedFiles: 2,
    failed: false,
  },
  activity: {
    byPath: new Map([
      [
        'src/a.ts',
        {
          lastChange: 1000,
          lastMessage: 'fix: a',
          lastAuthor: 'x',
          changedSince: 1000,
          commits: 2,
          churn: 9,
          fixes: 2,
        },
      ],
    ]),
    windowStart: 500,
    windowCommits: 100,
    sampledCommits: 9,
    fixCommitsSampled: 3,
    removed: [{ path: 'old/gone.ts', date: 900, exact: true, message: 'chore: remove' }],
    commits: [
      {
        sha: 'c2',
        date: 1000,
        message: 'fix: a',
        author: 'x',
        fix: true,
        files: [
          { path: 'src/a.ts', status: 'modified', changes: 9 },
          { path: 'old/gone.ts', status: 'removed', changes: 4 },
        ],
      },
    ],
  },
  age: { abandoned: new Set(['src/b.ts']), deleted: new Set(['old/gone.ts']), probeDate: 100 },
  ci: { state: 'failing', source: 'check-runs', checks: 3, failing: ['test'], url: null },
  history: {
    apiRequests: 14,
    partial: false,
    snapshots: [
      {
        date: 10,
        commit: { ...head, sha: 'first' },
        files: [
          { path: 'src/a.ts', size: 100, sha: 'a0' },
          { path: 'ancient.ts', size: 50, sha: 'x0' },
        ],
      },
      { date: 20, commit: head, files: data.tree.files },
    ],
  },
  createdAt: new Date(Date.UTC(2026, 11, 9)),
};
const snapshot = createSnapshot(input);

describe('createSnapshot', () => {
  it('stores every path once, today’s files first', () => {
    expect(decodePaths(snapshot.prefixes, snapshot.suffixes)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'old/gone.ts',
      'ancient.ts',
    ]);
    expect(snapshot.headCount).toBe(2);
    expect(snapshot.sizes).toEqual([320, 640, 100, 50]);
    expect(snapshot.edges).toEqual([0, 1]);
    expect(snapshot.lines).toEqual([0, 12]);
    expect(snapshot.branches).toEqual([0, 3]);
  });

  it('stores history as the changes between moments', () => {
    expect(snapshot.history?.map((moment) => [moment.changed, moment.removed])).toEqual([
      [[0, 100, 3, 50], []],
      [[0, 320, 1, 640], [3]],
    ]);
  });

  it('leaves unchanged files out of later moments', () => {
    const file = (path: string, size: number) => ({ path, size, sha: `${path}@${size}` });
    const small = createSnapshot({
      ...input,
      history: {
        apiRequests: 2,
        partial: false,
        snapshots: [
          {
            date: 1,
            commit: { ...head, sha: 'c1' },
            files: [file('src/a.ts', 1), file('src/b.ts', 2)],
          },
          {
            date: 2,
            commit: { ...head, sha: 'c2' },
            files: [file('src/a.ts', 1), file('src/b.ts', 3)],
          },
        ],
      },
    });
    expect(small.history?.[1]).toMatchObject({ changed: [1, 3], removed: [] });
    const restored = readSnapshot(JSON.parse(JSON.stringify(small)));
    expect(restored.history?.snapshots[1]?.files.map((f) => [f.path, f.size])).toEqual([
      ['src/a.ts', 1],
      ['src/b.ts', 3],
    ]);
  });

  it('round-trips activity about a file absent from every sampled tree', () => {
    const frozen = createSnapshot({
      ...input,
      activity: {
        byPath: new Map(),
        windowStart: 1,
        windowCommits: 2,
        sampledCommits: 1,
        fixCommitsSampled: 0,
        removed: [{ path: 'short-lived.ts', date: 2, exact: true, message: null }],
      },
    });
    const restored = readSnapshot(JSON.parse(JSON.stringify(frozen)));
    expect(restored.activity?.removed[0]?.path).toBe('short-lived.ts');
    expect(restored.data.tree.files.some((file) => file.path === 'short-lived.ts')).toBe(false);
  });

  it('survives JSON', () => {
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });
});

describe('encodePaths', () => {
  it('stores only what differs from the previous path', () => {
    const paths = ['src/app/a.ts', 'src/app/b.ts', 'src/util/c.ts', 'README.md', 'src/🏙️/d.ts'];
    const encoded = encodePaths(paths);
    expect(encoded.prefixes).toEqual([0, 8, 4, 0, 0]);
    expect(encoded.suffixes.slice(0, 3)).toEqual(['src/app/a.ts', 'b.ts', 'util/c.ts']);
    expect(decodePaths(encoded.prefixes, encoded.suffixes)).toEqual(paths);
  });
});

describe('readSnapshot', () => {
  const restored = readSnapshot(JSON.parse(JSON.stringify(snapshot)));

  it('restores repository data and today’s files', () => {
    expect(restored.data.info.fullName).toBe('octo/city');
    expect(restored.data.tree.files.map((file) => [file.path, file.size])).toEqual([
      ['src/a.ts', 320],
      ['src/b.ts', 640],
    ]);
    expect(restored.data.apiRequests).toBe(0);
    expect(restored.ghosts).toEqual([{ path: 'old/gone.ts', size: 100, sha: '' }]);
  });

  it('restores analysis, activity, age and CI', () => {
    expect(restored.analysis?.edges).toEqual([['src/a.ts', 'src/b.ts']]);
    expect(restored.analysis?.lines.get('src/a.ts')).toBe(12);
    expect(restored.analysis?.branches?.get('src/a.ts')).toBe(3);
    expect(restored.activity?.byPath.get('src/a.ts')).toMatchObject({ fixes: 2, commits: 2 });
    expect(restored.activity?.removed[0]).toMatchObject({ path: 'old/gone.ts', exact: true });
    expect([...restored.age.abandoned]).toEqual(['src/b.ts']);
    expect([...restored.age.deleted]).toEqual(['old/gone.ts']);
    expect(restored.ci?.state).toBe('failing');
  });

  it('restores history for time travel', () => {
    const moments = restored.history?.snapshots ?? [];
    expect(moments.map((moment) => moment.commit.sha)).toEqual(['first', 'h1']);
    expect(moments[0]?.files.map((file) => file.path)).toEqual(['src/a.ts', 'ancient.ts']);
  });

  it('keeps sampled commits and which files are identical', () => {
    expect(snapshot.activity?.commits).toEqual([
      ['c2', 1000, 'fix: a', 'x', 1, [0, 2], 'mr', [9, 4]],
    ]);
    expect(restored.activity?.commits).toEqual(input.activity?.commits);
    // No copies here: every file gets its own hexadecimal id.
    expect(snapshot.same).toEqual([]);
    const ids = restored.data.tree.files.map((file) => file.sha);
    expect(ids.every((id) => /^[0-9a-f]{12}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);

    const copies = createSnapshot({
      ...input,
      data: {
        ...data,
        tree: {
          ...data.tree,
          files: [
            { path: 'a/x.ts', size: 900, sha: 'same1' },
            { path: 'b/x.ts', size: 900, sha: 'same1' },
            { path: 'c/tiny.ts', size: 10, sha: 'same2' },
            { path: 'd/tiny.ts', size: 10, sha: 'same2' },
          ],
        },
      },
    });
    expect(copies.same).toEqual([[0, 1]]);
    const [a, b, c, d] = readSnapshot(JSON.parse(JSON.stringify(copies))).data.tree.files;
    expect(a?.sha).toBe(b?.sha);
    expect(c?.sha).not.toBe(d?.sha);
  });

  it('reads snapshots saved before branches were counted', () => {
    const { branches: _branches, same: _same, ...older } = snapshot;
    const restoredOlder = readSnapshot(JSON.parse(JSON.stringify(older)));
    expect(restoredOlder.analysis?.branches).toBeUndefined();
    expect(restoredOlder.data.tree.files[0]?.sha).toBe('snapshot-0');
    expect(restoredOlder.analysis?.lines.get('src/a.ts')).toBe(12);
    expect(() => readSnapshot({ ...snapshot, branches: ['x'] })).toThrow(/branches must be/);
  });

  it('rejects malformed or future snapshots with a clear message', () => {
    expect(() => readSnapshot(null)).toThrow(/not an object/);
    expect(() => readSnapshot({ ...snapshot, v: 2 })).toThrow(/unsupported version 2/);
    expect(() => readSnapshot({ ...snapshot, sizes: [1] })).toThrow(/differ in length/);
    expect(() => readSnapshot({ ...snapshot, prefixes: [0] })).toThrow(/differ in length/);
    expect(() => readSnapshot({ ...snapshot, edges: [0, 99] })).toThrow(/out of range/);
  });
});
