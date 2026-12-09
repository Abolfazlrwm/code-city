import { describe, expect, it } from 'vitest';
import type { ArchitectureInput } from '../analysis/architecture/architecture.ts';
import { analyzeArchitecture } from '../analysis/architecture/architecture.ts';
import { findingsAbout, focusOf } from './focus.ts';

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
    'src/ui/a.ts': ['src/ui/b.ts', 'src/util/log.ts'],
    'src/ui/b.ts': ['src/ui/a.ts', 'src/util/log.ts'],
    'src/ui/c.ts': ['src/util/log.ts'],
    'src/util/fmt.ts': ['src/ui/c.ts'],
    'src/util/log.ts': [],
  }),
);
const find = (kind: string) => report.findings.find((finding) => finding.kind === kind);

describe('focusOf', () => {
  it('draws a cycle as the links of its loop', () => {
    const cycle = find('cycle');
    expect(cycle).toBeDefined();
    if (!cycle) return;
    const focus = focusOf(cycle, report);
    expect(focus.paths).toEqual(cycle.files);
    expect(focus.links).toEqual([
      ['src/ui/a.ts', 'src/ui/b.ts'],
      ['src/ui/b.ts', 'src/ui/a.ts'],
    ]);
  });

  it('shows whole modules for module-level findings', () => {
    const cycle = find('module-cycle');
    expect(cycle).toBeDefined();
    if (!cycle) return;
    const focus = focusOf(cycle, report);
    expect([...focus.paths].sort()).toEqual([
      'src/ui/a.ts',
      'src/ui/b.ts',
      'src/ui/c.ts',
      'src/util/fmt.ts',
      'src/util/log.ts',
    ]);
    expect(focus.links.length).toBeGreaterThan(0);
  });

  it('routes a hub’s importers to it', () => {
    const hub = find('hub');
    expect(hub?.subject).toBe('src/util/log.ts');
    if (!hub) return;
    expect(focusOf(hub, report).links).toContainEqual(['src/ui/a.ts', 'src/util/log.ts']);
  });
});

describe('findingsAbout', () => {
  it('finds the findings that mention a file directly or through its module', () => {
    const kinds = findingsAbout('src/ui/a.ts', report.findings, report).map((f) => f.kind);
    expect(kinds).toContain('cycle');
    expect(kinds).toContain('module-cycle');
    expect(kinds).not.toContain('layers');
    expect(findingsAbout('nowhere.ts', report.findings, report)).toEqual([]);
  });
});
