import type { Timeline } from './timeline.ts';

/** How a building changed between two sampled moments of history. */
export type MomentChange = 'absent' | 'added' | 'removed' | 'grew' | 'shrank' | 'same';

export const MOMENT_CHANGES: readonly MomentChange[] = [
  'absent',
  'added',
  'removed',
  'grew',
  'shrank',
  'same',
];

export const CHANGE_COLORS: Readonly<Record<MomentChange, string>> = {
  absent: '#2c343b',
  added: '#5ad19a',
  removed: '#ff6b6b',
  grew: '#f0b34b',
  shrank: '#5aa8f0',
  same: '#3a434b',
};

export interface MomentComparison {
  readonly from: number;
  readonly to: number;
  /** Index into MOMENT_CHANGES per building id. */
  readonly changes: Uint8Array;
  readonly counts: Readonly<Record<MomentChange, number>>;
  /** Estimated lines of the whole city at each moment. */
  readonly linesBefore: number;
  readonly linesAfter: number;
}

/** Sizes are estimates from file sizes: ignore wobble under 5 % or 3 lines. */
const GROWTH = { share: 0.05, lines: 3 } as const;

/** Compare the city at two sampled moments (indices into the timeline). */
export function compareMoments(timeline: Timeline, from: number, to: number): MomentComparison {
  const count = timeline.snapshotCount;
  const a = Math.max(0, Math.min(count - 1, from));
  const b = Math.max(0, Math.min(count - 1, to));
  const changes = new Uint8Array(timeline.buildingCount);
  const counts: Record<MomentChange, number> = {
    absent: 0,
    added: 0,
    removed: 0,
    grew: 0,
    shrank: 0,
    same: 0,
  };
  let linesBefore = 0;
  let linesAfter = 0;
  for (let building = 0; building < timeline.buildingCount; building++) {
    const before = timeline.lines[building * count + a] ?? -1;
    const after = timeline.lines[building * count + b] ?? -1;
    let change: MomentChange;
    if (before < 0 && after < 0) change = 'absent';
    else if (before < 0) change = 'added';
    else if (after < 0) change = 'removed';
    else {
      const delta = after - before;
      const big = Math.abs(delta) >= Math.max(GROWTH.lines, GROWTH.share * before);
      change = !big ? 'same' : delta > 0 ? 'grew' : 'shrank';
    }
    if (before > 0) linesBefore += before;
    if (after > 0) linesAfter += after;
    changes[building] = MOMENT_CHANGES.indexOf(change);
    counts[change]++;
  }
  return {
    from: a,
    to: b,
    changes,
    counts,
    linesBefore: Math.round(linesBefore),
    linesAfter: Math.round(linesAfter),
  };
}

/** RGB triples (0–1) per building for a comparison, to colour the city with. */
export function comparisonColors(comparison: MomentComparison): Float32Array {
  const rgb = MOMENT_CHANGES.map((change) => {
    const value = Number.parseInt(CHANGE_COLORS[change].slice(1), 16);
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  });
  const colors = new Float32Array(comparison.changes.length * 3);
  comparison.changes.forEach((change, building) => {
    colors.set(rgb[change] ?? [0.3, 0.3, 0.3], building * 3);
  });
  return colors;
}
