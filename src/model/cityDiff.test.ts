import { describe, expect, it } from 'vitest';
import type { CommitSummary } from '../github/types.ts';
import type { CitySide } from './cityDiff.ts';
import { diffCities, unchanged } from './cityDiff.ts';

const commit = (sha: string): CommitSummary => ({
  sha,
  treeSha: `t-${sha}`,
  message: `commit ${sha}`,
  date: '2026-12-01T00:00:00Z',
  author: 'dev',
});

const before: CitySide = {
  head: commit('c2'),
  recentCommits: [commit('c2'), commit('c1')],
  files: [
    { path: 'src/a.ts', size: 100, sha: 'aaa' },
    { path: 'src/b.ts', size: 200, sha: 'bbb' },
    { path: 'src/old.ts', size: 50, sha: 'ooo' },
  ],
  analysis: {
    lines: new Map([
      ['src/a.ts', 5],
      ['src/b.ts', 9],
    ]),
    edges: [
      ['src/a.ts', 'src/b.ts'],
      ['src/b.ts', 'src/old.ts'],
    ],
    analyzedFiles: 2,
    failed: false,
  },
};

const after: CitySide = {
  head: commit('c4'),
  recentCommits: [commit('c4'), commit('c3'), commit('c2'), commit('c1')],
  files: [
    { path: 'src/a.ts', size: 100, sha: 'aaa' },
    { path: 'src/b.ts', size: 230, sha: 'bbb2' },
    { path: 'src/new.ts', size: 70, sha: 'nnn' },
  ],
  analysis: {
    lines: new Map([
      ['src/a.ts', 5],
      ['src/b.ts', 11],
      ['src/new.ts', 3],
    ]),
    edges: [
      ['src/a.ts', 'src/b.ts'],
      ['src/b.ts', 'src/new.ts'],
      ['src/new.ts', 'src/a.ts'],
    ],
    analyzedFiles: 3,
    failed: false,
  },
};

describe('diffCities', () => {
  const diff = diffCities(before, after);

  it('lists the commits that arrived since the earlier load', () => {
    expect(diff.newCommits.map((c) => c.sha)).toEqual(['c4', 'c3']);
    expect(diff.beyondWindow).toBe(false);
  });

  it('compares files by content', () => {
    expect(diff).toMatchObject({
      added: ['src/new.ts'],
      removed: ['src/old.ts'],
      modified: ['src/b.ts'],
    });
  });

  it('only reports link changes where the importer was analyzed both times', () => {
    // new.ts was not analyzed before, so its link to a.ts is not called "new".
    expect(diff.addedLinks).toEqual([['src/b.ts', 'src/new.ts']]);
    expect(diff.removedLinks).toEqual([['src/b.ts', 'src/old.ts']]);
  });

  it('recognises an unchanged repository and a head beyond the listed commits', () => {
    expect(unchanged(diffCities(before, before))).toBe(true);
    expect(unchanged(diff)).toBe(false);
    const far = diffCities(before, {
      ...after,
      recentCommits: [commit('c9'), commit('c8')],
      head: commit('c9'),
    });
    expect(far.beyondWindow).toBe(true);
    expect(far.newCommits.map((c) => c.sha)).toEqual(['c9', 'c8']);
  });
});
