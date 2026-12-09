import { describe, expect, it } from 'vitest';
import type { CommitSummary, TreeFile } from '../github/types.ts';
import { buildCityModel } from './cityModel.ts';
import type { TimelineSnapshot } from './timeline.ts';
import {
  buildTimeline,
  fileCountAt,
  snapshotIndexAt,
  unionFiles,
  writeStateAt,
} from './timeline.ts';

function snapshot(date: number, files: [string, number, string][]): TimelineSnapshot {
  const commit: CommitSummary = { sha: `c${date}`, treeSha: '', message: '', date: '', author: '' };
  return {
    date,
    commit,
    files: files.map(([path, size, sha]): TreeFile => ({ path, size, sha })),
  };
}

// a.ts grows, old.ts is deleted, new.ts is created; sizes are in bytes (32 bytes ≈ 1 line).
const snapshots = [
  snapshot(0, [
    ['a.ts', 320, 'a1'],
    ['old.ts', 640, 'o1'],
  ]),
  snapshot(100, [
    ['a.ts', 3200, 'a2'],
    ['old.ts', 640, 'o1'],
  ]),
  snapshot(200, [
    ['a.ts', 6400, 'a3'],
    ['new.ts', 960, 'n1'],
  ]),
];

describe('unionFiles', () => {
  it('keeps every file once with its largest size and newest SHA', () => {
    expect(unionFiles(snapshots)).toEqual([
      { path: 'a.ts', size: 6400, sha: 'a3' },
      { path: 'new.ts', size: 960, sha: 'n1' },
      { path: 'old.ts', size: 640, sha: '' },
    ]);
  });
});

describe('buildTimeline', () => {
  const model = buildCityModel({ owner: 'o', name: 'r' }, unionFiles(snapshots));
  const timeline = buildTimeline(model, snapshots);
  const id = (path: string) => model.buildingByPath.get(path)?.id ?? -1;
  const series = (path: string) =>
    Array.from({ length: 3 }, (_, k) => timeline.lines[id(path) * 3 + k]);

  it('records line counts per snapshot and -1 when absent', () => {
    expect(series('a.ts')).toEqual([10, 100, 200]);
    expect(series('old.ts')).toEqual([20, 20, -1]);
    expect(series('new.ts')).toEqual([-1, -1, 30]);
    expect(timeline.fileCounts).toEqual([2, 2, 2]);
  });

  it('uses exact bytes-per-line ratios when known', () => {
    const exact = buildTimeline(model, snapshots, new Map([['a.ts', 1 / 64]]));
    expect(exact.lines[id('a.ts') * 3 + 2]).toBe(100);
  });

  it('interpolates heights and presence smoothly between snapshots', () => {
    const lines = new Float32Array(3);
    const presence = new Float32Array(3);
    writeStateAt(timeline, 150, lines, presence);
    expect(lines[id('a.ts')]).toBeCloseTo(150);
    expect(presence[id('a.ts')]).toBe(1);
    // Deleted between 100 and 200: halfway through, half sunk, keeping its last size.
    expect(presence[id('old.ts')]).toBeCloseTo(0.5);
    expect(lines[id('old.ts')]).toBeCloseTo(20);
    // Created between 100 and 200: rising, already at its final size.
    expect(presence[id('new.ts')]).toBeCloseTo(0.5);
    expect(lines[id('new.ts')]).toBeCloseTo(30);
  });

  it('marks buildings that existed earlier and are gone now as ruins', () => {
    const lines = new Float32Array(3);
    const presence = new Float32Array(3);
    const ruined = new Uint8Array(3);
    expect(Array.from(timeline.firstSeen)).toEqual(
      [0, 1, 2].map((b) => (b === id('new.ts') ? 2 : 0)),
    );
    writeStateAt(timeline, 999, lines, presence, ruined);
    expect(ruined[id('old.ts')]).toBe(1);
    expect(ruined[id('new.ts')]).toBe(0);
    writeStateAt(timeline, 50, lines, presence, ruined);
    // Not built yet is not a ruin.
    expect(ruined[id('new.ts')]).toBe(0);
    expect(ruined[id('old.ts')]).toBe(0);
  });

  it('clamps before the first and after the last snapshot', () => {
    const lines = new Float32Array(3);
    const presence = new Float32Array(3);
    writeStateAt(timeline, -50, lines, presence);
    expect(lines[id('a.ts')]).toBe(10);
    expect(presence[id('new.ts')]).toBe(0);
    writeStateAt(timeline, 999, lines, presence);
    expect(lines[id('a.ts')]).toBe(200);
    expect(presence[id('old.ts')]).toBe(0);
    expect(snapshotIndexAt(timeline, 999)).toBe(2);
    expect(fileCountAt(timeline, 999)).toBe(2);
  });
});
