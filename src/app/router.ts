import type { RepoRef } from '../github/repoRef.ts';
import { parseRepoInput } from '../github/repoRef.ts';

/** Application routes, kept in the URL hash so links are shareable on static hosting. */
export type Route = { readonly kind: 'home' } | { readonly kind: 'repo'; readonly repo: RepoRef };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const segments = path
    .split('/')
    .filter((segment) => segment !== '')
    .map(decodeURIComponent);
  if (segments[0] === 'repo' && segments.length >= 3) {
    const repo = parseRepoInput(`${segments[1] ?? ''}/${segments[2] ?? ''}`);
    if (repo) {
      return { kind: 'repo', repo };
    }
  }
  return { kind: 'home' };
}

export function formatRoute(route: Route): string {
  switch (route.kind) {
    case 'home':
      return '#/';
    case 'repo':
      return `#/repo/${encodeURIComponent(route.repo.owner)}/${encodeURIComponent(route.repo.name)}`;
  }
}
