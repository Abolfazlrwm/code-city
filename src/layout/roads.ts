import type { CityLayout } from './cityLayout.ts';

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RoutingInput {
  readonly layout: CityLayout;
  /** Current height of a building (roads start and end just above roofs). */
  readonly heightOf: (buildingId: number) => number;
  /** Holten's bundling strength β: 1 follows the hierarchy exactly, 0 is a straight line. */
  readonly bundling?: number;
}

/** District indices from `district` up to the root (inclusive). */
export function districtChain(layout: CityLayout, district: number): number[] {
  const chain: number[] = [];
  let current = district;
  while (current >= 0) {
    chain.push(current);
    current = layout.districts[current]?.parent ?? -1;
  }
  return chain;
}

/**
 * Tallest roof (absolute y) within each district subtree; used to lift road
 * control points over the skyline they cross.
 */
export function districtSkylines(
  layout: CityLayout,
  heightOf: (buildingId: number) => number,
): Float32Array {
  const skyline = new Float32Array(layout.districts.length);
  layout.districts.forEach((district, index) => {
    skyline[index] = district.topY;
  });
  for (const lot of layout.lots) {
    const roof = lot.baseY + heightOf(lot.fileIndex);
    let current = lot.district;
    while (current >= 0 && (skyline[current] ?? 0) < roof) {
      skyline[current] = roof;
      current = layout.districts[current]?.parent ?? -1;
    }
  }
  return skyline;
}

/**
 * Control polygon of the road from building `from` to building `to`:
 * roof → its district chain up to the lowest common ancestor → down the other
 * chain → roof, straightened towards the direct line by (1 − β).
 */
export function roadControlPoints(
  input: RoutingInput,
  skylines: Float32Array,
  from: number,
  to: number,
): Point3[] {
  const { layout, heightOf } = input;
  const beta = input.bundling ?? 0.85;
  const a = layout.lots[layout.lotByFile[from] ?? -1];
  const b = layout.lots[layout.lotByFile[to] ?? -1];
  if (!a || !b) {
    return [];
  }
  const start = { x: a.cx, y: a.baseY + heightOf(from) + 0.4, z: a.cz };
  const end = { x: b.cx, y: b.baseY + heightOf(to) + 0.4, z: b.cz };

  const up = districtChain(layout, a.district);
  const down = districtChain(layout, b.district);
  const downSet = new Set(down);
  const lcaIndex = up.findIndex((district) => downSet.has(district));
  const lca = up[lcaIndex] ?? 0;
  const path = [...up.slice(0, lcaIndex + 1), ...down.slice(0, down.indexOf(lca)).reverse()];

  const lift = Math.max(4, layout.size * 0.02);
  const cap = layout.size * 0.35;
  const hubs: Point3[] = path.map((index) => {
    const district = layout.districts[index];
    if (!district) {
      return start;
    }
    const skyline = Math.min(skylines[index] ?? district.topY, district.topY + cap);
    return {
      x: district.x + district.w / 2,
      y: Math.max(skyline, district.topY) * 0.75 + lift,
      z: district.z + district.d / 2,
    };
  });
  if (path.length === 1) {
    // Same district: a single hop over the neighbors.
    const distance = Math.hypot(end.x - start.x, end.z - start.z);
    hubs[0] = {
      x: (start.x + end.x) / 2,
      y: Math.max(start.y, end.y) + distance * 0.35 + 2,
      z: (start.z + end.z) / 2,
    };
  }

  const points = [start, ...hubs, end];
  const n = points.length - 1;
  return points.map((point, i) => {
    const t = i / n;
    return {
      x: beta * point.x + (1 - beta) * (start.x + t * (end.x - start.x)),
      y: beta * point.y + (1 - beta) * (start.y + t * (end.y - start.y)),
      z: beta * point.z + (1 - beta) * (start.z + t * (end.z - start.z)),
    };
  });
}

function pointAt(points: readonly Point3[], index: number): Point3 {
  const point = points[index];
  if (point === undefined) {
    throw new RangeError(`No control point at ${index}`);
  }
  return point;
}

/**
 * Sample a clamped uniform cubic B-spline through the control polygon (the
 * curve starts and ends exactly at the first and last points).
 */
export function sampleBSpline(points: readonly Point3[], segments: number): Point3[] {
  if (points.length < 2) {
    return [...points];
  }
  const first = pointAt(points, 0);
  const last = pointAt(points, points.length - 1);
  const padded = [first, first, ...points, last, last];
  const spans = padded.length - 3;
  const result: Point3[] = [];
  for (let s = 0; s <= segments; s++) {
    const u = (s / segments) * spans;
    const span = Math.min(spans - 1, Math.floor(u));
    const t = u - span;
    const p0 = pointAt(padded, span);
    const p1 = pointAt(padded, span + 1);
    const p2 = pointAt(padded, span + 2);
    const p3 = pointAt(padded, span + 3);
    const t2 = t * t;
    const t3 = t2 * t;
    const b0 = (1 - 3 * t + 3 * t2 - t3) / 6;
    const b1 = (4 - 6 * t2 + 3 * t3) / 6;
    const b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6;
    const b3 = t3 / 6;
    result.push({
      x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
      y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
      z: b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z,
    });
  }
  // The triple knot makes the end exact up to rounding; snap it.
  result[0] = first;
  result[result.length - 1] = last;
  return result;
}

/** Keep at most `max` edges, preferring roads into the most-imported buildings. */
export function selectRoadEdges(
  edges: readonly (readonly [number, number])[],
  max: number,
): (readonly [number, number])[] {
  if (edges.length <= max) {
    return [...edges];
  }
  const inDegree = new Map<number, number>();
  for (const [, to] of edges) {
    inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
  }
  return [...edges]
    .map((edge, index) => ({ edge, index, weight: inDegree.get(edge[1]) ?? 0 }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .slice(0, max)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.edge);
}

/** Bound overdraw by the approximate on-screen size of the city. The geometry
 * is built once; the renderer changes only its draw range as the camera moves. */
export function visibleRoadCount(
  edges: number,
  extent: number,
  distance: number,
  pixels: number,
): number {
  const footprint = (extent * pixels) / Math.max(1, distance);
  return Math.min(edges, Math.max(160, Math.round(1.6 * footprint)));
}
