import { describe, expect, it } from 'vitest';
import type { Route } from './router.ts';
import {
  formatRoute,
  isEmbed,
  parseRoute,
  parseSession,
  parseView,
  withSession,
  withView,
} from './router.ts';

describe('router', () => {
  it('parses repository routes', () => {
    expect(parseRoute('#/repo/vitejs/vite')).toEqual({
      kind: 'repo',
      repo: { owner: 'vitejs', name: 'vite' },
    });
    expect(parseRoute('#repo/mrdoob/three.js/')).toEqual({
      kind: 'repo',
      repo: { owner: 'mrdoob', name: 'three.js' },
    });
  });

  it('parses compare routes', () => {
    expect(parseRoute('#/compare/vuejs/core/sveltejs/svelte')).toEqual({
      kind: 'compare',
      left: { owner: 'vuejs', name: 'core' },
      right: { owner: 'sveltejs', name: 'svelte' },
    });
  });

  it('parses the gallery and its cities', () => {
    expect(parseRoute('#/gallery')).toEqual({ kind: 'gallery', repo: null });
    expect(parseRoute('#/gallery/pallets/flask')).toEqual({
      kind: 'gallery',
      repo: { owner: 'pallets', name: 'flask' },
    });
  });

  it('falls back to home for anything else', () => {
    expect(parseRoute('')).toEqual({ kind: 'home' });
    expect(parseRoute('#/')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/only-owner')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/-bad-/x')).toEqual({ kind: 'home' });
    expect(parseRoute('#/compare/a/b/c')).toEqual({ kind: 'home' });
    expect(parseRoute('#/gallery/only-owner')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/%E0%A4/x')).toEqual({ kind: 'home' });
  });

  it('round-trips', () => {
    const routes: Route[] = [
      { kind: 'home' },
      { kind: 'repo', repo: { owner: 'a-b', name: 'c.d_e' } },
      { kind: 'compare', left: { owner: 'x', name: 'y' }, right: { owner: 'z', name: 'w' } },
      { kind: 'gallery', repo: null },
      { kind: 'gallery', repo: { owner: 'redis', name: 'redis' } },
      { kind: 'gallery', repo: { owner: 'pallets', name: 'flask' }, tour: true },
    ];
    for (const route of routes) {
      expect(parseRoute(formatRoute(route))).toEqual(route);
    }
    expect(formatRoute({ kind: 'home' })).toBe('#/');
  });
});

describe('camera views in links', () => {
  const view = { position: [12.345, 40, -8] as const, target: [0, 3.21, 0] as const };

  it('attaches a rounded view without changing the route', () => {
    const hash = withView('#/gallery/pallets/flask', view);
    expect(hash).toBe('#/gallery/pallets/flask?view=12.3,40,-8,0,3.2,0');
    expect(parseRoute(hash)).toEqual({
      kind: 'gallery',
      repo: { owner: 'pallets', name: 'flask' },
    });
    expect(parseView(hash)).toEqual({ position: [12.3, 40, -8], target: [0, 3.2, 0] });
    // Replacing a view keeps a single query.
    expect(withView(hash, view)).toBe(hash);
  });

  it('ignores missing, malformed or implausible views', () => {
    expect(parseView('#/repo/a/b')).toBeNull();
    expect(parseView('#/repo/a/b?view=1,2,3')).toBeNull();
    expect(parseView('#/repo/a/b?view=1,2,3,4,5,x')).toBeNull();
    expect(parseView('#/repo/a/b?view=1,-5,3,0,0,0')).toBeNull();
    expect(parseView('#/repo/a/b?view=1,2,3e9,0,0,0')).toBeNull();
  });
});

describe('session links', () => {
  it('adds, reads and removes a session without touching the route or the view', () => {
    const base = withView('#/gallery/redis/redis', { position: [1, 2, 3], target: [0, 0, 0] });
    const invite = withSession(base, { id: 'abc123', relay: null });
    expect(parseSession(invite)).toEqual({ id: 'abc123', relay: null });
    expect(parseView(invite)).toEqual({ position: [1, 2, 3], target: [0, 0, 0] });
    expect(parseRoute(invite)).toEqual({
      kind: 'gallery',
      repo: { owner: 'redis', name: 'redis' },
    });
    expect(withSession(invite, null)).toBe(base);
  });

  it('accepts WebSocket relays only and well-formed session ids', () => {
    const relayed = withSession('#/repo/a/b', { id: 'room42x', relay: 'wss://relay.example/ws' });
    expect(parseSession(relayed)).toEqual({ id: 'room42x', relay: 'wss://relay.example/ws' });
    expect(parseSession('#/repo/a/b?session=room42x&relay=https://evil.example')?.relay).toBeNull();
    expect(parseSession('#/repo/a/b?session=no')).toBeNull();
    expect(parseSession('#/repo/a/b')).toBeNull();
  });
});

describe('embed links', () => {
  it('recognises ?embed next to other parameters, and only in the query', () => {
    expect(isEmbed('#/gallery/redis/redis?embed')).toBe(true);
    expect(isEmbed('#/gallery/redis/redis?view=1,2,3,4,5,6&embed')).toBe(true);
    expect(isEmbed('#/repo/vitejs/vite?embed=1')).toBe(true);
    expect(isEmbed('#/repo/embed/embed')).toBe(false);
    expect(isEmbed('#/gallery/redis/redis')).toBe(false);
    // The route itself is unaffected.
    expect(parseRoute('#/gallery/redis/redis?embed')).toEqual({
      kind: 'gallery',
      repo: { owner: 'redis', name: 'redis' },
    });
  });
});
