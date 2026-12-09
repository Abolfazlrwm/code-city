import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { CityInstance } from './cityInstance.ts';
import {
  baseCity,
  describeCity,
  districtAt,
  TIME_SUFFIX,
  visitableRoute,
} from './sessionControl.ts';

describe('session cities', () => {
  it('treats time travel as the same place for views and notes', () => {
    expect(baseCity(`#/gallery/redis/redis${TIME_SUFFIX}`)).toBe('#/gallery/redis/redis');
    expect(baseCity('#/repo/vitejs/vite')).toBe('#/repo/vitejs/vite');
  });

  it('opens only cities, rebuilt from validated routes', () => {
    expect(visitableRoute('#/gallery/redis/redis')).toEqual({
      kind: 'gallery',
      repo: { owner: 'redis', name: 'redis' },
    });
    expect(visitableRoute(`#/repo/vitejs/vite${TIME_SUFFIX}`)?.kind).toBe('repo');
    expect(visitableRoute('#/compare/a/b/c/d')?.kind).toBe('compare');
    // The start page, the gallery page and nonsense are not places to visit.
    expect(visitableRoute('#/')).toBeNull();
    expect(visitableRoute('#/gallery')).toBeNull();
    expect(visitableRoute('javascript:alert(1)')).toBeNull();
    expect(visitableRoute('#/repo/<script>/x')).toBeNull();
  });

  it('names where another explorer is', () => {
    expect(describeCity('#/gallery/redis/redis')).toBe('redis/redis');
    expect(describeCity('#/compare/a/b/c/d')).toBe('a/b ↔ c/d');
    expect(describeCity(`#/repo/vitejs/vite${TIME_SUFFIX}`)).toContain('time travel');
    expect(describeCity('#/')).toBe('the start page');
  });
});

describe('districtAt', () => {
  const instance = {
    offsetX: 100,
    layout: {
      districts: [
        { path: '', x: 0, z: 0, w: 50, d: 50 },
        { path: 'src', x: 5, z: 5, w: 30, d: 30 },
        { path: 'src/render', x: 10, z: 10, w: 8, d: 8 },
        { path: 'docs', x: 40, z: 5, w: 8, d: 8 },
      ],
    },
  } as unknown as CityInstance;

  it('finds the innermost district under a point, in world units', () => {
    expect(districtAt(instance, new Vector3(112, 0, 12))).toBe('src/render');
    expect(districtAt(instance, new Vector3(106, 0, 30))).toBe('src');
    expect(districtAt(instance, new Vector3(101, 0, 49))).toBe('');
    expect(districtAt(instance, new Vector3(20, 0, 20))).toBeNull();
    expect(districtAt(null, new Vector3(112, 0, 12))).toBeNull();
  });
});
