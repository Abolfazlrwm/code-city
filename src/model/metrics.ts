import type { LanguageInfo } from './languages.ts';
import { estimateLines } from './languages.ts';

/** How line counts map to building height. */
export type HeightScale = 'sqrt' | 'linear' | 'log';

export const HEIGHT_SCALES: readonly HeightScale[] = ['sqrt', 'linear', 'log'];

const BASE_HEIGHT = 0.8;
/** Binary files are drawn as low warehouses rather than towers. */
const WAREHOUSE_MAX_HEIGHT = 5;

/**
 * Building height for a line count. The scale is absolute (not relative to
 * the repository) so two cities can be compared side by side.
 * - `sqrt` (default) keeps a 10k-line file ~10× taller than a 100-line one.
 * - `linear` is literally proportional to lines.
 * - `log` flattens outliers further.
 */
export function buildingHeight(
  lines: number,
  scale: HeightScale,
  category?: LanguageInfo['category'],
): number {
  const value = Math.max(0, lines);
  let height: number;
  switch (scale) {
    case 'linear':
      height = BASE_HEIGHT + value * 0.05;
      break;
    case 'log':
      height = BASE_HEIGHT + 12 * Math.log10(1 + value);
      break;
    case 'sqrt':
      height = BASE_HEIGHT + 1.1 * Math.sqrt(value);
      break;
  }
  return category === 'binary' ? Math.min(height, WAREHOUSE_MAX_HEIGHT) : height;
}

/**
 * Footprint area derived from the blob size only (never from exact line
 * counts) so the layout does not shift when exact counts arrive later.
 */
export function footprintArea(bytes: number, language: LanguageInfo): number {
  const lines = estimateLines(bytes, language);
  return 2 + 2.2 * Math.sqrt(Math.max(1, Math.min(lines, 40_000)));
}
