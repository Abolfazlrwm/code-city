import { describe, expect, it } from 'vitest';
import type { CityFrame } from './cameraPresets.ts';
import { CAMERA_PRESETS, presetView } from './cameraPresets.ts';

const frame: CityFrame = { center: [0, 0, 0], size: 100, tallest: 40, fov: 45, aspect: 16 / 9 };

function elevation(view: ReturnType<typeof presetView>): number {
  const [x, y, z] = view.position;
  const [tx, ty, tz] = view.target;
  return Math.atan2(y - ty, Math.hypot(x - tx, z - tz));
}

describe('presetView', () => {
  it('gives every preset a camera above the ground looking at the city', () => {
    for (const preset of CAMERA_PRESETS) {
      const view = presetView(preset, frame);
      expect(view.position[1], preset).toBeGreaterThan(0.5);
      expect(view.position.every(Number.isFinite)).toBe(true);
      expect(view.target.every(Number.isFinite)).toBe(true);
    }
  });

  it('orders presets from looking down to looking across', () => {
    const angle = (preset: (typeof CAMERA_PRESETS)[number]) => elevation(presetView(preset, frame));
    expect(angle('top')).toBeGreaterThan(angle('aerial'));
    expect(angle('aerial')).toBeGreaterThan(angle('classic'));
    expect(angle('classic')).toBeGreaterThan(angle('skyline'));
    expect(angle('skyline')).toBeGreaterThan(angle('street'));
  });

  it('keeps the street view at the edge of the city, close to the ground', () => {
    const street = presetView('street', frame);
    expect(Math.hypot(street.position[0], street.position[2])).toBeGreaterThan(frame.size / 2);
    expect(street.position[1]).toBeLessThan(frame.tallest / 4);
  });

  it('follows the city wherever it stands', () => {
    const moved = presetView('classic', { ...frame, center: [50, 0, -20] });
    const base = presetView('classic', frame);
    expect(moved.position[0] - base.position[0]).toBeCloseTo(50);
    expect(moved.target).toEqual([50, 0, -20]);
  });
});
