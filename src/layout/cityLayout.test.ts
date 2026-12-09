import { describe, expect, it } from 'vitest';
import { buildFileTree, collapseSingleChildChains } from '../model/fileTree.ts';
import { createRandom } from '../util/random.ts';
import type { CityLayout, DistrictLayout, LayoutOptions } from './cityLayout.ts';
import { DEFAULT_LAYOUT, layoutCity } from './cityLayout.ts';

const EPS = 1e-6;

function options(footprints: readonly number[]): LayoutOptions {
  return { ...DEFAULT_LAYOUT, footprint: (index) => footprints[index] ?? 1 };
}

function within(
  inner: { x: number; z: number; w: number; d: number },
  outer: DistrictLayout,
): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.z >= outer.z - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.z + inner.d <= outer.z + outer.d + EPS
  );
}

function buildingBox(layout: CityLayout, lotIndex: number) {
  const lot = layout.lots[lotIndex];
  if (!lot) {
    throw new Error('missing lot');
  }
  return { x: lot.cx - lot.w / 2, z: lot.cz - lot.d / 2, w: lot.w, d: lot.d };
}

function syntheticRepo(fileCount: number, seed: number): string[] {
  const random = createRandom(seed);
  const folders = ['src', 'src/core', 'src/ui', 'src/ui/widgets', 'docs', 'test', 'scripts', ''];
  return Array.from({ length: fileCount }, (_, i) => {
    const folder = folders[Math.floor(random() * folders.length)] ?? '';
    return folder === '' ? `file${i}.ts` : `${folder}/file${i}.ts`;
  });
}

describe('layoutCity', () => {
  const paths = [
    'README.md',
    'package.json',
    'src/index.ts',
    'src/app.ts',
    'src/ui/button.ts',
    'src/ui/dialog.ts',
    'src/ui/icons/close.svg',
    'test/app.test.ts',
  ];
  const footprints = [4, 1, 9, 16, 4, 4, 1, 6];
  const tree = buildFileTree(paths);
  const layout = layoutCity(tree, paths.length, options(footprints));

  it('creates one district per folder and one lot per file', () => {
    expect(layout.districts.map((d) => d.path)).toEqual([
      '',
      'src',
      'src/ui',
      'src/ui/icons',
      'test',
    ]);
    expect(layout.lots).toHaveLength(paths.length);
    expect([...layout.lotByFile].every((lot) => lot >= 0)).toBe(true);
  });

  it('centers a square city on the origin', () => {
    const root = layout.districts[0];
    expect(root?.x).toBeCloseTo(-layout.size / 2);
    expect(root?.w).toBeCloseTo(layout.size);
    expect(root?.d).toBeCloseTo(layout.size);
  });

  it('nests every district inside its parent, leaving room for streets', () => {
    for (const district of layout.districts.slice(1)) {
      const parent = layout.districts[district.parent];
      expect(parent).toBeDefined();
      if (parent) {
        expect(within(district, parent)).toBe(true);
        // Padding keeps a street between parent edge and child.
        expect(district.x).toBeGreaterThan(parent.x);
      }
    }
  });

  it('keeps every building inside its district and stacked on its platform', () => {
    layout.lots.forEach((lot, index) => {
      const district = layout.districts[lot.district];
      expect(district).toBeDefined();
      if (district) {
        expect(within(buildingBox(layout, index), district)).toBe(true);
        expect(lot.baseY).toBeCloseTo(district.topY);
      }
    });
  });

  it('raises nested districts like terraces', () => {
    const byPath = new Map(layout.districts.map((d) => [d.path, d]));
    expect(byPath.get('')?.baseY).toBe(0);
    expect(byPath.get('src')?.baseY).toBeCloseTo(DEFAULT_LAYOUT.plinthHeight);
    expect(byPath.get('src/ui/icons')?.baseY).toBeCloseTo(DEFAULT_LAYOUT.plinthHeight * 3);
  });

  it('never lets buildings of sibling lots overlap', () => {
    for (let a = 0; a < layout.lots.length; a++) {
      for (let b = a + 1; b < layout.lots.length; b++) {
        const A = buildingBox(layout, a);
        const B = buildingBox(layout, b);
        const overlap =
          A.x < B.x + B.w - EPS &&
          B.x < A.x + A.w - EPS &&
          A.z < B.z + B.d - EPS &&
          B.z < A.z + A.d - EPS;
        expect(overlap).toBe(false);
      }
    }
  });

  it('gives bigger footprints bigger buildings within a district', () => {
    const app = layout.lots[layout.lotByFile[3] ?? -1];
    const index = layout.lots[layout.lotByFile[2] ?? -1];
    expect(app && index).toBeTruthy();
    if (app && index) {
      expect(app.w * app.d).toBeGreaterThan(index.w * index.d);
      expect((app.w * app.d) / (index.w * index.d)).toBeCloseTo(16 / 9, 1);
    }
  });

  it('counts files per district recursively', () => {
    const src = layout.districts.find((d) => d.path === 'src');
    expect(src?.fileCount).toBe(5);
    expect(layout.districts[0]?.fileCount).toBe(8);
  });

  it('handles a single file and collapsed chains', () => {
    const single = layoutCity(buildFileTree(['main.go']), 1, options([3]));
    expect(single.lots).toHaveLength(1);
    const collapsed = collapseSingleChildChains(buildFileTree(['a/b/c/x.ts', 'a/b/c/y.ts']));
    const result = layoutCity(collapsed, 2, options([1, 1]));
    expect(result.districts.map((d) => d.name)).toEqual(['', 'a/b/c']);
  });

  it('is deterministic', () => {
    const again = layoutCity(buildFileTree(paths), paths.length, options(footprints));
    expect(again).toEqual(layout);
  });

  it('lays out 10,000 files in well under a frame budget', () => {
    const many = syntheticRepo(10_000, 3);
    const random = createRandom(4);
    const sizes = many.map(() => 1 + random() * 40);
    const start = performance.now();
    const big = layoutCity(buildFileTree(many), many.length, options(sizes));
    const elapsed = performance.now() - start;
    expect(big.lots).toHaveLength(10_000);
    expect(elapsed).toBeLessThan(250);
  });
});
