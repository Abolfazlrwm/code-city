import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Finding, FindingKind } from '../analysis/architecture/architecture.ts';
import { loadLocale, setLocale } from '../i18n/i18n.ts';
import { describeFinding, formatMetric, moduleName, searchText } from './findingText.ts';

beforeAll(async () => {
  await loadLocale('fa');
});

function finding(kind: FindingKind, overrides: Partial<Finding> = {}): Finding {
  return {
    id: `${kind}:x`,
    kind,
    severity: 'medium',
    basis: 'measured',
    subject: 'src/core/engine.ts',
    files: ['src/core/engine.ts'],
    modules: [],
    chain: [],
    links: [],
    metrics: [],
    caveats: [],
    ...overrides,
  };
}

const KINDS: readonly FindingKind[] = [
  'layers',
  'cycle',
  'module-cycle',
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

describe('describeFinding', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('names what was found, with the numbers behind it', () => {
    expect(describeFinding(finding('cycle', { metrics: [{ id: 'files', value: 12 }] })).title).toBe(
      'Import cycle of 12 files',
    );
    expect(describeFinding(finding('hub')).title).toBe('Dependency hub: engine.ts');
    expect(describeFinding(finding('coupling', { modules: ['src/ui', ''] })).title).toBe(
      'src/ui and (root files) import each other',
    );
  });

  it('explains why it matters and which rule produced it', () => {
    const text = describeFinding(finding('large-file'));
    expect(text.why).toMatch(/harder to review/);
    expect(text.rule).toBe(
      'Product code with at least 1,000 lines (medium from 2,000, high from 4,000).',
    );
    expect(describeFinding(finding('hub')).rule).toContain('10%');
  });

  it('has a title, a reason and a rule for every kind in both languages', () => {
    for (const locale of ['en', 'fa'] as const) {
      setLocale(locale);
      for (const kind of KINDS) {
        const text = describeFinding(finding(kind, { modules: ['a', 'b'] }));
        expect(text.title, kind).not.toMatch(/arch\.|\{/);
        expect(text.why.length, kind).toBeGreaterThan(20);
        expect(text.rule, kind).not.toMatch(/\{/);
      }
    }
  });

  it('formats metrics: shares, sizes and estimates', () => {
    expect(formatMetric({ id: 'dependentShare', value: 0.456 })).toEqual({
      label: 'Of analyzed product files',
      value: '46%',
      estimated: false,
    });
    expect(formatMetric({ id: 'lines', value: 2187.6, estimated: true }).value).toBe('≈2,188');
    expect(formatMetric({ id: 'size', value: 2048 }).value).toMatch(/2(\.0)? KB/);
  });

  it('translates caveats and module names', () => {
    const text = describeFinding(finding('cycle', { caveats: ['sampled', 'type-imports'] }));
    expect(text.caveats).toHaveLength(2);
    expect(text.caveats[1]).toMatch(/type-only/);
    expect(moduleName('')).toBe('(root files)');
    setLocale('fa');
    expect(moduleName('')).toBe('(فایل‌های ریشه)');
  });

  it('lets a search match files that are not in the title', () => {
    const item = finding('cycle', { files: ['lib/a.js', 'lib/hidden.js'] });
    expect(searchText(item, describeFinding(item))).toContain('lib/hidden.js');
  });
});
