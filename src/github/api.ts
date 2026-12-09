import type { GitHubClient } from './client.ts';
import { lastPageNumber } from './client.ts';
import { GitHubError } from './errors.ts';
import type { RepoRef } from './repoRef.ts';
import type { CommitSummary, LanguageBytes, RepoInfo, RepoTree, TreeFile } from './types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Length blob SHAs are abbreviated to before caching (collisions within a repo are negligible). */
export const SHORT_SHA_LENGTH = 12;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function repoPath(repo: RepoRef): string {
  return `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
}

function unexpected(what: string): GitHubError {
  return new GitHubError('unknown', `Unexpected response shape for ${what}`);
}

export function toRepoInfo(raw: unknown): RepoInfo {
  if (!isObject(raw)) {
    throw unexpected('repository');
  }
  const owner = isObject(raw.owner) ? str(raw.owner.login) : '';
  return {
    owner,
    name: str(raw.name),
    fullName: str(raw.full_name, `${owner}/${str(raw.name)}`),
    description: strOrNull(raw.description),
    defaultBranch: str(raw.default_branch, 'main'),
    stars: num(raw.stargazers_count),
    forks: num(raw.forks_count),
    openIssues: num(raw.open_issues_count),
    htmlUrl: str(raw.html_url),
    createdAt: strOrNull(raw.created_at),
    pushedAt: strOrNull(raw.pushed_at),
    sizeKb: num(raw.size),
    isPrivate: raw.private === true,
    isFork: raw.fork === true,
    isArchived: raw.archived === true,
    primaryLanguage: strOrNull(raw.language),
  };
}

export function toCommitSummary(raw: unknown): CommitSummary {
  if (!isObject(raw) || !isObject(raw.commit)) {
    throw unexpected('commit');
  }
  const commit = raw.commit;
  const committer = isObject(commit.committer) ? commit.committer : {};
  const author = isObject(commit.author) ? commit.author : {};
  const login = isObject(raw.author) ? strOrNull(raw.author.login) : null;
  const firstLine = str(commit.message).split('\n', 1)[0] ?? '';
  return {
    sha: str(raw.sha),
    treeSha: isObject(commit.tree) ? str(commit.tree.sha) : '',
    message: firstLine.length > 200 ? `${firstLine.slice(0, 199)}…` : firstLine,
    date: str(committer.date, str(author.date)),
    author: login ?? str(author.name, 'unknown'),
  };
}

/** Column-oriented tree as cached: far smaller than an array of objects. */
export interface CompactTree {
  readonly sha: string;
  readonly truncated: boolean;
  readonly paths: string[];
  readonly sizes: number[];
  readonly shas: string[];
}

export function toCompactTree(raw: unknown): CompactTree {
  if (!isObject(raw) || !Array.isArray(raw.tree)) {
    throw unexpected('tree');
  }
  const paths: string[] = [];
  const sizes: number[] = [];
  const shas: string[] = [];
  for (const entry of raw.tree as unknown[]) {
    // Only blobs are files; 'tree' entries are folders, 'commit' entries are submodules.
    if (!isObject(entry) || entry.type !== 'blob') {
      continue;
    }
    paths.push(str(entry.path));
    sizes.push(num(entry.size));
    shas.push(str(entry.sha).slice(0, SHORT_SHA_LENGTH));
  }
  return { sha: str(raw.sha), truncated: raw.truncated === true, paths, sizes, shas };
}

export function expandTree(compact: CompactTree): RepoTree {
  const files: TreeFile[] = compact.paths.map((path, i) => ({
    path,
    size: compact.sizes[i] ?? 0,
    sha: compact.shas[i] ?? '',
  }));
  return { sha: compact.sha, truncated: compact.truncated, files };
}

export function toLanguages(raw: unknown): LanguageBytes {
  if (!isObject(raw)) {
    throw unexpected('languages');
  }
  const result: Record<string, number> = {};
  for (const [language, bytes] of Object.entries(raw)) {
    if (typeof bytes === 'number') {
      result[language] = bytes;
    }
  }
  return result;
}

/** Repository metadata. Private repositories are rejected and never cached. */
export async function fetchRepoInfo(
  client: GitHubClient,
  repo: RepoRef,
  signal?: AbortSignal,
): Promise<RepoInfo> {
  const { data } = await client.request(repoPath(repo), {
    ttlMs: 10 * MINUTE,
    transform: toRepoInfo,
    persist: (info) => !info.isPrivate,
    signal,
  });
  if (data.isPrivate) {
    throw new GitHubError('private-repository', 'Private repositories are not supported');
  }
  return data;
}

export interface CommitPage {
  readonly commits: CommitSummary[];
  /** Last page number reported by the Link header (null when everything fit on one page). */
  readonly lastPage: number | null;
}

/** One page of the commit history of `ref`, newest first. */
export async function fetchCommitPage(
  client: GitHubClient,
  repo: RepoRef,
  ref: string,
  options: { perPage?: number; page?: number; ttlMs?: number; signal?: AbortSignal } = {},
): Promise<CommitPage> {
  const perPage = options.perPage ?? 100;
  const page = options.page ?? 1;
  const query = `sha=${encodeURIComponent(ref)}&per_page=${perPage}&page=${page}`;
  const result = await client.request(`${repoPath(repo)}/commits?${query}`, {
    ttlMs: options.ttlMs ?? 5 * MINUTE,
    transform: (raw) => {
      if (!Array.isArray(raw)) {
        throw unexpected('commit list');
      }
      return raw.map(toCommitSummary);
    },
    persist: true,
    signal: options.signal,
  });
  return { commits: result.data, lastPage: lastPageNumber(result.links) };
}

/** Full recursive file tree. Trees are addressed by SHA, so they are cached forever. */
export async function fetchTree(
  client: GitHubClient,
  repo: RepoRef,
  treeSha: string,
  signal?: AbortSignal,
): Promise<RepoTree> {
  const { data } = await client.request(
    `${repoPath(repo)}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
    { ttlMs: Number.POSITIVE_INFINITY, transform: toCompactTree, persist: true, signal },
  );
  return expandTree(data);
}

/** Bytes of code per language, as computed by GitHub Linguist. */
export async function fetchLanguages(
  client: GitHubClient,
  repo: RepoRef,
  signal?: AbortSignal,
): Promise<LanguageBytes> {
  const { data } = await client.request(`${repoPath(repo)}/languages`, {
    ttlMs: 24 * HOUR,
    transform: toLanguages,
    persist: true,
    signal,
  });
  return data;
}
