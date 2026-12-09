import type { ArchitectureReport } from '../analysis/architecture/architecture.ts';
import type { ActivityData } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';

/**
 * Ways to colour a city (and its 2D plan) by what is known about each file.
 * The same colours are used in the explorer's map and, on request, in 3D.
 */
export type LensId = 'language' | 'size' | 'complexity' | 'activity' | 'layer' | 'coupling';

export const LENS_IDS: readonly LensId[] = [
  'language',
  'size',
  'complexity',
  'activity',
  'layer',
  'coupling',
];

export interface LensCategory {
  readonly label: string;
  readonly color: string;
  readonly count: number;
}

export interface LensLegend {
  /** Named colours (languages, layers) or a continuous ramp. */
  readonly kind: 'categories' | 'ramp';
  readonly categories: readonly LensCategory[];
  /** Ramp ends (values of the first and last colour stop). */
  readonly min: number;
  readonly max: number;
  readonly stops: readonly string[];
  /** Today's single-file buildings that have a value, out of `total`. */
  readonly covered: number;
  readonly total: number;
}

export interface Lens {
  readonly id: LensId;
  /** RGB triples (0–1) per building id. */
  readonly colors: Float32Array;
  /** The value behind each colour; NaN where nothing is known. */
  readonly values: Float64Array;
  readonly legend: LensLegend;
}

export interface LensInput {
  readonly model: CityModel;
  readonly report: ArchitectureReport | null;
  readonly branches: ReadonlyMap<string, number> | null;
  readonly activity: ActivityData | null;
}

/** Colour for buildings without data: present, but quiet. */
export const NO_DATA = '#3a434b';

/** Cool to hot, for "more of something". */
export const HEAT_STOPS = ['#1f3a5f', '#21808a', '#6cc58f', '#f0c24b', '#f07a3d', '#e2405a'];

/** Foundations to top floors, for layers. */
export const LAYER_STOPS = ['#2563a8', '#2fa3a0', '#8bcf6a', '#f2c14e', '#f08a4b', '#d9487a'];

export function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (!Number.isFinite(value)) return [0.5, 0.5, 0.5];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function rgbToHex([r, g, b]: readonly [number, number, number]): string {
  const channel = (v: number): string =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** Colour at position `t` (0–1) along evenly spaced stops. */
export function rampColor(stops: readonly string[], t: number): [number, number, number] {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const span = clamped * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(span));
  const a = hexToRgb(stops[index] ?? NO_DATA);
  const b = hexToRgb(stops[index + 1] ?? stops[index] ?? NO_DATA);
  const f = span - index;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** One file of today's city (blocks of merged files have no per-file value). */
function single(building: Building): boolean {
  return building.atHead && building.fileCount === 1;
}

interface Measured {
  values: Float64Array;
  /** Value to colour-position mapping. */
  scale: 'log' | 'linear';
}

function measure(id: LensId, input: LensInput): Measured {
  const { model, report, branches, activity } = input;
  const values = new Float64Array(model.buildings.length).fill(Number.NaN);
  for (const building of model.buildings) {
    if (!single(building)) continue;
    const path = building.path;
    switch (id) {
      case 'language':
        break;
      case 'size':
        if (building.language.category !== 'binary') values[building.id] = building.lines;
        break;
      case 'complexity': {
        const count = branches?.get(path);
        if (count !== undefined) values[building.id] = count;
        break;
      }
      case 'activity':
        if (activity && activity.sampledCommits > 0) {
          values[building.id] = activity.byPath.get(path)?.commits ?? 0;
        }
        break;
      case 'layer': {
        const layer = report?.fileFacts.get(path)?.layer;
        if (layer !== undefined && layer !== null) values[building.id] = layer;
        break;
      }
      case 'coupling': {
        const facts = report?.fileFacts.get(path);
        if (facts) values[building.id] = facts.importers;
        break;
      }
    }
  }
  return { values, scale: id === 'activity' || id === 'layer' ? 'linear' : 'log' };
}

function position(value: number, max: number, scale: 'log' | 'linear'): number {
  if (max <= 0) return 0;
  return scale === 'log' ? Math.log1p(value) / Math.log1p(max) : value / max;
}

/** Compute a lens: a colour and a value per building, and the legend that explains them. */
export function computeLens(id: LensId, input: LensInput): Lens {
  const { model } = input;
  const colors = new Float32Array(model.buildings.length * 3);
  const total = model.buildings.filter(single).length;
  const gray = hexToRgb(NO_DATA);

  if (id === 'language') {
    const counts = new Map<string, LensCategory>();
    for (const building of model.buildings) {
      colors.set(hexToRgb(building.language.color), building.id * 3);
      if (!building.atHead) continue;
      const entry = counts.get(building.language.name) ?? {
        label: building.language.name,
        color: building.language.color,
        count: 0,
      };
      counts.set(building.language.name, { ...entry, count: entry.count + building.fileCount });
    }
    const categories = [...counts.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label),
    );
    return {
      id,
      colors,
      values: new Float64Array(model.buildings.length).fill(Number.NaN),
      legend: {
        kind: 'categories',
        categories,
        min: 0,
        max: 0,
        stops: [],
        covered: total,
        total,
      },
    };
  }

  const { values, scale } = measure(id, input);
  let max = 0;
  let min = Number.POSITIVE_INFINITY;
  let covered = 0;
  for (const value of values) {
    if (Number.isNaN(value)) continue;
    covered++;
    max = Math.max(max, value);
    min = Math.min(min, value);
  }
  if (covered === 0) min = 0;
  const stops = id === 'layer' ? LAYER_STOPS : HEAT_STOPS;
  for (const building of model.buildings) {
    const value = values[building.id] ?? Number.NaN;
    colors.set(
      Number.isNaN(value) ? gray : rampColor(stops, position(value, max, scale)),
      building.id * 3,
    );
  }

  if (id === 'layer') {
    const layers = Math.round(max) + 1;
    const counts = new Array<number>(covered === 0 ? 0 : layers).fill(0);
    for (const value of values) {
      if (!Number.isNaN(value)) counts[value] = (counts[value] ?? 0) + 1;
    }
    return {
      id,
      colors,
      values,
      legend: {
        kind: 'categories',
        categories: counts.map((count, layer) => ({
          label: String(layer),
          color: rgbToHex(rampColor(stops, position(layer, max, scale))),
          count,
        })),
        min: 0,
        max,
        stops,
        covered,
        total,
      },
    };
  }

  return {
    id,
    colors,
    values,
    legend: { kind: 'ramp', categories: [], min, max, stops, covered, total },
  };
}
