import { describe, expect, it } from 'vitest';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import type { TreeFile } from '../github/types.ts';
import type { ActivityData, FileActivity } from './activity.ts';
import type { AgeInfo } from './age.ts';
import { NO_AGE } from './age.ts';
import { buildCityModel } from './cityModel.ts';
import type { InsightsInput, RankingId } from './insights.ts';
import { computeInsights, countDirectories, healthScore, isTestPath } from './insights.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9);

const headFiles: TreeFile[] = [
  { path: 'README.md', size: 1200, sha: '1' },
  { path: 'logo.png', size: 99_999, sha: '2' },
  { path: 'package-lock.json', size: 900_000, sha: '3' },
  { path: 'src/a.ts', size: 3200, sha: '4' },
  { path: 'src/b.ts', size: 640, sha: '5' },
  { path: 'src/c.py', size: 320, sha: '6' },
  { path: 'src/util/d.ts', size: 960, sha: '7' },
  { path: 'test/a.test.ts', size: 1600, sha: '8' },
  { path: 'docs/guide.md', size: 600, sha: '9' },
  { path: 'design/map.fig', size: 800_000, sha: '10' },
];
const model = buildCityModel({ owner: 'o', name: 'r' }, [
  ...headFiles,
  { path: 'gone.go', size: 500, sha: '' },
]);
const id = (path: string): number => model.buildingByPath.get(path)?.id ?? -1;

function activity(
  entries: [string, Partial<FileActivity>][],
  sampled = { commits: 20, fixes: 4 },
): ActivityData {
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
    sampledCommits: sampled.commits,
    fixCommitsSampled: sampled.fixes,
    removed: [],
  };
}

const graph: DependencyGraph = {
  edges: [
    [id('src/a.ts'), id('src/b.ts')],
    [id('src/c.py'), id('src/b.ts')],
    [id('src/util/d.ts'), id('src/b.ts')],
    [id('src/a.ts'), id('src/util/d.ts')],
  ],
  outgoing: new Map([
    [id('src/a.ts'), [id('src/b.ts'), id('src/util/d.ts')]],
    [id('src/c.py'), [id('src/b.ts')]],
    [id('src/util/d.ts'), [id('src/b.ts')]],
  ]),
  incoming: new Map([
    [id('src/b.ts'), [id('src/a.ts'), id('src/c.py'), id('src/util/d.ts')]],
    [id('src/util/d.ts'), [id('src/a.ts')]],
  ]),
  internalImports: 4,
  externalImports: 0,
};

const age: AgeInfo = {
  abandoned: new Set(['docs/guide.md', 'src/c.py', 'logo.png']),
  deleted: new Set(['gone.go']),
  probeDate: Date.UTC(2025, 11, 1),
};

const t1 = NOW - 9 * DAY;
const t2 = NOW - 2 * DAY;

const input: InsightsInput = {
  model,
  files: headFiles,
  activity: activity([
    [
      'src/a.ts',
      { commits: 4, churn: 50, lastChange: t2, lastMessage: 'feat: x', lastAuthor: 'ann' },
    ],
    [
      'src/b.ts',
      { commits: 2, churn: 10, lastChange: t2, lastMessage: 'feat: x', lastAuthor: 'ann' },
    ],
    [
      'test/a.test.ts',
      { commits: 2, churn: 30, lastChange: t1, lastMessage: 'fix: y', lastAuthor: 'bob' },
    ],
    ['gone.go', { commits: 1, lastChange: NOW - DAY, lastMessage: 'chore: z' }],
    ['docs/guide.md', { changedSince: t1, churn: 4 }],
    ['package-lock.json', { commits: 9, churn: 900 }],
  ]),
  age,
  graph,
  ci: { state: 'passing', source: 'check-runs', checks: 3, failing: [], url: null },
  headTime: NOW - 10 * DAY,
  now: NOW,
  archived: false,
};

const insights = computeInsights(input);
const paths = (ranking: RankingId, from = insights): string[] | null =>
  from.rankings.find((r) => r.id === ranking)?.items?.map((item) => item.path) ?? null;

describe('computeInsights totals', () => {
  it('counts today’s files, every folder and the text lines', () => {
    expect(insights.totals.files).toBe(10);
    expect(insights.totals.directories).toBe(5);
    expect(insights.totals.bytes).toBe(headFiles.reduce((sum, file) => sum + file.size, 0));
    expect(insights.totals.linesEstimated).toBe(true);
    expect(insights.totals.lines).toBeGreaterThan(0);
  });

  it('prefers GitHub’s language count when it is known', () => {
    expect(
      computeInsights({ ...input, languages: { TypeScript: 9, Python: 1 } }).totals.languages,
    ).toBe(2);
    expect(insights.totals.languages).toBeGreaterThanOrEqual(3);
  });

  it('shares lines between text languages, largest first', () => {
    expect(insights.languages.every((language) => language.info.category !== 'binary')).toBe(true);
    const total = insights.languages.reduce((sum, language) => sum + language.share, 0);
    expect(total).toBeCloseTo(1);
    const lines = insights.languages.map((language) => language.lines);
    expect([...lines].sort((a, b) => b - a)).toEqual(lines);
  });
});

describe('computeInsights rankings', () => {
  it('ranks towers by lines among hand-written files and files by bytes among all', () => {
    expect(paths('tallest')?.[0]).toBe('src/a.ts');
    expect(paths('tallest')).not.toContain('package-lock.json');
    expect(paths('tallest')).not.toContain('logo.png');
    // An unknown format is not ranked by lines estimated from its size.
    expect(paths('tallest')).not.toContain('design/map.fig');
    expect(paths('largest')?.slice(0, 3)).toEqual([
      'package-lock.json',
      'design/map.fig',
      'logo.png',
    ]);
  });

  it('ranks districts by the files directly inside them', () => {
    const districts = insights.rankings.find((r) => r.id === 'districts')?.items ?? [];
    expect(
      districts
        .slice(0, 2)
        .map((d) => d.path)
        .sort(),
    ).toEqual(['', 'src']);
    expect(districts[0]?.value).toBe(3);
    expect(districts.every((d) => d.target === 'district')).toBe(true);
  });

  it('ranks activity by sampled commits, ignoring lockfiles and files gone from the head', () => {
    expect(paths('active')).toEqual(['src/a.ts', 'test/a.test.ts', 'src/b.ts']);
    expect(paths('neighborhoods')).toEqual(['src', 'test']);
    const src = insights.rankings.find((r) => r.id === 'neighborhoods')?.items?.[0];
    expect(src).toMatchObject({ value: 6, extra: 2 });
  });

  it('ranks connections by imports in and out, and hotspots by importers', () => {
    expect(paths('connected')).toEqual(['src/b.ts', 'src/a.ts', 'src/util/d.ts', 'src/c.py']);
    expect(paths('hotspots')).toEqual(['src/b.ts', 'src/util/d.ts']);
  });

  it('lists the largest files untouched for a year, without binaries', () => {
    expect(paths('abandoned')?.sort()).toEqual(['docs/guide.md', 'src/c.py']);
  });

  it('marks rankings without their data as unavailable rather than empty', () => {
    const bare = computeInsights({ ...input, activity: null, graph: null, age: NO_AGE });
    for (const id of ['active', 'neighborhoods', 'connected', 'hotspots', 'abandoned'] as const) {
      expect(paths(id, bare)).toBeNull();
    }
    expect(bare.recent).toBeNull();
    expect(paths('tallest', bare)?.length).toBeGreaterThan(0);
  });
});

describe('computeInsights recent changes', () => {
  it('groups files by the commit that last changed them, newest first', () => {
    expect(insights.recent).toEqual([
      { time: t2, message: 'feat: x', author: 'ann', paths: ['src/a.ts', 'src/b.ts'], files: 2 },
      { time: t1, message: 'fix: y', author: 'bob', paths: ['test/a.test.ts'], files: 1 },
    ]);
  });
});

describe('computeInsights health', () => {
  const level = (from: typeof insights, signal: string): string | undefined =>
    from.health.find((s) => s.id === signal)?.level;

  it('judges each signal by an explicit rule', () => {
    expect(insights.health.map((s) => [s.id, s.level, s.value])).toEqual([
      ['ci', 'good', null],
      ['freshness', 'good', 10],
      ['tests', 'good', 1 / 5],
      ['docs', 'good', 2],
      ['fixes', 'good', 4 / 20],
      ['dormancy', 'good', 3 / 10],
    ]);
    expect(healthScore(insights.health)).toEqual({ good: 6, known: 6 });
  });

  it('flags what deserves a look and leaves the unknown unjudged', () => {
    const worse = computeInsights({
      ...input,
      ci: { state: 'failing', source: 'check-runs', checks: 1, failing: ['ci'], url: null },
      archived: true,
      files: headFiles.filter((file) => file.path !== 'README.md'),
      activity: activity([], { commits: 20, fixes: 12 }),
    });
    expect(level(worse, 'ci')).toBe('watch');
    expect(level(worse, 'freshness')).toBe('watch');
    expect(level(worse, 'docs')).toBe('watch');
    expect(level(worse, 'fixes')).toBe('watch');
    const unknown = computeInsights({
      ...input,
      ci: null,
      headTime: null,
      activity: activity([], { commits: 4, fixes: 4 }),
      age: NO_AGE,
    });
    expect(level(unknown, 'ci')).toBe('unknown');
    expect(level(unknown, 'freshness')).toBe('unknown');
    expect(level(unknown, 'fixes')).toBe('unknown');
    expect(level(unknown, 'dormancy')).toBe('unknown');
    expect(healthScore(unknown.health)).toEqual({ good: 2, known: 2 });
  });
});

describe('helpers', () => {
  it('recognizes test files by folder and naming convention', () => {
    for (const path of [
      'src/__tests__/x.js',
      'pkg/foo_test.go',
      'tests/test_api.py',
      'test_api.py',
      'src/UserTest.java',
      'e2e/login.spec.ts',
      'src/a.test.tsx',
    ]) {
      expect(isTestPath(path), path).toBe(true);
    }
    for (const path of [
      'src/Contest.java',
      'src/latest.ts',
      'src/attestation.ts',
      'src/testing.ts',
    ]) {
      expect(isTestPath(path), path).toBe(false);
    }
  });

  it('counts every folder once, at any depth', () => {
    expect(
      countDirectories([
        { path: 'a/b/c.txt', size: 1, sha: '1' },
        { path: 'a/d.txt', size: 1, sha: '2' },
        { path: 'e.txt', size: 1, sha: '3' },
        { path: 'a/b/f.txt', size: 1, sha: '4' },
      ]),
    ).toBe(2);
  });
});
