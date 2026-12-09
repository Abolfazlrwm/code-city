import { describe, expect, it } from 'vitest';
import { buildFileTree } from '../model/fileTree.ts';
import { DEFAULT_LAYOUT, layoutCity } from './cityLayout.ts';
import {
  districtChain,
  districtSkylines,
  roadControlPoints,
  sampleBSpline,
  selectRoadEdges,
  visibleRoadCount,
} from './roads.ts';

const paths = ['src/a/x.ts', 'src/a/y.ts', 'src/b/z.ts', 'lib/w.ts'];
const layout = layoutCity(buildFileTree(paths), paths.length, {
  ...DEFAULT_LAYOUT,
  footprint: () => 10,
});
const heights = [5, 30, 8, 12];
const input = { layout, heightOf: (id: number) => heights[id] ?? 0, bundling: 1 };
const skylines = districtSkylines(layout, input.heightOf);
const districtOf = (path: string) => layout.districts.findIndex((d) => d.path === path);

describe('districtChain', () => {
  it('walks from a district up to the root', () => {
    const chain = districtChain(layout, districtOf('src/a'));
    expect(chain.map((index) => layout.districts[index]?.path)).toEqual(['src/a', 'src', '']);
  });
});

describe('districtSkylines', () => {
  it('records the tallest roof in every subtree', () => {
    const srcA = layout.districts[districtOf('src/a')];
    expect(skylines[districtOf('src/a')]).toBeCloseTo((srcA?.topY ?? 0) + 30);
    expect(skylines[districtOf('')]).toBeCloseTo(skylines[districtOf('src/a')] ?? 0);
  });
});

describe('roadControlPoints', () => {
  it('goes through the district chain up to the common ancestor and back down', () => {
    const points = roadControlPoints(input, skylines, 0, 2);
    // roof, src/a, src (common ancestor), src/b, roof
    expect(points).toHaveLength(5);
    const src = layout.districts[districtOf('src')];
    expect(points[2]?.x).toBeCloseTo((src?.x ?? 0) + (src?.w ?? 0) / 2);
  });

  it('starts and ends just above the two roofs', () => {
    const points = roadControlPoints(input, skylines, 0, 3);
    const lotA = layout.lots[layout.lotByFile[0] ?? -1];
    expect(points[0]?.y).toBeCloseTo((lotA?.baseY ?? 0) + 5.4);
    expect(points[points.length - 1]?.x).toBeCloseTo(
      layout.lots[layout.lotByFile[3] ?? -1]?.cx ?? 0,
    );
  });

  it('hops over the neighbors inside one district', () => {
    const points = roadControlPoints(input, skylines, 0, 1);
    expect(points).toHaveLength(3);
    expect(points[1]?.y).toBeGreaterThan(Math.max(points[0]?.y ?? 0, points[2]?.y ?? 0));
  });

  it('straightens towards the direct line as bundling decreases', () => {
    const straight = roadControlPoints({ ...input, bundling: 0 }, skylines, 0, 2);
    const first = straight[0];
    const last = straight[straight.length - 1];
    straight.forEach((point, i) => {
      const t = i / (straight.length - 1);
      expect(point.x).toBeCloseTo((first?.x ?? 0) + t * ((last?.x ?? 0) - (first?.x ?? 0)));
    });
  });
});

describe('sampleBSpline', () => {
  const control = [
    { x: 0, y: 0, z: 0 },
    { x: 5, y: 10, z: 0 },
    { x: 10, y: 0, z: 5 },
  ];

  it('returns segments + 1 points and hits both ends exactly', () => {
    const samples = sampleBSpline(control, 12);
    expect(samples).toHaveLength(13);
    expect(samples[0]).toEqual(control[0]);
    expect(samples[12]).toEqual(control[2]);
  });

  it('stays inside the convex hull of the control points', () => {
    for (const point of sampleBSpline(control, 20)) {
      expect(point.y).toBeGreaterThanOrEqual(-1e-9);
      expect(point.y).toBeLessThanOrEqual(10);
    }
  });
});

describe('selectRoadEdges', () => {
  it('keeps edges into popular buildings when capped, in original order', () => {
    const edges: [number, number][] = [
      [0, 9],
      [1, 5],
      [2, 9],
      [3, 7],
      [4, 9],
    ];
    expect(selectRoadEdges(edges, 3)).toEqual([
      [0, 9],
      [2, 9],
      [4, 9],
    ]);
    expect(selectRoadEdges(edges, 10)).toHaveLength(5);
  });
});

describe('visibleRoadCount', () => {
  it('thins the overview without hiding small graphs', () => {
    expect(visibleRoadCount(0, 100, 200, 800)).toBe(0);
    expect(visibleRoadCount(40, 100, 200, 800)).toBe(40);
    expect(visibleRoadCount(12000, 100, 200, 800)).toBe(640);
    expect(visibleRoadCount(12000, 100, 5, 800)).toBe(12000);
    expect(visibleRoadCount(12000, 100, 200, 360)).toBeLessThan(640);
  });
});
