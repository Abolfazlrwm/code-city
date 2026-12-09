import { describe, expect, it } from 'vitest';
import { composeLight, mixLight, phaseOf, TIME_LIGHT, timeAtPhase } from './sky.ts';

describe('time of day', () => {
  it('lights windows and street lamps at night, not at noon', () => {
    const noon = composeLight(timeAtPhase(phaseOf('day')), 'sunny', 'standard');
    const night = composeLight(timeAtPhase(phaseOf('night')), 'sunny', 'standard');
    expect(noon.night).toBe(0);
    expect(night.night).toBe(1);
    expect(night.windows).toBeGreaterThan(noon.windows * 3);
    expect(night.stars).toBe(1);
    expect(noon.sunIntensity).toBeGreaterThan(night.sunIntensity);
  });

  it('cycles continuously through sunset and back to day', () => {
    expect(timeAtPhase(0)).toEqual(timeAtPhase(1));
    expect(timeAtPhase(phaseOf('sunset')).sunElevation).toBeCloseTo(TIME_LIGHT.sunset.sunElevation);
    const before = timeAtPhase(0.549);
    const after = timeAtPhase(0.551);
    expect(Math.abs(before.night - after.night)).toBeLessThan(0.02);
  });
});

describe('weather and style', () => {
  it('lets a failing build cloud the sky, dim the sun and bring rain', () => {
    const time = timeAtPhase(phaseOf('day'));
    const sunny = composeLight(time, 'sunny', 'standard');
    const storm = composeLight(time, 'storm', 'standard');
    expect(storm.rain).toBe(1);
    expect(storm.lightning).toBe(true);
    expect(storm.sunIntensity).toBeLessThan(sunny.sunIntensity / 3);
    expect(storm.skyTop).not.toBe(sunny.skyTop);
  });

  it('tints the sky per visual style and blends smoothly', () => {
    const time = timeAtPhase(phaseOf('night'));
    const standard = composeLight(time, 'clear', 'standard');
    const neon = composeLight(time, 'clear', 'neon');
    expect(neon.skyHorizon).not.toBe(standard.skyHorizon);
    const half = mixLight(standard, neon, 0.5);
    expect(half.windows).toBeCloseTo((standard.windows + neon.windows) / 2);
    expect(mixLight(standard, neon, 1)).toBe(neon);
  });
});
