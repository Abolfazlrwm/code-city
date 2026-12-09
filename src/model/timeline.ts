import type { CommitSummary, TreeFile } from '../github/types.ts';
import type { CityModel } from './cityModel.ts';
import { detectLanguage, estimateLines } from './languages.ts';

/** Minimal snapshot shape (a sampled commit and its files). */
export interface TimelineSnapshot {
  readonly date: number;
  readonly commit: CommitSummary;
  readonly files: readonly TreeFile[];
}

/** Per-building line counts and presence at each sampled moment. */
export interface Timeline {
  /** Snapshot times (epoch ms), ascending. */
  readonly times: readonly number[];
  readonly commits: readonly CommitSummary[];
  /** Files in the repository at each snapshot. */
  readonly fileCounts: readonly number[];
  readonly snapshotCount: number;
  readonly buildingCount: number;
  /** lines[building * snapshotCount + k]; -1 when the building did not exist then. */
  readonly lines: Float32Array;
  /** First snapshot in which each building exists (-1: never). */
  readonly firstSeen: Int32Array;
}

/**
 * Every file that existed in any snapshot, with its largest historical size
 * (so footprints never change during playback) and its newest blob SHA
 * (empty when the file no longer exists at the head).
 */
export function unionFiles(snapshots: readonly TimelineSnapshot[]): TreeFile[] {
  const byPath = new Map<string, { size: number; sha: string }>();
  const head = snapshots[snapshots.length - 1];
  const headPaths = new Set(head?.files.map((file) => file.path));
  for (const snapshot of snapshots) {
    for (const file of snapshot.files) {
      const known = byPath.get(file.path);
      byPath.set(file.path, {
        size: Math.max(known?.size ?? 0, file.size),
        sha: headPaths.has(file.path) ? file.sha : (known?.sha ?? ''),
      });
    }
  }
  return [...byPath.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([path, entry]) => ({
      path,
      size: entry.size,
      sha: headPaths.has(path) ? entry.sha : '',
    }));
}

/**
 * Sample line counts for every building at every snapshot. When the head's
 * exact line count of a file is known, historical sizes are converted with
 * that file's own bytes-per-line ratio instead of the language average.
 */
export function buildTimeline(
  model: CityModel,
  snapshots: readonly TimelineSnapshot[],
  exactLinesPerByte: ReadonlyMap<string, number> = new Map(),
): Timeline {
  const count = snapshots.length;
  const buildingCount = model.buildings.length;
  const lines = new Float32Array(buildingCount * count).fill(-1);
  const members = new Float32Array(buildingCount * count);

  snapshots.forEach((snapshot, k) => {
    for (const file of snapshot.files) {
      const building = model.buildingForFile.get(file.path);
      if (!building) {
        continue;
      }
      const ratio = exactLinesPerByte.get(file.path);
      const fileLines =
        ratio === undefined
          ? estimateLines(file.size, detectLanguage(file.path))
          : Math.round(file.size * ratio);
      const slot = building.id * count + k;
      lines[slot] = Math.max(0, lines[slot] ?? 0) + fileLines;
      members[slot] = (members[slot] ?? 0) + 1;
    }
  });
  // Blocks stand for several files: show their average, like the static city.
  for (const building of model.buildings) {
    if (building.fileCount > 1) {
      for (let k = 0; k < count; k++) {
        const slot = building.id * count + k;
        const n = members[slot] ?? 0;
        if (n > 0) {
          lines[slot] = (lines[slot] ?? 0) / n;
        }
      }
    }
  }

  const firstSeen = new Int32Array(buildingCount).fill(-1);
  for (let b = 0; b < buildingCount; b++) {
    for (let k = 0; k < count; k++) {
      if ((lines[b * count + k] ?? -1) >= 0) {
        firstSeen[b] = k;
        break;
      }
    }
  }

  return {
    times: snapshots.map((snapshot) => snapshot.date),
    commits: snapshots.map((snapshot) => snapshot.commit),
    fileCounts: snapshots.map((snapshot) => snapshot.files.length),
    snapshotCount: count,
    buildingCount,
    lines,
    firstSeen,
  };
}

/** Index of the last snapshot at or before `time` (0 before the first one). */
export function snapshotIndexAt(timeline: Timeline, time: number): number {
  let index = 0;
  for (let k = 0; k < timeline.times.length; k++) {
    if ((timeline.times[k] ?? 0) <= time) {
      index = k;
    }
  }
  return index;
}

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Interpolated state of every building at `time`: `lines` holds the line
 * count to draw and `presence` (0–1) scales the building so new files rise
 * from the ground and deleted ones sink into it. When `ruined` is given it
 * marks buildings that existed earlier but are gone at `time` (rubble).
 */
export function writeStateAt(
  timeline: Timeline,
  time: number,
  lines: Float32Array,
  presence: Float32Array,
  ruined?: Uint8Array,
): void {
  const { snapshotCount: count, times } = timeline;
  const k = snapshotIndexAt(timeline, time);
  const next = Math.min(count - 1, k + 1);
  const start = times[k] ?? 0;
  const end = times[next] ?? start;
  const t = next === k || end <= start ? 0 : smoothstep((time - start) / (end - start));
  for (let b = 0; b < timeline.buildingCount; b++) {
    const a = timeline.lines[b * count + k] ?? -1;
    const z = timeline.lines[b * count + next] ?? -1;
    const presentA = a >= 0 ? 1 : 0;
    const presentZ = z >= 0 ? 1 : 0;
    presence[b] = presentA + (presentZ - presentA) * t;
    const from = a >= 0 ? a : z;
    const to = z >= 0 ? z : a;
    lines[b] = Math.max(0, from + (to - from) * t);
    if (ruined) {
      const seen = timeline.firstSeen[b] ?? -1;
      ruined[b] = (presence[b] ?? 0) < 0.002 && seen >= 0 && seen <= k ? 1 : 0;
    }
  }
}

/** Number of files at `time`, interpolated between snapshots. */
export function fileCountAt(timeline: Timeline, time: number): number {
  const k = snapshotIndexAt(timeline, time);
  const next = Math.min(timeline.snapshotCount - 1, k + 1);
  const start = timeline.times[k] ?? 0;
  const end = timeline.times[next] ?? start;
  const a = timeline.fileCounts[k] ?? 0;
  const z = timeline.fileCounts[next] ?? a;
  const t = next === k || end <= start ? 0 : smoothstep((time - start) / (end - start));
  return Math.round(a + (z - a) * t);
}
