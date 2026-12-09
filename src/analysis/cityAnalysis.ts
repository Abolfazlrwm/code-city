import type { CityModel } from '../model/cityModel.ts';
import { detectLanguage } from '../model/languages.ts';
import type { DependencyGraph, FileAnalysis } from './dependencyGraph.ts';
import type { GoModule, JsPackage } from './resolve.ts';
import { ImportResolver } from './resolve.ts';

/**
 * What source analysis contributes to a city, in a portable form: exact line
 * counts and resolved "imports" edges, both keyed by file path. Independent of
 * any particular model, so it survives rebuilding the city (time travel) and
 * can be stored in a gallery snapshot.
 */
export interface CityAnalysis {
  readonly lines: ReadonlyMap<string, number>;
  /**
   * Approximate decision points per analyzed file (see `countBranches`).
   * Absent in data saved before branches were counted.
   */
  readonly branches?: ReadonlyMap<string, number>;
  /** [importer path, imported path], without duplicates or self-references. */
  readonly edges: readonly (readonly [string, string])[];
  readonly analyzedFiles: number;
  /** Nothing could be downloaded (raw.githubusercontent.com unreachable). */
  readonly failed: boolean;
}

export interface AnalysisSource {
  readonly analyses: ReadonlyMap<string, FileAnalysis>;
  readonly goModules: readonly GoModule[];
  readonly jsPackages: readonly JsPackage[];
  readonly failed: number;
}

/** Resolve every analyzed import against the repository's file list once. */
export function summarizeAnalysis(source: AnalysisSource, paths: readonly string[]): CityAnalysis {
  const resolver = new ImportResolver({
    paths,
    goModules: source.goModules,
    jsPackages: source.jsPackages,
  });
  const lines = new Map<string, number>();
  const branches = new Map<string, number>();
  const seen = new Set<string>();
  const edges: [string, string][] = [];
  for (const [path, analysis] of source.analyses) {
    lines.set(path, analysis.lines);
    if (analysis.branches !== undefined) {
      branches.set(path, analysis.branches);
    }
    const family = detectLanguage(path).importFamily;
    if (family === null) {
      continue;
    }
    for (const ref of analysis.imports) {
      for (const target of resolver.resolve(path, ref, family)) {
        const key = `${path}\u0000${target}`;
        if (target !== path && !seen.has(key)) {
          seen.add(key);
          edges.push([path, target]);
        }
      }
    }
  }
  return {
    lines,
    branches,
    edges,
    analyzedFiles: source.analyses.size,
    failed: source.analyses.size === 0 && source.failed > 0,
  };
}

/** Building-level graph for a model from path edges (files in blocks map to their block). */
export function graphFromEdges(
  model: CityModel,
  edges: readonly (readonly [string, string])[],
): DependencyGraph {
  const seen = new Set<number>();
  const result: [number, number][] = [];
  const outgoing = new Map<number, number[]>();
  const incoming = new Map<number, number[]>();
  const count = model.buildings.length;
  for (const [fromPath, toPath] of edges) {
    const from = model.buildingForFile.get(fromPath);
    const to = model.buildingForFile.get(toPath);
    if (!from || !to || from.id === to.id) {
      continue;
    }
    const key = from.id * count + to.id;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push([from.id, to.id]);
    (outgoing.get(from.id) ?? outgoing.set(from.id, []).get(from.id))?.push(to.id);
    (incoming.get(to.id) ?? incoming.set(to.id, []).get(to.id))?.push(from.id);
  }
  return {
    edges: result,
    outgoing,
    incoming,
    internalImports: edges.length,
    externalImports: 0,
  };
}

/** Give buildings their exact line counts (files analyzed at the head). */
export function applyExactLines(model: CityModel, lines: ReadonlyMap<string, number>): void {
  for (const [path, count] of lines) {
    const building = model.buildingByPath.get(path);
    if (building?.fileCount === 1 && building.atHead) {
      building.lines = count;
      building.linesExact = true;
    }
  }
}
