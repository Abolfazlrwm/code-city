export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PickHit {
  readonly index: number;
  /** Ray parameter of the hit (the distance when the direction is normalized). */
  readonly distance: number;
}

/** Ray vs. axis-aligned box (slab test). Returns the entry distance or null. */
export function rayBoxDistance(
  origin: Vec3,
  dir: Vec3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number | null {
  let tMin = Number.NEGATIVE_INFINITY;
  let tMax = Number.POSITIVE_INFINITY;
  const axes: [number, number, number, number][] = [
    [origin.x, dir.x, minX, maxX],
    [origin.y, dir.y, minY, maxY],
    [origin.z, dir.z, minZ, maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) {
        return null;
      }
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return null;
    }
  }
  if (tMax < 0) {
    return null;
  }
  return Math.max(0, tMin);
}

/**
 * Spatial index of axis-aligned boxes for fast ray picking. Boxes are bucketed
 * into a uniform grid on the ground plane (XZ); a ray walks the cells it
 * crosses (2D DDA) from near to far and stops as soon as no closer hit is
 * possible. Heights can change cheaply because they do not affect the grid.
 */
export class BoxPicker {
  /** minX, minY, minZ, maxX, maxY, maxZ per box. */
  private readonly boxes: Float32Array;
  private readonly count: number;
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly originX: number;
  private readonly originZ: number;
  private readonly cellStart: Int32Array;
  private readonly cellItems: Int32Array;
  private readonly visited: Uint32Array;
  private stamp = 0;

  constructor(boxes: Float32Array, targetPerCell = 4) {
    this.boxes = boxes;
    this.count = Math.floor(boxes.length / 6);
    let minX = Number.POSITIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < this.count; i++) {
      minX = Math.min(minX, boxes[i * 6] ?? 0);
      minZ = Math.min(minZ, boxes[i * 6 + 2] ?? 0);
      maxX = Math.max(maxX, boxes[i * 6 + 3] ?? 0);
      maxZ = Math.max(maxZ, boxes[i * 6 + 5] ?? 0);
    }
    if (this.count === 0) {
      minX = minZ = 0;
      maxX = maxZ = 1;
    }
    const width = Math.max(maxX - minX, 1e-3);
    const depth = Math.max(maxZ - minZ, 1e-3);
    const cells = Math.max(1, this.count / targetPerCell);
    this.cellSize = Math.max(Math.sqrt((width * depth) / cells), 1e-3);
    this.cols = Math.max(1, Math.ceil(width / this.cellSize));
    this.rows = Math.max(1, Math.ceil(depth / this.cellSize));
    this.originX = minX;
    this.originZ = minZ;

    // Compressed sparse rows: cellStart[c]..cellStart[c+1] index into cellItems.
    const counts = new Int32Array(this.cols * this.rows + 1);
    this.forEachCell((cell) => {
      counts[cell + 1] = (counts[cell + 1] ?? 0) + 1;
    });
    for (let c = 1; c < counts.length; c++) {
      counts[c] = (counts[c] ?? 0) + (counts[c - 1] ?? 0);
    }
    this.cellStart = counts;
    this.cellItems = new Int32Array(counts[counts.length - 1] ?? 0);
    const fill = counts.slice(0, -1);
    this.forEachCell((cell, index) => {
      const slot = fill[cell] ?? 0;
      this.cellItems[slot] = index;
      fill[cell] = slot + 1;
    });
    this.visited = new Uint32Array(this.count);
  }

  /** Change a box's vertical extent (e.g. while buildings grow in time travel). */
  setHeight(index: number, minY: number, maxY: number): void {
    this.boxes[index * 6 + 1] = minY;
    this.boxes[index * 6 + 4] = maxY;
  }

  /** Nearest box hit by the ray, or null. */
  raycast(origin: Vec3, dir: Vec3, maxDistance = Number.POSITIVE_INFINITY): PickHit | null {
    if (this.count === 0) {
      return null;
    }
    this.stamp = (this.stamp + 1) >>> 0 || 1;
    const minX = this.originX;
    const minZ = this.originZ;
    const maxX = minX + this.cols * this.cellSize;
    const maxZ = minZ + this.rows * this.cellSize;

    // Clip the ray's ground projection against the grid rectangle.
    let tEnter = 0;
    let tExit = maxDistance;
    for (const [o, d, lo, hi] of [
      [origin.x, dir.x, minX, maxX],
      [origin.z, dir.z, minZ, maxZ],
    ] as const) {
      if (Math.abs(d) < 1e-12) {
        if (o < lo || o > hi) {
          return null;
        }
        continue;
      }
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) {
        [t1, t2] = [t2, t1];
      }
      tEnter = Math.max(tEnter, t1);
      tExit = Math.min(tExit, t2);
    }
    if (tEnter > tExit) {
      return null;
    }

    const startX = origin.x + dir.x * tEnter;
    const startZ = origin.z + dir.z * tEnter;
    let col = Math.min(this.cols - 1, Math.max(0, Math.floor((startX - minX) / this.cellSize)));
    let row = Math.min(this.rows - 1, Math.max(0, Math.floor((startZ - minZ) / this.cellSize)));
    const stepX = dir.x > 0 ? 1 : -1;
    const stepZ = dir.z > 0 ? 1 : -1;
    const deltaX = Math.abs(dir.x) < 1e-12 ? Infinity : this.cellSize / Math.abs(dir.x);
    const deltaZ = Math.abs(dir.z) < 1e-12 ? Infinity : this.cellSize / Math.abs(dir.z);
    const nextBoundaryX = minX + (dir.x > 0 ? col + 1 : col) * this.cellSize;
    const nextBoundaryZ = minZ + (dir.z > 0 ? row + 1 : row) * this.cellSize;
    let tMaxX = Math.abs(dir.x) < 1e-12 ? Infinity : (nextBoundaryX - origin.x) / dir.x;
    let tMaxZ = Math.abs(dir.z) < 1e-12 ? Infinity : (nextBoundaryZ - origin.z) / dir.z;

    let best: PickHit | null = null;
    let cellEntry = tEnter;
    while (col >= 0 && col < this.cols && row >= 0 && row < this.rows) {
      if (best && cellEntry > best.distance) {
        break;
      }
      const cell = row * this.cols + col;
      const end = this.cellStart[cell + 1] ?? 0;
      for (let slot = this.cellStart[cell] ?? 0; slot < end; slot++) {
        const index = this.cellItems[slot] ?? 0;
        if (this.visited[index] === this.stamp) {
          continue;
        }
        this.visited[index] = this.stamp;
        const o = index * 6;
        const distance = rayBoxDistance(
          origin,
          dir,
          this.boxes[o] ?? 0,
          this.boxes[o + 1] ?? 0,
          this.boxes[o + 2] ?? 0,
          this.boxes[o + 3] ?? 0,
          this.boxes[o + 4] ?? 0,
          this.boxes[o + 5] ?? 0,
        );
        if (distance !== null && distance <= maxDistance && (!best || distance < best.distance)) {
          best = { index, distance };
        }
      }
      if (tMaxX < tMaxZ) {
        cellEntry = tMaxX;
        tMaxX += deltaX;
        col += stepX;
      } else {
        cellEntry = tMaxZ;
        tMaxZ += deltaZ;
        row += stepZ;
      }
      if (cellEntry > tExit) {
        break;
      }
    }
    return best;
  }

  private forEachCell(visit: (cell: number, index: number) => void): void {
    for (let i = 0; i < this.count; i++) {
      const c0 = this.columnOf(this.boxes[i * 6] ?? 0);
      const c1 = this.columnOf(this.boxes[i * 6 + 3] ?? 0);
      const r0 = this.rowOf(this.boxes[i * 6 + 2] ?? 0);
      const r1 = this.rowOf(this.boxes[i * 6 + 5] ?? 0);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          visit(r * this.cols + c, i);
        }
      }
    }
  }

  private columnOf(x: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.originX) / this.cellSize)));
  }

  private rowOf(z: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor((z - this.originZ) / this.cellSize)));
  }
}
