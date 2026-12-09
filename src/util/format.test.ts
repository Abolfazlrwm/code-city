import { describe, expect, it } from 'vitest';
import { clamp, formatBytes, formatCount } from './format.ts';

describe('formatBytes', () => {
  it('formats zero and invalid sizes as 0 B', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });

  it('uses 1024-based units with one decimal for small values', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1024)).toBe('1 MB');
    expect(formatBytes(250 * 1024)).toBe('250 KB');
  });

  it('localizes digits', () => {
    expect(formatBytes(1536, 'fa')).toBe('۱٫۵ KB');
  });
});

describe('formatCount', () => {
  it('keeps small numbers exact', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(9999)).toBe('9,999');
  });

  it('uses compact notation for large numbers', () => {
    expect(formatCount(12_345)).toBe('12.3K');
    expect(formatCount(2_500_000)).toBe('2.5M');
  });
});

describe('clamp', () => {
  it('limits values to the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});
