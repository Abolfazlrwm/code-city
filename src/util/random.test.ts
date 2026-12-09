import { describe, expect, it } from 'vitest';
import { createRandom, hashString } from './random.ts';

describe('hashString', () => {
  it('is deterministic and spreads similar inputs', () => {
    expect(hashString('src/index.ts')).toBe(hashString('src/index.ts'));
    expect(hashString('src/a.ts')).not.toBe(hashString('src/b.ts'));
  });

  it('returns unsigned 32-bit integers', () => {
    for (const value of ['', 'a', 'a much longer path/with/segments.tsx']) {
      const hash = hashString(value);
      expect(Number.isInteger(hash)).toBe(true);
      expect(hash).toBeGreaterThanOrEqual(0);
      expect(hash).toBeLessThan(2 ** 32);
    }
  });
});

describe('createRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('stays within [0, 1) and is roughly uniform', () => {
    const rand = createRandom(7);
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 10_000).toBeGreaterThan(0.45);
    expect(sum / 10_000).toBeLessThan(0.55);
  });
});
