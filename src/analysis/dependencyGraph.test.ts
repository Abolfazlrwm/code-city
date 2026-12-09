import { describe, expect, it } from 'vitest';
import { buildCityModel } from '../model/cityModel.ts';
import type { FileAnalysis } from './dependencyGraph.ts';
import { buildDependencyGraph } from './dependencyGraph.ts';
import { ImportResolver } from './resolve.ts';

const files = [
  { path: 'src/main.ts', size: 900, sha: 'a' },
  { path: 'src/util.ts', size: 500, sha: 'b' },
  { path: 'src/ui/view.ts', size: 700, sha: 'c' },
  { path: 'README.md', size: 100, sha: 'd' },
];

describe('buildDependencyGraph', () => {
  const model = buildCityModel({ owner: 'o', name: 'r' }, files);
  const resolver = new ImportResolver({ paths: files.map((f) => f.path) });
  const analyses = new Map<string, FileAnalysis>([
    [
      'src/main.ts',
      {
        lines: 30,
        imports: [
          { specifier: './util' },
          { specifier: './ui/view' },
          { specifier: './util.ts' },
          { specifier: 'react' },
        ],
      },
    ],
    ['src/ui/view.ts', { lines: 20, imports: [{ specifier: '../util' }, { specifier: './view' }] }],
  ]);
  const graph = buildDependencyGraph(model, analyses, resolver);
  const id = (path: string) => model.buildingByPath.get(path)?.id ?? -1;

  it('creates one edge per importer/imported pair', () => {
    expect(graph.edges).toEqual([
      [id('src/main.ts'), id('src/util.ts')],
      [id('src/main.ts'), id('src/ui/view.ts')],
      [id('src/ui/view.ts'), id('src/util.ts')],
    ]);
  });

  it('indexes outgoing and incoming edges', () => {
    expect(graph.outgoing.get(id('src/main.ts'))).toEqual([
      id('src/util.ts'),
      id('src/ui/view.ts'),
    ]);
    expect(graph.incoming.get(id('src/util.ts'))).toEqual([
      id('src/main.ts'),
      id('src/ui/view.ts'),
    ]);
  });

  it('counts internal and external imports and drops self-imports', () => {
    // main.ts: ./util, ./ui/view, ./util.ts; view.ts: ../util and the self-reference ./view.
    expect(graph.internalImports).toBe(5);
    expect(graph.externalImports).toBe(1);
  });

  it('routes imports of merged files to their block', () => {
    const many = [
      { path: 'lib/a.ts', size: 9000, sha: '1' },
      ...Array.from({ length: 6 }, (_, i) => ({
        path: `lib/small/s${i}.ts`,
        size: 10 + i,
        sha: `s${i}`,
      })),
    ];
    const capped = buildCityModel({ owner: 'o', name: 'r' }, many, { maxBuildings: 3 });
    const graphWithBlocks = buildDependencyGraph(
      capped,
      new Map([['lib/a.ts', { lines: 1, imports: [{ specifier: './small/s0' }] }]]),
      new ImportResolver({ paths: many.map((f) => f.path) }),
    );
    const block = capped.buildingByPath.get('lib/small/…');
    expect(block).toBeDefined();
    expect(graphWithBlocks.edges).toEqual([[capped.buildingByPath.get('lib/a.ts')?.id, block?.id]]);
  });
});
