import type { CommitSummary } from '../github/types.ts';
import type { ActivityData, CommitFile } from '../model/activity.ts';

/** One commit on the timeline. */
export interface TimelineCommit {
  readonly sha: string;
  readonly date: number;
  readonly message: string;
  readonly author: string | null;
  readonly fix: boolean;
  /** Files it touched; null when its file list was not fetched (to save API requests). */
  readonly files: readonly CommitFile[] | null;
  /**
   * Position on the axis, 0 (oldest) to 1 (newest): mostly by order, so busy
   * days do not pile up, with a quarter by time, so quiet weeks still show.
   */
  readonly at: number;
}

export interface Timeline {
  /** Oldest first. */
  readonly commits: readonly TimelineCommit[];
  readonly start: number;
  readonly end: number;
  /** Commits whose file lists are known. */
  readonly sampled: number;
}

const FIX = /\b(?:fix(?:es|ed|ing)?|bug(?:s|fix(?:es)?)?|hotfix(?:es)?)\b/i;

/**
 * The recent history a city knows about: sampled commits with their file
 * lists, plus (for live cities) the other recent commits, which are shown
 * without files. Nothing is inferred: a commit without a fetched file list
 * stays without one.
 */
export function buildTimeline(
  activity: ActivityData | null,
  recent: readonly CommitSummary[] = [],
): Timeline {
  const bySha = new Map<string, Omit<TimelineCommit, 'at'>>();
  for (const commit of activity?.commits ?? []) {
    bySha.set(commit.sha, {
      sha: commit.sha,
      date: commit.date,
      message: commit.message,
      author: commit.author,
      fix: commit.fix,
      files: commit.files,
    });
  }
  for (const commit of recent) {
    if (bySha.has(commit.sha)) continue;
    const date = Date.parse(commit.date);
    if (!Number.isFinite(date)) continue;
    bySha.set(commit.sha, {
      sha: commit.sha,
      date,
      message: commit.message,
      author: commit.author === '' ? null : commit.author,
      fix: FIX.test(commit.message),
      files: null,
    });
  }
  const ordered = [...bySha.values()].sort((a, b) => a.date - b.date || a.sha.localeCompare(b.sha));
  const start = ordered[0]?.date ?? 0;
  const end = ordered[ordered.length - 1]?.date ?? 0;
  const span = Math.max(1, end - start);
  const last = Math.max(1, ordered.length - 1);
  return {
    commits: ordered.map((commit, index) => ({
      ...commit,
      at: ordered.length === 1 ? 1 : 0.75 * (index / last) + 0.25 * ((commit.date - start) / span),
    })),
    start,
    end,
    sampled: ordered.filter((commit) => commit.files !== null).length,
  };
}

/** Paths a commit touched that still exist today (removed files have no building to light). */
export function standingFiles(commit: TimelineCommit, exists: (path: string) => boolean): string[] {
  return (commit.files ?? [])
    .filter((file) => file.status !== 'removed' && exists(file.path))
    .map((file) => file.path);
}

/** Every file touched by any sampled commit since `since` (epoch ms), newest change first. */
export function changedSince(timeline: Timeline, since: number): string[] {
  const seen = new Set<string>();
  for (let i = timeline.commits.length - 1; i >= 0; i--) {
    const commit = timeline.commits[i];
    if (!commit || commit.date < since) break;
    for (const file of commit.files ?? []) {
      if (file.status !== 'removed') seen.add(file.path);
    }
  }
  return [...seen];
}
