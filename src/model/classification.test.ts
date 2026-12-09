import { describe, expect, it } from 'vitest';
import { classifyCity, classRange } from './classification.ts';

describe('classifyCity', () => {
  it('sorts repositories into settlements by their file count', () => {
    expect(classifyCity(0)).toBe('hamlet');
    expect(classifyCity(49)).toBe('hamlet');
    expect(classifyCity(50)).toBe('village');
    expect(classifyCity(236)).toBe('village');
    expect(classifyCity(999)).toBe('town');
    expect(classifyCity(3033)).toBe('city');
    expect(classifyCity(7304)).toBe('metropolis');
    expect(classifyCity(20_000)).toBe('megalopolis');
  });

  it('explains each class by its range', () => {
    expect(classRange('hamlet')).toEqual([0, 50]);
    expect(classRange('city')).toEqual([1000, 5000]);
    expect(classRange('megalopolis')).toEqual([20_000, null]);
  });
});
