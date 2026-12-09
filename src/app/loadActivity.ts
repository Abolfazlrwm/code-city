import { fetchCommitDetail, fetchComparison } from '../github/api.ts';
import type { GitHubClient } from '../github/client.ts';
import { GitHubError } from '../github/errors.ts';
import type { RateLimitInfo } from '../github/rateLimit.ts';
import type { RepoRef } from '../github/repoRef.ts';
import type { CommitDetail, CommitSummary, Comparison } from '../github/types.ts';
import type { ActivityData } from '../model/activity.ts';
import { computeActivity, isFixCommit } from '../model/activity.ts';

export interface ActivityBudget {
  /** Newest commits whose file lists are fetched. */
  readonly detailed: number;
  /** Additional older bug-fix commits whose file lists are fetched. */
  readonly fixes: number;
  /** Whether to spend one request on the whole-window comparison. */
  readonly window: boolean;
}

const ANONYMOUS_MAX: ActivityBudget = { detailed: 6, fixes: 3, window: true };
const TOKEN_MAX: ActivityBudget = { detailed: 40, fixes: 30, window: true };

/**
 * Decide how many requests the activity sample may use. Anonymous visitors
 * keep a reserve so a second city still fits in the hourly quota; when the
 * remaining quota is unknown we assume the anonymous maximum.
 */
export function planActivityBudget(rate: RateLimitInfo | null, hasToken: boolean): ActivityBudget {
  const max = hasToken ? TOKEN_MAX : ANONYMOUS_MAX;
  if (!rate) {
    return max;
  }
  const reserve = hasToken ? 100 : 8;
  let available = Math.max(0, rate.remaining - reserve);
  const window = max.window && available > 0;
  if (window) {
    available--;
  }
  const detailed = Math.min(max.detailed, available);
  const fixes = Math.min(max.fixes, available - detailed);
  return { detailed, fixes, window };
}

export interface ActivityResult {
  readonly data: ActivityData;
  readonly apiRequests: number;
  /** True when the quota ran out part-way and the sample is smaller than planned. */
  readonly truncated: boolean;
}

/** Fetch the window comparison and sampled commit details, tolerating partial failure. */
export async function loadActivity(
  client: GitHubClient,
  repo: RepoRef,
  commits: readonly CommitSummary[],
  budget: ActivityBudget,
  signal?: AbortSignal,
): Promise<ActivityResult> {
  const before = client.networkRequests;
  const head = commits[0];
  const base = commits[commits.length - 1];

  const detailed = commits.slice(0, budget.detailed);
  const fixCommits = commits
    .slice(budget.detailed)
    .filter((commit) => isFixCommit(commit.message))
    .slice(0, budget.fixes);

  const comparisonPromise: Promise<Comparison | null> =
    budget.window && head && base && head.sha !== base.sha
      ? fetchComparison(client, repo, base.sha, head.sha, signal)
      : Promise.resolve(null);
  const detailPromises = [...detailed, ...fixCommits].map((commit) =>
    fetchCommitDetail(client, repo, commit.sha, signal),
  );

  const [comparisonResult, ...detailResults] = await Promise.allSettled([
    comparisonPromise,
    ...detailPromises,
  ]);
  if (signal?.aborted === true) {
    throw new GitHubError('aborted', 'Activity loading was cancelled');
  }

  let truncated = false;
  const details: CommitDetail[] = [];
  for (const result of detailResults) {
    if (result.status === 'fulfilled') {
      details.push(result.value);
    } else {
      truncated = true;
    }
  }
  let comparison: Comparison | null = null;
  if (comparisonResult.status === 'fulfilled') {
    comparison = comparisonResult.value;
  } else {
    truncated = true;
  }

  return {
    data: computeActivity(commits, details, comparison),
    apiRequests: client.networkRequests - before,
    truncated,
  };
}
