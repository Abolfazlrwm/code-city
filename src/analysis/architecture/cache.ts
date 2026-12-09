import type { ArchitectureInput } from './architecture.ts';
import type { ArchitectureProvider, ProvidedReport } from './provider.ts';
import { localRulesProvider } from './provider.ts';

interface Entry {
  readonly input: ArchitectureInput;
  readonly provider: ArchitectureProvider;
  readonly report: Promise<ProvidedReport>;
}

/** Reports of the last few cities (the explorer and the quests share them). */
const entries: Entry[] = [];
const KEEP = 3;

function same(a: ArchitectureInput, b: ArchitectureInput): boolean {
  return a.files === b.files && a.analysis === b.analysis && a.activity === b.activity;
}

/**
 * The architecture report for this data, computed once: the same files,
 * analysis and activity objects give back the same report. New data (exact
 * analysis arriving, a refresh) gives a new one.
 */
export function reportFor(
  input: ArchitectureInput,
  provider: ArchitectureProvider = localRulesProvider,
): Promise<ProvidedReport> {
  const known = entries.find((entry) => entry.provider === provider && same(entry.input, input));
  if (known) return known.report;
  // Give the page a frame to show a loading state before a large analysis.
  const report = new Promise<void>((resolve) => {
    setTimeout(resolve, 16);
  }).then(() => provider.analyze(input));
  entries.unshift({ input, provider, report });
  entries.length = Math.min(entries.length, KEEP);
  // A failed analysis may succeed next time.
  report.catch(() => {
    const index = entries.findIndex((entry) => entry.report === report);
    if (index >= 0) entries.splice(index, 1);
  });
  return report;
}
