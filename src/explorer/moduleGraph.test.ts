import { describe, expect, it } from 'vitest';
import type { ArchitectureInput } from '../analysis/architecture/architecture.ts';
import { analyzeArchitecture } from '../analysis/architecture/architecture.ts';
import { DEFAULT_GRAPH, layoutModuleGraph } from './moduleGraph.ts';

function cityOf(imports: Record<string, string[]>): ArchitectureInput {
  const paths = [...new Set([...Object.keys(imports), ...Object.values(imports).flat()])];
  return {
    files: paths.map((path, i) => ({
      path,
      size: 500,
      sha: (i + 1).toString(16).padStart(12, '0'),
    })),
    analysis: {
      lines: new Map(paths.map((path) => [path, 20])),
      edges: Object.entries(imports).flatMap(([from, targets]) =>
        targets.map((to): [string, string] => [from, to]),
      ),
      analyzedFiles: paths.length,
      failed: false,
    },
    activity: null,
  };
}

const report = analyzeArchitecture(
  cityOf({
    'src/app/main.ts': ['src/core/a.ts', 'src/ui/view.ts'],
    'src/core/a.ts': ['src/util/log.ts'],
    'src/ui/view.ts': ['src/util/log.ts'],
    'src/util/fmt.ts': ['src/ui/widget.ts'],
  }),
);

describe('layoutModuleGraph', () => {
  const layout = layoutModuleGraph(report);
  const node = (id: string) => layout.nodes.find((n) => n.id === id);

  it('stacks layers with foundations at the bottom', () => {
    const app = node('src/app');
    const core = node('src/core');
    const util = node('src/util');
    expect(app?.y).toBe(DEFAULT_GRAPH.margin);
    expect(core?.y).toBeGreaterThan(app?.y ?? 0);
    expect(util?.y).toBeGreaterThan(core?.y ?? 0);
    expect(node('src/ui')?.y).toBe(util?.y);
    expect(layout.height).toBe(DEFAULT_GRAPH.margin * 2 + 2 * DEFAULT_GRAPH.rowGap);
  });

  it('marks modules and links that form a cycle', () => {
    expect(node('src/ui')?.cyclic).toBe(true);
    expect(node('src/core')?.cyclic).toBe(false);
    const cyclic = layout.edges.filter((edge) => edge.cyclic).map((e) => `${e.from}>${e.to}`);
    expect(cyclic.sort()).toEqual(['src/ui>src/util', 'src/util>src/ui']);
    // Same-row links arc over the row; the rest are curves between rows.
    expect(layout.edges.find((e) => e.from === 'src/ui')?.path).toMatch(/^M[\d.]+ [\d.]+ Q/);
    expect(layout.edges.find((e) => e.from === 'src/app')?.path).toMatch(/^M[\d.]+ [\d.]+ C/);
  });

  it('keeps the drawing readable by leaving out the least connected modules', () => {
    const small = layoutModuleGraph(report, { ...DEFAULT_GRAPH, maxNodes: 2 });
    expect(small.nodes).toHaveLength(2);
    expect(small.hidden).toBe(2);
    for (const edge of small.edges) {
      expect(small.nodes.some((n) => n.id === edge.from)).toBe(true);
      expect(small.nodes.some((n) => n.id === edge.to)).toBe(true);
    }
  });

  it('draws nothing for a repository without module links', () => {
    const empty = layoutModuleGraph(analyzeArchitecture(cityOf({ 'a.js': [] })));
    expect(empty.nodes).toEqual([]);
    expect(empty.edges).toEqual([]);
  });
});
