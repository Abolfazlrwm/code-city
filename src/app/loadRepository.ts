import { fetchCommitPage, fetchLanguages, fetchRepoInfo, fetchTree } from '../github/api.ts';
import type { GitHubClient } from '../github/client.ts';
import { GitHubError } from '../github/errors.ts';
import type { RepoRef } from '../github/repoRef.ts';
import type { CommitSummary, LanguageBytes, RepoInfo, RepoTree } from '../github/types.ts';

/** Everything fetched from GitHub for one repository. */
export interface RepoData {
  readonly ref: RepoRef;
  readonly info: RepoInfo;
  readonly head: CommitSummary;
  /** Newest first; up to 100 commits of the default branch. */
  readonly recentCommits: readonly CommitSummary[];
  /** Number of 100-commit pages in the history (≈ total commits / 100). */
  readonly commitPages: number;
  readonly tree: RepoTree;
  readonly languages: LanguageBytes;
  /** api.github.com requests that actually hit the network for this load. */
  readonly apiRequests: number;
}

export type LoadStep = 'repo' | 'commits' | 'tree' | 'languages';

export interface LoadOptions {
  signal?: AbortSignal;
  onStep?: (step: LoadStep) => void;
}

/**
 * Fetch the data a basic city needs: 4 API requests on a cold cache, 0 when
 * everything is cached (trees are immutable and cached indefinitely).
 */
export async function loadRepository(
  client: GitHubClient,
  ref: RepoRef,
  options: LoadOptions = {},
): Promise<RepoData> {
  const { signal, onStep } = options;
  const before = client.networkRequests;

  onStep?.('repo');
  const info = await fetchRepoInfo(client, ref, signal);

  onStep?.('commits');
  const page = await fetchCommitPage(client, ref, info.defaultBranch, { signal });
  const head = page.commits[0];
  if (!head) {
    throw new GitHubError('empty-repository', 'No commits on the default branch');
  }

  onStep?.('tree');
  const languagesPromise = fetchLanguages(client, ref, signal);
  const tree = await fetchTree(client, ref, head.treeSha, signal);
  onStep?.('languages');
  const languages = await languagesPromise;

  return {
    ref: { owner: info.owner || ref.owner, name: info.name || ref.name },
    info,
    head,
    recentCommits: page.commits,
    commitPages: page.lastPage ?? 1,
    tree,
    languages,
    apiRequests: client.networkRequests - before,
  };
}
