import { describe, expect, it } from 'vitest';
import type { Route } from './router.ts';
import { formatRoute, parseRoute } from './router.ts';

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

  it('falls back to home for anything else', () => {
    expect(parseRoute('')).toEqual({ kind: 'home' });
    expect(parseRoute('#/')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/only-owner')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/-bad-/x')).toEqual({ kind: 'home' });
    expect(parseRoute('#/compare/a/b/c')).toEqual({ kind: 'home' });
  });

  it('round-trips', () => {
    const routes: Route[] = [
      { kind: 'home' },
      { kind: 'repo', repo: { owner: 'a-b', name: 'c.d_e' } },
      { kind: 'compare', left: { owner: 'x', name: 'y' }, right: { owner: 'z', name: 'w' } },
    ];
    for (const route of routes) {
      expect(parseRoute(formatRoute(route))).toEqual(route);
    }
    expect(formatRoute({ kind: 'home' })).toBe('#/');
  });
});
