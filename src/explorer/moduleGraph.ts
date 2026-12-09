import type { ArchitectureReport } from '../analysis/architecture/architecture.ts';
import { adjacency, stronglyConnectedComponents } from '../analysis/architecture/graph.ts';

export interface GraphNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly layer: number;
  readonly files: number;
  /** Part of a group of modules that import each other. */
  readonly cyclic: boolean;
  readonly instability: number | null;
}

export interface GraphEdge {
  readonly from: string;
  readonly to: string;
  readonly links: number;
  /** Both ends import each other, directly or through other modules. */
  readonly cyclic: boolean;
  /** SVG path from the importer to the imported module. */
  readonly path: string;
}

export interface GraphLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  /** Linked modules left out to keep the drawing readable. */
  readonly hidden: number;
}

export interface GraphOptions {
  readonly minWidth: number;
  readonly rowGap: number;
  readonly columnGap: number;
  readonly margin: number;
  readonly maxNodes: number;
}

export const DEFAULT_GRAPH: GraphOptions = {
  minWidth: 520,
  rowGap: 92,
  columnGap: 74,
  margin: 64,
  maxNodes: 48,
};

/**
 * Lay the module graph out in rows by layer: the modules everything builds
 * on at the bottom, the ones that build on most at the top. Rows are ordered
 * by the barycentre of their neighbours to reduce crossings.
 */
export function layoutModuleGraph(
  report: ArchitectureReport,
  options: GraphOptions = DEFAULT_GRAPH,
): GraphLayout {
  const linkedModules = report.modules.filter((module) => module.layer !== null);
  const weight = (id: string): number =>
    report.moduleLinks
      .filter((link) => link.from === id || link.to === id)
      .reduce((sum, link) => sum + link.links, 0);
  const kept = [...linkedModules]
    .sort((a, b) => weight(b.id) - weight(a.id) || b.files - a.files || a.id.localeCompare(b.id))
    .slice(0, options.maxNodes);
  const keptIds = new Set(kept.map((module) => module.id));
  const links = report.moduleLinks.filter((link) => keptIds.has(link.from) && keptIds.has(link.to));

  const index = new Map(kept.map((module, i) => [module.id, i]));
  const graph = adjacency(
    kept.length,
    links.map((link): [number, number] => [index.get(link.from) ?? 0, index.get(link.to) ?? 0]),
  );
  const componentOf = new Int32Array(kept.length);
  const components = stronglyConnectedComponents(graph);
  components.forEach((members, c) => {
    for (const member of members) componentOf[member] = c;
  });
  const cyclic = (i: number): boolean => (components[componentOf[i] ?? 0]?.length ?? 0) > 1;

  const top = kept.reduce((most, module) => Math.max(most, module.layer ?? 0), 0);
  const rows: number[][] = Array.from({ length: top + 1 }, () => []);
  kept.forEach((module, i) => rows[top - (module.layer ?? 0)]?.push(i));
  for (const row of rows) row.sort((a, b) => (kept[a]?.id ?? '').localeCompare(kept[b]?.id ?? ''));

  // Neighbours in both directions, for barycentre ordering.
  const neighbours: number[][] = kept.map(() => []);
  graph.forEach((targets, from) => {
    for (const to of targets) {
      neighbours[from]?.push(to);
      neighbours[to]?.push(from);
    }
  });
  const order = new Float64Array(kept.length);
  const renumber = (): void => {
    for (const row of rows)
      row.forEach((node, i) => (order[node] = i / Math.max(1, row.length - 1)));
  };
  renumber();
  for (let sweep = 0; sweep < 6; sweep++) {
    const sequence = sweep % 2 === 0 ? rows : [...rows].reverse();
    for (const row of sequence) {
      const centre = new Map<number, number>();
      for (const node of row) {
        const around = neighbours[node] ?? [];
        centre.set(
          node,
          around.length === 0
            ? (order[node] ?? 0)
            : around.reduce((sum, other) => sum + (order[other] ?? 0), 0) / around.length,
        );
      }
      row.sort((a, b) => (centre.get(a) ?? 0) - (centre.get(b) ?? 0) || a - b);
      renumber();
    }
  }

  const widest = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const width = Math.max(options.minWidth, options.margin * 2 + (widest - 1) * options.columnGap);
  const height = options.margin * 2 + Math.max(0, rows.length - 1) * options.rowGap;
  const positions = new Map<number, { x: number; y: number }>();
  rows.forEach((row, r) => {
    const span = width - options.margin * 2;
    row.forEach((node, i) => {
      const x =
        row.length === 1 ? width / 2 : options.margin + (span * i) / Math.max(1, row.length - 1);
      positions.set(node, { x, y: options.margin + r * options.rowGap });
    });
  });

  const nodes: GraphNode[] = kept.map((module, i) => {
    const at = positions.get(i) ?? { x: 0, y: 0 };
    return {
      id: module.id,
      x: at.x,
      y: at.y,
      r: Math.min(22, 6 + Math.sqrt(module.files) * 1.6),
      layer: module.layer ?? 0,
      files: module.files,
      cyclic: cyclic(i),
      instability: module.instability,
    };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges: GraphEdge[] = links.map((link) => {
    const a = byId.get(link.from);
    const b = byId.get(link.to);
    const sameComponent =
      componentOf[index.get(link.from) ?? 0] === componentOf[index.get(link.to) ?? 0];
    let path = '';
    if (a && b) {
      if (Math.abs(a.y - b.y) < 1) {
        // Same row (modules in one cycle): an arc above the row.
        const lift = 26 + Math.abs(a.x - b.x) * 0.18;
        path = `M${fixed(a.x)} ${fixed(a.y - a.r)} Q${fixed((a.x + b.x) / 2)} ${fixed(a.y - lift)} ${fixed(b.x)} ${fixed(b.y - b.r)}`;
      } else {
        const down = b.y > a.y ? 1 : -1;
        const y1 = a.y + a.r * down;
        const y2 = b.y - b.r * down;
        const bend = (y2 - y1) * 0.45;
        path = `M${fixed(a.x)} ${fixed(y1)} C${fixed(a.x)} ${fixed(y1 + bend)} ${fixed(b.x)} ${fixed(y2 - bend)} ${fixed(b.x)} ${fixed(y2)}`;
      }
    }
    return { from: link.from, to: link.to, links: link.links, cyclic: sameComponent, path };
  });
  return { width, height, nodes, edges, hidden: linkedModules.length - kept.length };
}

function fixed(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}
