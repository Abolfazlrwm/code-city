import {
  fetchCommitAt,
  fetchCommitPage,
  fetchLanguages,
  fetchRepoInfo,
  fetchTree,
} from '../github/api.ts';
import type { GitHubClient } from '../github/client.ts';
import { GitHubError } from '../github/errors.ts';
import type { RepoRef } from '../github/repoRef.ts';
import type { CommitSummary, LanguageBytes, RepoInfo, RepoTree } from '../github/types.ts';
import type { AgeProbe } from '../model/age.ts';
import { probeTime } from '../model/age.ts';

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
  /** The tree from about a year ago (null for younger repositories or on failure). */
  readonly probe: AgeProbe | null;
  /** api.github.com requests that actually hit the network for this load. */
  readonly apiRequests: number;
  /** At least one stale response was used because refreshing failed. */
  readonly stale?: boolean;
}

export type LoadStep = 'repo' | 'commits' | 'tree' | 'languages';

export interface LoadOptions {
  signal?: AbortSignal;
  onStep?: (step: LoadStep) => void;
}

/**
 * The branch as it was about a year ago, to tell untouched files and deleted
 * ones apart. Optional: any failure just means no probe.
 */
async function loadAgeProbe(
  client: GitHubClient,
  ref: RepoRef,
  branch: string,
  head: CommitSummary,
  signal?: AbortSignal,
): Promise<AgeProbe | null> {
  const headTime = Date.parse(head.date);
  if (Number.isNaN(headTime)) {
    return null;
  }
  try {
    const until = new Date(probeTime(headTime)).toISOString();
    const commit = await fetchCommitAt(client, ref, branch, until, signal);
    if (!commit) {
      return null; // the repository is younger than the probe
    }
    const tree = await fetchTree(client, ref, commit.treeSha, signal);
    return { date: Date.parse(commit.date), commit, files: tree.files };
  } catch {
    return null;
  }
}

/**
 * Fetch the data a basic city needs: 6 API requests on a cold cache (the
 * year-old probe included), 0 when everything is cached (trees and
 * point-in-time lookups are immutable and cached indefinitely).
 */
export async function loadRepository(
  client: GitHubClient,
  ref: RepoRef,
  options: LoadOptions = {},
): Promise<RepoData> {
  const { signal, onStep } = options;
  const before = client.networkRequests;
  const staleBefore = client.staleHits;

  onStep?.('repo');
  const info = await fetchRepoInfo(client, ref, signal);

  onStep?.('commits');
  const page = await fetchCommitPage(client, ref, info.defaultBranch, { signal });
  const head = page.commits[0];
  if (!head) {
    throw new GitHubError('empty-repository', 'No commits on the default branch');
  }

  onStep?.('tree');
  // Attach rejection handlers immediately; a failed language fetch must not
  // become an unhandled rejection while a large tree is still downloading.
  const treePromise = fetchTree(client, ref, head.treeSha, signal).then((tree) => {
    if (!signal?.aborted) onStep?.('languages');
    return tree;
  });
  const [tree, languages, probe] = await Promise.all([
    treePromise,
    fetchLanguages(client, ref, signal),
    loadAgeProbe(client, ref, info.defaultBranch, head, signal),
  ]);

  return {
    ref: { owner: info.owner || ref.owner, name: info.name || ref.name },
    info,
    head,
    recentCommits: page.commits,
    commitPages: page.lastPage ?? 1,
    tree,
    languages,
    probe,
    apiRequests: client.networkRequests - before,
    stale: client.staleHits > staleBefore,
  };
}
