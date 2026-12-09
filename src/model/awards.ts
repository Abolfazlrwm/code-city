import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import type { ActivityData } from './activity.ts';
import type { AgeInfo } from './age.ts';
import type { CityModel } from './cityModel.ts';
import { languageStats } from './cityModel.ts';
import { fireLevel } from './glow.ts';
import type { LanguageBytes } from '../github/types.ts';
import { isGeneratedFile } from './languages.ts';

export interface CityStats {
  /** Files in the repository today. */
  readonly files: number;
  /** Lines of today's files (exact where known, estimated otherwise). */
  readonly lines: number;
  readonly languages: number;
  readonly topLanguage: string | null;
  readonly tallest: { readonly path: string; readonly lines: number } | null;
  /** The folder with the most files directly inside it. */
  readonly biggestDistrict: { readonly path: string; readonly files: number } | null;
  /** Share (0–1) of today's files unchanged for over a year; null without age data. */
  readonly ghostTownScore: number | null;
  readonly fires: number;
  readonly hottest: { readonly path: string; readonly fixes: number } | null;
  readonly ruins: number;
  readonly roads: number;
  readonly busiestCrossroads: { readonly path: string; readonly importers: number } | null;
  readonly liveliest: { readonly path: string; readonly commits: number } | null;
}

export interface StatsInput {
  readonly model: CityModel;
  readonly activity: ActivityData;
  readonly age: AgeInfo;
  readonly graph: DependencyGraph;
  /** GitHub Linguist's bytes per language; preferred over file-extension counts. */
  readonly languages?: LanguageBytes;
}

/** Headline numbers for a city (only today's files count, ruins are counted apart). */
export function computeCityStats(input: StatsInput): CityStats {
  const { model, activity, age, graph } = input;
  let files = 0;
  let lines = 0;
  let ruins = 0;
  let tallest: CityStats['tallest'] = null;
  const perFolder = new Map<string, number>();
  for (const building of model.buildings) {
    if (!building.atHead) {
      ruins++;
      continue;
    }
    files += building.fileCount;
    lines += building.lines * building.fileCount;
    perFolder.set(building.dir, (perFolder.get(building.dir) ?? 0) + building.fileCount);
    if (
      building.fileCount === 1 &&
      building.language.category !== 'binary' &&
      !isGeneratedFile(building.path) &&
      (!tallest || building.lines > tallest.lines)
    ) {
      tallest = { path: building.path, lines: building.lines };
    }
  }

  let biggestDistrict: CityStats['biggestDistrict'] = null;
  for (const [path, count] of perFolder) {
    if (!biggestDistrict || count > biggestDistrict.files) {
      biggestDistrict = { path, files: count };
    }
  }

  let fires = 0;
  let hottest: CityStats['hottest'] = null;
  let liveliest: CityStats['liveliest'] = null;
  for (const [path, fileActivity] of activity.byPath) {
    if (fireLevel(fileActivity.fixes) > 0) {
      fires++;
    }
    if (fileActivity.fixes > 0 && (!hottest || fileActivity.fixes > hottest.fixes)) {
      hottest = { path, fixes: fileActivity.fixes };
    }
    if (fileActivity.commits > 0 && (!liveliest || fileActivity.commits > liveliest.commits)) {
      liveliest = { path, commits: fileActivity.commits };
    }
  }

  let busiestCrossroads: CityStats['busiestCrossroads'] = null;
  for (const [id, importers] of graph.incoming) {
    const building = model.buildings[id];
    if (building && (!busiestCrossroads || importers.length > busiestCrossroads.importers)) {
      busiestCrossroads = { path: building.path, importers: importers.length };
    }
  }

  // Prefer GitHub's own language statistics (programming languages by bytes), like the summary.
  const linguist = Object.entries(input.languages ?? {}).sort((a, b) => b[1] - a[1]);
  const byExtension = languageStats(model).filter(
    (stat) => stat.info.category !== 'binary' && stat.info.name !== 'Other',
  );
  const languageCount = linguist.length > 0 ? linguist.length : byExtension.length;
  const topLanguage = linguist[0]?.[0] ?? byExtension[0]?.info.name ?? null;
  return {
    files,
    lines: Math.round(lines),
    languages: languageCount,
    topLanguage,
    tallest,
    biggestDistrict,
    ghostTownScore: age.probeDate === null || files === 0 ? null : age.abandoned.size / files,
    fires,
    hottest,
    ruins,
    roads: graph.edges.length,
    busiestCrossroads,
    liveliest,
  };
}

export type AwardId =
  'tallest' | 'district' | 'ghost' | 'fire' | 'crossroads' | 'lively' | 'polyglot';

/** A playful superlative with the data behind it (labels are localized by the UI). */
export interface Award {
  readonly id: AwardId;
  readonly icon: string;
  /** What wins: a path, a folder or a number. */
  readonly subject: string;
  /** The number behind it. */
  readonly value: number;
}

/** The awards a city has data for, in display order. */
export function cityAwards(stats: CityStats): Award[] {
  const awards: Award[] = [];
  if (stats.tallest) {
    awards.push({
      id: 'tallest',
      icon: '🏙️',
      subject: stats.tallest.path,
      value: stats.tallest.lines,
    });
  }
  if (stats.biggestDistrict) {
    awards.push({
      id: 'district',
      icon: '🏘️',
      subject: stats.biggestDistrict.path === '' ? '/' : `${stats.biggestDistrict.path}/`,
      value: stats.biggestDistrict.files,
    });
  }
  if (stats.ghostTownScore !== null) {
    awards.push({
      id: 'ghost',
      icon: '👻',
      subject: '',
      value: Math.round(stats.ghostTownScore * 100),
    });
  }
  if (stats.hottest && stats.hottest.fixes >= 2) {
    awards.push({
      id: 'fire',
      icon: '🔥',
      subject: stats.hottest.path,
      value: stats.hottest.fixes,
    });
  }
  if (stats.busiestCrossroads) {
    awards.push({
      id: 'crossroads',
      icon: '🚦',
      subject: stats.busiestCrossroads.path,
      value: stats.busiestCrossroads.importers,
    });
  }
  if (stats.liveliest && stats.liveliest.commits > 1) {
    awards.push({
      id: 'lively',
      icon: '🏗️',
      subject: stats.liveliest.path,
      value: stats.liveliest.commits,
    });
  }
  if (stats.languages >= 3) {
    awards.push({
      id: 'polyglot',
      icon: '🌐',
      subject: stats.topLanguage ?? '',
      value: stats.languages,
    });
  }
  return awards;
}
