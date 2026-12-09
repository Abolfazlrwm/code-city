import type { CameraView } from '../app/router.ts';

/** Ready-made camera positions for photographs of a city. */
export type CameraPreset = 'classic' | 'aerial' | 'skyline' | 'street' | 'top';

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  'classic',
  'aerial',
  'skyline',
  'street',
  'top',
];

export interface CityFrame {
  /** Centre of the city on the ground. */
  readonly center: readonly [number, number, number];
  /** Side of the square the city stands on (world units). */
  readonly size: number;
  /** Height of the tallest building (world units). */
  readonly tallest: number;
  /** Vertical field of view of the camera (degrees) and its aspect ratio. */
  readonly fov: number;
  readonly aspect: number;
}

function normalize(x: number, y: number, z: number): [number, number, number] {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/**
 * Where the camera goes for a preset: a classic 3/4 view, a high aerial
 * view, a low skyline view from the edge, a street-level view across the
 * city, or a plan view straight down.
 */
export function presetView(preset: CameraPreset, frame: CityFrame): CameraView {
  const [cx, cy, cz] = frame.center;
  const radius = Math.max(4, Math.hypot(frame.size / 2, frame.size / 2, frame.tallest));
  const fov = (frame.fov * Math.PI) / 180;
  const halfFov = Math.min(fov / 2, Math.atan(Math.tan(fov / 2) * frame.aspect));
  const fit = (radius / Math.sin(halfFov)) * 0.85;
  const at = (
    direction: [number, number, number],
    distance: number,
    targetY: number,
  ): CameraView => ({
    position: [
      cx + direction[0] * distance,
      cy + direction[1] * distance,
      cz + direction[2] * distance,
    ],
    target: [cx, cy + targetY, cz],
  });
  switch (preset) {
    case 'classic':
      return at(normalize(1, 0.9, 1.25), fit, 0);
    case 'aerial':
      return at(normalize(0.7, 1.9, 0.9), fit * 1.05, 0);
    case 'skyline':
      return at(normalize(1, 0.16, 0.55), fit * 0.9, frame.tallest * 0.3);
    case 'street': {
      // Standing at the edge of the city, eyes a few storeys up, looking across it.
      const edge = frame.size * 0.62;
      const eye = Math.max(2.5, frame.tallest * 0.08);
      return {
        position: [cx + edge * 0.92, cy + eye, cz + edge * 0.38],
        target: [cx - frame.size * 0.1, cy + frame.tallest * 0.22, cz],
      };
    }
    case 'top':
      // A hair off vertical so the orbit controls keep a defined "up".
      return { position: [cx, cy + fit * 1.1, cz + 0.01], target: [cx, cy, cz] };
  }
}
