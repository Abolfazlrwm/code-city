import type {
  Finding,
  FindingKind,
  Metric,
  MetricId,
} from '../analysis/architecture/architecture.ts';
import { ARCHITECTURE_RULES } from '../analysis/architecture/architecture.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatNumber, getLocale, t } from '../i18n/i18n.ts';
import { formatBytes } from '../util/format.ts';

export interface MetricText {
  readonly label: string;
  readonly value: string;
  readonly estimated: boolean;
}

export interface FindingText {
  readonly title: string;
  readonly why: string;
  readonly rule: string;
  readonly metrics: readonly MetricText[];
  readonly caveats: readonly string[];
}

/** A module's display name: its folder, or "(root files)". */
export function moduleName(id: string): string {
  return id === '' ? t('arch.module.root') : id;
}

/** The last part of a path, for compact titles. */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function percent(share: number): string {
  return formatNumber(share, { style: 'percent', maximumFractionDigits: share < 0.1 ? 1 : 0 });
}

const SHARES: ReadonlySet<MetricId> = new Set(['dependentShare', 'overlap', 'share', 'coverage']);

export function formatMetric(metric: Metric): MetricText {
  let value: string;
  if (metric.id === 'size') {
    value = formatBytes(metric.value, getLocale());
  } else if (SHARES.has(metric.id)) {
    value = percent(metric.value);
  } else {
    value = `${metric.estimated === true ? '≈' : ''}${formatNumber(Math.round(metric.value))}`;
  }
  return {
    label: t(`arch.metric.${metric.id}`),
    value,
    estimated: metric.estimated === true,
  };
}

function metricValue(finding: Finding, id: MetricId): number {
  return finding.metrics.find((metric) => metric.id === id)?.value ?? 0;
}

function ruleText(kind: FindingKind): string {
  const rules = ARCHITECTURE_RULES;
  switch (kind) {
    case 'hub':
      return t('arch.kind.hub.rule', {
        importers: rules.hubMinImporters,
        share: percent(rules.hubShare),
        absolute: rules.hubAbsolute,
      });
    case 'coupling':
      return t('arch.kind.coupling.rule', { min: rules.couplingMinLinks });
    case 'large-file':
      return t('arch.kind.large-file.rule', {
        lines: rules.largeLines,
        medium: rules.veryLargeLines,
        high: rules.hugeLines,
      });
    case 'hotspot':
      return t('arch.kind.hotspot.rule', { commits: rules.hotspotMinCommits });
    case 'unusual-change':
      return t('arch.kind.unusual-change.rule', {
        fixes: rules.unusualMinFixes,
        ratio: rules.unusualChurnRatio,
      });
    case 'duplicate':
      return t('arch.kind.duplicate.rule', {
        bytes: formatBytes(rules.duplicateMinBytes, getLocale()),
      });
    case 'parallel':
      return t('arch.kind.parallel.rule', {
        shared: rules.parallelMinShared,
        overlap: percent(rules.parallelMinOverlap),
      });
    default:
      return t(`arch.kind.${kind}.rule`);
  }
}

function titleText(finding: Finding): string {
  const [left = '', right = ''] = finding.modules;
  switch (finding.kind) {
    case 'layers':
      return t('arch.kind.layers.title', { count: metricValue(finding, 'layers') });
    case 'cycle':
      return t('arch.kind.cycle.title', { count: metricValue(finding, 'files') });
    case 'module-cycle':
      return t('arch.kind.module-cycle.title', { count: metricValue(finding, 'modules') });
    case 'hub':
    case 'large-file':
    case 'hotspot':
    case 'unusual-change':
      return t(`arch.kind.${finding.kind}.title`, { file: fileName(finding.subject) });
    case 'coupling':
      return t('arch.kind.coupling.title', { a: moduleName(left), b: moduleName(right) });
    case 'chain':
      return t('arch.kind.chain.title', { count: metricValue(finding, 'depth') });
    case 'duplicate':
      return t('arch.kind.duplicate.title', { count: metricValue(finding, 'copies') });
    case 'parallel':
      return t('arch.kind.parallel.title', { a: left || '/', b: right || '/' });
    case 'isolated-module':
      return t('arch.kind.isolated-module.title', { module: moduleName(finding.subject) });
    case 'isolated-files':
      return t('arch.kind.isolated-files.title', { count: metricValue(finding, 'files') });
  }
}

/** Everything the explorer says about a finding, in the current language. */
export function describeFinding(finding: Finding): FindingText {
  const whyKey: StringKey = `arch.kind.${finding.kind}.why`;
  return {
    title: titleText(finding),
    why: t(whyKey),
    rule: ruleText(finding.kind),
    metrics: finding.metrics.map(formatMetric),
    caveats: finding.caveats.map((caveat) => t(`arch.caveat.${caveat}`)),
  };
}

/** Lower-case text a search box can match against: titles, subjects and every file. */
export function searchText(finding: Finding, text: FindingText): string {
  return [text.title, finding.subject, ...finding.modules, ...finding.files, ...finding.chain]
    .join('\n')
    .toLowerCase();
}
