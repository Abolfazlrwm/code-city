import { describe, expect, it } from 'vitest';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import { EMPTY_GRAPH } from '../analysis/dependencyGraph.ts';
import type { TreeFile } from '../github/types.ts';
import type { ActivityData, FileActivity } from './activity.ts';
import { NO_ACTIVITY } from './activity.ts';
import { NO_AGE } from './age.ts';
import { computeCityStats } from './awards.ts';
import { buildCityModel } from './cityModel.ts';
import type { InsightsInput } from './insights.ts';
import { computeInsights } from './insights.ts';
import type { TourStop } from './tour.ts';
import { planTour } from './tour.ts';

const files: TreeFile[] = [
  { path: 'README.md', size: 600, sha: '1' },
  { path: 'src/core.ts', size: 6400, sha: '2' },
  { path: 'src/a.ts', size: 640, sha: '3' },
  { path: 'src/b.ts', size: 640, sha: '4' },
  { path: 'src/c.ts', size: 640, sha: '5' },
  { path: 'lib/old.ts', size: 1600, sha: '6' },
  { path: 'lib/x.ts', size: 320, sha: '7' },
];
const model = buildCityModel({ owner: 'o', name: 'r' }, files);
const id = (path: string): number => model.buildingByPath.get(path)?.id ?? -1;

function activity(entries: [string, Partial<FileActivity>][]): ActivityData {
  return {
    ...NO_ACTIVITY,
    sampledCommits: 20,
    fixCommitsSampled: 3,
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
  };
}

const core = id('src/core.ts');
const graph: DependencyGraph = {
  edges: [
    [id('src/a.ts'), core],
    [id('src/b.ts'), core],
    [id('src/c.ts'), core],
  ],
  outgoing: new Map([
    [id('src/a.ts'), [core]],
    [id('src/b.ts'), [core]],
    [id('src/c.ts'), [core]],
  ]),
  incoming: new Map([[core, [id('src/a.ts'), id('src/b.ts'), id('src/c.ts')]]]),
  internalImports: 3,
  externalImports: 0,
};
const sampled = activity([
  ['src/a.ts', { commits: 5, fixes: 3 }],
  ['src/b.ts', { commits: 2 }],
]);
const age = {
  abandoned: new Set(['lib/old.ts']),
  deleted: new Set<string>(),
  probeDate: Date.UTC(2025, 11, 1),
};
const base: InsightsInput = {
  model,
  files,
  activity: sampled,
  age,
  graph,
  ci: { state: 'passing', source: 'check-runs', checks: 1, failing: [], url: null },
  headTime: Date.UTC(2026, 11, 1),
  now: Date.UTC(2026, 11, 9),
  archived: false,
};

function route(input: InsightsInput, finale = true): TourStop[] {
  return planTour({
    insights: computeInsights(input),
    stats: computeCityStats({
      model,
      activity: input.activity ?? NO_ACTIVITY,
      age: input.age,
      graph: input.graph ?? EMPTY_GRAPH,
    }),
    ci: input.ci?.state ?? null,
    sampledCommits: input.activity?.sampledCommits ?? null,
    finale,
  });
}

const summary = (stops: TourStop[]): string[] =>
  stops.map((stop) => `${stop.target}:${stop.path}:${stop.facts.map((f) => f.kind).join('+')}`);

describe('planTour', () => {
  it('opens with an overview, visits each landmark once and closes with health', () => {
    expect(summary(route(base))).toEqual([
      'city::overview',
      'district:src:district+neighborhood',
      'building:src/core.ts:tower+hub',
      'building:src/a.ts:active+fire',
      'building:lib/old.ts:dormant',
      'city::finale',
    ]);
  });

  it('carries the real numbers behind every stop', () => {
    const stops = route(base);
    expect(stops[0]?.facts[0]).toMatchObject({
      kind: 'overview',
      files: 7,
      directories: 2,
      language: 'TypeScript',
      ci: 'passing',
    });
    expect(stops[2]?.facts).toEqual([
      { kind: 'tower', lines: model.buildingByPath.get('src/core.ts')?.lines, estimated: true },
      { kind: 'hub', importers: 3 },
    ]);
    expect(stops[3]?.facts).toEqual([
      { kind: 'active', commits: 5, sampled: 20 },
      { kind: 'fire', fixes: 3 },
    ]);
    // No test files among six code files: the one signal worth a look.
    expect(stops.at(-1)?.facts[0]).toEqual({ kind: 'finale', good: 5, known: 6 });
  });

  it('leaves out stops it has no data for instead of inventing them', () => {
    const bare = route({ ...base, activity: null, graph: null, age: NO_AGE, ci: null }, false);
    expect(summary(bare)).toEqual([
      'city::overview',
      'district:src:district',
      'building:src/core.ts:tower',
    ]);
  });
});
