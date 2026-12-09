import { fetchCommitAt, fetchCommitPage, fetchTree } from '../github/api.ts';
import type { GitHubClient } from '../github/client.ts';
import type { RateLimitInfo } from '../github/rateLimit.ts';
import type { RepoRef } from '../github/repoRef.ts';
import type { CommitSummary, TreeFile } from '../github/types.ts';
import type { RepoData } from './loadRepository.ts';

/** The repository's files at one sampled moment of its history. */
export interface HistorySnapshot {
  /** Commit time (epoch ms). */
  readonly date: number;
  readonly commit: CommitSummary;
  readonly files: readonly TreeFile[];
}

export interface HistoryResult {
  /** Oldest first; the last snapshot is the head commit. */
  readonly snapshots: readonly HistorySnapshot[];
  readonly apiRequests: number;
  /** Fewer snapshots than planned (quota ran out or a request failed). */
  readonly partial: boolean;
}

const ANONYMOUS_SAMPLES = 8;
const TOKEN_SAMPLES = 24;

/**
 * Worst-case request cost of `samples` snapshots: the oldest commit page, one
 * point-in-time lookup per inner sample and one tree per sample except the
 * head (already cached).
 */
export function historyCost(samples: number): number {
  return Math.max(0, 2 * samples - 2);
}

/** How many snapshots to sample (0 = not enough quota for a meaningful time-lapse). */
export function planHistorySamples(rate: RateLimitInfo | null, hasToken: boolean): number {
  const max = hasToken ? TOKEN_SAMPLES : ANONYMOUS_SAMPLES;
  if (!rate) {
    return max;
  }
  const available = rate.remaining - (hasToken ? 50 : 6);
  const samples = Math.min(max, Math.floor((available + 2) / 2));
  return samples >= 3 ? samples : 0;
}

/** `count` evenly spaced times from `first` to `last`, both included. */
export function sampleTimes(first: number, last: number, count: number): number[] {
  if (count <= 1 || last <= first) {
    return [last];
  }
  return Array.from({ length: count }, (_, i) =>
    Math.round(first + ((last - first) * i) / (count - 1)),
  );
}

function commitTime(commit: CommitSummary): number {
  const time = Date.parse(commit.date);
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Sample the default branch at evenly spaced moments from the first commit to
 * the head and fetch the file tree at each. Recent moments are answered from
 * the commit page already loaded; older ones cost one lookup each.
 */
export async function loadHistory(
  client: GitHubClient,
  repo: RepoRef,
  data: RepoData,
  samples: number,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<HistoryResult> {
  const { signal, onProgress } = options;
  signal?.throwIfAborted();
  const before = client.networkRequests;
  const recent = data.recentCommits;
  let partial = false;

  let oldest = recent[recent.length - 1] ?? data.head;
  if (data.commitPages > 1) {
    try {
      const page = await fetchCommitPage(client, repo, data.head.sha, {
        page: data.commitPages,
        ttlMs: Number.POSITIVE_INFINITY,
        signal,
      });
      oldest = page.commits[page.commits.length - 1] ?? oldest;
    } catch {
      partial = true;
    }
  }

  const times = sampleTimes(commitTime(oldest), commitTime(data.head), Math.max(2, samples));
  const recentOldest = commitTime(recent[recent.length - 1] ?? data.head);
  const commits: CommitSummary[] = [];
  let done = 0;
  const total = times.length * 2;
  for (const [i, time] of times.entries()) {
    signal?.throwIfAborted();
    let commit: CommitSummary | null = null;
    if (i === 0) {
      commit = oldest;
    } else if (i === times.length - 1) {
      commit = data.head;
    } else if (time >= recentOldest) {
      // Newest commit at or before `time`, from the page we already have.
      commit = recent.find((candidate) => commitTime(candidate) <= time) ?? null;
    } else {
      try {
        commit = await fetchCommitAt(
          client,
          repo,
          data.head.sha,
          new Date(time).toISOString(),
          signal,
        );
      } catch {
        partial = true;
      }
    }
    if (commit && !commits.some((known) => known.sha === commit.sha)) {
      commits.push(commit);
    }
    onProgress?.(++done, total);
  }

  // Quiet periods collapse into one commit, so there may be fewer trees than moments.
  const treeTotal = times.length + commits.length;
  const snapshots: HistorySnapshot[] = [];
  for (const commit of commits) {
    signal?.throwIfAborted();
    try {
      const tree =
        commit.sha === data.head.sha
          ? data.tree
          : await fetchTree(client, repo, commit.treeSha, signal);
      partial ||= tree.truncated;
      snapshots.push({ date: commitTime(commit), commit, files: tree.files });
    } catch {
      partial = true;
    }
    onProgress?.(++done, treeTotal);
  }
  snapshots.sort((a, b) => a.date - b.date);
  return { snapshots, apiRequests: client.networkRequests - before, partial };
}
