import { describe, expect, it } from 'vitest';
import expressJson from '../../public/gallery/expressjs__express.json?raw';
import { analyzeArchitecture } from '../analysis/architecture/architecture.ts';
import { applyExactLines } from '../analysis/cityAnalysis.ts';
import type { ActivityData, FileActivity } from '../model/activity.ts';
import { buildCityModel } from '../model/cityModel.ts';
import { readSnapshot } from '../snapshot/snapshot.ts';
import type { QuestId, QuestInput } from './quests.ts';
import { checkQuest, parseStoredQuests, planQuests } from './quests.ts';

const imports: Record<string, string[]> = {
  'src/app/main.ts': ['src/core/a.ts'],
  'src/core/a.ts': ['src/core/b.ts', 'src/util/log.ts'],
  'src/core/b.ts': ['src/core/c.ts', 'src/util/log.ts'],
  'src/core/c.ts': ['src/util/log.ts'],
  'src/ui/x.ts': ['src/ui/y.ts', 'src/util/log.ts'],
  'src/ui/y.ts': ['src/ui/x.ts'],
  'src/util/log.ts': [],
  'src/legacy/old.ts': [],
};

function activity(files: Record<string, Partial<FileActivity>>): ActivityData {
  return {
    byPath: new Map(
      Object.entries(files).map(([path, partial]) => [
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
    windowCommits: 10,
    sampledCommits: 10,
    fixCommitsSampled: 0,
    removed: [],
  };
}

function input(): QuestInput {
  const paths = Object.keys(imports);
  const files = paths.map((path, i) => ({
    path,
    size: path === 'src/core/b.ts' ? 9000 : 600,
    sha: (i + 1).toString(16).padStart(12, '0'),
  }));
  const analysis = {
    lines: new Map(paths.map((path) => [path, path === 'src/core/b.ts' ? 300 : 20])),
    edges: Object.entries(imports).flatMap(([from, targets]) =>
      targets.map((to): [string, string] => [from, to]),
    ),
    analyzedFiles: paths.length,
    failed: false,
  };
  const model = buildCityModel({ owner: 'o', name: 'r' }, files);
  applyExactLines(model, analysis.lines);
  const sampled = activity({
    'src/ui/x.ts': { commits: 3 },
    'src/ui/y.ts': { commits: 2 },
    'src/core/a.ts': { commits: 1 },
  });
  return {
    model,
    report: analyzeArchitecture({ files, analysis, activity: sampled }),
    activity: sampled,
  };
}

describe('planQuests', () => {
  const quests = planQuests(input());
  const quest = (id: QuestId) => quests.find((q) => q.id === id);

  it('offers quests in a fixed order, built from the city’s data', () => {
    expect(quests.map((q) => q.id)).toEqual([
      'tallest',
      'connected',
      'largest-module',
      'active-district',
      'cycle',
      'isolated',
      'chain',
    ]);
  });

  it('points each quest at real files', () => {
    expect(quest('tallest')?.targets).toEqual(['src/core/b.ts']);
    expect(quest('connected')).toMatchObject({
      targets: ['src/util/log.ts'],
      facts: { importers: 4 },
    });
    expect(quest('largest-module')?.area).toBe('src/core');
    expect(quest('active-district')).toMatchObject({ area: 'src/ui', facts: { commits: 5 } });
    expect([...(quest('cycle')?.targets ?? [])].sort()).toEqual(['src/ui/x.ts', 'src/ui/y.ts']);
    expect(quest('isolated')?.targets).toContain('src/legacy/old.ts');
    expect(quest('chain')).toMatchObject({
      ordered: true,
      targets: [
        'src/app/main.ts',
        'src/core/a.ts',
        'src/core/b.ts',
        'src/core/c.ts',
        'src/util/log.ts',
      ],
    });
  });

  it('leaves out quests the data cannot support', () => {
    const base = input();
    const flat = planQuests({ ...base, activity: null });
    expect(flat.some((q) => q.id === 'active-district')).toBe(false);
    const empty = planQuests({
      model: buildCityModel({ owner: 'o', name: 'r' }, []),
      report: analyzeArchitecture({ files: [], analysis: null, activity: null }),
      activity: null,
    });
    expect(empty).toEqual([]);
  });

  it('works on a real gallery city', () => {
    const restored = readSnapshot(JSON.parse(expressJson));
    const model = buildCityModel(restored.data.ref, restored.data.tree.files);
    if (restored.analysis) applyExactLines(model, restored.analysis.lines);
    const report = analyzeArchitecture({
      files: restored.data.tree.files,
      analysis: restored.analysis,
      activity: restored.activity,
    });
    const real = planQuests({ model, report, activity: restored.activity });
    expect(real.find((q) => q.id === 'chain')?.targets[0]).toBe('index.js');
    for (const quest of real) {
      for (const target of quest.targets)
        expect(model.buildingForFile.has(target), target).toBe(true);
    }
  });
});

describe('checkQuest', () => {
  const quests = planQuests(input());

  it('completes a quest when any target is selected', () => {
    const cycle = quests.find((q) => q.id === 'cycle');
    if (!cycle) throw new Error('missing quest');
    expect(checkQuest(cycle, { step: 0, done: false }, 'src/core/a.ts')).toEqual({
      step: 0,
      done: false,
    });
    expect(checkQuest(cycle, { step: 0, done: false }, 'src/ui/y.ts')).toEqual({
      step: 1,
      done: true,
    });
  });

  it('walks a chain one file at a time, in order', () => {
    const chain = quests.find((q) => q.id === 'chain');
    if (!chain) throw new Error('missing quest');
    let progress = { step: 0, done: false };
    progress = checkQuest(chain, progress, 'src/core/a.ts');
    expect(progress.step).toBe(0);
    for (const path of chain.targets) progress = checkQuest(chain, progress, path);
    expect(progress).toEqual({ step: chain.targets.length, done: true });
  });
});

describe('parseStoredQuests', () => {
  it('reads saved progress and ignores anything unexpected', () => {
    expect(parseStoredQuests('{"done":["cycle","cycle","nope",3]}')).toEqual({ done: ['cycle'] });
    expect(parseStoredQuests('not json')).toEqual({ done: [] });
    expect(parseStoredQuests(null)).toEqual({ done: [] });
  });
});
