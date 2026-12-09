import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import type { LanguageBytes, TreeFile } from '../github/types.ts';
import type { ActivityData } from './activity.ts';
import type { AgeInfo } from './age.ts';
import type { CiStatus } from './ci.ts';
import type { Building, CityModel } from './cityModel.ts';
import type { LanguageInfo } from './languages.ts';
import { detectLanguage, isGeneratedFile } from './languages.ts';

/** Entries per ranking. */
export const RANK_SIZE = 5;

const DAY = 86_400_000;

/**
 * Thresholds behind the health signals. They are rules of thumb, shown to
 * the visitor next to each signal, not a verdict on the project.
 */
export const HEALTH_RULES = {
  /** A head commit at most this many days old counts as recently active. */
  freshDays: 90,
  /** Share of code files that are tests. */
  testShare: 0.05,
  /** Share of sampled commits that are bug fixes. */
  fixShare: 0.4,
  /** Fewer sampled commits than this tell too little about fixes. */
  minSampledCommits: 10,
  /** Share of files untouched for a year. */
  dormantShare: 0.75,
} as const;

export interface InsightsInput {
  readonly model: CityModel;
  /** Today's files exactly as GitHub lists them (before any aggregation). */
  readonly files: readonly TreeFile[];
  readonly activity: ActivityData | null;
  readonly age: AgeInfo;
  /** Null until the source analysis has run (or when it failed). */
  readonly graph: DependencyGraph | null;
  readonly ci: CiStatus | null;
  /** Time of the head commit (epoch ms), when known. */
  readonly headTime: number | null;
  /** The moment the city describes: a gallery snapshot's date, or now. */
  readonly now: number;
  readonly archived: boolean;
  /** GitHub Linguist's bytes per language (the summary's language count). */
  readonly languages?: LanguageBytes;
}

export interface RankedItem {
  readonly target: 'building' | 'district';
  /** File path, or folder path (`''` for the repository root). */
  readonly path: string;
  readonly value: number;
  /** A second number for context (files changed, importers…). */
  readonly extra?: number;
  /** The value is estimated (line counts before exact counts arrive). */
  readonly estimated?: boolean;
}

export type RankingId =
  | 'tallest'
  | 'largest'
  | 'districts'
  | 'active'
  | 'neighborhoods'
  | 'connected'
  | 'hotspots'
  | 'abandoned';

export interface Ranking {
  readonly id: RankingId;
  /** Null while the data behind it is unavailable (still loading, or failed). */
  readonly items: readonly RankedItem[] | null;
}

export interface LanguageShare {
  readonly info: LanguageInfo;
  readonly files: number;
  readonly lines: number;
  /** Share of all text lines (0–1). */
  readonly share: number;
}

/** Files whose newest sampled change was the same commit. */
export interface RecentChange {
  readonly time: number;
  readonly message: string;
  readonly author: string | null;
  /** Up to three of today's files, largest first. */
  readonly paths: readonly string[];
  /** How many of today's files this commit changed last. */
  readonly files: number;
}

export type HealthId = 'ci' | 'freshness' | 'tests' | 'docs' | 'fixes' | 'dormancy';
export type HealthLevel = 'good' | 'watch' | 'unknown';

export interface HealthSignal {
  readonly id: HealthId;
  readonly level: HealthLevel;
  /** Days, a share (0–1) or a count depending on the signal; null when unknown. */
  readonly value: number | null;
  /** Freshness only: the repository is archived. */
  readonly archived?: boolean;
}

export interface CityTotals {
  readonly files: number;
  readonly directories: number;
  /** Lines of text files (exact where analyzed, estimated from size otherwise). */
  readonly lines: number;
  readonly linesEstimated: boolean;
  readonly languages: number;
  readonly bytes: number;
}

export interface CityInsights {
  readonly totals: CityTotals;
  /** Text languages by lines, largest first. */
  readonly languages: readonly LanguageShare[];
  readonly rankings: readonly Ranking[];
  /** Null without commit activity. */
  readonly recent: readonly RecentChange[] | null;
  readonly health: readonly HealthSignal[];
}

const TEST_DIR = /(?:^|\/)(?:tests?|__tests__|specs?|e2e|testing)\//i;
const TEST_NAME = /[._-](?:test|spec)s?\.[a-z0-9]+$|(?:^|\/)test_[^/]+\.py$/i;
const TEST_CLASS = /[a-z0-9](?:Tests?|Spec)\.(?:java|kt|cs|swift|scala|php|groovy)$/;
const README = /^readme(?:\.[a-z0-9]+)?$/i;

/** Is this file a test (by folder or naming convention)? */
export function isTestPath(path: string): boolean {
  return TEST_DIR.test(path) || TEST_NAME.test(path) || TEST_CLASS.test(path);
}

/** Every folder that contains a file, at any depth (the root not included). */
export function countDirectories(files: readonly TreeFile[]): number {
  const dirs = new Set<string>();
  for (const file of files) {
    let slash = file.path.lastIndexOf('/');
    while (slash > 0) {
      const dir = file.path.slice(0, slash);
      // Its ancestors were added together with it.
      if (dirs.has(dir)) break;
      dirs.add(dir);
      slash = dir.lastIndexOf('/');
    }
  }
  return dirs.size;
}

/**
 * The first `size` items in `compare` order, in one pass: keeping a short
 * sorted list beats sorting a whole city (tens of thousands of buildings)
 * to read five entries.
 */
function top<T>(items: Iterable<T>, compare: (a: T, b: T) => number, size = RANK_SIZE): T[] {
  const best: T[] = [];
  for (const item of items) {
    const last = best[best.length - 1];
    if (best.length === size && last !== undefined && compare(item, last) >= 0) continue;
    let index = best.length;
    while (index > 0) {
      const previous = best[index - 1];
      if (previous === undefined || compare(item, previous) >= 0) break;
      index--;
    }
    best.splice(index, 0, item);
    if (best.length > size) best.pop();
  }
  return best;
}

function byPath(a: { path: string }, b: { path: string }): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

/**
 * A single, hand-written text file of today's city. Unknown formats count
 * only once their lines were actually counted: an estimate from the size of
 * what may be a binary file (a design file, a database) means nothing.
 */
function isReadable(building: Building): boolean {
  return (
    building.atHead &&
    building.fileCount === 1 &&
    building.language.category !== 'binary' &&
    (building.linesExact || building.language.name !== 'Other') &&
    !isGeneratedFile(building.path)
  );
}

function rankDistricts(totals: Map<string, { value: number; extra: number }>): RankedItem[] {
  return top(
    [...totals].map(([path, { value, extra }]) => ({
      target: 'district' as const,
      path,
      value,
      extra,
    })),
    (a, b) => b.value - a.value || b.extra - a.extra || byPath(a, b),
  );
}

function computeTotals(input: InsightsInput, head: readonly Building[]): CityTotals {
  let lines = 0;
  let linesEstimated = false;
  const languages = new Set<string>();
  for (const building of head) {
    if (building.language.category === 'binary') continue;
    lines += building.lines * building.fileCount;
    if (!building.linesExact) linesEstimated = true;
    if (building.language.name !== 'Other') languages.add(building.language.name);
  }
  const linguist = Object.keys(input.languages ?? {}).length;
  return {
    files: input.files.length,
    directories: countDirectories(input.files),
    lines: Math.round(lines),
    linesEstimated,
    languages: linguist > 0 ? linguist : languages.size,
    bytes: input.files.reduce((sum, file) => sum + file.size, 0),
  };
}

function languageShares(head: readonly Building[]): LanguageShare[] {
  const stats = new Map<string, { info: LanguageInfo; files: number; lines: number }>();
  let total = 0;
  for (const building of head) {
    if (building.language.category === 'binary') continue;
    const lines = building.lines * building.fileCount;
    const stat = stats.get(building.language.name) ?? {
      info: building.language,
      files: 0,
      lines: 0,
    };
    stat.files += building.fileCount;
    stat.lines += lines;
    stats.set(building.language.name, stat);
    total += lines;
  }
  return [...stats.values()]
    .map((stat) => ({ ...stat, lines: Math.round(stat.lines), share: stat.lines / (total || 1) }))
    .sort((a, b) => b.lines - a.lines || b.files - a.files);
}

function activityRankings(
  model: CityModel,
  activity: ActivityData | null,
): { active: RankedItem[] | null; neighborhoods: RankedItem[] | null } {
  if (!activity) return { active: null, neighborhoods: null };
  const active: RankedItem[] = [];
  const folders = new Map<string, { value: number; extra: number }>();
  for (const [path, file] of activity.byPath) {
    // Lockfiles change with every dependency bump; they are not where the work happens.
    if (file.commits <= 0 || isGeneratedFile(path)) continue;
    const building = model.buildingForFile.get(path);
    if (!building?.atHead) continue;
    if (building.fileCount === 1) {
      active.push({ target: 'building', path, value: file.commits, extra: file.churn });
    }
    const folder = folders.get(building.dir) ?? { value: 0, extra: 0 };
    folder.value += file.commits;
    folder.extra += 1;
    folders.set(building.dir, folder);
  }
  return {
    active: top(
      active,
      (a, b) => b.value - a.value || (b.extra ?? 0) - (a.extra ?? 0) || byPath(a, b),
    ),
    neighborhoods: rankDistricts(folders),
  };
}

function graphRankings(
  model: CityModel,
  graph: DependencyGraph | null,
): { connected: RankedItem[] | null; hotspots: RankedItem[] | null } {
  if (!graph) return { connected: null, hotspots: null };
  const connected: RankedItem[] = [];
  const hotspots: RankedItem[] = [];
  const ids = new Set([...graph.outgoing.keys(), ...graph.incoming.keys()]);
  for (const id of ids) {
    const building = model.buildings[id];
    if (!building?.atHead || building.fileCount !== 1) continue;
    const importers = graph.incoming.get(id)?.length ?? 0;
    const imports = graph.outgoing.get(id)?.length ?? 0;
    connected.push({
      target: 'building',
      path: building.path,
      value: importers + imports,
      extra: importers,
    });
    if (importers > 0) hotspots.push({ target: 'building', path: building.path, value: importers });
  }
  return {
    connected: top(connected, (a, b) => b.value - a.value || byPath(a, b)),
    hotspots: top(hotspots, (a, b) => b.value - a.value || byPath(a, b)),
  };
}

function recentChanges(model: CityModel, activity: ActivityData | null): RecentChange[] | null {
  if (!activity) return null;
  const groups = new Map<string, { change: RecentChange; files: Building[] }>();
  for (const [path, file] of activity.byPath) {
    if (file.lastChange === null) continue;
    const building = model.buildingByPath.get(path);
    if (!building?.atHead || building.fileCount !== 1) continue;
    const key = `${String(file.lastChange)}\u0000${file.lastMessage ?? ''}\u0000${file.lastAuthor ?? ''}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        change: {
          time: file.lastChange,
          message: file.lastMessage ?? '',
          author: file.lastAuthor,
          paths: [],
          files: 0,
        },
        files: [],
      };
      groups.set(key, group);
    }
    group.files.push(building);
  }
  return top(
    [...groups.values()].map(({ change, files }) => ({
      ...change,
      files: files.length,
      paths: files
        .sort((a, b) => b.size - a.size || byPath(a, b))
        .slice(0, 3)
        .map((building) => building.path),
    })),
    (a, b) => b.time - a.time || a.message.localeCompare(b.message),
  );
}

function healthSignals(input: InsightsInput, headFiles: number): HealthSignal[] {
  const { ci, activity, age } = input;
  const signals: HealthSignal[] = [];

  signals.push({
    id: 'ci',
    level: ci?.state === 'passing' ? 'good' : ci?.state === 'failing' ? 'watch' : 'unknown',
    value: null,
  });

  if (input.headTime === null) {
    signals.push({ id: 'freshness', level: 'unknown', value: null, archived: input.archived });
  } else {
    const days = Math.max(0, Math.floor((input.now - input.headTime) / DAY));
    signals.push({
      id: 'freshness',
      level: !input.archived && days <= HEALTH_RULES.freshDays ? 'good' : 'watch',
      value: days,
      archived: input.archived,
    });
  }

  let code = 0;
  let tests = 0;
  let docs = 0;
  let readme = false;
  for (const file of input.files) {
    const category = detectLanguage(file.path).category;
    if (category === 'code') {
      code++;
      if (isTestPath(file.path)) tests++;
    } else if (category === 'docs') {
      docs++;
    }
    if (README.test(file.path)) readme = true;
  }
  const testShare = code === 0 ? null : tests / code;
  signals.push({
    id: 'tests',
    level: testShare === null ? 'unknown' : testShare >= HEALTH_RULES.testShare ? 'good' : 'watch',
    value: testShare,
  });
  signals.push({ id: 'docs', level: readme ? 'good' : 'watch', value: docs });

  if (!activity || activity.sampledCommits < HEALTH_RULES.minSampledCommits) {
    signals.push({ id: 'fixes', level: 'unknown', value: null });
  } else {
    const share = activity.fixCommitsSampled / activity.sampledCommits;
    signals.push({
      id: 'fixes',
      level: share < HEALTH_RULES.fixShare ? 'good' : 'watch',
      value: share,
    });
  }

  if (age.probeDate === null || headFiles === 0) {
    signals.push({ id: 'dormancy', level: 'unknown', value: null });
  } else {
    const share = age.abandoned.size / headFiles;
    signals.push({
      id: 'dormancy',
      level: share <= HEALTH_RULES.dormantShare ? 'good' : 'watch',
      value: share,
    });
  }
  return signals;
}

/** Everything the insights panel shows, derived from data already loaded. */
export function computeInsights(input: InsightsInput): CityInsights {
  const { model, age } = input;
  const head = model.buildings.filter((building) => building.atHead);
  const readable = head.filter(isReadable);

  const districts = new Map<string, { value: number; extra: number }>();
  for (const building of head) {
    const folder = districts.get(building.dir) ?? { value: 0, extra: 0 };
    folder.value += building.fileCount;
    folder.extra += building.lines * building.fileCount;
    districts.set(building.dir, folder);
  }
  const { active, neighborhoods } = activityRankings(model, input.activity);
  const { connected, hotspots } = graphRankings(model, input.graph);
  const abandoned =
    age.probeDate === null
      ? null
      : top(
          readable.filter((building) => age.abandoned.has(building.path)),
          (a, b) => b.lines - a.lines || byPath(a, b),
        ).map((building): RankedItem => ({
          target: 'building',
          path: building.path,
          value: building.lines,
          estimated: !building.linesExact,
        }));

  const rankings: Ranking[] = [
    {
      id: 'tallest',
      items: top(readable, (a, b) => b.lines - a.lines || byPath(a, b)).map((building) => ({
        target: 'building',
        path: building.path,
        value: building.lines,
        estimated: !building.linesExact,
      })),
    },
    {
      id: 'largest',
      items: top(
        head.filter((building) => building.fileCount === 1),
        (a, b) => b.size - a.size || byPath(a, b),
      ).map((building) => ({ target: 'building', path: building.path, value: building.size })),
    },
    { id: 'districts', items: rankDistricts(districts) },
    { id: 'active', items: active },
    { id: 'neighborhoods', items: neighborhoods },
    { id: 'connected', items: connected },
    { id: 'hotspots', items: hotspots },
    { id: 'abandoned', items: abandoned },
  ];

  return {
    totals: computeTotals(input, head),
    languages: languageShares(head),
    rankings,
    recent: recentChanges(model, input.activity),
    health: healthSignals(input, input.files.length),
  };
}

/** Signals that look healthy, out of those that could be judged. */
export function healthScore(signals: readonly HealthSignal[]): { good: number; known: number } {
  const known = signals.filter((signal) => signal.level !== 'unknown');
  return { good: known.filter((signal) => signal.level === 'good').length, known: known.length };
}
