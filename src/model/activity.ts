import type { CommitDetail, CommitSummary, Comparison, FileChangeStatus } from '../github/types.ts';

/** What we know about recent changes to one file. */
export interface FileActivity {
  /** Exact time of the newest sampled commit that touched the file (epoch ms). */
  lastChange: number | null;
  lastMessage: string | null;
  lastAuthor: string | null;
  /** The file changed at some point after this time (window comparison only). */
  changedSince: number | null;
  /** Sampled commits that touched the file. */
  commits: number;
  /** Lines added + deleted across sampled commits (or the window comparison). */
  churn: number;
  /** Sampled bug-fix commits that touched the file. */
  fixes: number;
}

export interface RemovedFile {
  readonly path: string;
  /** When it was deleted (epoch ms); only a lower bound unless `exact`. */
  readonly date: number;
  /** True when a sampled commit shows the deletion itself. */
  readonly exact: boolean;
  readonly message: string | null;
}

/** A file touched by a sampled commit. */
export interface CommitFile {
  readonly path: string;
  readonly status: FileChangeStatus;
  /** Lines added + deleted. */
  readonly changes: number;
}

/** One sampled commit with the files it touched, exactly as GitHub reported them. */
export interface SampledCommit {
  readonly sha: string;
  /** Epoch ms (committer date). */
  readonly date: number;
  readonly message: string;
  readonly author: string | null;
  readonly fix: boolean;
  readonly files: readonly CommitFile[];
}

export interface ActivityData {
  readonly byPath: ReadonlyMap<string, FileActivity>;
  /** Time of the oldest commit the window covers; files outside changed before it. */
  readonly windowStart: number | null;
  /** Commits covered by the window comparison. */
  readonly windowCommits: number;
  /** Commits whose individual file lists were sampled. */
  readonly sampledCommits: number;
  readonly fixCommitsSampled: number;
  readonly removed: readonly RemovedFile[];
  /**
   * The sampled commits themselves, newest first. Absent in data saved before
   * they were kept (older gallery snapshots).
   */
  readonly commits?: readonly SampledCommit[];
}

const FIX_PATTERN = /\b(?:fix(?:es|ed|ing)?|bug(?:s|fix(?:es)?)?|hotfix(?:es)?)\b/i;

/** Does a commit message describe a bug fix ("fix", "bug", "bugfix", "hotfix")? */
export function isFixCommit(message: string): boolean {
  return FIX_PATTERN.test(message);
}

function emptyActivity(): FileActivity {
  return {
    lastChange: null,
    lastMessage: null,
    lastAuthor: null,
    changedSince: null,
    commits: 0,
    churn: 0,
    fixes: 0,
  };
}

function parseTime(iso: string): number | null {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time;
}

/**
 * Combine a window comparison (which files changed at all in the last N
 * commits) with sampled commit details (exactly when, how much, and whether it
 * was a fix) into per-file activity.
 */
export function computeActivity(
  commits: readonly CommitSummary[],
  details: readonly CommitDetail[],
  comparison: Comparison | null,
): ActivityData {
  const byPath = new Map<string, FileActivity>();
  const get = (path: string): FileActivity => {
    let activity = byPath.get(path);
    if (!activity) {
      activity = emptyActivity();
      byPath.set(path, activity);
    }
    return activity;
  };
  const removed = new Map<string, RemovedFile>();
  // A comparison describes the window end. For paths it omits, the newest
  // sampled change wins. Keep the full event history in `commits` below.
  const presentAtHead = new Set<string>();

  const baseCommit = comparison ? commits.find((c) => c.sha === comparison.base) : undefined;
  const oldestDetail = details.reduce<number | null>((oldest, detail) => {
    const time = parseTime(detail.date);
    return time === null ? oldest : oldest === null ? time : Math.min(oldest, time);
  }, null);
  const windowStart = (baseCommit ? parseTime(baseCommit.date) : null) ?? oldestDetail;

  if (comparison && windowStart !== null) {
    for (const change of comparison.files) {
      if (change.status === 'removed') {
        removed.set(change.path, {
          path: change.path,
          date: windowStart,
          exact: false,
          message: null,
        });
        continue;
      }
      presentAtHead.add(change.path);
      if (change.status === 'unchanged') continue;
      const activity = get(change.path);
      activity.changedSince = windowStart;
      activity.churn = change.changes;
    }
  }

  const newestFirst = [...details].sort(
    (a, b) => (parseTime(b.date) ?? 0) - (parseTime(a.date) ?? 0),
  );
  const detailedChurn = new Map<string, number>();
  let fixCommits = 0;
  for (const detail of newestFirst) {
    const time = parseTime(detail.date);
    const fix = isFixCommit(detail.message);
    if (fix) {
      fixCommits++;
    }
    for (const change of detail.files) {
      if (change.status === 'removed') {
        if (presentAtHead.has(change.path)) continue;
        const known = removed.get(change.path);
        if (time !== null && known?.exact !== true) {
          removed.set(change.path, {
            path: change.path,
            date: time,
            exact: true,
            message: detail.message,
          });
        }
        continue;
      }
      if (removed.has(change.path)) continue;
      presentAtHead.add(change.path);
      if (change.status === 'unchanged') continue;
      const activity = get(change.path);
      activity.commits++;
      if (fix) {
        activity.fixes++;
      }
      detailedChurn.set(change.path, (detailedChurn.get(change.path) ?? 0) + change.changes);
      if (time !== null && (activity.lastChange === null || time > activity.lastChange)) {
        activity.lastChange = time;
        activity.lastMessage = detail.message;
        activity.lastAuthor = detail.author;
      }
      // changedSince is a lower bound on the last change; an exact time is the best bound.
      if (time !== null && (activity.changedSince === null || time > activity.changedSince)) {
        activity.changedSince = time;
      }
    }
  }
  for (const [path, churn] of detailedChurn) {
    const activity = byPath.get(path);
    if (activity) {
      activity.churn = Math.max(activity.churn, churn);
    }
  }

  const sampled: SampledCommit[] = [];
  for (const detail of newestFirst) {
    const date = parseTime(detail.date);
    if (date === null) continue;
    sampled.push({
      sha: detail.sha,
      date,
      message: detail.message,
      author: detail.author === '' ? null : detail.author,
      fix: isFixCommit(detail.message),
      files: detail.files.map((change) => ({
        path: change.path,
        status: change.status,
        changes: change.changes,
      })),
    });
  }

  return {
    byPath,
    windowStart,
    windowCommits: comparison ? comparison.totalCommits + 1 : details.length,
    sampledCommits: details.length,
    fixCommitsSampled: fixCommits,
    removed: [...removed.values()],
    commits: sampled,
  };
}

/** Activity data meaning "nothing known yet". */
export const NO_ACTIVITY: ActivityData = {
  byPath: new Map(),
  windowStart: null,
  windowCommits: 0,
  sampledCommits: 0,
  fixCommitsSampled: 0,
  removed: [],
};
