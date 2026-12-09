import type { RepoRef } from '../github/repoRef.ts';
import { parseRepoInput } from '../github/repoRef.ts';

/** Application routes, kept in the URL hash so links are shareable on static hosting. */
export type Route =
  | { readonly kind: 'home' }
  | { readonly kind: 'repo'; readonly repo: RepoRef }
  | { readonly kind: 'compare'; readonly left: RepoRef; readonly right: RepoRef };

function repoAt(segments: readonly string[], index: number): RepoRef | null {
  const owner = segments[index];
  const name = segments[index + 1];
  return owner === undefined || name === undefined ? null : parseRepoInput(`${owner}/${name}`);
}

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const segments = path
    .split('/')
    .filter((segment) => segment !== '')
    .map(decodeURIComponent);
  if (segments[0] === 'repo') {
    const repo = repoAt(segments, 1);
    if (repo) {
      return { kind: 'repo', repo };
    }
  }
  if (segments[0] === 'compare') {
    const left = repoAt(segments, 1);
    const right = repoAt(segments, 3);
    if (left && right) {
      return { kind: 'compare', left, right };
    }
  }
  return { kind: 'home' };
}

function repoPath(repo: RepoRef): string {
  return `${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
}

export function formatRoute(route: Route): string {
  switch (route.kind) {
    case 'home':
      return '#/';
    case 'repo':
      return `#/repo/${repoPath(route.repo)}`;
    case 'compare':
      return `#/compare/${repoPath(route.left)}/${repoPath(route.right)}`;
  }
}
