import type { ArchitectureReport } from '../analysis/architecture/architecture.ts';
import { isSupportPath, looksGenerated } from '../analysis/architecture/paths.ts';
import type { ActivityData } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';

/**
 * City Quests: small exploration challenges built from a city's own data,
 * for getting to know an unfamiliar codebase. A quest is completed by
 * selecting the right building in the 3D city (or any of several).
 */
export type QuestId =
  'tallest' | 'connected' | 'largest-module' | 'cycle' | 'active-district' | 'isolated' | 'chain';

export const QUEST_ORDER: readonly QuestId[] = [
  'tallest',
  'connected',
  'largest-module',
  'active-district',
  'cycle',
  'isolated',
  'chain',
];

export interface Quest {
  readonly id: QuestId;
  /** Files that complete the quest (for a chain: the files in order, one step each). */
  readonly targets: readonly string[];
  /** Chains are walked file by file; other quests need any one target. */
  readonly ordered: boolean;
  /** Where to look: the module or folder of the answer. */
  readonly area: string;
  /** Numbers the prompt, hints and explanation quote. */
  readonly facts: Readonly<Record<string, number | string>>;
}

export interface QuestInput {
  readonly model: CityModel;
  readonly report: ArchitectureReport;
  readonly activity: ActivityData | null;
}

/** A hand-written file of today's city, not a block of merged files. */
function single(building: Building): boolean {
  return (
    building.atHead &&
    building.fileCount === 1 &&
    building.language.category !== 'binary' &&
    !looksGenerated(building.path)
  );
}

function folderOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/** The quests a city can offer; quests without data (no cycles, no activity…) are left out. */
export function planQuests({ model, report, activity }: QuestInput): Quest[] {
  const quests: Quest[] = [];
  const files = model.buildings.filter(single);

  const tallest = files
    .filter((building) => building.language.category === 'code' && !isSupportPath(building.path))
    .reduce<Building | null>(
      (best, building) => (!best || building.lines > best.lines ? building : best),
      null,
    );
  if (tallest) {
    quests.push({
      id: 'tallest',
      targets: [tallest.path],
      ordered: false,
      area: tallest.dir,
      facts: { file: tallest.path, lines: tallest.lines, exact: tallest.linesExact ? 1 : 0 },
    });
  }

  let connected: { path: string; importers: number } | null = null;
  for (const [path, facts] of report.fileFacts) {
    if (facts.layer === null || facts.importers < 2) continue;
    if (!connected || facts.importers > connected.importers)
      connected = { path, importers: facts.importers };
  }
  if (connected) {
    const hub = report.findings.find((f) => f.kind === 'hub' && f.subject === connected.path);
    quests.push({
      id: 'connected',
      targets: [connected.path],
      ordered: false,
      area: report.moduleOf.get(connected.path) ?? folderOf(connected.path),
      facts: {
        file: connected.path,
        importers: connected.importers,
        dependents: hub?.metrics.find((m) => m.id === 'dependents')?.value ?? connected.importers,
      },
    });
  }

  const largest = report.modules
    .filter((module) => !module.support && module.files > 1)
    .reduce<(typeof report.modules)[number] | null>(
      (best, module) => (!best || module.lines > best.lines ? module : best),
      null,
    );
  if (largest && report.modules.filter((module) => !module.support).length > 1) {
    const targets = [...report.moduleOf]
      .filter(([, module]) => module === largest.id)
      .map(([path]) => path);
    quests.push({
      id: 'largest-module',
      targets,
      ordered: false,
      area: largest.id,
      facts: {
        module: largest.id,
        files: largest.files,
        lines: largest.lines,
        layer: largest.layer ?? -1,
      },
    });
  }

  if (activity && activity.sampledCommits > 0) {
    const byFolder = new Map<string, number>();
    for (const [path, file] of activity.byPath) {
      const building = model.buildingByPath.get(path);
      if (!building || !single(building) || file.commits === 0) continue;
      byFolder.set(building.dir, (byFolder.get(building.dir) ?? 0) + file.commits);
    }
    let busiest: [string, number] | null = null;
    for (const entry of byFolder) {
      if (!busiest || entry[1] > busiest[1] || (entry[1] === busiest[1] && entry[0] < busiest[0]))
        busiest = entry;
    }
    if (busiest) {
      const [folder, commits] = busiest;
      quests.push({
        id: 'active-district',
        targets: files.filter((building) => building.dir === folder).map((b) => b.path),
        ordered: false,
        area: folder,
        facts: { folder, commits, sampled: activity.sampledCommits },
      });
    }
  }

  const cycle = report.findings.find((finding) => finding.kind === 'cycle');
  if (cycle) {
    quests.push({
      id: 'cycle',
      targets: cycle.files,
      ordered: false,
      area: cycle.modules[0] ?? folderOf(cycle.subject),
      facts: {
        count: cycle.files.length,
        loop: cycle.chain.join(' → '),
        cycles: report.summary.fileCycles,
      },
    });
  }

  const isolatedFiles = report.findings.find((finding) => finding.kind === 'isolated-files');
  const isolatedModule = report.findings.find((finding) => finding.kind === 'isolated-module');
  const isolated = isolatedModule ?? isolatedFiles;
  if (isolated && isolated.files.length > 0) {
    quests.push({
      id: 'isolated',
      targets: isolated.files,
      ordered: false,
      area: isolatedModule ? isolatedModule.subject : folderOf(isolated.files[0] ?? ''),
      facts: { count: isolated.files.length, module: isolatedModule?.subject ?? '' },
    });
  }

  const chain = report.findings.find((finding) => finding.kind === 'chain');
  if (chain && chain.chain.length >= 3) {
    const steps = chain.chain.slice(0, 6);
    quests.push({
      id: 'chain',
      targets: steps,
      ordered: true,
      area: report.moduleOf.get(steps[0] ?? '') ?? folderOf(steps[0] ?? ''),
      facts: {
        length: chain.chain.length,
        steps: steps.length,
        first: steps[0] ?? '',
        last: steps[steps.length - 1] ?? '',
      },
    });
  }

  return QUEST_ORDER.flatMap((id) => quests.filter((quest) => quest.id === id));
}

export interface QuestProgress {
  /** Steps already found (for chains), or 0/1. */
  readonly step: number;
  readonly done: boolean;
}

/** Advance a quest after the visitor selected `path`. */
export function checkQuest(quest: Quest, progress: QuestProgress, path: string): QuestProgress {
  if (progress.done) return progress;
  if (!quest.ordered) {
    return quest.targets.includes(path) ? { step: 1, done: true } : progress;
  }
  if (quest.targets[progress.step] !== path) return progress;
  const step = progress.step + 1;
  return { step, done: step >= quest.targets.length };
}

/** Saved progress for one repository: completed quests. */
export interface StoredQuests {
  readonly done: readonly QuestId[];
}

export function parseStoredQuests(raw: string | null): StoredQuests {
  if (raw === null) return { done: [] };
  try {
    const value = JSON.parse(raw) as { done?: unknown };
    const done = Array.isArray(value.done)
      ? value.done.filter((id): id is QuestId => QUEST_ORDER.some((known) => known === id))
      : [];
    return { done: [...new Set(done)] };
  } catch {
    return { done: [] };
  }
}
