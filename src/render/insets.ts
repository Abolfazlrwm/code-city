/** How far panels reach into the map from each of its edges, in CSS pixels. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * A free part smaller than this share of the map means the panels cover the
 * city anyway: centring it in a sliver would only hide it behind the toolbar.
 */
export const MIN_FREE_SHARE = 0.25;

/**
 * The insets panels make in `area`: `columns` stand along the left or right
 * edge (whichever their middle is nearer) and count by their width alone, so
 * a side panel between two cards still counts; `bars` lie along the top or
 * bottom edge and count by their height. Hidden panels measure zero and are
 * skipped. An axis whose free part would be too small is left unshifted.
 */
export function panelInsets(area: Rect, columns: readonly Rect[], bars: readonly Rect[]): Insets {
  const width = area.right - area.left;
  const height = area.bottom - area.top;
  let { top, right, bottom, left } = NO_INSETS;
  for (const rect of columns) {
    if (rect.right <= rect.left) continue;
    if (rect.left + rect.right < area.left + area.right) {
      left = Math.max(left, rect.right - area.left);
    } else {
      right = Math.max(right, area.right - rect.left);
    }
  }
  for (const rect of bars) {
    if (rect.bottom <= rect.top) continue;
    if (rect.top + rect.bottom < area.top + area.bottom) {
      top = Math.max(top, rect.bottom - area.top);
    } else {
      bottom = Math.max(bottom, area.bottom - rect.top);
    }
  }
  const clamp = (value: number, size: number): number => Math.min(size, Math.max(0, value));
  [left, right, top, bottom] = [
    clamp(left, width),
    clamp(right, width),
    clamp(top, height),
    clamp(bottom, height),
  ];
  if (width - left - right < width * MIN_FREE_SHARE) left = right = 0;
  if (height - top - bottom < height * MIN_FREE_SHARE) top = bottom = 0;
  return { top, right, bottom, left };
}

/**
 * Where the middle of the free part lies relative to the map's middle:
 * `x` to the right and `y` upwards, in CSS pixels.
 */
export function insetShift(insets: Insets): { readonly x: number; readonly y: number } {
  return { x: (insets.left - insets.right) / 2, y: (insets.bottom - insets.top) / 2 };
}
