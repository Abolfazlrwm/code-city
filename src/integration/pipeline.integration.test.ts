import { describe, expect, it } from 'vitest';
import expressJson from '../../public/gallery/expressjs__express.json?raw';
import goJson from '../../public/gallery/golang__go.json?raw';
import redisJson from '../../public/gallery/redis__redis.json?raw';
import { analyzeArchitecture } from '../analysis/architecture/architecture.ts';
import { graphFromEdges } from '../analysis/cityAnalysis.ts';
import type { TreeFile } from '../github/types.ts';
import { DEFAULT_LAYOUT, layoutCity } from '../layout/cityLayout.ts';
import { diffCities } from '../model/cityDiff.ts';
import { buildCityModel } from '../model/cityModel.ts';
import { computeInsights } from '../model/insights.ts';
import { planTour } from '../model/tour.ts';
import { planQuests } from '../quests/quests.ts';
import type { RestoredCity } from '../snapshot/snapshot.ts';
import { readSnapshot } from '../snapshot/snapshot.ts';
import { buildTimeline } from '../timeline/timeline.ts';

/**
 * The whole analysis pipeline on real repositories, as the app runs it for a
 * city: model, layout, insights, architecture report, quests, tour, commit
 * timeline and refresh diff. Every claim must point at real files.
 */
function runPipeline(city: RestoredCity, maxBuildings = 12_000) {
  const files = city.data.tree.files;
  const model = buildCityModel(city.data.ref, [...files, ...city.ghosts], { maxBuildings });
  const layout = layoutCity(model.tree, model.buildings.length, {
    ...DEFAULT_LAYOUT,
    footprint: (index) => model.buildings[index]?.footprint ?? 1,
  });
  const graph = city.analysis ? graphFromEdges(model, city.analysis.edges) : null;
  const insights = computeInsights({
    model,
    files,
    activity: city.activity,
    age: city.age,
    graph,
    ci: city.ci,
    headTime: null,
    now: Date.parse(city.createdAt),
    archived: city.data.info.isArchived,
    languages: city.data.languages,
  });
  const report = analyzeArchitecture({ files, analysis: city.analysis, activity: city.activity });
  const quests = planQuests({ model, report, activity: city.activity });
  const tour = planTour({
    insights,
    model,
    activity: city.activity,
    ci: city.ci?.state ?? null,
    finale: true,
  });
  const timeline = buildTimeline(city.activity, city.data.recentCommits);
  const side = {
    head: city.data.head,
    recentCommits: city.data.recentCommits,
    files,
    analysis: city.analysis,
  };
  return { model, layout, insights, report, quests, tour, timeline, diff: diffCities(side, side) };
}

const cities = {
  'expressjs/express': readSnapshot(JSON.parse(expressJson)),
  'redis/redis': readSnapshot(JSON.parse(redisJson)),
  'golang/go': readSnapshot(JSON.parse(goJson)),
};

describe('the analysis pipeline on gallery snapshots', () => {
  it.each(Object.entries(cities))(
    '%s: every stage agrees with the files',
    (_, city) => {
      const { model, layout, insights, report, quests, tour, timeline, diff } = runPipeline(city);
      const paths = new Set(city.data.tree.files.map((file) => file.path));
      const half = layout.size / 2;

      // Every building stands on its own lot inside the city square.
      expect(layout.lots).toHaveLength(model.buildings.length);
      for (const lot of layout.lots) {
        expect(Math.abs(lot.cx) + lot.w / 2).toBeLessThanOrEqual(half + 1e-6);
        expect(Math.abs(lot.cz) + lot.d / 2).toBeLessThanOrEqual(half + 1e-6);
      }
      // Buildings (or blocks of several files) account for every file at head.
      const atHead = model.buildings.filter((building) => building.atHead);
      expect(atHead.reduce((sum, building) => sum + building.fileCount, 0)).toBe(paths.size);
      expect(insights.totals.files).toBe(paths.size);

      for (const finding of report.findings) {
        for (const path of finding.files) expect(paths.has(path), path).toBe(true);
      }
      expect(quests.length).toBeGreaterThan(0);
      for (const quest of quests) {
        for (const path of quest.targets)
          expect(paths.has(path), `${quest.id}: ${path}`).toBe(true);
      }
      for (const stop of tour) {
        if (stop.target === 'building') expect(paths.has(stop.path), stop.path).toBe(true);
      }
      // Oldest first, inside the timeline's span.
      for (let i = 1; i < timeline.commits.length; i++) {
        expect(timeline.commits[i]?.date).toBeGreaterThanOrEqual(
          timeline.commits[i - 1]?.date ?? 0,
        );
      }
      // Refreshing an unchanged city reports nothing.
      expect(diff).toMatchObject({ newCommits: [], added: [], removed: [], modified: [] });
      expect(diff.addedLinks).toEqual([]);
      // Correctness, not speed (docs/performance.md measures that): golang/go's
      // 16,779 files can outlast Vitest's 5 s default on a busy machine.
    },
    30_000,
  );

  it('caps a huge city to the building budget and still lays out every block', () => {
    const go = cities['golang/go'];
    const { model, layout, insights } = runPipeline(go, 4000);
    expect(go.data.tree.files.length).toBeGreaterThan(16_000);
    expect(model.buildings.length).toBeLessThanOrEqual(4000);
    expect(layout.lots).toHaveLength(model.buildings.length);
    // Aggregated blocks still count their files.
    expect(insights.totals.files).toBe(go.data.tree.files.length);
  }, 30_000);
});

describe('degenerate repositories', () => {
  const base = cities['expressjs/express'];
  function withFiles(files: TreeFile[]): RestoredCity {
    return {
      ...base,
      data: { ...base.data, tree: { ...base.data.tree, files } },
      ghosts: [],
      analysis: null,
      activity: null,
      history: null,
    };
  }

  it('an empty tree gives an empty city without crashing any stage', () => {
    const { model, layout, insights, report, quests } = runPipeline(withFiles([]));
    expect(model.buildings).toEqual([]);
    expect(layout.lots).toEqual([]);
    expect(insights.totals.files).toBe(0);
    expect(report.findings).toEqual([]);
    expect(quests).toEqual([]);
  });

  it('odd paths (unicode, dotfiles, no extension, deep and long names) are handled', () => {
    const odd = [
      'README',
      '.github/workflows/ci.yml',
      'docs/日本語/ガイド.md',
      'src/ünïcödé/naïve.ts',
      `${'very-deep/'.repeat(30)}leaf.c`,
      `src/${'x'.repeat(240)}.py`,
      'Makefile',
      'a b/c d.js',
    ].map((path, index) => ({ path, size: 100 + index, sha: `s${String(index)}` }));
    const { model, layout, insights, report } = runPipeline(withFiles(odd));
    expect(model.buildings).toHaveLength(odd.length);
    expect(layout.lots).toHaveLength(odd.length);
    expect(insights.totals.files).toBe(odd.length);
    expect(report.coverage.analyzedFiles).toBe(0);
  });

  it('a malformed snapshot is rejected with an error, not half-read', () => {
    expect(() => readSnapshot({ v: 1 })).toThrow();
    expect(() => readSnapshot(null)).toThrow();
    expect(() => readSnapshot({ ...JSON.parse(expressJson), v: 99 })).toThrow();
  });
});
