/** A GitHub repository coordinate (owner + repository name). */
export interface RepoRef {
  readonly owner: string;
  readonly name: string;
}

// GitHub logins: alphanumerics and single inner hyphens, at most 39 characters.
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
// Repository names: letters, digits, '.', '_' and '-', at most 100 characters.
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Parse what a user typed into a repository reference. Accepts `owner/name`,
 * GitHub web URLs (with or without protocol, including deep links such as
 * `/tree/main/src`), clone URLs ending in `.git` and SSH remotes. Returns
 * `null` when the input cannot name a GitHub repository.
 */
export function parseRepoInput(raw: string): RepoRef | null {
  let input = raw.trim();
  if (input === '') {
    return null;
  }

  const ssh = /^(?:ssh:\/\/)?git@github\.com[:/](.+)$/i.exec(input);
  if (ssh?.[1] !== undefined) {
    input = ssh[1];
  } else {
    input = input.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
      return null; // some other host, e.g. gitlab.com
    }
  }

  input = input.replace(/[?#].*$/, '');
  const [owner, rawName] = input.split('/').filter((part) => part !== '');
  if (owner === undefined || rawName === undefined) {
    return null;
  }
  const name = rawName.replace(/\.git$/i, '');
  if (!OWNER_PATTERN.test(owner) || !NAME_PATTERN.test(name) || name === '.' || name === '..') {
    return null;
  }
  return { owner, name };
}

/** `owner/name` exactly as given, for display. */
export function formatRepo(ref: RepoRef): string {
  return `${ref.owner}/${ref.name}`;
}

/** Case-insensitive identity (GitHub treats owner and name case-insensitively). */
export function repoKey(ref: RepoRef): string {
  return formatRepo(ref).toLowerCase();
}

export function sameRepo(a: RepoRef, b: RepoRef): boolean {
  return repoKey(a) === repoKey(b);
}
