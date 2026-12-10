import type { RepoRef } from '../github/repoRef.ts';
import type { TreeFile } from '../github/types.ts';
import type { DirNode } from './fileTree.ts';
import { buildFileTree, collapseSingleChildChains } from './fileTree.ts';
import type { LanguageInfo } from './languages.ts';
import { detectLanguage, estimateLines } from './languages.ts';
import { footprintArea } from './metrics.ts';

/** One building: a file, or a block of a folder's smallest files when capped. */
export interface Building {
  readonly id: number;
  /** File path; for aggregated blocks `<folder>/…`. */
  readonly path: string;
  readonly name: string;
  readonly dir: string;
  readonly language: LanguageInfo;
  /** Bytes (sum for blocks). */
  readonly size: number;
  readonly sha: string;
  /** Number of files represented (1 for an ordinary building). */
  readonly fileCount: number;
  /** Footprint area, fixed for the lifetime of the model (layout input). */
  readonly footprint: number;
  /** Best known line count; estimated from size until exact counts arrive. */
  lines: number;
  linesExact: boolean;
  /**
   * False for files that only exist in history (time travel lays out every
   * file that ever existed; deleted ones have an empty SHA).
   */
  readonly atHead: boolean;
}

export interface LanguageStat {
  readonly info: LanguageInfo;
  files: number;
  lines: number;
}

export interface CityModel {
  readonly repo: RepoRef;
  readonly buildings: Building[];
  /** Folder hierarchy over building paths (single-child chains collapsed). */
  readonly tree: DirNode;
  readonly buildingByPath: ReadonlyMap<string, Building>;
  /** Building for every original file path, including files merged into blocks. */
  readonly buildingForFile: ReadonlyMap<string, Building>;
  /** Files in the repository before any aggregation. */
  readonly totalFiles: number;
  /** Files merged into blocks because of the building cap. */
  readonly aggregatedFiles: number;
}

export interface CityModelOptions {
  /** Upper bound for the number of buildings (keeps huge repos smooth). */
  readonly maxBuildings: number;
}

export const DEFAULT_MAX_BUILDINGS = 30_000;

function parentDir(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/**
 * Merge the smallest files first. A second member of a bucket costs one
 * fewer building; stop as soon as the city fits. If there are more leaf
 * directories than available lots, progressively group by parent directory.
 * The root is always a valid last bucket, even in a tree of singleton dirs.
 */
export function planAggregation(
  files: readonly TreeFile[],
  maxBuildings: number,
): Map<string, number[]> {
  if (!Number.isSafeInteger(maxBuildings) || maxBuildings < 1) {
    throw new RangeError('The building budget must be a positive integer');
  }
  const groups = new Map<string, number[]>();
  if (files.length <= maxBuildings) return groups;

  let folders = files.map((file) => parentDir(file.path));
  while (new Set(folders).size > maxBuildings) {
    folders = folders.map(parentDir);
  }
  const order = files.map((_, i) => i);
  order.sort((a, b) => (files[a]?.size ?? 0) - (files[b]?.size ?? 0) || a - b);

  let buildings = files.length;
  for (const index of order) {
    const folder = folders[index] ?? '';
    const bucket = groups.get(folder);
    if (!bucket) {
      groups.set(folder, [index]);
      continue;
    }
    bucket.push(index);
    buildings--;
    if (buildings <= maxBuildings) break;
  }
  // Singletons stay individual files, not blocks.
  for (const [folder, bucket] of groups) {
    if (bucket.length < 2) groups.delete(folder);
  }
  return groups;
}

/** Turn a repository tree into buildings (one per file, or blocks when capped). */
export function buildCityModel(
  repo: RepoRef,
  files: readonly TreeFile[],
  options: CityModelOptions = { maxBuildings: DEFAULT_MAX_BUILDINGS },
): CityModel {
  const aggregation = planAggregation(files, options.maxBuildings);
  const merged = new Set<number>();
  for (const list of aggregation.values()) {
    for (const index of list) {
      merged.add(index);
    }
  }

  const buildings: Building[] = [];
  files.forEach((file, index) => {
    if (merged.has(index)) {
      return;
    }
    const language = detectLanguage(file.path);
    buildings.push({
      id: buildings.length,
      path: file.path,
      name: file.path.slice(file.path.lastIndexOf('/') + 1),
      dir: parentDir(file.path),
      language,
      size: file.size,
      sha: file.sha,
      fileCount: 1,
      footprint: footprintArea(file.size, language),
      lines: estimateLines(file.size, language),
      linesExact: false,
      atHead: file.sha !== '',
    });
  });

  const buildingForFile = new Map<string, Building>(buildings.map((b) => [b.path, b]));
  for (const [dir, list] of aggregation) {
    const members = list.map((index) => files[index]).filter((file) => file !== undefined);
    // A block standing today describes today's files; files that only exist in
    // history (time travel) still reserve room in its footprint.
    const standing = members.filter((file) => file.sha !== '');
    const counted = standing.length > 0 ? standing : members;
    const size = counted.reduce((sum, file) => sum + file.size, 0);
    const languages = new Map<string, { info: LanguageInfo; count: number }>();
    let lines = 0;
    for (const file of counted) {
      const info = detectLanguage(file.path);
      const entry = languages.get(info.name) ?? { info, count: 0 };
      entry.count++;
      languages.set(info.name, entry);
      lines += estimateLines(file.size, info);
    }
    let footprint = 0;
    for (const file of members) footprint += footprintArea(file.size, detectLanguage(file.path));
    const dominant = [...languages.values()].sort((a, b) => b.count - a.count)[0];
    const path = dir === '' ? '…' : `${dir}/…`;
    const block: Building = {
      id: buildings.length,
      path,
      name: '…',
      dir,
      language: dominant?.info ?? detectLanguage(''),
      size,
      sha: '',
      fileCount: counted.length,
      footprint,
      // A block is as tall as an average member, not the sum of them.
      lines: Math.round(lines / Math.max(1, counted.length)),
      linesExact: false,
      atHead: standing.length > 0,
    };
    buildings.push(block);
    for (const file of members) {
      buildingForFile.set(file.path, block);
    }
  }

  const tree = collapseSingleChildChains(buildFileTree(buildings.map((b) => b.path)));
  return {
    repo,
    buildings,
    tree,
    buildingByPath: new Map(buildings.map((b) => [b.path, b])),
    buildingForFile,
    totalFiles: files.length,
    aggregatedFiles: merged.size,
  };
}

/** Per-language totals of today's buildings, largest first. */
export function languageStats(model: CityModel): LanguageStat[] {
  const stats = new Map<string, LanguageStat>();
  for (const building of model.buildings) {
    if (!building.atHead) {
      continue;
    }
    const stat = stats.get(building.language.name) ?? {
      info: building.language,
      files: 0,
      lines: 0,
    };
    stat.files += building.fileCount;
    stat.lines += building.lines * building.fileCount;
    stats.set(building.language.name, stat);
  }
  return [...stats.values()].sort((a, b) => b.files - a.files || b.lines - a.lines);
}
