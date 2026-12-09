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
