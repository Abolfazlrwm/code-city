import type { CommitDetail, CommitSummary, Comparison } from '../github/types.ts';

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

  return {
    byPath,
    windowStart,
    windowCommits: comparison ? comparison.totalCommits + 1 : details.length,
    sampledCommits: details.length,
    fixCommitsSampled: fixCommits,
    removed: [...removed.values()],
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
