import { describe, expect, it } from 'vitest';
import type { ActivityData, FileActivity } from '../../model/activity.ts';
import type { ArchitectureInput, Finding, FindingKind } from './architecture.ts';
import { analyzeArchitecture } from './architecture.ts';

interface Spec {
  readonly size?: number;
  readonly sha?: string;
  /** Exact lines: the file was analyzed. */
  readonly lines?: number;
  readonly imports?: readonly string[];
}

/** A city from a compact description; files with `lines` or `imports` count as analyzed. */
function city(spec: Record<string, Spec>, activity: ActivityData | null = null): ArchitectureInput {
  const entries = Object.entries(spec);
  return {
    files: entries.map(([path, file], i) => ({
      path,
      size: file.size ?? 400,
      sha: file.sha ?? (i + 1).toString(16).padStart(12, '0'),
    })),
    analysis: {
      lines: new Map(
        entries
          .filter(([, file]) => file.lines !== undefined || file.imports !== undefined)
          .map(([path, file]) => [path, file.lines ?? 12]),
      ),
      edges: entries.flatMap(([path, file]) =>
        (file.imports ?? []).map((target): [string, string] => [path, target]),
      ),
      analyzedFiles: entries.length,
      failed: false,
    },
    activity,
  };
}

function activityOf(files: Record<string, Partial<FileActivity>>, sampled = 20): ActivityData {
  return {
    byPath: new Map(
      Object.entries(files).map(([path, partial]) => [
        path,
        {
          lastChange: null,
          lastMessage: null,
          lastAuthor: null,
          changedSince: null,
          commits: 0,
          churn: 0,
          fixes: 0,
          ...partial,
        },
      ]),
    ),
    windowStart: null,
    windowCommits: sampled,
    sampledCommits: sampled,
    fixCommitsSampled: 0,
    removed: [],
  };
}

const of = (findings: readonly Finding[], kind: FindingKind): Finding[] =>
  findings.filter((finding) => finding.kind === kind);
const metric = (finding: Finding | undefined, id: string): number | undefined =>
  finding?.metrics.find((m) => m.id === id)?.value;

// app → core → util; ui ↔ util import each other; tests import core.
const layered = city({
  'src/app/main.ts': { imports: ['src/core/a.ts', 'src/ui/view.ts'] },
  'src/core/a.ts': { imports: ['src/util/log.ts'] },
  'src/core/b.ts': { imports: ['src/util/log.ts', 'src/core/a.ts'] },
  'src/ui/view.ts': { imports: ['src/util/log.ts', 'src/ui/widget.ts'] },
  'src/ui/widget.ts': { imports: ['src/util/log.ts'] },
  'src/util/log.ts': { lines: 40 },
  'src/util/fmt.ts': { imports: ['src/ui/widget.ts'] },
  'test/core.test.ts': { imports: ['src/core/a.ts', 'src/util/log.ts'] },
});

describe('analyzeArchitecture: modules and layers', () => {
  const report = analyzeArchitecture(layered);

  it('divides the product into modules, leaving tests out', () => {
    expect(report.modules.map((module) => module.id)).toEqual([
      'src/app',
      'src/core',
      'src/ui',
      'src/util',
    ]);
    expect(report.moduleOf.get('src/ui/view.ts')).toBe('src/ui');
    expect(report.moduleOf.has('test/core.test.ts')).toBe(false);
  });

  it('layers modules from foundations up, modules in a cycle sharing a layer', () => {
    expect(report.layers).toEqual([['src/ui', 'src/util'], ['src/core'], ['src/app']]);
    const util = report.modules.find((module) => module.id === 'src/util');
    // Imported by a.ts, b.ts, view.ts and widget.ts; fmt.ts imports out.
    expect(util).toMatchObject({ afferent: 4, efferent: 1, instability: 0.2, layer: 0 });
    expect(of(report.findings, 'layers')[0]).toMatchObject({ basis: 'measured', severity: 'info' });
  });

  it('reports modules that import each other, with the links behind it', () => {
    const [cycle] = of(report.findings, 'module-cycle');
    expect(cycle?.chain).toEqual(['src/ui', 'src/util', 'src/ui']);
    expect(cycle?.links).toEqual([
      ['src/ui/view.ts', 'src/util/log.ts'],
      ['src/util/fmt.ts', 'src/ui/widget.ts'],
    ]);
    expect(cycle?.basis).toBe('measured');
    const [coupling] = of(report.findings, 'coupling');
    expect(coupling?.subject).toBe('src/ui ↔ src/util');
    expect(metric(coupling, 'forward')).toBe(2);
    expect(metric(coupling, 'backward')).toBe(1);
  });

  it('finds hubs from production importers only', () => {
    const [hub] = of(report.findings, 'hub');
    expect(hub?.subject).toBe('src/util/log.ts');
    // a, b, view and widget import it; the test file does not count.
    expect(metric(hub, 'importers')).toBe(4);
    // …plus main (through a) and fmt (through widget).
    expect(metric(hub, 'dependents')).toBe(6);
    expect(hub?.files[0]).toBe('src/util/log.ts');
    expect(report.fileFacts.get('src/util/log.ts')).toMatchObject({
      importers: 5,
      imports: 0,
      layer: 0,
      inCycle: false,
    });
  });
});

describe('analyzeArchitecture: file-level findings', () => {
  it('finds import cycles with a concrete loop', () => {
    const report = analyzeArchitecture(
      city({
        'lib/a.js': { imports: ['lib/b.js'] },
        'lib/b.js': { imports: ['lib/c.js'] },
        'lib/c.js': { imports: ['lib/a.js', 'lib/d.js'] },
        'lib/d.js': { lines: 3 },
      }),
    );
    const [cycle] = of(report.findings, 'cycle');
    expect(cycle?.chain).toEqual(['lib/a.js', 'lib/b.js', 'lib/c.js', 'lib/a.js']);
    expect(cycle?.files).toHaveLength(3);
    expect(metric(cycle, 'files')).toBe(3);
    expect(report.summary).toMatchObject({ fileCycles: 1, filesInCycles: 3 });
    expect(report.fileFacts.get('lib/b.js')?.inCycle).toBe(true);
    expect(report.fileFacts.get('lib/d.js')?.inCycle).toBe(false);
  });

  it('follows the deepest import chain outside cycles', () => {
    const report = analyzeArchitecture(
      city({
        'pkg/e.py': { imports: ['pkg/d.py'] },
        'pkg/d.py': { imports: ['pkg/c.py'] },
        'pkg/c.py': { imports: ['pkg/b.py'] },
        'pkg/b.py': { imports: ['pkg/a.py'] },
        'pkg/a.py': { lines: 5 },
      }),
    );
    const [chain] = of(report.findings, 'chain');
    expect(chain?.chain).toEqual(['pkg/e.py', 'pkg/d.py', 'pkg/c.py', 'pkg/b.py', 'pkg/a.py']);
    expect(metric(chain, 'depth')).toBe(5);
    expect(chain?.caveats).toContain('python-imports');
  });

  it('flags large product files, measured or estimated, but not generated or test code', () => {
    const report = analyzeArchitecture(
      city({
        'src/engine.ts': { lines: 4500, size: 140_000 },
        'src/estimated.ts': { size: 70_000 },
        'src/api.pb.go': { size: 900_000 },
        'test/huge.test.ts': { lines: 9000 },
      }),
    );
    const large = of(report.findings, 'large-file');
    expect(large.map((finding) => finding.subject)).toEqual(['src/engine.ts', 'src/estimated.ts']);
    expect(large[0]).toMatchObject({ severity: 'high', basis: 'measured', caveats: [] });
    expect(large[1]).toMatchObject({ basis: 'heuristic', caveats: ['estimated-lines'] });
    expect(large[1]?.metrics[0]).toEqual({ id: 'lines', value: 2188, estimated: true });
  });

  it('finds identical files by blob, only when real blob SHAs are known', () => {
    const files = {
      'src/a/helpers.ts': { size: 2048, sha: 'abcdef123456' },
      'src/b/helpers.ts': { size: 2048, sha: 'abcdef123456' },
      'src/c/tiny.ts': { size: 10, sha: '0123456789ab' },
      'src/d/tiny.ts': { size: 10, sha: '0123456789ab' },
    };
    const report = analyzeArchitecture(city(files));
    const [duplicate] = of(report.findings, 'duplicate');
    expect(duplicate?.files).toEqual(['src/a/helpers.ts', 'src/b/helpers.ts']);
    expect(metric(duplicate, 'copies')).toBe(2);
    expect(report.summary.duplicateGroups).toBe(1);
    expect(report.coverage.contentIds).toBe(true);

    // Gallery snapshots carry placeholders instead of blob SHAs.
    const snapshotLike = city(
      Object.fromEntries(
        Object.entries(files).map(([path, file], i) => [path, { ...file, sha: `snapshot-${i}` }]),
      ),
    );
    const blind = analyzeArchitecture(snapshotLike);
    expect(of(blind.findings, 'duplicate')).toEqual([]);
    expect(blind.coverage.contentIds).toBe(false);
  });

  it('notices parallel folder structures, but not tests or a folder and its sub-folder', () => {
    const names = ['alpha', 'beta', 'gamma', 'delta'];
    const spec: Record<string, Spec> = {};
    for (const name of names) {
      spec[`src/v1/${name}.ts`] = { size: 1000 };
      spec[`src/v2/${name}.ts`] = { size: 1050 };
      spec[`test/v1/${name}.ts`] = {};
      spec[`test/v2/${name}.ts`] = {};
      spec[`pkg/${name}.js`] = {};
      spec[`pkg/npm/${name}.js`] = {};
    }
    const report = analyzeArchitecture(city(spec));
    const parallel = of(report.findings, 'parallel');
    expect(parallel.map((finding) => finding.subject)).toEqual(['src/v1 ↔ src/v2']);
    expect(metric(parallel[0], 'sharedNames')).toBe(4);
    expect(metric(parallel[0], 'similarSizes')).toBe(4);
    expect(parallel[0]?.basis).toBe('heuristic');
  });

  it('lists isolated modules and files only where the analysis can tell', () => {
    const report = analyzeArchitecture(
      city({
        'src/app/main.js': { imports: ['src/core/a.js'] },
        'src/core/a.js': { lines: 9 },
        'src/legacy/old1.js': { imports: ['src/legacy/old2.js'] },
        'src/legacy/old2.js': { lines: 9 },
        'src/core/orphan.js': { lines: 300 },
        'src/core/index.js': { lines: 2 },
        'src/go/thing.go': { lines: 50 },
      }),
    );
    const [module] = of(report.findings, 'isolated-module');
    expect(module?.subject).toBe('src/legacy');
    const [files] = of(report.findings, 'isolated-files');
    // index.js is an entry point; Go links packages, not files.
    expect(files?.files).toEqual(['src/core/orphan.js']);
    expect(files?.caveats).toContain('entry-points');
  });

  it('ranks change hotspots and unusual changes from sampled commits', () => {
    const activity = activityOf({
      'src/busy.ts': { commits: 6, churn: 120, fixes: 1 },
      'src/fixed.ts': { commits: 2, churn: 10, fixes: 2 },
      'src/rewritten.ts': { commits: 1, churn: 900 },
      'CHANGELOG.md': { commits: 9, fixes: 5 },
      'test/busy.test.ts': { commits: 8, fixes: 4 },
    });
    const report = analyzeArchitecture(
      city(
        {
          'src/busy.ts': { lines: 800 },
          'src/fixed.ts': { lines: 40 },
          'src/rewritten.ts': { lines: 100 },
          'CHANGELOG.md': {},
          'test/busy.test.ts': {},
        },
        activity,
      ),
    );
    const hotspots = of(report.findings, 'hotspot');
    expect(hotspots.map((finding) => finding.subject)).toEqual(['src/busy.ts', 'src/fixed.ts']);
    expect(hotspots[0]).toMatchObject({ severity: 'medium', basis: 'heuristic' });
    expect(metric(hotspots[0], 'sampledCommits')).toBe(20);
    // Hotspots already show their fixes; documentation and tests are not product code.
    const unusual = of(report.findings, 'unusual-change');
    expect(unusual.map((finding) => finding.subject)).toEqual(['src/rewritten.ts']);
  });

  it('orders findings by severity and gives every one a unique id', () => {
    const report = analyzeArchitecture(layered);
    const order = ['high', 'medium', 'low', 'info'];
    const severities = report.findings.map((finding) => order.indexOf(finding.severity));
    expect([...severities].sort((a, b) => a - b)).toEqual(severities);
    expect(new Set(report.findings.map((finding) => finding.id)).size).toBe(report.findings.length);
  });
});

describe('analyzeArchitecture: missing or unusual data', () => {
  it('returns an empty report for an empty repository', () => {
    const report = analyzeArchitecture({ files: [], analysis: null, activity: null });
    expect(report.findings).toEqual([]);
    expect(report.modules).toEqual([]);
    expect(report.layers).toEqual([]);
    expect(report.coverage).toMatchObject({ files: 0, codeFiles: 0, links: 0, contentIds: false });
  });

  it('still reports sizes and activity without a source analysis', () => {
    const report = analyzeArchitecture({
      files: [{ path: 'src/big.rb', size: 64_000, sha: 'aaaaaaaaaaaa' }],
      analysis: null,
      activity: activityOf({ 'src/big.rb': { commits: 3 } }),
    });
    expect(of(report.findings, 'large-file')[0]?.basis).toBe('heuristic');
    expect(of(report.findings, 'hotspot')).toHaveLength(1);
    expect(report.coverage).toMatchObject({ importableFiles: 0, unsupportedFiles: 1, links: 0 });
  });

  it('ignores links to files that are not in today’s tree', () => {
    const input = city({ 'a.js': { imports: ['gone.js', 'a.js'] } });
    const report = analyzeArchitecture(input);
    expect(report.coverage.links).toBe(0);
  });

  it('handles a large repository quickly', () => {
    const spec: Record<string, Spec> = {};
    for (let i = 0; i < 20_000; i++) {
      const module = `src/m${i % 40}`;
      spec[`${module}/f${i}.ts`] = {
        lines: 50 + (i % 300),
        imports: [`src/m${(i + 1) % 40}/f${(i + 41) % 20_000}.ts`, `src/m0/f0.ts`],
      };
    }
    const start = performance.now();
    const report = analyzeArchitecture(city(spec));
    const elapsed = performance.now() - start;
    expect(report.coverage.analyzedFiles).toBe(20_000);
    expect(of(report.findings, 'hub')[0]?.subject).toBe('src/m0/f0.ts');
    expect(elapsed).toBeLessThan(5000);
  });
});
