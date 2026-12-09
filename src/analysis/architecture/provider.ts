import type { ArchitectureInput, ArchitectureReport } from './architecture.ts';
import { analyzeArchitecture } from './architecture.ts';

/**
 * Who produced an architecture report. Shown next to the findings so a
 * visitor always knows whether rules or a model looked at the code.
 */
export interface ProviderInfo {
  readonly id: string;
  readonly label: string;
  /**
   * `local`: runs in this page on data already loaded; nothing is sent anywhere.
   * `remote`: sends a summary of the repository to a service (an AI model, say).
   */
  readonly kind: 'local' | 'remote';
  /** Same input, same report. */
  readonly deterministic: boolean;
}

export interface ProvidedReport extends ArchitectureReport {
  readonly provider: ProviderInfo;
  /** When the report was produced (epoch ms). */
  readonly generatedAt: number;
}

/**
 * Something that turns loaded repository data into architecture findings.
 *
 * Only `localRulesProvider` exists today. A provider backed by an AI model
 * would implement the same interface (see docs/adr/0010): it must keep
 * reporting evidence (files, links, metrics) that the explorer can show, and
 * must not label its own conclusions as measured.
 */
export interface ArchitectureProvider extends ProviderInfo {
  analyze(input: ArchitectureInput, signal?: AbortSignal): Promise<ProvidedReport>;
}

export const localRulesProvider: ArchitectureProvider = {
  id: 'local-rules',
  label: 'Code City rules',
  kind: 'local',
  deterministic: true,
  analyze(input, signal) {
    if (signal?.aborted === true) {
      return Promise.reject(new DOMException('Analysis aborted', 'AbortError'));
    }
    const report = analyzeArchitecture(input);
    return Promise.resolve({
      ...report,
      provider: {
        id: this.id,
        label: this.label,
        kind: this.kind,
        deterministic: this.deterministic,
      },
      generatedAt: Date.now(),
    });
  },
};

/** Providers the explorer can use, in order of preference. */
export const ARCHITECTURE_PROVIDERS: readonly ArchitectureProvider[] = [localRulesProvider];
