import type { CityModel } from '../model/cityModel.ts';
import { detectLanguage } from '../model/languages.ts';
import type { ImportRef } from './imports.ts';
import type { ImportResolver } from './resolve.ts';

/** Exact line count and imports of one analyzed file. */
export interface FileAnalysis {
  readonly lines: number;
  readonly imports: readonly ImportRef[];
  /** Approximate decision points (see `countBranches`); absent for languages without rules. */
  readonly branches?: number;
}

/** Directed "imports" edges between buildings. */
export interface DependencyGraph {
  /** [importer building id, imported building id] pairs, without duplicates. */
  readonly edges: readonly (readonly [number, number])[];
  readonly outgoing: ReadonlyMap<number, readonly number[]>;
  readonly incoming: ReadonlyMap<number, readonly number[]>;
  /** Imports that resolved to a file in this repository. */
  readonly internalImports: number;
  /** Imports of third-party or standard-library code (no road). */
  readonly externalImports: number;
}

export const EMPTY_GRAPH: DependencyGraph = {
  edges: [],
  outgoing: new Map(),
  incoming: new Map(),
  internalImports: 0,
  externalImports: 0,
};

/** Resolve every analyzed import and connect the buildings involved. */
export function buildDependencyGraph(
  model: CityModel,
  analyses: ReadonlyMap<string, FileAnalysis>,
  resolver: ImportResolver,
): DependencyGraph {
  const seen = new Set<number>();
  const edges: [number, number][] = [];
  const outgoing = new Map<number, number[]>();
  const incoming = new Map<number, number[]>();
  let internalImports = 0;
  let externalImports = 0;
  const count = model.buildings.length;

  for (const [path, analysis] of analyses) {
    const from = model.buildingForFile.get(path);
    const family = detectLanguage(path).importFamily;
    if (!from || family === null) {
      continue;
    }
    for (const ref of analysis.imports) {
      const targets = resolver.resolve(path, ref, family);
      if (targets.length === 0) {
        externalImports++;
        continue;
      }
      internalImports++;
      for (const target of targets) {
        const to = model.buildingForFile.get(target);
        if (!to || to.id === from.id) {
          continue;
        }
        const key = from.id * count + to.id;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        edges.push([from.id, to.id]);
        (outgoing.get(from.id) ?? outgoing.set(from.id, []).get(from.id))?.push(to.id);
        (incoming.get(to.id) ?? incoming.set(to.id, []).get(to.id))?.push(from.id);
      }
    }
  }
  return { edges, outgoing, incoming, internalImports, externalImports };
}
