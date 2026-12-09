import { Color } from 'three';
import { hashString } from '../util/random.ts';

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
export function districtColor(depth: number, target = new Color()): Color {
  const lightness = 0.1 + Math.min(depth, 8) * 0.028;
  return target.setHSL(0.63, 0.22, lightness);
}
