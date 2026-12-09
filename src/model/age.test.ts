import { describe, expect, it } from 'vitest';
import type { CommitSummary } from '../github/types.ts';
import { compareWithProbe, deletedSinceProbe, NO_AGE, probeTime } from './age.ts';

const commit: CommitSummary = { sha: 'p', treeSha: 't', message: '', date: '', author: '' };

describe('probeTime', () => {
  it('goes back a year to the first day of the month', () => {
    expect(new Date(probeTime(Date.UTC(2026, 11, 9, 15))).toISOString()).toBe(
      '2025-12-01T00:00:00.000Z',
    );
    expect(new Date(probeTime(Date.UTC(2026, 0, 31))).toISOString()).toBe(
      '2025-01-01T00:00:00.000Z',
    );
  });

  it('stays the same for every day of a month (cache friendly)', () => {
    expect(probeTime(Date.UTC(2026, 4, 2))).toBe(probeTime(Date.UTC(2026, 4, 30)));
  });
});

describe('compareWithProbe', () => {
  const probe = {
    date: Date.UTC(2025, 11, 1),
    commit,
    files: [
      { path: 'stable.ts', size: 10, sha: 's1' },
      { path: 'changed.ts', size: 10, sha: 'c1' },
      { path: 'removed.ts', size: 10, sha: 'r1' },
    ],
  };
  const head = [
    { path: 'stable.ts', size: 10, sha: 's1' },
    { path: 'changed.ts', size: 12, sha: 'c2' },
    { path: 'added.ts', size: 5, sha: 'a1' },
  ];

  it('finds files untouched since the probe and files deleted after it', () => {
    const age = compareWithProbe(head, probe);
    expect([...age.abandoned]).toEqual(['stable.ts']);
    expect([...age.deleted]).toEqual(['removed.ts']);
    expect(age.probeDate).toBe(Date.UTC(2025, 11, 1));
  });

  it('knows nothing without a probe (repository younger than a year)', () => {
    expect(compareWithProbe(head, null)).toBe(NO_AGE);
  });
});

describe('deletedSinceProbe', () => {
  it('returns files gone since the probe with their last size and no SHA', () => {
    const probe = {
      date: 0,
      commit,
      files: [
        { path: 'kept.ts', size: 1, sha: 'k' },
        { path: 'gone.ts', size: 7, sha: 'g' },
      ],
    };
    expect(deletedSinceProbe([{ path: 'kept.ts', size: 2, sha: 'k2' }], probe)).toEqual([
      { path: 'gone.ts', size: 7, sha: '' },
    ]);
    expect(deletedSinceProbe([], null)).toEqual([]);
  });
});
