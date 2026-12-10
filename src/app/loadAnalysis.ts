import { analyzeFile } from '../analysis/analyzeFile.ts';
import type { FileAnalysis } from '../analysis/dependencyGraph.ts';
import type { ImportRef } from '../analysis/imports.ts';
import type { GoModule, JsPackage } from '../analysis/resolve.ts';
import { dirname, parseGoModule, parsePackageJson } from '../analysis/resolve.ts';
import type { TieredCache } from '../github/cache.ts';
import type { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import { repoKey } from '../github/repoRef.ts';
import type { TreeFile } from '../github/types.ts';
import type { ActivityData } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { mapWithConcurrency } from '../util/semaphore.ts';

export interface AnalysisOptions {
  /** Most files downloaded per city (raw downloads do not use API quota, but be polite). */
  readonly maxFiles: number;
  /** Larger files are usually generated or minified; their size estimate is kept. */
  readonly maxBytes: number;
  readonly concurrency: number;
}

export const DEFAULT_ANALYSIS: AnalysisOptions = {
  maxFiles: 600,
  maxBytes: 300_000,
  concurrency: 8,
};

export interface AnalysisResult {
  /** Analyses by file path (downloaded now or reused from the cache). */
  readonly analyses: ReadonlyMap<string, FileAnalysis>;
  readonly goModules: readonly GoModule[];
  readonly jsPackages: readonly JsPackage[];
  readonly downloaded: number;
  readonly cached: number;
  readonly failed: number;
  /** Files that were eligible for analysis in total (selected or not). */
  readonly eligible: number;
}

/**
 * What is persisted per repository, keyed by blob SHA and analyzer language so unchanged files are
 * never refetched: [lines, imports, branches (-1: no rules for the language)].
 * Entries cached before branches were counted have two items and are refreshed.
 */
interface StoredAnalysis {
  files: Record<string, [number, ImportRef[], number] | [number, ImportRef[]] | null>;
  meta: Record<string, string>;
}

const SKIP_PATH = /(?:^|\/)(?:node_modules|bower_components)\/|\.min\.(?:js|css)$|\.bundle\.js$/;

function topFolder(path: string): string {
  const slash = path.indexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/**
 * Choose which files to download: import-capable code first, recently active
 * files next, bigger files slightly preferred; then round-robin across
 * top-level folders so every part of the city gets roads.
 */
export function selectFilesForAnalysis(
  model: CityModel,
  activity: ActivityData,
  options: AnalysisOptions,
): { selected: Building[]; eligible: number } {
  const scored: { building: Building; score: number }[] = [];
  for (const building of model.buildings) {
    const category = building.language.category;
    if (
      building.fileCount !== 1 ||
      !building.atHead ||
      building.size > options.maxBytes ||
      building.size === 0 ||
      (category !== 'code' && category !== 'markup') ||
      SKIP_PATH.test(building.path)
    ) {
      continue;
    }
    const recent = activity.byPath.get(building.path);
    let score = building.language.importFamily === null ? 0 : 4;
    score += category === 'code' ? 2 : 0;
    if ((recent?.lastChange ?? null) !== null) {
      score += 3;
    } else if ((recent?.changedSince ?? null) !== null) {
      score += 1.5;
    }
    score += Math.log2(building.size + 1) / 4;
    scored.push({ building, score });
  }

  const groups = new Map<string, { building: Building; score: number }[]>();
  for (const entry of scored) {
    const key = topFolder(entry.building.path);
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  const queues = [...groups.values()].map((group) =>
    group.sort((a, b) => b.score - a.score || a.building.path.localeCompare(b.building.path)),
  );
  // Folders whose best file matters most go first in every round.
  queues.sort((a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0));
  const selected: Building[] = [];
  for (let round = 0; selected.length < options.maxFiles; round++) {
    let progressed = false;
    for (const queue of queues) {
      const entry = queue[round];
      if (entry && selected.length < options.maxFiles) {
        selected.push(entry.building);
        progressed = true;
      }
    }
    if (!progressed) {
      break;
    }
  }
  return { selected, eligible: scored.length };
}

/** Keep only what resolution needs from a go.mod / package.json. */
function metadataEssentials(path: string, text: string): string {
  if (path.endsWith('go.mod')) {
    const module = parseGoModule(text);
    return module === null ? '' : `module ${module}`;
  }
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const keep: Record<string, unknown> = {};
    for (const key of ['name', 'source', 'module', 'main', 'types']) {
      if (typeof json[key] === 'string') {
        keep[key] = json[key];
      }
    }
    return JSON.stringify(keep);
  } catch {
    return '';
  }
}

export interface LoadAnalysisParams {
  readonly client: GitHubClient;
  readonly cache: TieredCache;
  readonly repo: RepoRef;
  readonly commitSha: string;
  readonly files: readonly TreeFile[];
  readonly model: CityModel;
  readonly activity: ActivityData;
  readonly options?: AnalysisOptions;
  readonly signal?: AbortSignal;
  /** Called after each batch with everything analyzed so far. */
  readonly onProgress?: (done: number, total: number) => void;
}

/** Download and analyze a budgeted set of files from raw.githubusercontent.com. */
export async function loadAnalysis(params: LoadAnalysisParams): Promise<AnalysisResult> {
  const { client, cache, repo, commitSha, files, model, activity, signal } = params;
  const options = params.options ?? DEFAULT_ANALYSIS;
  const key = `analysis:${repoKey(repo)}`;
  const stored: StoredAnalysis = cache.get<StoredAnalysis>(key)?.value ?? { files: {}, meta: {} };
  // Identical bytes can be renamed from TS to Go, or exist under both names.
  // Old SHA-only entries intentionally miss rather than reusing the wrong parser.
  const sourceKey = (b: Building) => `${b.sha}:${b.language.name}`;
  const manifestKey = (f: TreeFile) => `${f.sha}:${f.path.endsWith('go.mod') ? 'go' : 'js'}`;

  let downloaded = 0;
  let failed = 0;
  const download = async (path: string): Promise<string | null> => {
    if (failed > 30 && failed > downloaded) {
      return null; // raw.githubusercontent.com looks unreachable; stop trying
    }
    try {
      const text = await client.fetchRawText(repo, commitSha, path, signal);
      downloaded++;
      return text;
    } catch {
      failed++;
      return null;
    }
  };

  // 1. Module metadata for resolution (go.mod, package.json), shallow ones first.
  const metadataFiles = files
    .filter(
      (file) =>
        file.size > 0 &&
        file.size <= options.maxBytes &&
        (file.path === 'go.mod' ||
          file.path === 'package.json' ||
          file.path.endsWith('/go.mod') ||
          file.path.endsWith('/package.json')) &&
        !SKIP_PATH.test(file.path) &&
        !/(?:^|\/)(?:fixtures?|testdata|__fixtures__)\//.test(file.path),
    )
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length)
    .slice(0, 150);
  await mapWithConcurrency(metadataFiles, options.concurrency, async (file) => {
    if (stored.meta[manifestKey(file)] === undefined) {
      const text = await download(file.path);
      if (text !== null) {
        stored.meta[manifestKey(file)] = metadataEssentials(file.path, text);
      }
    }
  });
  const goModules: GoModule[] = [];
  const jsPackages: JsPackage[] = [];
  for (const file of metadataFiles) {
    const essentials = stored.meta[manifestKey(file)];
    if (!essentials) {
      continue;
    }
    const dir = dirname(file.path);
    if (file.path.endsWith('go.mod')) {
      const module = parseGoModule(essentials);
      if (module !== null) {
        goModules.push({ dir, module });
      }
    } else {
      const pkg = parsePackageJson(dir, essentials);
      if (pkg) {
        jsPackages.push(pkg);
      }
    }
  }

  // 2. Source files.
  const { selected, eligible } = selectFilesForAnalysis(model, activity, options);
  const analyses = new Map<string, FileAnalysis>();
  let cached = 0;
  const pending: Building[] = [];
  for (const building of selected) {
    const entry = stored.files[sourceKey(building)];
    if (entry === undefined || (entry !== null && entry.length < 3)) {
      pending.push(building);
    } else {
      cached++;
      if (entry !== null) {
        const branches = entry[2] ?? -1;
        analyses.set(building.path, {
          lines: entry[0],
          imports: entry[1],
          ...(branches >= 0 ? { branches } : {}),
        });
      }
    }
  }

  let done = cached;
  const total = selected.length;
  params.onProgress?.(done, total);
  await mapWithConcurrency(pending, options.concurrency, async (building) => {
    if (signal?.aborted === true) {
      return;
    }
    const text = await download(building.path);
    if (text !== null) {
      const analysis = analyzeFile(building.path, text);
      stored.files[sourceKey(building)] = analysis
        ? [analysis.lines, [...analysis.imports], analysis.branches ?? -1]
        : null;
      if (analysis) {
        analyses.set(building.path, analysis);
      }
    }
    done++;
    if (done % 25 === 0) {
      params.onProgress?.(done, total);
    }
  });
  params.onProgress?.(total, total);

  // 3. Persist, keeping only blobs that still exist in this tree.
  signal?.throwIfAborted();
  const liveShas = new Set(files.map((file) => file.sha));
  const pruned: StoredAnalysis = { files: {}, meta: {} };
  for (const [sha, value] of Object.entries(stored.files)) {
    if (sha.includes(':') && liveShas.has(sha.slice(0, sha.indexOf(':')))) {
      pruned.files[sha] = value;
    }
  }
  for (const [sha, value] of Object.entries(stored.meta)) {
    if (sha.includes(':') && liveShas.has(sha.slice(0, sha.indexOf(':')))) {
      pruned.meta[sha] = value;
    }
  }
  cache.set(key, pruned, { persist: true });

  return { analyses, goModules, jsPackages, downloaded, cached, failed, eligible };
}
