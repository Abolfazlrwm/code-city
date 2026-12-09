import type { TreeFile } from '../../github/types.ts';
import type { ActivityData } from '../../model/activity.ts';
import type { ImportFamily } from '../../model/languages.ts';
import { detectLanguage, estimateLines, isGeneratedFile } from '../../model/languages.ts';
import type { CityAnalysis } from '../cityAnalysis.ts';
import type { Adjacency } from './graph.ts';
import { adjacency, condense, cycleThrough, layersOfDag, reverse } from './graph.ts';
import { chooseModules, moduleLookup } from './modules.ts';
import { isEntryPoint, isSupportPath, looksGenerated } from './paths.ts';

/**
 * Thresholds behind the findings. They are rules of thumb, shown next to the
 * findings they produce; every number a finding reports is measured.
 */
export const ARCHITECTURE_RULES = {
  /** Files at least this long are large (high and medium severity above the next two). */
  largeLines: 1000,
  veryLargeLines: 2000,
  hugeLines: 4000,
  /** A hub is imported directly by at least this many production files… */
  hubMinImporters: 3,
  /** …and reached, directly or not, from this share of the analyzed production files (or `hubAbsolute`). */
  hubShare: 0.1,
  hubAbsolute: 25,
  /** Modules that import each other need at least this many links to count as coupled. */
  couplingMinLinks: 3,
  /** Isolated modules: mostly written in languages whose imports are read, and mostly analyzed. */
  isolatedMinCoverage: 0.5,
  /** Isolated files are only reported where this share of their language family was analyzed. */
  isolatedFilesMinCoverage: 0.8,
  /** Identical files smaller than this are ignored (empty `__init__.py` and friends). */
  duplicateMinBytes: 256,
  /** Parallel folders share at least this many distinctive file names… */
  parallelMinShared: 3,
  /** …covering at least this share of the smaller folder. */
  parallelMinOverlap: 0.6,
  /** File names found in more folders than this are conventions, not evidence. */
  parallelMaxFolders: 4,
  /** Hotspots changed in at least this many sampled commits (out of at least `hotspotMinSample`). */
  hotspotMinCommits: 2,
  hotspotMinSample: 5,
  /** Unusual changes: repeated bug fixes, or churn far beyond the file's size. */
  unusualMinFixes: 2,
  unusualChurnRatio: 2,
  unusualMinChurn: 200,
  /** Dependency chains shorter than this are not worth a finding. */
  chainMinLength: 4,
  /** Most findings of one kind, and most files kept per finding (counts stay exact). */
  maxFindingsPerKind: 6,
  maxFiles: 500,
} as const;

export type FindingKind =
  | 'layers'
  | 'cycle'
  | 'module-cycle'
  | 'hub'
  | 'coupling'
  | 'chain'
  | 'large-file'
  | 'hotspot'
  | 'unusual-change'
  | 'duplicate'
  | 'parallel'
  | 'isolated-module'
  | 'isolated-files';

export type Severity = 'high' | 'medium' | 'low' | 'info';

/**
 * `measured`: the finding states a fact read from the data (an import cycle
 * exists, two files have the same content). `heuristic`: it rests on a
 * threshold, an estimate or an interpretation (what counts as a hotspot).
 */
export type Basis = 'measured' | 'heuristic';

export type MetricId =
  | 'files'
  | 'links'
  | 'modules'
  | 'layers'
  | 'importers'
  | 'imports'
  | 'dependents'
  | 'dependentShare'
  | 'dependentModules'
  | 'depth'
  | 'lines'
  | 'size'
  | 'branches'
  | 'copies'
  | 'sharedNames'
  | 'overlap'
  | 'similarSizes'
  | 'identical'
  | 'forward'
  | 'backward'
  | 'share'
  | 'commits'
  | 'sampledCommits'
  | 'churn'
  | 'fixes'
  | 'coverage';

export interface Metric {
  readonly id: MetricId;
  readonly value: number;
  /** Estimated rather than counted (line counts from file sizes). */
  readonly estimated?: boolean;
}

/** Caveats a finding carries, explained in the interface. */
export type CaveatId =
  | 'sampled'
  | 'type-imports'
  | 'go-packages'
  | 'c-includes'
  | 'fix-keywords'
  | 'conventions'
  | 'entry-points'
  | 'estimated-lines'
  | 'python-imports';

export interface Finding {
  /** Stable for the same data: `kind:subject`. */
  readonly id: string;
  readonly kind: FindingKind;
  readonly severity: Severity;
  readonly basis: Basis;
  /** What the finding is about: a file, a module, `a ↔ b`; '' for repository-wide ones. */
  readonly subject: string;
  /** Files involved, most relevant first (at most `maxFiles`; counts are in `metrics`). */
  readonly files: readonly string[];
  /** Modules involved, when the finding is about modules. */
  readonly modules: readonly string[];
  /** An ordered chain: a cycle (first file repeated at the end) or a dependency chain. */
  readonly chain: readonly string[];
  /** Example import links behind a module-level finding: [importer, imported]. */
  readonly links: readonly (readonly [string, string])[];
  readonly metrics: readonly Metric[];
  readonly caveats: readonly CaveatId[];
}

export interface ModuleInfo {
  /** Folder path; `''` holds the files at the root of the repository. */
  readonly id: string;
  /** Hand-written code files. */
  readonly files: number;
  /** Code files whose imports were read. */
  readonly analyzed: number;
  readonly lines: number;
  readonly linesEstimated: boolean;
  /** Mostly tests, examples or benchmarks: kept out of layers and coupling. */
  readonly support: boolean;
  /** 0 for foundations; null when the module has no import links to other modules. */
  readonly layer: number | null;
  /** Files elsewhere that import this module (afferent coupling, Ca). */
  readonly afferent: number;
  /** Files here that import other modules (efferent coupling, Ce). */
  readonly efferent: number;
  /** Ce / (Ca + Ce): 0 = everything depends on it, 1 = it depends on everything; null without links. */
  readonly instability: number | null;
  readonly internalLinks: number;
  readonly dependsOn: number;
  readonly usedBy: number;
}

export interface ModuleLink {
  readonly from: string;
  readonly to: string;
  /** File-level import links from one module to the other. */
  readonly links: number;
  /** Up to three of them. */
  readonly examples: readonly (readonly [string, string])[];
}

export interface FileFacts {
  readonly module: string | null;
  readonly importers: number;
  readonly imports: number;
  /** Layer in the production file graph (0 = imports nothing analyzed); null for tests, examples… */
  readonly layer: number | null;
  readonly inCycle: boolean;
}

export interface FamilyCoverage {
  readonly family: ImportFamily;
  /** Today's code files of this family. */
  readonly files: number;
  /** Of those, how many had their imports read. */
  readonly analyzed: number;
}

export interface ArchitectureCoverage {
  readonly files: number;
  readonly codeFiles: number;
  /** Code files in languages whose imports Code City reads (JS/TS, Python, C/C++, Go). */
  readonly importableFiles: number;
  readonly analyzedFiles: number;
  /** Resolved import links between today's files. */
  readonly links: number;
  readonly families: readonly FamilyCoverage[];
  /** Code files in languages without import support, e.g. Rust or Java. */
  readonly unsupportedFiles: number;
  readonly sampledCommits: number;
  readonly windowCommits: number;
  /** Real blob SHAs are known, so identical content can be found. */
  readonly contentIds: boolean;
  /** Approximate branch counts are known for analyzed files. */
  readonly branches: boolean;
}

export interface ArchitectureSummary {
  readonly fileCycles: number;
  readonly filesInCycles: number;
  readonly moduleCycles: number;
  readonly layers: number;
  readonly hubs: number;
  readonly largeFiles: number;
  readonly duplicateGroups: number;
  readonly isolatedFiles: number;
}

export interface ArchitectureReport {
  readonly coverage: ArchitectureCoverage;
  readonly summary: ArchitectureSummary;
  readonly modules: readonly ModuleInfo[];
  readonly moduleLinks: readonly ModuleLink[];
  /** Production modules per layer, foundations (0) first. */
  readonly layers: readonly (readonly string[])[];
  readonly findings: readonly Finding[];
  /** Module of every code file. */
  readonly moduleOf: ReadonlyMap<string, string>;
  /** Graph facts of every file that is analyzed or imported. */
  readonly fileFacts: ReadonlyMap<string, FileFacts>;
}

export interface ArchitectureInput {
  /** Today's files, exactly as GitHub lists them. */
  readonly files: readonly TreeFile[];
  /** Exact lines and resolved import links of the analyzed sample (null: not available). */
  readonly analysis: CityAnalysis | null;
  readonly activity: ActivityData | null;
}

export { isSupportPath } from './paths.ts';

/** Code (not markup, data or lockfiles). */
function isCode(path: string): boolean {
  return detectLanguage(path).category === 'code' && !isGeneratedFile(path);
}

/** Real git blob SHAs (live loads); snapshots carry placeholders. */
const BLOB_SHA = /^[0-9a-f]{7,40}$/;

const SEVERITY_ORDER: readonly Severity[] = ['high', 'medium', 'low', 'info'];
const KIND_ORDER: readonly FindingKind[] = [
  'layers',
  'module-cycle',
  'cycle',
  'hub',
  'coupling',
  'chain',
  'large-file',
  'hotspot',
  'unusual-change',
  'duplicate',
  'parallel',
  'isolated-module',
  'isolated-files',
];

function finding(
  kind: FindingKind,
  subject: string,
  fields: Partial<Omit<Finding, 'id' | 'kind' | 'subject'>> &
    Pick<Finding, 'severity' | 'basis' | 'metrics'>,
): Finding {
  return {
    id: `${kind}:${subject}`,
    kind,
    subject,
    files: fields.files?.slice(0, ARCHITECTURE_RULES.maxFiles) ?? [],
    modules: fields.modules ?? [],
    chain: fields.chain ?? [],
    links: fields.links ?? [],
    caveats: fields.caveats ?? [],
    severity: fields.severity,
    basis: fields.basis,
    metrics: fields.metrics,
  };
}

/** Breadth-first walk from `start`; the set of nodes reached (start excluded). */
function reached(graph: Adjacency, start: number): Set<number> {
  const seen = new Set<number>([start]);
  const queue = [start];
  for (const node of queue) {
    for (const next of graph[node] ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  seen.delete(start);
  return seen;
}

function byPath(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Caveats that apply to import-based findings about these files. */
function importCaveats(paths: readonly string[], sampled: boolean): CaveatId[] {
  const caveats: CaveatId[] = [];
  if (sampled) caveats.push('sampled');
  const families = new Set(paths.map((path) => detectLanguage(path).importFamily));
  if (paths.some((path) => detectLanguage(path).name === 'TypeScript'))
    caveats.push('type-imports');
  if (families.has('python')) caveats.push('python-imports');
  if (families.has('go')) caveats.push('go-packages');
  if (families.has('c')) caveats.push('c-includes');
  return caveats;
}

/**
 * Deterministic architecture analysis of data already loaded for a city:
 * the resolved import graph of the analyzed sample, file sizes and sampled
 * commit activity. Nothing is fetched and nothing is guessed: findings
 * carry their evidence and say whether they are measured or heuristic.
 */
export function analyzeArchitecture(input: ArchitectureInput): ArchitectureReport {
  const rules = ARCHITECTURE_RULES;
  const files = input.files;
  const sizeOf = new Map(files.map((file) => [file.path, file.size]));
  const exactLines: ReadonlyMap<string, number> = input.analysis?.lines ?? new Map();
  const branchCounts: ReadonlyMap<string, number> = input.analysis?.branches ?? new Map();
  const linesOf = (path: string): { lines: number; estimated: boolean } => {
    const exact = exactLines.get(path);
    if (exact !== undefined) return { lines: exact, estimated: false };
    return { lines: estimateLines(sizeOf.get(path) ?? 0, detectLanguage(path)), estimated: true };
  };
  const lineMetric = (path: string): Metric => {
    const { lines, estimated } = linesOf(path);
    return estimated ? { id: 'lines', value: lines, estimated } : { id: 'lines', value: lines };
  };

  // ── Coverage ──────────────────────────────────────────────────────────
  const codePaths = files.map((file) => file.path).filter(isCode);
  const families = new Map<ImportFamily, { files: number; analyzed: number }>();
  let unsupported = 0;
  for (const path of codePaths) {
    const family = detectLanguage(path).importFamily;
    if (family === null) {
      unsupported++;
      continue;
    }
    const entry = families.get(family) ?? { files: 0, analyzed: 0 };
    entry.files++;
    if (exactLines.has(path)) entry.analyzed++;
    families.set(family, entry);
  }
  const familyCoverage = [...families]
    .map(([family, counts]) => ({ family, ...counts }))
    .sort((a, b) => b.files - a.files);
  const importable = familyCoverage.reduce((sum, family) => sum + family.files, 0);
  const analyzedImportable = familyCoverage.reduce((sum, family) => sum + family.analyzed, 0);
  const sampled = analyzedImportable < importable;
  const contentIds = files.length > 0 && files.every((file) => BLOB_SHA.test(file.sha));

  // ── Modules (of the product; tests, examples and tooling stay outside) ─
  const productPaths = codePaths.filter((path) => !isSupportPath(path));
  // A repository of nothing but examples or tests still gets modules.
  const modulePaths = productPaths.length >= 3 ? productPaths : codePaths;
  const moduleIds = chooseModules(modulePaths, isSupportPath);
  const lookup = moduleLookup(moduleIds);
  const moduleOf = new Map(modulePaths.map((path) => [path, lookup(path)]));

  // ── File graph (today's files only) ───────────────────────────────────
  const nodes: string[] = [];
  const index = new Map<string, number>();
  const node = (path: string): number => {
    let id = index.get(path);
    if (id === undefined) {
      id = nodes.length;
      index.set(path, id);
      nodes.push(path);
    }
    return id;
  };
  for (const path of exactLines.keys()) {
    if (sizeOf.has(path)) node(path);
  }
  const pairs: [number, number][] = [];
  for (const [from, to] of input.analysis?.edges ?? []) {
    if (from !== to && sizeOf.has(from) && sizeOf.has(to)) pairs.push([node(from), node(to)]);
  }
  const graph = adjacency(nodes.length, pairs);
  const incoming = reverse(graph);
  const links = graph.reduce((sum, targets) => sum + targets.length, 0);

  // Production graph: code that is the product, not its tests or examples.
  const production = nodes.map((path) => isCode(path) && !isSupportPath(path));
  const prodGraph = graph.map((targets, from) =>
    production[from] === true ? targets.filter((to) => production[to] === true) : [],
  );
  const prodIncoming = reverse(prodGraph);
  const prodAnalyzed = nodes.filter(
    (path, i) =>
      production[i] === true && exactLines.has(path) && detectLanguage(path).importFamily !== null,
  ).length;

  const findings: Finding[] = [];

  // ── File cycles ───────────────────────────────────────────────────────
  const fileCondensation = condense(graph);
  const cycleComponents = fileCondensation.components.filter((members) => members.length > 1);
  const inCycle = new Set<number>(cycleComponents.flat());
  const cycleFindings = cycleComponents
    .map((members) => {
      const memberSet = new Set(members);
      const inside = (id: number): number =>
        (graph[id] ?? []).filter((to) => memberSet.has(to)).length +
        (incoming[id] ?? []).filter((from) => memberSet.has(from)).length;
      const ranked = [...members].sort(
        (a, b) => inside(b) - inside(a) || byPath(nodes[a] ?? '', nodes[b] ?? ''),
      );
      const start = ranked[0] ?? members[0] ?? 0;
      const loop = cycleThrough(graph, members, start) ?? [];
      const paths = ranked.map((id) => nodes[id] ?? '');
      const internal = members.reduce(
        (sum, id) => sum + (graph[id] ?? []).filter((to) => memberSet.has(to)).length,
        0,
      );
      const modules = [...new Set(paths.map((path) => moduleOf.get(path) ?? lookup(path)))].sort();
      let severity: Severity =
        members.length >= 10 ? 'high' : members.length >= 4 ? 'medium' : 'low';
      if (paths.every(isSupportPath)) severity = 'low';
      return finding('cycle', loop.length > 0 ? (nodes[start] ?? '') : (paths[0] ?? ''), {
        severity,
        basis: 'measured',
        files: paths,
        modules,
        chain: loop.map((id) => nodes[id] ?? ''),
        metrics: [
          { id: 'files', value: members.length },
          { id: 'links', value: internal },
          { id: 'modules', value: modules.length },
        ],
        caveats: importCaveats(paths, sampled),
      });
    })
    .sort(
      (a, b) =>
        (b.metrics[0]?.value ?? 0) - (a.metrics[0]?.value ?? 0) || byPath(a.subject, b.subject),
    );
  findings.push(...cycleFindings.slice(0, rules.maxFindingsPerKind));

  // ── Modules, their links and layers ───────────────────────────────────
  const moduleIndex = new Map(moduleIds.map((id, i) => [id, i]));
  const crossLinks = new Map<
    string,
    { from: string; to: string; links: number; examples: [string, string][] }
  >();
  const internalLinks = new Map<string, number>();
  const afferentFiles = new Map<string, Set<string>>();
  const efferentFiles = new Map<string, Set<string>>();
  prodGraph.forEach((targets, from) => {
    const fromPath = nodes[from] ?? '';
    const fromModule = moduleOf.get(fromPath);
    if (fromModule === undefined) return;
    for (const to of targets) {
      const toPath = nodes[to] ?? '';
      const toModule = moduleOf.get(toPath);
      if (toModule === undefined) continue;
      if (toModule === fromModule) {
        internalLinks.set(fromModule, (internalLinks.get(fromModule) ?? 0) + 1);
        continue;
      }
      const key = `${fromModule}\u0000${toModule}`;
      const link = crossLinks.get(key) ?? {
        from: fromModule,
        to: toModule,
        links: 0,
        examples: [],
      };
      link.links++;
      if (link.examples.length < 3) link.examples.push([fromPath, toPath]);
      crossLinks.set(key, link);
      (afferentFiles.get(toModule) ?? afferentFiles.set(toModule, new Set()).get(toModule))?.add(
        fromPath,
      );
      (
        efferentFiles.get(fromModule) ?? efferentFiles.set(fromModule, new Set()).get(fromModule)
      )?.add(fromPath);
    }
  });
  const moduleLinks = [...crossLinks.values()].sort(
    (a, b) => b.links - a.links || byPath(a.from, b.from) || byPath(a.to, b.to),
  );
  const moduleGraph = adjacency(
    moduleIds.length,
    moduleLinks.map((link): [number, number] => [
      moduleIndex.get(link.from) ?? 0,
      moduleIndex.get(link.to) ?? 0,
    ]),
  );
  const moduleCondensation = condense(moduleGraph);
  const componentLayers = layersOfDag(moduleCondensation.dag);
  const linked = new Set(moduleLinks.flatMap((link) => [link.from, link.to]));
  const moduleLayer = (id: string): number | null => {
    if (!linked.has(id)) return null;
    const component = moduleCondensation.componentOf[moduleIndex.get(id) ?? 0] ?? 0;
    return componentLayers[component] ?? null;
  };

  const moduleFiles = new Map<string, string[]>();
  for (const path of modulePaths) {
    const module = moduleOf.get(path) ?? '';
    (moduleFiles.get(module) ?? moduleFiles.set(module, []).get(module))?.push(path);
  }
  const modules: ModuleInfo[] = moduleIds.map((id) => {
    const paths = moduleFiles.get(id) ?? [];
    let lines = 0;
    let estimated = false;
    let analyzed = 0;
    let support = 0;
    for (const path of paths) {
      const known = linesOf(path);
      lines += known.lines;
      if (known.estimated) estimated = true;
      if (exactLines.has(path) && detectLanguage(path).importFamily !== null) analyzed++;
      if (isSupportPath(path)) support++;
    }
    const afferent = afferentFiles.get(id)?.size ?? 0;
    const efferent = efferentFiles.get(id)?.size ?? 0;
    return {
      id,
      files: paths.length,
      analyzed,
      lines,
      linesEstimated: estimated,
      support: paths.length > 0 && support >= 0.8 * paths.length,
      layer: moduleLayer(id),
      afferent,
      efferent,
      instability: afferent + efferent === 0 ? null : efferent / (afferent + efferent),
      internalLinks: internalLinks.get(id) ?? 0,
      dependsOn: moduleLinks.filter((link) => link.from === id).length,
      usedBy: moduleLinks.filter((link) => link.to === id).length,
    };
  });
  const layerCount = modules.reduce((most, module) => Math.max(most, (module.layer ?? -1) + 1), 0);
  const layers: string[][] = Array.from({ length: layerCount }, () => []);
  for (const module of modules) {
    if (module.layer !== null) layers[module.layer]?.push(module.id);
  }

  if (layers.length >= 2) {
    const top = layers[layers.length - 1] ?? [];
    const bottom = layers[0] ?? [];
    findings.push(
      finding('layers', '', {
        severity: 'info',
        basis: 'measured',
        modules: [...top, ...bottom],
        metrics: [
          { id: 'layers', value: layers.length },
          { id: 'modules', value: linked.size },
          { id: 'links', value: moduleLinks.reduce((sum, link) => sum + link.links, 0) },
        ],
        caveats: sampled ? ['sampled'] : [],
      }),
    );
  }

  // ── Module cycles ─────────────────────────────────────────────────────
  const linkOf = (from: string, to: string) => crossLinks.get(`${from}\u0000${to}`);
  const moduleCycles = moduleCondensation.components.filter((members) => members.length > 1);
  const moduleCycleFindings = moduleCycles.map((members) => {
    const ids = members.map((i) => moduleIds[i] ?? '');
    const loop = (cycleThrough(moduleGraph, members, members[0] ?? 0) ?? []).map(
      (i) => moduleIds[i] ?? '',
    );
    const examples: [string, string][] = [];
    for (let i = 0; i + 1 < loop.length; i++) {
      const example = linkOf(loop[i] ?? '', loop[i + 1] ?? '')?.examples[0];
      if (example) examples.push([example[0], example[1]]);
    }
    const memberSet = new Set(ids);
    const total = moduleLinks
      .filter((link) => memberSet.has(link.from) && memberSet.has(link.to))
      .reduce((sum, link) => sum + link.links, 0);
    const involved = [...new Set(examples.flat())];
    // Go forbids cycles between packages: between folders they mean nested packages.
    const goOnly = involved.length > 0 && involved.every((path) => path.endsWith('.go'));
    // A package and its own sub-folders are often one component split for tidiness.
    const nested = ids.every((id) =>
      ids.some((other) => other === id || id.startsWith(`${other}/`) || other.startsWith(`${id}/`)),
    );
    return finding('module-cycle', loop.join(' → '), {
      severity: goOnly ? 'low' : ids.length >= 3 && !nested ? 'high' : 'medium',
      basis: 'measured',
      modules: ids,
      chain: loop,
      links: examples,
      files: involved,
      metrics: [
        { id: 'modules', value: ids.length },
        { id: 'links', value: total },
      ],
      caveats: importCaveats(involved, sampled),
    });
  });
  moduleCycleFindings.sort(
    (a, b) => b.modules.length - a.modules.length || byPath(a.subject, b.subject),
  );
  findings.push(...moduleCycleFindings.slice(0, rules.maxFindingsPerKind));

  // ── Coupled modules: pairs that import each other ────────────────────
  const pairsSeen = new Set<string>();
  const couplings: Finding[] = [];
  for (const link of moduleLinks) {
    const back = linkOf(link.to, link.from);
    if (!back) continue;
    const key = [link.from, link.to].sort().join('\u0000');
    if (pairsSeen.has(key)) continue;
    pairsSeen.add(key);
    // The stronger direction first; the weaker one is where untangling starts.
    const [strong, weak] = link.links >= back.links ? [link, back] : [back, link];
    if (strong.links + weak.links < rules.couplingMinLinks) continue;
    const examples = [...strong.examples, ...weak.examples];
    const goOnly = examples.every(([from, to]) => from.endsWith('.go') && to.endsWith('.go'));
    // A folder and its own sub-folder are often one component split for tidiness.
    const nested =
      strong.to.startsWith(`${strong.from}/`) ||
      strong.from.startsWith(`${strong.to}/`) ||
      strong.from === '' ||
      strong.to === '';
    couplings.push(
      finding('coupling', `${strong.from} ↔ ${strong.to}`, {
        severity: !goOnly && !nested && strong.links + weak.links >= 20 ? 'medium' : 'low',
        basis: 'measured',
        modules: [strong.from, strong.to],
        links: examples,
        files: [...new Set(examples.flat())],
        metrics: [
          { id: 'forward', value: strong.links },
          { id: 'backward', value: weak.links },
        ],
        caveats: importCaveats(examples.flat(), sampled),
      }),
    );
  }
  couplings.sort((a, b) => {
    const total = (f: Finding): number => (f.metrics[0]?.value ?? 0) + (f.metrics[1]?.value ?? 0);
    return (
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      total(b) - total(a) ||
      byPath(a.subject, b.subject)
    );
  });
  findings.push(...couplings.slice(0, rules.maxFindingsPerKind));

  // ── Hubs: files many others depend on, directly or not ────────────────
  const hubs = nodes
    .map((path, id) => ({ id, path, importers: prodIncoming[id]?.length ?? 0 }))
    .filter((entry) => entry.importers >= rules.hubMinImporters && production[entry.id] === true)
    .sort((a, b) => b.importers - a.importers || byPath(a.path, b.path))
    .slice(0, 30)
    .map((entry) => {
      const dependents = reached(prodIncoming, entry.id);
      const dependentModules = new Set(
        [...dependents].map((id) => moduleOf.get(nodes[id] ?? '') ?? ''),
      );
      dependentModules.delete(moduleOf.get(entry.path) ?? '');
      return { ...entry, dependents: dependents.size, dependentModules: dependentModules.size };
    })
    .filter(
      (hub) =>
        hub.dependents >= rules.hubShare * prodAnalyzed || hub.dependents >= rules.hubAbsolute,
    );
  for (const hub of hubs.slice(0, rules.maxFindingsPerKind)) {
    const share = prodAnalyzed === 0 ? 0 : hub.dependents / prodAnalyzed;
    const direct = prodAnalyzed === 0 ? 0 : hub.importers / prodAnalyzed;
    const importers = (prodIncoming[hub.id] ?? []).map((id) => nodes[id] ?? '').sort(byPath);
    findings.push(
      finding('hub', hub.path, {
        severity:
          hub.importers >= 50 || (hub.importers >= 15 && direct >= 0.3)
            ? 'high'
            : hub.importers >= 15 || (hub.importers >= 5 && direct >= 0.15)
              ? 'medium'
              : 'low',
        basis: 'measured',
        files: [hub.path, ...importers],
        metrics: [
          { id: 'importers', value: hub.importers },
          { id: 'dependents', value: hub.dependents },
          { id: 'dependentShare', value: share },
          { id: 'dependentModules', value: hub.dependentModules },
          lineMetric(hub.path),
        ],
        caveats: importCaveats([hub.path], sampled),
      }),
    );
  }

  // ── The deepest dependency chain (outside cycles) ─────────────────────
  const acyclic = prodGraph.map((targets, from) =>
    inCycle.has(from) ? [] : targets.filter((to) => !inCycle.has(to)),
  );
  const depth = layersOfDag(acyclic);
  let deepest = -1;
  for (let id = 0; id < nodes.length; id++) {
    if (production[id] !== true || inCycle.has(id)) continue;
    const better =
      deepest < 0 ||
      (depth[id] ?? 0) > (depth[deepest] ?? 0) ||
      ((depth[id] ?? 0) === (depth[deepest] ?? 0) &&
        byPath(nodes[id] ?? '', nodes[deepest] ?? '') < 0);
    if (better) deepest = id;
  }
  if (deepest >= 0 && (depth[deepest] ?? 0) + 1 >= rules.chainMinLength) {
    const chain = [deepest];
    let current = deepest;
    while ((depth[current] ?? 0) > 0) {
      const level = (depth[current] ?? 0) - 1;
      const next = (acyclic[current] ?? [])
        .filter((to) => depth[to] === level)
        .sort((a, b) => byPath(nodes[a] ?? '', nodes[b] ?? ''))[0];
      if (next === undefined) break;
      chain.push(next);
      current = next;
    }
    const paths = chain.map((id) => nodes[id] ?? '');
    findings.push(
      finding('chain', paths[0] ?? '', {
        severity: paths.length >= 12 ? 'medium' : 'info',
        basis: 'measured',
        files: paths,
        chain: paths,
        modules: [...new Set(paths.map((path) => moduleOf.get(path) ?? ''))],
        metrics: [{ id: 'depth', value: paths.length }],
        caveats: importCaveats(paths, sampled),
      }),
    );
  }

  // ── Large (and branchy) files ─────────────────────────────────────────
  const large = codePaths
    .filter((path) => !isSupportPath(path) && !looksGenerated(path))
    .map((path) => ({ path, ...linesOf(path) }))
    .filter((file) => file.lines >= rules.largeLines)
    .sort((a, b) => b.lines - a.lines || byPath(a.path, b.path));
  for (const file of large.slice(0, rules.maxFindingsPerKind)) {
    const id = index.get(file.path);
    const metrics: Metric[] = [
      lineMetric(file.path),
      { id: 'size', value: sizeOf.get(file.path) ?? 0 },
    ];
    const branches = branchCounts.get(file.path);
    if (branches !== undefined) metrics.push({ id: 'branches', value: branches });
    if (id !== undefined) {
      metrics.push({ id: 'imports', value: graph[id]?.length ?? 0 });
      metrics.push({ id: 'importers', value: incoming[id]?.length ?? 0 });
    }
    findings.push(
      finding('large-file', file.path, {
        severity:
          file.lines >= rules.hugeLines
            ? 'high'
            : file.lines >= rules.veryLargeLines
              ? 'medium'
              : 'low',
        basis: file.estimated ? 'heuristic' : 'measured',
        files: [file.path],
        metrics,
        caveats: file.estimated ? ['estimated-lines'] : [],
      }),
    );
  }

  // ── Change hotspots and unusual changes ───────────────────────────────
  const activity = input.activity;
  const productCode = (path: string): boolean =>
    sizeOf.has(path) && isCode(path) && !isSupportPath(path) && !looksGenerated(path);
  const hotspotPaths = new Set<string>();
  if (activity && activity.sampledCommits >= rules.hotspotMinSample) {
    const hot = [...activity.byPath]
      .filter(([path, file]) => file.commits >= rules.hotspotMinCommits && productCode(path))
      .map(([path, file]) => ({
        path,
        file,
        score: file.commits * Math.log2(1 + linesOf(path).lines),
      }))
      .sort((a, b) => b.score - a.score || byPath(a.path, b.path));
    for (const { path, file } of hot.slice(0, rules.maxFindingsPerKind)) {
      hotspotPaths.add(path);
      const estimated = linesOf(path).estimated;
      findings.push(
        finding('hotspot', path, {
          severity: file.commits >= 4 && linesOf(path).lines >= 500 ? 'medium' : 'low',
          basis: 'heuristic',
          files: [path],
          metrics: [
            { id: 'commits', value: file.commits },
            { id: 'sampledCommits', value: activity.sampledCommits },
            { id: 'churn', value: file.churn },
            lineMetric(path),
            { id: 'fixes', value: file.fixes },
          ],
          caveats: [
            ...(file.fixes > 0 ? (['fix-keywords'] as const) : []),
            ...(estimated ? (['estimated-lines'] as const) : []),
          ],
        }),
      );
    }
  }
  if (activity) {
    // Hotspots already show their fixes; these are the other surprises.
    const unusual = [...activity.byPath]
      .filter(([path]) => productCode(path) && !hotspotPaths.has(path))
      .filter(([path, file]) => {
        const lines = linesOf(path).lines;
        return (
          file.fixes >= rules.unusualMinFixes ||
          (file.churn >= rules.unusualMinChurn && file.churn >= rules.unusualChurnRatio * lines)
        );
      })
      .sort(([pa, a], [pb, b]) => b.fixes - a.fixes || b.churn - a.churn || byPath(pa, pb));
    for (const [path, file] of unusual.slice(0, rules.maxFindingsPerKind)) {
      findings.push(
        finding('unusual-change', path, {
          severity: file.fixes >= 3 ? 'medium' : 'low',
          basis: 'heuristic',
          files: [path],
          metrics: [
            { id: 'fixes', value: file.fixes },
            { id: 'commits', value: file.commits },
            { id: 'churn', value: file.churn },
            lineMetric(path),
          ],
          caveats: file.fixes > 0 ? ['fix-keywords'] : [],
        }),
      );
    }
  }

  // ── Identical files (same blob) ───────────────────────────────────────
  let duplicateGroups = 0;
  if (contentIds) {
    const groups = new Map<string, string[]>();
    for (const file of files) {
      const language = detectLanguage(file.path);
      if (
        file.size < rules.duplicateMinBytes ||
        language.category === 'binary' ||
        isGeneratedFile(file.path)
      ) {
        continue;
      }
      const key = `${file.sha}:${String(file.size)}`;
      (groups.get(key) ?? groups.set(key, []).get(key))?.push(file.path);
    }
    const duplicates = [...groups.values()]
      .filter((paths) => paths.length > 1)
      .map((paths) => paths.sort(byPath));
    duplicateGroups = duplicates.length;
    duplicates.sort((a, b) => {
      const waste = (paths: string[]): number =>
        (paths.length - 1) * (sizeOf.get(paths[0] ?? '') ?? 0);
      return waste(b) - waste(a) || byPath(a[0] ?? '', b[0] ?? '');
    });
    for (const paths of duplicates.slice(0, rules.maxFindingsPerKind)) {
      const first = paths[0] ?? '';
      const code = isCode(first);
      const size = sizeOf.get(first) ?? 0;
      findings.push(
        finding('duplicate', first, {
          severity: code ? (paths.length >= 3 || size >= 4096 ? 'medium' : 'low') : 'info',
          basis: 'measured',
          files: paths,
          modules: [...new Set(paths.map((path) => moduleOf.get(path) ?? lookup(path)))],
          metrics: [
            { id: 'copies', value: paths.length },
            { id: 'size', value: size },
            lineMetric(first),
          ],
        }),
      );
    }
  }

  // ── Parallel folder structures (heuristic) ────────────────────────────
  const folders = new Map<string, string[]>();
  for (const path of codePaths) {
    const slash = path.lastIndexOf('/');
    const folder = slash < 0 ? '' : path.slice(0, slash);
    (folders.get(folder) ?? folders.set(folder, []).get(folder))?.push(path);
  }
  const folderList = [...folders].filter(([, paths]) => paths.length >= rules.parallelMinShared);
  const nameIndex = new Map<string, number[]>();
  folderList.forEach(([, paths], i) => {
    for (const path of paths) {
      const name = path.slice(path.lastIndexOf('/') + 1);
      (nameIndex.get(name) ?? nameIndex.set(name, []).get(name))?.push(i);
    }
  });
  const shared = new Map<string, string[]>();
  for (const [name, holders] of nameIndex) {
    if (holders.length < 2 || holders.length > rules.parallelMaxFolders) continue;
    for (let a = 0; a < holders.length; a++) {
      for (let b = a + 1; b < holders.length; b++) {
        const key = `${String(holders[a])}:${String(holders[b])}`;
        (shared.get(key) ?? shared.set(key, []).get(key))?.push(name);
      }
    }
  }
  const parallels = [...shared]
    .map(([key, names]) => {
      const [a, b] = key.split(':').map(Number);
      const left = folderList[a ?? 0];
      const right = folderList[b ?? 0];
      return { left, right, names };
    })
    .filter(
      (pair): pair is { left: [string, string[]]; right: [string, string[]]; names: string[] } =>
        pair.left !== undefined && pair.right !== undefined,
    )
    .filter(({ left, right, names }) => {
      if (names.length < rules.parallelMinShared) return false;
      const overlap = names.length / Math.min(left[1].length, right[1].length);
      if (overlap < rules.parallelMinOverlap) return false;
      // A folder and its own sub-folder (re-export shims such as `npm/`) are not parallel.
      if (right[0].startsWith(`${left[0]}/`) || left[0].startsWith(`${right[0]}/`)) return false;
      // Product code only: tests mirror what they test, fixtures are copies on purpose.
      return !isSupportPath(`${left[0]}/x`) && !isSupportPath(`${right[0]}/x`);
    })
    .sort(
      (x, y) =>
        y.names.length - x.names.length ||
        byPath(x.left[0], y.left[0]) ||
        byPath(x.right[0], y.right[0]),
    );
  const reportedFolders = new Set<string>();
  let parallelCount = 0;
  for (const { left, right, names } of parallels) {
    if (parallelCount >= rules.maxFindingsPerKind) break;
    if (reportedFolders.has(left[0]) && reportedFolders.has(right[0])) continue;
    reportedFolders.add(left[0]);
    reportedFolders.add(right[0]);
    parallelCount++;
    names.sort(byPath);
    const pathIn = (folder: string, name: string): string =>
      folder === '' ? name : `${folder}/${name}`;
    let similar = 0;
    let identical = 0;
    for (const name of names) {
      const sizeA = sizeOf.get(pathIn(left[0], name)) ?? 0;
      const sizeB = sizeOf.get(pathIn(right[0], name)) ?? 0;
      if (Math.abs(sizeA - sizeB) <= 0.15 * Math.max(sizeA, sizeB)) similar++;
      const shaA = files.find((file) => file.path === pathIn(left[0], name))?.sha;
      const shaB = files.find((file) => file.path === pathIn(right[0], name))?.sha;
      if (contentIds && shaA !== undefined && shaA === shaB) identical++;
    }
    const metrics: Metric[] = [
      { id: 'sharedNames', value: names.length },
      { id: 'overlap', value: names.length / Math.min(left[1].length, right[1].length) },
      { id: 'similarSizes', value: similar },
    ];
    if (contentIds) metrics.push({ id: 'identical', value: identical });
    findings.push(
      finding('parallel', `${left[0] || '/'} ↔ ${right[0] || '/'}`, {
        severity: 'low',
        basis: 'heuristic',
        modules: [left[0], right[0]],
        files: names.flatMap((name) => [pathIn(left[0], name), pathIn(right[0], name)]),
        metrics,
        caveats: ['conventions'],
      }),
    );
  }

  // ── Isolated modules and files ────────────────────────────────────────
  if (moduleLinks.length > 0) {
    const isolated = modules
      .filter((module) => {
        if (module.support || module.afferent > 0 || module.efferent > 0) return false;
        const paths = moduleFiles.get(module.id) ?? [];
        const importableHere = paths.filter(
          (path) => detectLanguage(path).importFamily !== null,
        ).length;
        return (
          module.analyzed >= 2 &&
          importableHere >= rules.isolatedMinCoverage * module.files &&
          module.analyzed >= rules.isolatedMinCoverage * importableHere
        );
      })
      .sort((a, b) => b.analyzed - a.analyzed || byPath(a.id, b.id));
    for (const module of isolated.slice(0, rules.maxFindingsPerKind)) {
      const paths = (moduleFiles.get(module.id) ?? []).filter((path) => exactLines.has(path));
      findings.push(
        finding('isolated-module', module.id, {
          severity: 'info',
          basis: 'heuristic',
          modules: [module.id],
          files: paths,
          metrics: [
            { id: 'files', value: module.files },
            { id: 'links', value: module.internalLinks },
            { id: 'coverage', value: module.files === 0 ? 0 : module.analyzed / module.files },
          ],
          caveats: importCaveats(paths, sampled),
        }),
      );
    }
  }
  let isolatedFiles = 0;
  if (links > 0) {
    // Go links packages, not files, and only well-covered families can prove a negative.
    const covered = new Set(
      familyCoverage
        .filter(
          (family) =>
            family.family !== 'go' &&
            family.analyzed >= rules.isolatedFilesMinCoverage * family.files,
        )
        .map((family) => family.family),
    );
    const lonely = nodes
      .map((path, id) => ({ path, id }))
      .filter(({ path, id }) => {
        const family = detectLanguage(path).importFamily;
        return (
          production[id] === true &&
          family !== null &&
          covered.has(family) &&
          exactLines.has(path) &&
          !isEntryPoint(path) &&
          (graph[id]?.length ?? 0) === 0 &&
          (incoming[id]?.length ?? 0) === 0
        );
      })
      .map(({ path }) => path)
      .sort((a, b) => linesOf(b).lines - linesOf(a).lines || byPath(a, b));
    isolatedFiles = lonely.length;
    if (lonely.length > 0) {
      findings.push(
        finding('isolated-files', '', {
          severity: 'info',
          basis: 'heuristic',
          files: lonely,
          metrics: [
            { id: 'files', value: lonely.length },
            { id: 'coverage', value: importable === 0 ? 0 : analyzedImportable / importable },
          ],
          caveats: ['entry-points', ...importCaveats(lonely, sampled)],
        }),
      );
    }
  }

  // ── Facts per file for the explorer ───────────────────────────────────
  const prodCondensation = condense(prodGraph);
  const prodLayers = layersOfDag(prodCondensation.dag);
  const fileFacts = new Map<string, FileFacts>();
  nodes.forEach((path, id) => {
    fileFacts.set(path, {
      module: moduleOf.get(path) ?? null,
      importers: incoming[id]?.length ?? 0,
      imports: graph[id]?.length ?? 0,
      layer:
        production[id] === true
          ? (prodLayers[prodCondensation.componentOf[id] ?? 0] ?? null)
          : null,
      inCycle: inCycle.has(id),
    });
  });

  findings.sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );

  return {
    coverage: {
      files: files.length,
      codeFiles: codePaths.length,
      importableFiles: importable,
      analyzedFiles: analyzedImportable,
      links,
      families: familyCoverage,
      unsupportedFiles: unsupported,
      sampledCommits: activity?.sampledCommits ?? 0,
      windowCommits: activity?.windowCommits ?? 0,
      contentIds,
      branches: branchCounts.size > 0,
    },
    summary: {
      fileCycles: cycleComponents.length,
      filesInCycles: inCycle.size,
      moduleCycles: moduleCycles.length,
      layers: layers.length,
      hubs: hubs.length,
      largeFiles: large.length,
      duplicateGroups,
      isolatedFiles,
    },
    modules,
    moduleLinks,
    layers,
    findings,
    moduleOf,
    fileFacts,
  };
}
