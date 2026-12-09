import { describe, expect, it } from 'vitest';
import { analyzeArchitecture } from '../analysis/architecture/architecture.ts';
import type { ActivityData } from '../model/activity.ts';
import { buildCityModel } from '../model/cityModel.ts';
import type { LensInput } from './lenses.ts';
import {
  computeLens,
  HEAT_STOPS,
  hexToRgb,
  LENS_IDS,
  NO_DATA,
  rampColor,
  rgbToHex,
} from './lenses.ts';

const files = [
  { path: 'src/a.ts', size: 3200, sha: 'aaaaaaaaaaaa' },
  { path: 'src/b.ts', size: 640, sha: 'bbbbbbbbbbbb' },
  { path: 'src/c.py', size: 320, sha: 'cccccccccccc' },
  { path: 'logo.png', size: 9000, sha: 'dddddddddddd' },
];
const model = buildCityModel({ owner: 'o', name: 'r' }, files);
const analysis = {
  lines: new Map([
    ['src/a.ts', 100],
    ['src/b.ts', 20],
    ['src/c.py', 10],
  ]),
  branches: new Map([
    ['src/a.ts', 40],
    ['src/b.ts', 2],
  ]),
  edges: [
    ['src/a.ts', 'src/b.ts'],
    ['src/c.py', 'src/b.ts'],
  ] as [string, string][],
  analyzedFiles: 3,
  failed: false,
};
const activity: ActivityData = {
  byPath: new Map([
    [
      'src/a.ts',
      {
        lastChange: 1,
        lastMessage: 'x',
        lastAuthor: null,
        changedSince: 1,
        commits: 4,
        churn: 9,
        fixes: 0,
      },
    ],
  ]),
  windowStart: null,
  windowCommits: 10,
  sampledCommits: 10,
  fixCommitsSampled: 0,
  removed: [],
};
const input: LensInput = {
  model,
  report: analyzeArchitecture({ files, analysis, activity }),
  branches: analysis.branches,
  activity,
};
const id = (path: string): number => model.buildingByPath.get(path)?.id ?? -1;
const colorOf = (colors: Float32Array, path: string): string =>
  rgbToHex([
    colors[id(path) * 3] ?? 0,
    colors[id(path) * 3 + 1] ?? 0,
    colors[id(path) * 3 + 2] ?? 0,
  ]);

describe('colour helpers', () => {
  it('converts hex and interpolates ramps', () => {
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
    expect(rgbToHex([1, 0.5, 0])).toBe('#ff8000');
    expect(rgbToHex(rampColor(HEAT_STOPS, 0))).toBe(HEAT_STOPS[0]);
    expect(rgbToHex(rampColor(HEAT_STOPS, 1))).toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
    expect(rgbToHex(rampColor(['#000000', '#ffffff'], 0.5))).toBe('#808080');
  });
});

describe('computeLens', () => {
  it('colours by language with a legend of counts', () => {
    const lens = computeLens('language', input);
    expect(colorOf(lens.colors, 'src/a.ts')).toBe('#3178c6');
    expect(lens.legend.kind).toBe('categories');
    expect(lens.legend.categories[0]).toMatchObject({ label: 'TypeScript', count: 2 });
  });

  it('uses grey where a lens has no data, and says how much is covered', () => {
    const lens = computeLens('complexity', input);
    expect(lens.values[id('src/a.ts')]).toBe(40);
    expect(Number.isNaN(lens.values[id('src/c.py')])).toBe(true);
    expect(colorOf(lens.colors, 'src/c.py')).toBe(NO_DATA);
    expect(colorOf(lens.colors, 'src/a.ts')).toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
    expect(lens.legend).toMatchObject({ kind: 'ramp', min: 2, max: 40, covered: 2, total: 4 });
  });

  it('reads activity, coupling and layers from the loaded data', () => {
    expect(computeLens('activity', input).values[id('src/b.ts')]).toBe(0);
    expect(computeLens('activity', input).values[id('src/a.ts')]).toBe(4);
    expect(computeLens('coupling', input).values[id('src/b.ts')]).toBe(2);
    const layers = computeLens('layer', input);
    expect(layers.values[id('src/b.ts')]).toBe(0);
    expect(layers.values[id('src/a.ts')]).toBe(1);
    expect(layers.legend.categories.map((category) => category.count)).toEqual([1, 2]);
  });

  it('never gives binary files a size and works without any analysis', () => {
    expect(Number.isNaN(computeLens('size', input).values[id('logo.png')])).toBe(true);
    const bare: LensInput = { model, report: null, branches: null, activity: null };
    for (const lens of LENS_IDS) {
      const result = computeLens(lens, bare);
      expect(result.colors).toHaveLength(model.buildings.length * 3);
    }
    expect(computeLens('coupling', bare).legend.covered).toBe(0);
  });
});
