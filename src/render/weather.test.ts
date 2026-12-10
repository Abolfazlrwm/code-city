import { describe, expect, it } from 'vitest';
import { cloudVisibility } from './weather.ts';

describe('cloudVisibility', () => {
  it('shows clouds from below and hides them once the camera is well above', () => {
    expect(cloudVisibility(50, 300)).toBe(1);
    expect(cloudVisibility(270, 300)).toBe(1);
    expect(cloudVisibility(450, 300)).toBe(0);
    expect(cloudVisibility(2000, 300)).toBe(0);
  });

  it('fades smoothly through the layer', () => {
    const samples = [280, 320, 360, 400, 440].map((y) => cloudVisibility(y, 300));
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeLessThan(samples[i - 1] ?? 1);
    }
    expect(cloudVisibility(360, 300)).toBeCloseTo(0.5, 5);
  });
});
