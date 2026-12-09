import type { ArchitectureReport, Finding } from '../analysis/architecture/architecture.ts';

export interface CityFocus {
  /** Files to keep in full colour. */
  readonly paths: readonly string[];
  /** Import links to draw on top of the roads: [importer, imported]. */
  readonly links: readonly (readonly [string, string])[];
}

/** Most hub importers drawn as routes (beyond that, the spotlight says enough). */
const MAX_HUB_ROUTES = 60;

/** Every code file of the given modules. */
function filesOf(report: ArchitectureReport, modules: readonly string[]): string[] {
  const wanted = new Set(modules);
  const files: string[] = [];
  for (const [path, module] of report.moduleOf) {
    if (wanted.has(module)) files.push(path);
  }
  return files;
}

function consecutive(chain: readonly string[]): [string, string][] {
  const links: [string, string][] = [];
  for (let i = 0; i + 1 < chain.length; i++) {
    links.push([chain[i] ?? '', chain[i + 1] ?? '']);
  }
  return links;
}

/** What "show in city" singles out for a finding. */
export function focusOf(finding: Finding, report: ArchitectureReport): CityFocus {
  switch (finding.kind) {
    case 'cycle':
    case 'chain':
      return { paths: finding.files, links: consecutive(finding.chain) };
    case 'hub': {
      const [hub = '', ...importers] = finding.files;
      return {
        paths: finding.files,
        links: importers
          .slice(0, MAX_HUB_ROUTES)
          .map((importer): [string, string] => [importer, hub]),
      };
    }
    case 'module-cycle':
    case 'coupling':
    case 'isolated-module':
    case 'layers':
      return { paths: filesOf(report, finding.modules), links: finding.links };
    default:
      return { paths: finding.files, links: finding.links };
  }
}

/** Findings that mention a file, as a file, a chain member or a member of their modules. */
export function findingsAbout(
  path: string,
  findings: readonly Finding[],
  report: ArchitectureReport,
): Finding[] {
  const module = report.moduleOf.get(path);
  return findings.filter(
    (finding) =>
      finding.files.includes(path) ||
      finding.chain.includes(path) ||
      (module !== undefined &&
        finding.kind !== 'layers' &&
        (finding.kind === 'module-cycle' ||
          finding.kind === 'coupling' ||
          finding.kind === 'isolated-module') &&
        finding.modules.includes(module)),
  );
}
