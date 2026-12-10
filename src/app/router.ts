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

/** A camera position and the point it looks at, in world units. */
export interface CameraView {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

/** The part of a hash before its `?query`. */
function hashPath(hash: string): string {
  const query = hash.indexOf('?');
  return query < 0 ? hash : hash.slice(0, query);
}

/** A camera view stored in the hash (`#/gallery/o/r?view=x,y,z,tx,ty,tz`), or null. */
export function parseView(hash: string): CameraView | null {
  const query = hash.indexOf('?');
  if (query < 0) return null;
  const raw = new URLSearchParams(hash.slice(query + 1)).get('view');
  if (raw === null) return null;
  const numbers = raw.split(',').map(Number);
  if (numbers.length !== 6 || !numbers.every((value) => Number.isFinite(value))) return null;
  const [x = 0, y = 0, z = 0, tx = 0, ty = 0, tz = 0] = numbers;
  // A camera below the ground or absurdly far away is not a view worth restoring.
  if (y < 0.5 || numbers.some((value) => Math.abs(value) > 1e5)) return null;
  return { position: [x, y, z], target: [tx, ty, tz] };
}

/** Whether the hash asks for the embeddable view (`?embed`): the city and a badge, no interface. */
export function isEmbed(hash: string): boolean {
  const query = hash.indexOf('?');
  return query >= 0 && new URLSearchParams(hash.slice(query + 1)).has('embed');
}

/** A hash with one query parameter set (or removed with null), keeping the others. */
export function withParam(hash: string, key: string, value: string | null): string {
  const query = hash.indexOf('?');
  const params = new URLSearchParams(query < 0 ? '' : hash.slice(query + 1));
  if (value === null) params.delete(key);
  else params.set(key, value);
  // Commas are safe in a fragment and keep camera views readable.
  const rest = params.toString().replace(/%2C/gi, ',');
  return rest === '' ? hashPath(hash) : `${hashPath(hash)}?${rest}`;
}

/** A hash with a camera view attached (replacing any previous one). */
export function withView(hash: string, view: CameraView): string {
  const round = (value: number): string => String(Math.round(value * 10) / 10);
  const values = [...view.position, ...view.target].map(round).join(',');
  return withParam(hash, 'view', values);
}

/** A shared exploring session named in the hash (`?session=…`, optionally `&relay=wss://…`). */
export interface SessionLink {
  readonly id: string;
  /** WebSocket relay for explorers on other devices; null: this browser only. */
  readonly relay: string | null;
}

export function parseSession(hash: string): SessionLink | null {
  const query = hash.indexOf('?');
  if (query < 0) return null;
  const params = new URLSearchParams(hash.slice(query + 1));
  const id = params.get('session') ?? '';
  if (!/^[a-z0-9]{6,64}$/.test(id)) return null;
  const relay = params.get('relay');
  const url = relay === null || !URL.canParse(relay) ? null : new URL(relay);
  return {
    id,
    relay: url && (url.protocol === 'wss:' || url.protocol === 'ws:') ? url.href : null,
  };
}

/** A hash that invites others into a session. */
export function withSession(hash: string, session: SessionLink | null): string {
  const withId = withParam(hash, 'session', session?.id ?? null);
  return withParam(withId, 'relay', session?.relay ?? null);
}

export function parseRoute(hash: string): Route {
  const path = hashPath(hash).replace(/^#\/?/, '');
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

/** Suffix identifying a historical view in a shared session. */
export const TIME_SUFFIX = '~time';
