import type { CityAnalysis } from '../analysis/cityAnalysis.ts';
import type { HistoryResult, HistorySnapshot } from '../app/loadHistory.ts';
import type { RepoData } from '../app/loadRepository.ts';
import type { CommitSummary, FileChangeStatus, RepoInfo, TreeFile } from '../github/types.ts';
import type {
  ActivityData,
  CommitFile,
  FileActivity,
  RemovedFile,
  SampledCommit,
} from '../model/activity.ts';
import type { AgeInfo } from '../model/age.ts';
import type { CiStatus } from '../model/ci.ts';

export const SNAPSHOT_VERSION = 1;

/** One sampled moment of history, stored as the change since the previous one. */
interface HistoryMoment {
  readonly date: number;
  readonly sha: string;
  readonly message: string;
  /** Flattened [path, size] pairs: files that appeared or changed size. */
  readonly changed: number[];
  /** Paths that disappeared. */
  readonly removed: number[];
}

/** A sampled commit: file statuses are one letter each (see STATUS_CODES). */
type CommitRow = [
  sha: string,
  date: number,
  message: string,
  author: string | null,
  fix: 0 | 1,
  files: number[],
  statuses: string,
  changes: number[],
];

const STATUS_CODES: Readonly<Record<FileChangeStatus, string>> = {
  added: 'a',
  removed: 'r',
  modified: 'm',
  renamed: 'n',
  copied: 'c',
  changed: 'h',
  unchanged: 'u',
};

type ActivityRow = [
  path: number,
  lastChange: number | null,
  changedSince: number | null,
  commits: number,
  churn: number,
  fixes: number,
  lastMessage: string | null,
];

/**
 * A city frozen into JSON for the gallery. Every path is stored once
 * (today's files first) and referenced by its index everywhere else.
 */
export interface CitySnapshot {
  readonly v: typeof SNAPSHOT_VERSION;
  readonly createdAt: string;
  readonly repo: RepoInfo;
  readonly head: CommitSummary;
  readonly languages: Record<string, number>;
  /**
   * The paths, front-coded: path i is the first `prefixes[i]` characters of
   * path i-1 followed by `suffixes[i]` (neighbouring paths share folders).
   */
  readonly prefixes: number[];
  readonly suffixes: string[];
  /** Paths [0, headCount) are today's files. */
  readonly headCount: number;
  /** Size per path (today's size, or the last known size of deleted files). */
  readonly sizes: number[];
  /** Files deleted within the year before the snapshot (drawn as ruins). */
  readonly ghosts: number[];
  /** Flattened [path, exact lines] pairs. */
  readonly lines: number[];
  /** Flattened [path, approximate branches] pairs (absent in older snapshots). */
  readonly branches?: number[];
  /** Flattened [importer, imported] path pairs. */
  readonly edges: number[];
  readonly analyzedFiles: number;
  readonly activity: {
    readonly windowStart: number | null;
    readonly windowCommits: number;
    readonly sampledCommits: number;
    readonly fixCommitsSampled: number;
    readonly files: ActivityRow[];
    readonly removed: [path: number, date: number, exact: 0 | 1][];
    /** The sampled commits with their files (absent in older snapshots). */
    readonly commits?: CommitRow[];
  } | null;
  /**
   * Today's files with identical content (same blob, at least 256 bytes), as
   * groups of path indices. Snapshots keep no blob SHAs, so this is how they
   * remember which files are copies. Absent in older snapshots.
   */
  readonly same?: number[][];
  readonly age: { readonly probeDate: number | null; readonly abandoned: number[] };
  readonly ci: CiStatus | null;
  readonly history: HistoryMoment[] | null;
}

export interface SnapshotInput {
  readonly data: RepoData;
  /** Files deleted within the probe year (ruins), with their last known size. */
  readonly ghosts: readonly TreeFile[];
  readonly analysis: CityAnalysis | null;
  readonly activity: ActivityData | null;
  readonly age: AgeInfo;
  readonly ci: CiStatus | null;
  readonly history: HistoryResult | null;
  readonly createdAt: Date;
}

/** A gallery city ready to be shown: the same pieces a live load produces. */
export interface RestoredCity {
  readonly data: RepoData;
  readonly ghosts: TreeFile[];
  readonly analysis: CityAnalysis | null;
  readonly activity: ActivityData | null;
  readonly age: AgeInfo;
  readonly ci: CiStatus | null;
  readonly history: HistoryResult | null;
  readonly createdAt: string;
}

/** Front coding: store only what differs from the previous path. */
export function encodePaths(paths: readonly string[]): { prefixes: number[]; suffixes: string[] } {
  const prefixes: number[] = [];
  const suffixes: string[] = [];
  let previous = '';
  for (const path of paths) {
    const limit = Math.min(previous.length, path.length);
    let shared = 0;
    while (shared < limit && previous.charCodeAt(shared) === path.charCodeAt(shared)) {
      shared++;
    }
    prefixes.push(shared);
    suffixes.push(path.slice(shared));
    previous = path;
  }
  return { prefixes, suffixes };
}

export function decodePaths(prefixes: readonly number[], suffixes: readonly string[]): string[] {
  const paths: string[] = [];
  let previous = '';
  suffixes.forEach((suffix, i) => {
    previous = previous.slice(0, prefixes[i] ?? 0) + suffix;
    paths.push(previous);
  });
  return paths;
}

/** Freeze everything known about a city into a snapshot. */
export function createSnapshot(input: SnapshotInput): CitySnapshot {
  const paths: string[] = [];
  const sizes: number[] = [];
  const index = new Map<string, number>();
  const add = (path: string, size = 0): number => {
    const known = index.get(path);
    if (known !== undefined) {
      return known;
    }
    index.set(path, paths.length);
    paths.push(path);
    sizes.push(size);
    return paths.length - 1;
  };
  for (const file of input.data.tree.files) {
    add(file.path, file.size);
  }
  const headCount = paths.length;
  const ghosts = input.ghosts.map((file) => add(file.path, file.size));

  const lines: number[] = [];
  for (const [path, count] of input.analysis?.lines ?? []) {
    lines.push(add(path), count);
  }
  const branches: number[] = [];
  for (const [path, count] of input.analysis?.branches ?? []) {
    branches.push(add(path), count);
  }
  const edges: number[] = [];
  for (const [from, to] of input.analysis?.edges ?? []) {
    edges.push(add(from), add(to));
  }

  const activity = input.activity;
  const commits = activity?.commits?.map((commit): CommitRow => [
    commit.sha,
    commit.date,
    commit.message,
    commit.author,
    commit.fix ? 1 : 0,
    commit.files.map((file) => add(file.path)),
    commit.files.map((file) => STATUS_CODES[file.status]).join(''),
    commit.files.map((file) => file.changes),
  ]);
  const blobs = new Map<string, number[]>();
  input.data.tree.files.forEach((file, i) => {
    if (file.sha === '' || file.size < 256) return;
    const key = `${file.sha}:${String(file.size)}`;
    (blobs.get(key) ?? blobs.set(key, []).get(key))?.push(i);
  });
  const same = [...blobs.values()].filter((group) => group.length > 1);
  // Consecutive moments share most files: store only what changed in between.
  let previous = new Map<number, number>();
  const history =
    input.history?.snapshots.map((snapshot): HistoryMoment => {
      const current = new Map<number, number>();
      const changed: number[] = [];
      for (const file of snapshot.files) {
        const path = add(file.path, file.size);
        current.set(path, file.size);
        if (previous.get(path) !== file.size) {
          changed.push(path, file.size);
        }
      }
      const removed = [...previous.keys()].filter((path) => !current.has(path));
      previous = current;
      return {
        date: snapshot.date,
        sha: snapshot.commit.sha,
        message: snapshot.commit.message,
        changed,
        removed,
      };
    }) ?? null;

  return {
    v: SNAPSHOT_VERSION,
    createdAt: input.createdAt.toISOString(),
    repo: input.data.info,
    head: input.data.head,
    languages: { ...input.data.languages },
    headCount,
    sizes,
    ghosts,
    lines,
    ...(branches.length > 0 ? { branches } : {}),
    edges,
    analyzedFiles: input.analysis?.analyzedFiles ?? 0,
    activity: activity
      ? {
          windowStart: activity.windowStart,
          windowCommits: activity.windowCommits,
          sampledCommits: activity.sampledCommits,
          fixCommitsSampled: activity.fixCommitsSampled,
          files: [...activity.byPath].map(([path, file]): ActivityRow => [
            add(path),
            file.lastChange,
            file.changedSince,
            file.commits,
            file.churn,
            file.fixes,
            file.lastMessage,
          ]),
          removed: activity.removed.map((removed) => [
            add(removed.path),
            removed.date,
            removed.exact ? 1 : 0,
          ]),
          ...(commits ? { commits } : {}),
        }
      : null,
    age: {
      probeDate: input.age.probeDate,
      abandoned: [...input.age.abandoned].map((path) => add(path)),
    },
    ci: input.ci,
    history,
    same,
    // Activity can mention a short-lived file missing from BOTH the head and
    // every sampled tree. Finish interning those paths before encoding the table.
    ...encodePaths(paths),
  };
}

function fail(reason: string): never {
  throw new Error(`Invalid city snapshot: ${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numbers(value: unknown, name: string): number[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'number')) {
    fail(`${name} must be a list of numbers`);
  }
  return value;
}

/** Validate a parsed snapshot and turn it back into the pieces of a city. */
export function readSnapshot(json: unknown): RestoredCity {
  if (!isRecord(json)) {
    fail('not an object');
  }
  if (json.v !== SNAPSHOT_VERSION) {
    fail(`unsupported version ${String(json.v)}`);
  }
  const snapshot = json as unknown as CitySnapshot;
  if (!Array.isArray(snapshot.suffixes) || !snapshot.suffixes.every((s) => typeof s === 'string')) {
    fail('suffixes must be a list of strings');
  }
  const prefixes = numbers(snapshot.prefixes, 'prefixes');
  if (prefixes.length !== snapshot.suffixes.length) {
    fail('prefixes and suffixes differ in length');
  }
  const paths = decodePaths(prefixes, snapshot.suffixes);
  const sizes = numbers(snapshot.sizes, 'sizes');
  if (sizes.length !== paths.length) {
    fail('sizes and paths differ in length');
  }
  if (!isRecord(snapshot.repo) || !isRecord(snapshot.head)) {
    fail('repo and head are required');
  }
  const pathAt = (i: number): string => {
    const path = paths[i];
    if (path === undefined) {
      fail(`path index ${i} out of range`);
    }
    return path;
  };

  // Without blob SHAs, files get placeholder ids. Snapshots that recorded
  // identical files get hexadecimal ids instead: equal for copies, distinct
  // otherwise, so content identity survives (see `same`).
  let ids: (i: number) => string = (i) => `snapshot-${i}`;
  if (snapshot.same !== undefined) {
    if (!Array.isArray(snapshot.same)) fail('same must be a list of groups');
    const group = new Map<number, number>();
    snapshot.same.forEach((members, g) => {
      for (const member of numbers(members, 'same')) group.set(member, g);
    });
    ids = (i) => {
      const g = group.get(i);
      return g === undefined
        ? `f${i.toString(16).padStart(11, '0')}`
        : `e${g.toString(16).padStart(11, '0')}`;
    };
  }
  const files: TreeFile[] = paths
    .slice(0, snapshot.headCount)
    .map((path, i) => ({ path, size: sizes[i] ?? 0, sha: ids(i) }));
  const ghosts: TreeFile[] = numbers(snapshot.ghosts, 'ghosts').map((i) => ({
    path: pathAt(i),
    size: sizes[i] ?? 0,
    sha: '',
  }));

  const lineValues = numbers(snapshot.lines, 'lines');
  const lines = new Map<string, number>();
  for (let i = 0; i + 1 < lineValues.length; i += 2) {
    lines.set(pathAt(lineValues[i] ?? -1), lineValues[i + 1] ?? 0);
  }
  const branchValues =
    snapshot.branches === undefined ? [] : numbers(snapshot.branches, 'branches');
  const branches = new Map<string, number>();
  for (let i = 0; i + 1 < branchValues.length; i += 2) {
    branches.set(pathAt(branchValues[i] ?? -1), branchValues[i + 1] ?? 0);
  }
  const edgeValues = numbers(snapshot.edges, 'edges');
  const edges: [string, string][] = [];
  for (let i = 0; i + 1 < edgeValues.length; i += 2) {
    edges.push([pathAt(edgeValues[i] ?? -1), pathAt(edgeValues[i + 1] ?? -1)]);
  }

  let activity: ActivityData | null = null;
  if (snapshot.activity) {
    if (!Array.isArray(snapshot.activity.files) || !Array.isArray(snapshot.activity.removed)) {
      fail('activity.files and activity.removed must be lists');
    }
    const byPath = new Map<string, FileActivity>();
    for (const row of snapshot.activity.files) {
      byPath.set(pathAt(row[0]), {
        lastChange: row[1],
        changedSince: row[2],
        commits: row[3],
        churn: row[4],
        fixes: row[5],
        lastMessage: row[6],
        lastAuthor: null,
      });
    }
    const removed: RemovedFile[] = snapshot.activity.removed.map(([path, date, exact]) => ({
      path: pathAt(path),
      date,
      exact: exact === 1,
      message: null,
    }));
    const statusOf = new Map(
      Object.entries(STATUS_CODES).map(([status, code]) => [code, status as FileChangeStatus]),
    );
    const commitRows = snapshot.activity.commits;
    if (commitRows !== undefined && !Array.isArray(commitRows)) {
      fail('activity.commits must be a list');
    }
    const commits = commitRows?.map((row): SampledCommit => {
      const [sha, date, message, author, fix, fileIndices, statuses, changes] = row;
      const files = numbers(fileIndices, 'activity.commits files').map(
        (pathIndex, i): CommitFile => ({
          path: pathAt(pathIndex),
          status: statusOf.get(statuses.charAt(i)) ?? 'modified',
          changes: changes[i] ?? 0,
        }),
      );
      return { sha, date, message, author, fix: fix === 1, files };
    });
    activity = {
      byPath,
      windowStart: snapshot.activity.windowStart,
      windowCommits: snapshot.activity.windowCommits,
      sampledCommits: snapshot.activity.sampledCommits,
      fixCommitsSampled: snapshot.activity.fixCommitsSampled,
      removed,
      ...(commits ? { commits } : {}),
    };
  }

  if (snapshot.history !== null && !Array.isArray(snapshot.history)) {
    fail('history must be a list');
  }
  // Replay the stored changes moment by moment.
  const present = new Map<number, number>();
  const history: HistoryResult | null = snapshot.history
    ? {
        apiRequests: 0,
        partial: false,
        snapshots: snapshot.history.map((moment): HistorySnapshot => {
          const changed = numbers(moment.changed, 'history.changed');
          for (let i = 0; i + 1 < changed.length; i += 2) {
            const pathIndex = changed[i] ?? -1;
            pathAt(pathIndex);
            present.set(pathIndex, changed[i + 1] ?? 0);
          }
          for (const pathIndex of numbers(moment.removed, 'history.removed')) {
            present.delete(pathIndex);
          }
          const momentFiles: TreeFile[] = [...present].map(([pathIndex, size]) => ({
            path: pathAt(pathIndex),
            size,
            sha: pathIndex < snapshot.headCount ? `snapshot-${pathIndex}` : `old-${pathIndex}`,
          }));
          return {
            date: moment.date,
            commit: {
              sha: moment.sha,
              treeSha: '',
              message: moment.message,
              date: new Date(moment.date).toISOString(),
              author: '',
            },
            files: momentFiles,
          };
        }),
      }
    : null;

  const repo = snapshot.repo;
  const data: RepoData = {
    ref: { owner: repo.owner, name: repo.name },
    info: repo,
    head: snapshot.head,
    recentCommits: [snapshot.head],
    commitPages: 1,
    tree: { sha: snapshot.head.treeSha, truncated: false, files },
    languages: snapshot.languages,
    probe: null,
    apiRequests: 0,
  };
  return {
    data,
    ghosts,
    analysis: {
      lines,
      ...(branches.size > 0 ? { branches } : {}),
      edges,
      analyzedFiles: snapshot.analyzedFiles,
      failed: false,
    },
    activity,
    age: {
      probeDate: snapshot.age.probeDate,
      abandoned: new Set(numbers(snapshot.age.abandoned, 'age.abandoned').map(pathAt)),
      deleted: new Set(ghosts.map((ghost) => ghost.path)),
    },
    ci: snapshot.ci,
    history,
    createdAt: snapshot.createdAt,
  };
}
