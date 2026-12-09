import { describe, expect, it } from 'vitest';
import type { CityLayout, DistrictLayout } from '../layout/cityLayout.ts';
import { landmarkDistricts, placeLabels } from './districtLabels.ts';

function district(path: string, depth: number, w: number, d: number, parent = 0): DistrictLayout {
  return {
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    depth,
    x: 0,
    z: 0,
    w,
    d,
    baseY: 0,
    topY: 0.6,
    fileCount: 1,
    parent,
  };
}

function layout(districts: DistrictLayout[]): CityLayout {
  return { districts, lots: [], lotByFile: new Int32Array(0), size: 100 };
}

describe('landmarkDistricts', () => {
  it('names the broad folders first, then the largest, and skips tiny ones', () => {
    const city = layout([
      district('', 0, 100, 100, -1),
      district('docs', 1, 20, 20),
      district('lib', 1, 40, 30),
      district('lib/core', 2, 30, 20, 2),
      district('scripts', 1, 5, 5),
    ]);
    // 'scripts' covers 0.25 % of the city: too small to label.
    expect(landmarkDistricts(city)).toEqual([2, 1, 3]);
    expect(landmarkDistricts(city, 2)).toEqual([2, 1]);
  });

  it('names the children of a folder that covers most of the city', () => {
    const city = layout([
      district('', 0, 100, 100, -1),
      district('src', 1, 95, 95),
      district('src/app', 2, 50, 40, 1),
      district('src/ui', 2, 30, 30, 1),
    ]);
    expect(landmarkDistricts(city)).toEqual([2, 3]);
  });
});

describe('placeLabels', () => {
  it('keeps labels in priority order and drops the ones that would overlap', () => {
    const kept = placeLabels([
      { x: 0, y: 0, w: 80, h: 20 },
      { x: 50, y: 10, w: 80, h: 20 },
      null,
      { x: 200, y: 0, w: 80, h: 20 },
      { x: 0, y: 24, w: 80, h: 20 },
    ]);
    expect(kept).toEqual([true, false, false, true, false]);
    expect(
      placeLabels(
        [
          { x: 0, y: 0, w: 80, h: 20 },
          { x: 0, y: 24, w: 80, h: 20 },
        ],
        2,
      ),
    ).toEqual([true, true]);
  });
});
