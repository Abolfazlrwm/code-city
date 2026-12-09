import { describe, expect, it } from 'vitest';
import { createRandom } from '../util/random.ts';
import type { Rect } from './treemap.ts';
import { aspectRatio, squarify } from './treemap.ts';

const EPS = 1e-6;

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS
  );
}

function inside(rect: Rect, container: Rect): boolean {
  return (
    rect.x >= container.x - EPS &&
    rect.y >= container.y - EPS &&
    rect.x + rect.w <= container.x + container.w + EPS &&
    rect.y + rect.h <= container.y + container.h + EPS
  );
}

function randomWeights(count: number, seed: number): number[] {
  const random = createRandom(seed);
  // Heavy-tailed like real file sizes.
  return Array.from({ length: count }, () => 1 + random() ** 4 * 1000);
}

describe('squarify', () => {
  it('reproduces the worked example from Bruls et al. (2000)', () => {
    const rects = squarify([6, 6, 4, 3, 2, 2, 1], { x: 0, y: 0, w: 6, h: 4 });
    expect(rects[0]).toEqual({ x: 0, y: 0, w: 3, h: 2 });
    expect(rects[1]).toEqual({ x: 0, y: 2, w: 3, h: 2 });
    // 4 and 3 share a row across the top of the remaining 3×4 area.
    expect(rects[2]?.y).toBeCloseTo(0);
    expect(rects[3]?.y).toBeCloseTo(0);
    expect(rects[2]?.h).toBeCloseTo(7 / 3);
    // 2, 2 and 1 fill the bottom-right strip side by side.
    expect(rects[4]?.x).toBeCloseTo(3);
    expect(rects[5]?.x).toBeCloseTo(4.2);
    expect(rects[6]?.x).toBeCloseTo(5.4);
    expect(rects[6]?.w).toBeCloseTo(0.6);
  });

  it('gives a single item the whole container', () => {
    expect(squarify([42], { x: 1, y: 2, w: 10, h: 5 })).toEqual([{ x: 1, y: 2, w: 10, h: 5 }]);
  });

  it('returns an empty list for no weights', () => {
    expect(squarify([], { x: 0, y: 0, w: 1, h: 1 })).toEqual([]);
  });

  it('makes areas proportional to weights and returns them in input order', () => {
    const weights = randomWeights(200, 1);
    const container = { x: -50, y: 10, w: 300, h: 120 };
    const rects = squarify(weights, container);
    const total = weights.reduce((sum, w) => sum + w, 0);
    rects.forEach((rect, i) => {
      const expected = ((weights[i] ?? 0) / total) * container.w * container.h;
      expect(rect.w * rect.h).toBeCloseTo(expected, 6);
    });
  });

  it('tiles the container without overlaps or gaps', () => {
    for (const seed of [2, 3, 4]) {
      const weights = randomWeights(120, seed);
      const container = { x: 0, y: 0, w: 97, h: 61 };
      const rects = squarify(weights, container);
      let covered = 0;
      rects.forEach((rect, i) => {
        expect(inside(rect, container)).toBe(true);
        covered += rect.w * rect.h;
        for (let j = i + 1; j < rects.length; j++) {
          const other = rects[j];
          if (other) {
            expect(overlaps(rect, other)).toBe(false);
          }
        }
      });
      expect(covered).toBeCloseTo(container.w * container.h, 6);
    }
  });

  it('keeps aspect ratios close to square for equal weights', () => {
    const rects = squarify(new Array<number>(100).fill(1), { x: 0, y: 0, w: 100, h: 100 });
    const worst = Math.max(...rects.map(aspectRatio));
    expect(worst).toBeLessThan(2);
  });

  it('beats slice-and-dice on aspect ratio for skewed data', () => {
    const weights = randomWeights(60, 9);
    const rects = squarify(weights, { x: 0, y: 0, w: 100, h: 100 });
    const mean = rects.reduce((sum, rect) => sum + aspectRatio(rect), 0) / rects.length;
    // Slicing 60 items in one direction would average an aspect ratio in the hundreds.
    expect(mean).toBeLessThan(4);
  });

  it('gives zero, negative and non-finite weights empty rectangles', () => {
    const rects = squarify([5, 0, -3, Number.NaN, 5], { x: 3, y: 4, w: 10, h: 10 });
    expect(rects[1]).toEqual({ x: 3, y: 4, w: 0, h: 0 });
    expect(rects[2]?.w).toBe(0);
    expect(rects[3]?.w).toBe(0);
    expect((rects[0]?.w ?? 0) * (rects[0]?.h ?? 0)).toBeCloseTo(50);
    expect((rects[4]?.w ?? 0) * (rects[4]?.h ?? 0)).toBeCloseTo(50);
  });

  it('handles a degenerate container', () => {
    const rects = squarify([1, 2], { x: 0, y: 0, w: 0, h: 10 });
    expect(rects.every((rect) => rect.w === 0 && rect.h === 0)).toBe(true);
  });

  it('is deterministic, including ties', () => {
    const weights = [3, 1, 3, 2, 2, 1];
    const container = { x: 0, y: 0, w: 7, h: 5 };
    expect(squarify(weights, container)).toEqual(squarify(weights, container));
  });

  it('lays out 10,000 items quickly', () => {
    const weights = randomWeights(10_000, 5);
    const start = performance.now();
    const rects = squarify(weights, { x: 0, y: 0, w: 1000, h: 1000 });
    const elapsed = performance.now() - start;
    expect(rects).toHaveLength(10_000);
    expect(elapsed).toBeLessThan(200);
  });
});
