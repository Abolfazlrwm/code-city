import type { CityLayout } from '../layout/cityLayout.ts';

/** A label's rectangle on screen (CSS pixels, top-left origin). */
export interface ScreenBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Districts worth naming on the map, in priority order: the broadest folders
 * below the root first, then the largest. A folder covering most of the city
 * ("src" in many repositories) says nothing a visitor can't see, so its
 * children are named instead. Tiny districts are skipped.
 */
export function landmarkDistricts(
  layout: CityLayout,
  max = 10,
  minShare = 0.02,
  maxShare = 0.45,
): number[] {
  const cityArea = Math.max(1e-6, layout.size * layout.size);
  const candidates = layout.districts
    .map((district, index) => ({ district, index, share: (district.w * district.d) / cityArea }))
    .filter(
      ({ district, share }) =>
        district.depth > 0 && district.name !== '' && share >= minShare && share <= maxShare,
    );
  candidates.sort((a, b) => a.district.depth - b.district.depth || b.share - a.share);
  return candidates.slice(0, Math.max(0, max)).map(({ index }) => index);
}

/**
 * Greedy decluttering: walk the labels in priority order and keep each one
 * unless it overlaps a label already kept (with `gap` pixels of air).
 * `null` boxes (off screen, too small, hidden) are never kept.
 */
export function placeLabels(boxes: readonly (ScreenBox | null)[], gap = 6): boolean[] {
  const kept: ScreenBox[] = [];
  return boxes.map((box) => {
    if (!box) return false;
    const clash = kept.some(
      (other) =>
        box.x < other.x + other.w + gap &&
        other.x < box.x + box.w + gap &&
        box.y < other.y + other.h + gap &&
        other.y < box.y + box.h + gap,
    );
    if (clash) return false;
    kept.push(box);
    return true;
  });
}
