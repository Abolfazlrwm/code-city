import { describe, expect, it } from 'vitest';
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

  it('falls back to home for anything else', () => {
    expect(parseRoute('')).toEqual({ kind: 'home' });
    expect(parseRoute('#/')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/only-owner')).toEqual({ kind: 'home' });
    expect(parseRoute('#/repo/-bad-/x')).toEqual({ kind: 'home' });
  });

  it('round-trips', () => {
    const route = { kind: 'repo', repo: { owner: 'a-b', name: 'c.d_e' } } as const;
    expect(parseRoute(formatRoute(route))).toEqual(route);
    expect(formatRoute({ kind: 'home' })).toBe('#/');
  });
});
