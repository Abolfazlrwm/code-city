import { describe, expect, it } from 'vitest';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import type { ActivityData, FileActivity } from './activity.ts';
import type { AgeInfo } from './age.ts';
import { NO_AGE } from './age.ts';
import { cityAwards, cityLandmarks, computeCityStats } from './awards.ts';
import { buildCityModel } from './cityModel.ts';

const model = buildCityModel({ owner: 'o', name: 'r' }, [
  { path: 'src/a.ts', size: 3200, sha: '1' },
  { path: 'src/b.ts', size: 640, sha: '2' },
  { path: 'src/c.py', size: 320, sha: '3' },
  { path: 'docs/guide.md', size: 600, sha: '4' },
  { path: 'logo.png', size: 99_999, sha: '5' },
  { path: 'package-lock.json', size: 900_000, sha: '6' },
  { path: 'gone.go', size: 500, sha: '' },
]);
const id = (path: string) => model.buildingByPath.get(path)?.id ?? -1;

function activity(entries: [string, Partial<FileActivity>][]): ActivityData {
  return {
    byPath: new Map(
      entries.map(([path, partial]) => [
        path,
        {
          lastChange: null,
          lastMessage: null,
          lastAuthor: null,
          changedSince: null,
          commits: 0,
          churn: 0,
          fixes: 0,
          ...partial,
        },
      ]),
    ),
    windowStart: null,
    windowCommits: 0,
    sampledCommits: 0,
    fixCommitsSampled: 0,
    removed: [],
  };
}

const graph: DependencyGraph = {
  edges: [
    [id('src/a.ts'), id('src/b.ts')],
    [id('src/c.py'), id('src/b.ts')],
  ],
  outgoing: new Map(),
  incoming: new Map([[id('src/b.ts'), [id('src/a.ts'), id('src/c.py')]]]),
  internalImports: 2,
  externalImports: 0,
};

const age: AgeInfo = {
  abandoned: new Set(['docs/guide.md', 'src/c.py']),
  deleted: new Set(['gone.go']),
  probeDate: Date.UTC(2025, 11, 1),
};

describe('computeCityStats', () => {
  const stats = computeCityStats({
    model,
    activity: activity([
      ['src/a.ts', { fixes: 3, commits: 4 }],
      ['src/b.ts', { fixes: 1, commits: 2 }],
    ]),
    age,
    graph,
  });

  it('counts today’s files and keeps ruins apart', () => {
    expect(stats.files).toBe(6);
    expect(stats.ruins).toBe(1);
    expect(stats.roads).toBe(2);
  });

  it('finds the tallest tower among hand-written text files', () => {
    expect(stats.tallest).toEqual({ path: 'src/a.ts', lines: 100 });
  });

  it('finds the folder with the most files directly inside', () => {
    expect(stats.biggestDistrict).toEqual({ path: 'src', files: 3 });
  });

  it('computes the ghost-town score from the age probe', () => {
    expect(stats.ghostTownScore).toBeCloseTo(2 / 6);
    expect(
      computeCityStats({ model, activity: activity([]), age: NO_AGE, graph }).ghostTownScore,
    ).toBeNull();
  });

  it('finds fires, the hottest file, the busiest crossroads and the liveliest file', () => {
    expect(stats.fires).toBe(1);
    expect(stats.hottest).toEqual({ path: 'src/a.ts', fixes: 3 });
    expect(stats.busiestCrossroads).toEqual({ path: 'src/b.ts', importers: 2 });
    expect(stats.liveliest).toEqual({ path: 'src/a.ts', commits: 4 });
  });

  it('counts real languages only, preferring GitHub’s statistics', () => {
    expect(stats.languages).toBe(4);
    expect(stats.topLanguage).toBe('TypeScript');
    const linguist = computeCityStats({
      model,
      activity: activity([]),
      age,
      graph,
      languages: { Python: 900, TypeScript: 100 },
    });
    expect(linguist.languages).toBe(2);
    expect(linguist.topLanguage).toBe('Python');
  });
});

describe('cityAwards', () => {
  it('hands out every award the data supports, in order', () => {
    const stats = computeCityStats({
      model,
      activity: activity([['src/a.ts', { fixes: 3, commits: 4 }]]),
      age,
      graph,
    });
    expect(cityAwards(stats).map((award) => [award.id, award.value])).toEqual([
      ['tallest', 100],
      ['district', 3],
      ['ghost', 33],
      ['fire', 3],
      ['crossroads', 2],
      ['lively', 4],
      ['polyglot', 4],
    ]);
  });

  it('skips awards without data', () => {
    const stats = computeCityStats({ model, activity: activity([]), age: NO_AGE, graph });
    expect(cityAwards(stats).map((award) => award.id)).toEqual([
      'tallest',
      'district',
      'crossroads',
      'polyglot',
    ]);
  });
});

describe('cityLandmarks', () => {
  it('combines genuine wins at one path, keeping road hubs and districts separate', () => {
    const stats = computeCityStats({
      model,
      graph,
      age,
      activity: activity([['src/a.ts', { fixes: 4, commits: 6 }]]),
    });
    const stops = cityLandmarks(model, stats);
    expect(stops.map((s) => [s.target, s.path])).toEqual([
      ['building', 'src/a.ts'],
      ['building', 'src/b.ts'],
      ['district', 'src'],
    ]);
    expect(stops[0]?.facts).toEqual([
      { kind: 'tower', count: 100, estimated: true },
      { kind: 'hotspot', count: 4 },
      { kind: 'active', count: 6 },
    ]);
    expect(stops[1]?.facts).toEqual([{ kind: 'crossroads', count: 2 }]);
  });

  it('does not visit deleted files, a single fix, or non-existent landmarks', () => {
    const stats = computeCityStats({
      model,
      graph,
      age,
      activity: activity([['gone.go', { fixes: 5, commits: 7 }]]),
    });
    expect(cityLandmarks(model, stats).some((stop) => stop.path === 'gone.go')).toBe(false);
    const empty = buildCityModel({ owner: 'o', name: 'empty' }, []);
    expect(
      cityLandmarks(
        empty,
        computeCityStats({ model: empty, activity: activity([]), age: NO_AGE, graph }),
      ),
    ).toEqual([]);
  });
});
