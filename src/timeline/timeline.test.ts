import { describe, expect, it } from 'vitest';
import type { CommitSummary } from '../github/types.ts';
import type { ActivityData } from '../model/activity.ts';
import { buildTimeline, changedSince, standingFiles } from './timeline.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 1);

const activity: ActivityData = {
  byPath: new Map(),
  windowStart: T0,
  windowCommits: 4,
  sampledCommits: 2,
  fixCommitsSampled: 1,
  removed: [],
  commits: [
    {
      sha: 'c4',
      date: T0 + 3 * DAY,
      message: 'fix: crash',
      author: 'ana',
      fix: true,
      files: [
        { path: 'src/a.ts', status: 'modified', changes: 4 },
        { path: 'src/gone.ts', status: 'removed', changes: 30 },
      ],
    },
    {
      sha: 'c2',
      date: T0 + DAY,
      message: 'feat: b',
      author: 'bo',
      fix: false,
      files: [{ path: 'src/b.ts', status: 'added', changes: 12 }],
    },
  ],
};

const recent: CommitSummary[] = [
  {
    sha: 'c4',
    treeSha: 't4',
    message: 'fix: crash',
    date: new Date(T0 + 3 * DAY).toISOString(),
    author: 'ana',
  },
  {
    sha: 'c3',
    treeSha: 't3',
    message: 'Fix typo',
    date: new Date(T0 + 2 * DAY).toISOString(),
    author: '',
  },
  { sha: 'c1', treeSha: 't1', message: 'init', date: new Date(T0).toISOString(), author: 'ana' },
];

describe('buildTimeline', () => {
  const timeline = buildTimeline(activity, recent);

  it('merges sampled commits with the recent list, oldest first', () => {
    expect(timeline.commits.map((commit) => commit.sha)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(timeline.sampled).toBe(2);
    expect(timeline.start).toBe(T0);
    expect(timeline.end).toBe(T0 + 3 * DAY);
  });

  it('keeps unsampled commits without inventing their files', () => {
    const c3 = timeline.commits.find((commit) => commit.sha === 'c3');
    expect(c3).toMatchObject({ files: null, fix: true, author: null });
    expect(timeline.commits.find((commit) => commit.sha === 'c4')?.files).toHaveLength(2);
  });

  it('places commits on a 0–1 axis, mostly by order', () => {
    const at = timeline.commits.map((commit) => commit.at);
    expect(at[0]).toBe(0);
    expect(at[3]).toBe(1);
    // Evenly spaced days: order and time agree.
    expect(at[1]).toBeCloseTo(1 / 3);
    const bunched = buildTimeline(null, [
      { sha: 'a', treeSha: '', message: 'a', date: new Date(T0).toISOString(), author: '' },
      { sha: 'b', treeSha: '', message: 'b', date: new Date(T0 + 1000).toISOString(), author: '' },
      {
        sha: 'c',
        treeSha: '',
        message: 'c',
        date: new Date(T0 + 30 * DAY).toISOString(),
        author: '',
      },
    ]);
    // Two commits a second apart still stand well apart.
    expect((bunched.commits[1]?.at ?? 0) - (bunched.commits[0]?.at ?? 0)).toBeGreaterThan(0.3);
  });

  it('handles cities without activity', () => {
    expect(buildTimeline(null)).toEqual({ commits: [], start: 0, end: 0, sampled: 0 });
  });
});

describe('standingFiles and changedSince', () => {
  const timeline = buildTimeline(activity, recent);

  it('lists the files of a commit that still stand', () => {
    const c4 = timeline.commits.find((commit) => commit.sha === 'c4');
    if (!c4) throw new Error('missing commit');
    expect(standingFiles(c4, () => true)).toEqual(['src/a.ts']);
    expect(standingFiles(c4, (path) => path !== 'src/a.ts')).toEqual([]);
  });

  it('collects files changed since a moment', () => {
    expect(changedSince(timeline, T0 + 2 * DAY)).toEqual(['src/a.ts']);
    expect(changedSince(timeline, T0).sort()).toEqual(['src/a.ts', 'src/b.ts']);
  });
});
