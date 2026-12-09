import { Color } from 'three';
import type { DistrictKind } from '../model/districtKinds.ts';
import { hashString } from '../util/random.ts';
import type { Palette } from './look.ts';

const hsl = { h: 0, s: 0, l: 0 };

/**
 * Color used to paint a building: the language color with its lightness
 * clamped so very dark Linguist colors (JSON #292929, Markdown #083fa1…)
 * remain readable at night, plus a tiny per-file variation for texture.
 */
export function buildingColor(languageColor: string, seedKey: string, target = new Color()): Color {
  target.set(languageColor);
  target.getHSL(hsl);
  const jitter = ((hashString(seedKey) % 1000) / 1000 - 0.5) * 0.06;
  const lightness = Math.min(0.72, Math.max(0.34, hsl.l)) + jitter;
  const saturation = Math.min(0.85, hsl.s);
  return target.setHSL(hsl.h, saturation, lightness);
}

/** Platform color by nesting depth: deeper districts are slightly lighter. */
export function districtColor(
  depth: number,
  target = new Color(),
  kind: DistrictKind = 'block',
  palette: Palette = 'standard',
): Color {
  const step = Math.min(depth, 8);
  const [h, s, l, rise] = PAVING[palette][kind];
  return target.setHSL(h, s, l + step * rise);
}

/** Hue, saturation, base lightness and lightness added per nesting level. */
const PAVING: Readonly<
  Record<Palette, Readonly<Record<DistrictKind, readonly [number, number, number, number]>>>
> = {
  standard: {
    block: [0.6, 0.2, 0.1, 0.028],
    park: [0.32, 0.36, 0.16, 0.02],
    plaza: [0.08, 0.12, 0.24, 0.02],
  },
  realistic: {
    block: [0.6, 0.04, 0.14, 0.03],
    park: [0.29, 0.38, 0.2, 0.02],
    plaza: [0.09, 0.1, 0.38, 0.02],
  },
  minimal: {
    block: [0.6, 0.04, 0.68, 0.025],
    park: [0.3, 0.16, 0.66, 0.02],
    plaza: [0.08, 0.06, 0.76, 0.02],
  },
  neon: {
    block: [0.73, 0.38, 0.045, 0.012],
    park: [0.48, 0.55, 0.06, 0.01],
    plaza: [0.86, 0.4, 0.07, 0.01],
  },
  wireframe: {
    block: [0.57, 0.6, 0.03, 0.01],
    park: [0.5, 0.6, 0.04, 0.01],
    plaza: [0.6, 0.5, 0.05, 0.01],
  },
};
