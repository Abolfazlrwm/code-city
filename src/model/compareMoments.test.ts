import { describe, expect, it } from 'vitest';
import { buildCityModel } from './cityModel.ts';
import {
  CHANGE_COLORS,
  comparisonColors,
  compareMoments,
  MOMENT_CHANGES,
} from './compareMoments.ts';
import type { TimelineSnapshot } from './timeline.ts';
import { buildTimeline } from './timeline.ts';

const commit = (sha: string) => ({ sha, treeSha: '', message: sha, date: '', author: '' });
const snapshots: TimelineSnapshot[] = [
  {
    date: 1,
    commit: commit('c1'),
    files: [
      { path: 'keep.ts', size: 3200, sha: 'k1' },
      { path: 'grow.ts', size: 320, sha: 'g1' },
      { path: 'shrink.ts', size: 6400, sha: 's1' },
      { path: 'gone.ts', size: 640, sha: 'x1' },
    ],
  },
  {
    date: 2,
    commit: commit('c2'),
    files: [
      { path: 'keep.ts', size: 3210, sha: 'k2' },
      { path: 'grow.ts', size: 3200, sha: 'g2' },
      { path: 'shrink.ts', size: 640, sha: 's2' },
      { path: 'new.ts', size: 960, sha: 'n2' },
    ],
  },
];
const model = buildCityModel({ owner: 'o', name: 'r' }, [
  { path: 'keep.ts', size: 3210, sha: 'k2' },
  { path: 'grow.ts', size: 3200, sha: 'g2' },
  { path: 'shrink.ts', size: 6400, sha: 's2' },
  { path: 'new.ts', size: 960, sha: 'n2' },
  { path: 'gone.ts', size: 640, sha: '' },
]);
const timeline = buildTimeline(model, snapshots);
const id = (path: string): number => model.buildingByPath.get(path)?.id ?? -1;

describe('compareMoments', () => {
  const comparison = compareMoments(timeline, 0, 1);
  const change = (path: string) => MOMENT_CHANGES[comparison.changes[id(path)] ?? 0];

  it('classifies every building between two moments', () => {
    expect(change('new.ts')).toBe('added');
    expect(change('gone.ts')).toBe('removed');
    expect(change('grow.ts')).toBe('grew');
    expect(change('shrink.ts')).toBe('shrank');
    // Ten bytes more is noise in a size-based estimate.
    expect(change('keep.ts')).toBe('same');
    expect(comparison.counts).toMatchObject({ added: 1, removed: 1, grew: 1, shrank: 1, same: 1 });
  });

  it('totals the estimated lines at both moments and works backwards too', () => {
    expect(comparison.linesBefore).toBe(100 + 10 + 200 + 20);
    expect(comparison.linesAfter).toBe(100 + 100 + 20 + 30);
    const backwards = compareMoments(timeline, 1, 0);
    expect(MOMENT_CHANGES[backwards.changes[id('new.ts')] ?? 0]).toBe('removed');
  });

  it('colours buildings by their change', () => {
    const colors = comparisonColors(comparison);
    const red = Number.parseInt(CHANGE_COLORS.removed.slice(1, 3), 16) / 255;
    expect(colors[id('gone.ts') * 3]).toBeCloseTo(red);
    expect(colors).toHaveLength(model.buildings.length * 3);
  });
});
