import { describe, expect, it } from 'vitest';
import { buildCityModel } from '../model/cityModel.ts';
import { applyExactLines, graphFromEdges, summarizeAnalysis } from './cityAnalysis.ts';

const files = [
  { path: 'src/main.ts', size: 900, sha: 'a' },
  { path: 'src/util.ts', size: 500, sha: 'b' },
  { path: 'src/ui/view.ts', size: 700, sha: 'c' },
];
const paths = files.map((file) => file.path);

describe('summarizeAnalysis', () => {
  const summary = summarizeAnalysis(
    {
      analyses: new Map([
        [
          'src/main.ts',
          {
            lines: 30,
            imports: [{ specifier: './util' }, { specifier: './util.ts' }, { specifier: 'react' }],
            branches: 4,
          },
        ],
        [
          'src/ui/view.ts',
          { lines: 20, imports: [{ specifier: './view' }, { specifier: '../util' }] },
        ],
      ]),
      goModules: [],
      jsPackages: [],
      failed: 0,
    },
    paths,
  );

  it('keeps exact lines and resolved, de-duplicated path edges', () => {
    expect(Object.fromEntries(summary.lines)).toEqual({ 'src/main.ts': 30, 'src/ui/view.ts': 20 });
    expect(summary.edges).toEqual([
      ['src/main.ts', 'src/util.ts'],
      ['src/ui/view.ts', 'src/util.ts'],
    ]);
    expect(summary.analyzedFiles).toBe(2);
    expect(summary.failed).toBe(false);
    // Only files whose branches were counted appear (older cached analyses lack them).
    expect(Object.fromEntries(summary.branches ?? [])).toEqual({ 'src/main.ts': 4 });
  });

  it('reports total failure when nothing could be downloaded', () => {
    const failed = summarizeAnalysis(
      { analyses: new Map(), goModules: [], jsPackages: [], failed: 12 },
      paths,
    );
    expect(failed.failed).toBe(true);
  });
});

describe('graphFromEdges and applyExactLines', () => {
  it('maps path edges onto any model and sets exact lines', () => {
    const model = buildCityModel({ owner: 'o', name: 'r' }, files);
    const graph = graphFromEdges(model, [
      ['src/main.ts', 'src/util.ts'],
      ['src/main.ts', 'src/util.ts'],
      ['src/main.ts', 'missing.ts'],
    ]);
    const id = (path: string) => model.buildingByPath.get(path)?.id;
    expect(graph.edges).toEqual([[id('src/main.ts'), id('src/util.ts')]]);
    expect(graph.incoming.get(id('src/util.ts') ?? -1)).toEqual([id('src/main.ts')]);

    applyExactLines(model, new Map([['src/main.ts', 30]]));
    expect(model.buildingByPath.get('src/main.ts')).toMatchObject({ lines: 30, linesExact: true });
    expect(model.buildingByPath.get('src/util.ts')?.linesExact).toBe(false);
  });
});
