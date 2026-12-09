import { describe, expect, it } from 'vitest';
import { createRandom } from '../util/random.ts';
import type { Vec3 } from './picking.ts';
import { BoxPicker, rayBoxDistance } from './picking.ts';

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function randomCity(count: number, seed: number): Float32Array {
  const random = createRandom(seed);
  const boxes = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * 400;
    const z = (random() - 0.5) * 400;
    const w = 1 + random() * 8;
    const d = 1 + random() * 8;
    const base = random() * 2;
    boxes.set([x, base, z, x + w, base + 1 + random() ** 3 * 80, z + d], i * 6);
  }
  return boxes;
}

function bruteForce(boxes: Float32Array, origin: Vec3, dir: Vec3) {
  let best: { index: number; distance: number } | null = null;
  for (let i = 0; i < boxes.length / 6; i++) {
    const b = boxes.subarray(i * 6, i * 6 + 6);
    const distance = rayBoxDistance(
      origin,
      dir,
      b[0] ?? 0,
      b[1] ?? 0,
      b[2] ?? 0,
      b[3] ?? 0,
      b[4] ?? 0,
      b[5] ?? 0,
    );
    if (distance !== null && (!best || distance < best.distance)) {
      best = { index: i, distance };
    }
  }
  return best;
}

describe('rayBoxDistance', () => {
  it('hits, misses and handles rays starting inside', () => {
    const down = { x: 0, y: -1, z: 0 };
    expect(rayBoxDistance({ x: 0.5, y: 10, z: 0.5 }, down, 0, 0, 0, 1, 2, 1)).toBeCloseTo(8);
    expect(rayBoxDistance({ x: 5, y: 10, z: 5 }, down, 0, 0, 0, 1, 2, 1)).toBeNull();
    expect(rayBoxDistance({ x: 0.5, y: 1, z: 0.5 }, down, 0, 0, 0, 1, 2, 1)).toBe(0);
    expect(rayBoxDistance({ x: 0.5, y: -1, z: 0.5 }, down, 0, 0, 0, 1, 2, 1)).toBeNull();
  });
});

describe('BoxPicker', () => {
  const boxes = randomCity(3000, 11);
  const picker = new BoxPicker(boxes.slice());
  const random = createRandom(99);

  it('agrees with brute force for camera-like rays', () => {
    for (let i = 0; i < 300; i++) {
      const origin = {
        x: (random() - 0.5) * 900,
        y: 50 + random() * 400,
        z: (random() - 0.5) * 900,
      };
      const target = { x: (random() - 0.5) * 400, y: 0, z: (random() - 0.5) * 400 };
      const dir = normalize({
        x: target.x - origin.x,
        y: target.y - origin.y,
        z: target.z - origin.z,
      });
      const expected = bruteForce(boxes, origin, dir);
      const actual = picker.raycast(origin, dir);
      if (expected === null) {
        expect(actual).toBeNull();
      } else {
        expect(actual?.distance).toBeCloseTo(expected.distance, 3);
      }
    }
  });

  it('handles straight-down and horizontal rays', () => {
    const down = picker.raycast({ x: 0, y: 500, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(down?.distance ?? null).toBe(
      bruteForce(boxes, { x: 0, y: 500, z: 0 }, { x: 0, y: -1, z: 0 })?.distance ?? null,
    );
    const flatOrigin = { x: -600, y: 1.5, z: 3 };
    const flat = picker.raycast(flatOrigin, { x: 1, y: 0, z: 0 });
    expect(flat?.distance).toBeCloseTo(
      bruteForce(boxes, flatOrigin, { x: 1, y: 0, z: 0 })?.distance ?? Number.NaN,
      3,
    );
  });

  it('returns null for rays that leave the city', () => {
    expect(picker.raycast({ x: 0, y: 500, z: 0 }, { x: 0, y: 1, z: 0 })).toBeNull();
    expect(picker.raycast({ x: 5000, y: 10, z: 5000 }, normalize({ x: 1, y: -0.1, z: 1 }))).toBe(
      null,
    );
  });

  it('respects height changes', () => {
    const single = new BoxPicker(new Float32Array([0, 0, 0, 1, 10, 1]));
    const ray = { x: 0.5, y: 20, z: 0.5 };
    const down = { x: 0, y: -1, z: 0 };
    expect(single.raycast(ray, down)?.distance).toBeCloseTo(10);
    single.setHeight(0, 0, 2);
    expect(single.raycast(ray, down)?.distance).toBeCloseTo(18);
  });

  it('is fast enough for every mouse move', () => {
    const big = new BoxPicker(randomCity(30_000, 5));
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      const origin = { x: (random() - 0.5) * 900, y: 300, z: (random() - 0.5) * 900 };
      big.raycast(origin, normalize({ x: -origin.x, y: -300, z: -origin.z }));
    }
    expect((performance.now() - start) / 1000).toBeLessThan(2);
  });

  it('copes with an empty city', () => {
    const empty = new BoxPicker(new Float32Array(0));
    expect(empty.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 })).toBeNull();
  });
});
