/** Repository metadata we care about (subset of GET /repos/{owner}/{repo}). */
export interface RepoInfo {
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly description: string | null;
  readonly defaultBranch: string;
  readonly stars: number;
  readonly forks: number;
  readonly openIssues: number;
  readonly htmlUrl: string;
  readonly createdAt: string | null;
  readonly pushedAt: string | null;
  /** Repository size reported by GitHub, in KB. */
  readonly sizeKb: number;
  readonly isPrivate: boolean;
  readonly isFork: boolean;
  readonly isArchived: boolean;
  readonly primaryLanguage: string | null;
}

/** One entry of a commit listing (no file list). */
export interface CommitSummary {
  readonly sha: string;
  readonly treeSha: string;
  /** First line of the commit message, trimmed to a reasonable length. */
  readonly message: string;
  /** ISO timestamp (committer date, falls back to author date). */
  readonly date: string;
  /** GitHub login when known, otherwise the git author name. */
  readonly author: string;
}

/** A file (git blob) in a repository tree. */
export interface TreeFile {
  readonly path: string;
  /** Size in bytes. */
  readonly size: number;
  /** Abbreviated blob SHA (content-addressed identity). */
  readonly sha: string;
}

export interface RepoTree {
  readonly sha: string;
  /** GitHub truncates recursive trees above ~100k entries / 7 MB. */
  readonly truncated: boolean;
  readonly files: readonly TreeFile[];
}

export type LanguageBytes = Readonly<Record<string, number>>;

export type FileChangeStatus =
  'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged';

/** A file touched by a commit or a comparison. */
export interface FileChange {
  readonly path: string;
  readonly status: FileChangeStatus;
  /** Lines added + deleted. */
  readonly changes: number;
  /** For renames: where the file came from. */
  readonly previousPath?: string | undefined;
}

/** A commit with the files it touched (GET /repos/{o}/{r}/commits/{sha}). */
export interface CommitDetail extends CommitSummary {
  readonly files: readonly FileChange[];
}

/** A CI check run, commit status or workflow run, reduced to what decides the weather. */
export interface CiCheck {
  readonly name: string;
  /** queued | in_progress | completed (commit statuses map pending → in_progress). */
  readonly status: string;
  readonly conclusion: string | null;
  readonly url: string | null;
}

/** Legacy combined commit status (GET /repos/{o}/{r}/commits/{ref}/status). */
export interface CombinedStatus {
  readonly state: string;
  readonly totalCount: number;
  readonly url: string | null;
}

/** Files changed between two commits (GET /repos/{o}/{r}/compare/{base}...{head}). */
export interface Comparison {
  readonly base: string;
  readonly head: string;
  readonly totalCommits: number;
  /** GitHub returns at most 300 files per comparison. */
  readonly files: readonly FileChange[];
}
