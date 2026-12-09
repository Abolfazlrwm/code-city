import type { RepoRef } from '../github/repoRef.ts';
import { parseRepoInput } from '../github/repoRef.ts';

/** Application routes, kept in the URL hash so links are shareable on static hosting. */
export type Route =
  | { readonly kind: 'home' }
  | { readonly kind: 'repo'; readonly repo: RepoRef }
  | { readonly kind: 'compare'; readonly left: RepoRef; readonly right: RepoRef }
  /** The gallery page, or one of its precomputed cities. */
  | { readonly kind: 'gallery'; readonly repo: RepoRef | null; readonly tour?: true };

function repoAt(segments: readonly string[], index: number): RepoRef | null {
  const owner = segments[index];
  const name = segments[index + 1];
  return owner === undefined || name === undefined ? null : parseRepoInput(`${owner}/${name}`);
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null; // malformed escape such as "%E0%A4"
  }
}

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const segments = path
    .split('/')
    .filter((segment) => segment !== '')
    .map(decodeSegment);
  if (segments.includes(null)) {
    return { kind: 'home' };
  }
  const parts = segments.filter((segment) => segment !== null);
  return routeOf(parts);
}

function routeOf(segments: readonly string[]): Route {
  if (segments[0] === 'gallery') {
    if (segments.length === 1) {
      return { kind: 'gallery', repo: null };
    }
    const repo = repoAt(segments, 1);
    if (repo) {
      return segments.length === 4 && segments[3] === 'tour'
        ? { kind: 'gallery', repo, tour: true }
        : { kind: 'gallery', repo };
    }
  }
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
    case 'gallery':
      return route.repo
        ? `#/gallery/${repoPath(route.repo)}${route.tour ? '/tour' : ''}`
        : '#/gallery';
  }
}
