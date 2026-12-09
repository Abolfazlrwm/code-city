import { fetchCheckRuns, fetchCombinedStatus, fetchLatestWorkflowRuns } from '../github/api.ts';
import type { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import type { CiStatus } from '../model/ci.ts';
import { NO_CI, stateFromCheckRuns, stateFromCombinedStatus } from '../model/ci.ts';

/**
 * CI status of the head commit, cheapest source first: check runs (GitHub
 * Actions and most CI apps), then the legacy combined status, then the newest
 * workflow run per workflow on the branch (for heads that skipped CI). Usually
 * one request; never more than three. Failures degrade to "no CI".
 */
export async function loadCiStatus(
  client: GitHubClient,
  repo: RepoRef,
  headSha: string,
  branch: string,
  signal?: AbortSignal,
): Promise<CiStatus> {
  try {
    const checks = await fetchCheckRuns(client, repo, headSha, signal);
    if (checks.length > 0) {
      return stateFromCheckRuns(checks, 'check-runs');
    }
    const combined = await fetchCombinedStatus(client, repo, headSha, signal);
    if (combined.totalCount > 0) {
      return stateFromCombinedStatus(combined.state, combined.totalCount, combined.url);
    }
    const runs = await fetchLatestWorkflowRuns(client, repo, branch, signal);
    return stateFromCheckRuns(runs, 'workflow-runs');
  } catch {
    return NO_CI;
  }
}
