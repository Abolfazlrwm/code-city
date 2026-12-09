/** Axis-aligned rectangle; `y` grows "down" (it maps to world Z in the city). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Squarified treemap (Bruls, Huizing & van Wijk, 2000).
 *
 * Returns one rectangle per weight, in input order, tiling `container` with
 * areas proportional to the weights while keeping aspect ratios close to 1.
 * Items are placed largest-first; ties keep input order so the result is
 * deterministic. Non-positive weights get empty rectangles at the container's
 * corner. Runs in O(n log n) (the sort) and is iterative, so large inputs are fine.
 */
export function squarify(weights: readonly number[], container: Rect): Rect[] {
  const result: Rect[] = weights.map(() => ({ x: container.x, y: container.y, w: 0, h: 0 }));
  const order: number[] = [];
  let total = 0;
  weights.forEach((weight, index) => {
    if (weight > 0 && Number.isFinite(weight)) {
      order.push(index);
      total += weight;
    }
  });
  const containerArea = container.w * container.h;
  if (order.length === 0 || total <= 0 || containerArea <= 0) {
    return result;
  }
  order.sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0) || a - b);

  const scale = containerArea / total;
  const area = (index: number): number => (weights[index] ?? 0) * scale;

  let free: Rect = { ...container };
  let row: number[] = [];
  let rowArea = 0;
  let rowMax = 0;
  let rowMin = Number.POSITIVE_INFINITY;

  for (let cursor = 0; cursor < order.length;) {
    const index = order[cursor] ?? 0;
    const itemArea = area(index);
    const side = Math.min(free.w, free.h);
    if (row.length === 0) {
      row.push(index);
      rowArea = itemArea;
      rowMax = itemArea;
      rowMin = itemArea;
      cursor++;
      continue;
    }
    const current = worstAspect(rowArea, rowMin, rowMax, side);
    const candidate = worstAspect(
      rowArea + itemArea,
      Math.min(rowMin, itemArea),
      Math.max(rowMax, itemArea),
      side,
    );
    if (candidate <= current) {
      row.push(index);
      rowArea += itemArea;
      rowMax = Math.max(rowMax, itemArea);
      rowMin = Math.min(rowMin, itemArea);
      cursor++;
    } else {
      free = placeRow(row, rowArea, free, area, result, false);
      row = [];
    }
  }
  placeRow(row, rowArea, free, area, result, true);
  return result;
}

/** Worst aspect ratio of a row with total area `sum` laid along a side of length `side`. */
function worstAspect(sum: number, min: number, max: number, side: number): number {
  const side2 = side * side;
  const sum2 = sum * sum;
  return Math.max((side2 * max) / sum2, sum2 / (side2 * min));
}

/**
 * Lay `row` along the shorter side of `free` and return the remaining space.
 * The last item of each row (and the last row) snaps to the exact boundary so
 * floating-point error never leaves gaps.
 */
function placeRow(
  row: readonly number[],
  rowArea: number,
  free: Rect,
  area: (index: number) => number,
  out: Rect[],
  isLastRow: boolean,
): Rect {
  if (free.w >= free.h) {
    // Column on the left edge, items stacked along y.
    const width = isLastRow ? free.w : Math.min(free.w, rowArea / free.h);
    let y = free.y;
    row.forEach((index, i) => {
      const height = i === row.length - 1 ? free.y + free.h - y : area(index) / width;
      out[index] = { x: free.x, y, w: width, h: height };
      y += height;
    });
    return { x: free.x + width, y: free.y, w: free.w - width, h: free.h };
  }
  // Row along the top edge, items side by side along x.
  const height = isLastRow ? free.h : Math.min(free.h, rowArea / free.w);
  let x = free.x;
  row.forEach((index, i) => {
    const width = i === row.length - 1 ? free.x + free.w - x : area(index) / height;
    out[index] = { x, y: free.y, w: width, h: height };
    x += width;
  });
  return { x: free.x, y: free.y + height, w: free.w, h: free.h - height };
}

/** Largest width/height (or height/width) ratio of a rectangle. */
export function aspectRatio(rect: Rect): number {
  if (rect.w <= 0 || rect.h <= 0) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(rect.w / rect.h, rect.h / rect.w);
}
