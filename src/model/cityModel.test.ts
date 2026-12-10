import { describe, expect, it } from 'vitest';
import type { TreeFile } from '../github/types.ts';
import { buildCityModel, languageStats, planAggregation } from './cityModel.ts';
import { buildingHeight, footprintArea } from './metrics.ts';
import { detectLanguage } from './languages.ts';

const REPO = { owner: 'o', name: 'r' };

function file(path: string, size: number): TreeFile {
  return { path, size, sha: path };
}

describe('buildCityModel', () => {
  it('describes a capped block by the files standing today, not by deleted ones', () => {
    const ghost = (path: string, size: number): TreeFile => ({ path, size, sha: '' });
    const files = [
      file('lib/a.go', 100),
      file('lib/b.go', 120),
      ghost('lib/old.c', 10),
      ghost('lib/older.c', 20),
      file('cmd/main.go', 5000),
      file('cmd/tool.go', 6000),
    ];
    const model = buildCityModel(REPO, files, { maxBuildings: 3 });
    const block = model.buildingByPath.get('lib/…');
    expect(block).toMatchObject({ fileCount: 2, size: 220, atHead: true });
    expect(block?.language.name).toBe('Go');
    // Room is still reserved for the deleted files (time travel shows them).
    const standingOnly =
      footprintArea(100, detectLanguage('a.go')) + footprintArea(120, detectLanguage('b.go'));
    expect(block?.footprint).toBeGreaterThan(standingOnly);
    // Language totals count only today's files.
    const total = languageStats(model).reduce((sum, stat) => sum + stat.files, 0);
    expect(total).toBe(4);
    expect(model.buildingForFile.get('lib/old.c')).toBe(block);
  });

  it('creates one building per file with estimated lines', () => {
    const model = buildCityModel(REPO, [file('src/a.ts', 3200), file('README.md', 600)]);
    expect(model.buildings).toHaveLength(2);
    const a = model.buildingByPath.get('src/a.ts');
    expect(a).toMatchObject({ name: 'a.ts', dir: 'src', lines: 100, linesExact: false });
    expect(a?.language.name).toBe('TypeScript');
    expect(model.totalFiles).toBe(2);
    expect(model.aggregatedFiles).toBe(0);
  });

  it('merges the smallest files per folder into blocks above the cap', () => {
    const files = [
      file('big/one.ts', 50_000),
      file('big/two.ts', 40_000),
      ...Array.from({ length: 20 }, (_, i) => file(`small/f${i}.ts`, 100 + i)),
      file('alone/x.ts', 10),
    ];
    const model = buildCityModel(REPO, files, { maxBuildings: 8 });
    expect(model.buildings.length).toBeLessThanOrEqual(8);
    const block = model.buildingByPath.get('small/…');
    expect(block).toBeDefined();
    expect(block?.fileCount).toBeGreaterThan(1);
    // Every original file is represented exactly once.
    const represented = model.buildings.reduce((sum, b) => sum + b.fileCount, 0);
    expect(represented).toBe(files.length);
    expect(model.aggregatedFiles).toBe(
      model.buildings.filter((b) => b.fileCount > 1).reduce((sum, b) => sum + b.fileCount, 0),
    );
    // Big files are never merged.
    expect(model.buildingByPath.get('big/one.ts')?.fileCount).toBe(1);
    // Every original path maps to the building that represents it.
    expect(model.buildingForFile.get('small/f0.ts')).toBe(block);
    expect(model.buildingForFile.get('big/two.ts')?.path).toBe('big/two.ts');
    expect(model.buildingForFile.size).toBe(files.length);
  });

  it('keeps sizes intact when merging', () => {
    const files = Array.from({ length: 10 }, (_, i) => file(`d/f${i}.js`, 10 * (i + 1)));
    const model = buildCityModel(REPO, files, { maxBuildings: 3 });
    const total = model.buildings.reduce((sum, b) => sum + b.size, 0);
    expect(total).toBe(files.reduce((sum, f) => sum + f.size, 0));
  });

  it('marks files without a SHA as existing only in history', () => {
    const model = buildCityModel(REPO, [
      file('kept.ts', 10),
      { path: 'gone.ts', size: 10, sha: '' },
    ]);
    expect(model.buildingByPath.get('kept.ts')?.atHead).toBe(true);
    expect(model.buildingByPath.get('gone.ts')?.atHead).toBe(false);
  });

  it('builds a collapsed folder tree over building paths', () => {
    const model = buildCityModel(REPO, [file('a/b/c/x.ts', 1), file('a/b/c/y.ts', 1)]);
    expect(model.tree.children[0]?.name).toBe('a/b/c');
  });

  it('summarizes languages of files that exist today', () => {
    const model = buildCityModel(REPO, [
      file('a.ts', 320),
      file('b.ts', 320),
      file('c.py', 320),
      { path: 'deleted.go', size: 320, sha: '' },
    ]);
    const stats = languageStats(model);
    expect(stats.map((s) => [s.info.name, s.files])).toEqual([
      ['TypeScript', 2],
      ['Python', 1],
    ]);
  });
});

describe('planAggregation', () => {
  it('honours a hard cap even with one file per directory', () => {
    const files = Array.from({ length: 12_500 }, (_, i) =>
      file(`pkg/${i % 20}/unit-${i}/index.ts`, 10 + i),
    );
    const model = buildCityModel(REPO, files, { maxBuildings: 500 });
    expect(model.buildings).toHaveLength(500);
    expect(model.buildingForFile.size).toBe(files.length);
    expect(model.buildings.reduce((sum, b) => sum + b.fileCount, 0)).toBe(files.length);
    expect(model.buildingForFile.get('pkg/19/unit-12499/index.ts')?.fileCount).toBe(1);
    expect(() => planAggregation(files, 0)).toThrow(RangeError);
  });

  it('does nothing below the cap', () => {
    expect(planAggregation([file('a', 1), file('b', 2)], 5).size).toBe(0);
  });

  it('meets the cap with as few merges as possible', () => {
    const files = Array.from({ length: 100 }, (_, i) => file(`d${i % 5}/f${i}`, i + 1));
    const groups = planAggregation(files, 60);
    const merged = [...groups.values()].reduce((sum, list) => sum + list.length - 1, 0);
    expect(files.length - merged).toBeLessThanOrEqual(60);
    expect(files.length - merged).toBeGreaterThan(55);
  });
});

describe('metrics', () => {
  it('maps lines to height on absolute scales', () => {
    expect(buildingHeight(100, 'sqrt')).toBeCloseTo(11.8);
    expect(buildingHeight(10_000, 'sqrt') / buildingHeight(100, 'sqrt')).toBeGreaterThan(9);
    expect(buildingHeight(100, 'linear')).toBeCloseTo(5.8);
    expect(buildingHeight(100, 'log')).toBeLessThan(buildingHeight(100, 'sqrt') * 3);
    expect(buildingHeight(0, 'sqrt')).toBeCloseTo(0.8);
  });

  it('keeps binary warehouses low', () => {
    expect(buildingHeight(100_000, 'sqrt', 'binary')).toBeLessThanOrEqual(5);
  });

  it('derives footprints from size only, monotonically', () => {
    const ts = detectLanguage('a.ts');
    expect(footprintArea(100, ts)).toBeLessThan(footprintArea(10_000, ts));
    expect(footprintArea(0, ts)).toBeGreaterThan(0);
  });
});
