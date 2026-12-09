import { describe, expect, it } from 'vitest';
import type { ArchitectureInput } from './architecture.ts';
import { analyzeArchitecture } from './architecture.ts';
import { ARCHITECTURE_PROVIDERS, localRulesProvider } from './provider.ts';

const input: ArchitectureInput = {
  files: [
    { path: 'lib/a.js', size: 300, sha: 'aaaaaaaaaaaa' },
    { path: 'lib/b.js', size: 300, sha: 'bbbbbbbbbbbb' },
  ],
  analysis: {
    lines: new Map([
      ['lib/a.js', 10],
      ['lib/b.js', 10],
    ]),
    edges: [
      ['lib/a.js', 'lib/b.js'],
      ['lib/b.js', 'lib/a.js'],
    ],
    analyzedFiles: 2,
    failed: false,
  },
  activity: null,
};

describe('localRulesProvider', () => {
  it('wraps the deterministic analysis and says who produced it', async () => {
    const report = await localRulesProvider.analyze(input);
    expect(report.provider).toEqual({
      id: 'local-rules',
      label: 'Code City rules',
      kind: 'local',
      deterministic: true,
    });
    expect(report.findings).toEqual(analyzeArchitecture(input).findings);
    expect(report.generatedAt).toBeGreaterThan(0);
  });

  it('honours an aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(localRulesProvider.analyze(input, controller.signal)).rejects.toThrow(/aborted/);
  });

  it('is the only provider: no model is called or simulated', () => {
    expect(ARCHITECTURE_PROVIDERS.map((provider) => [provider.id, provider.kind])).toEqual([
      ['local-rules', 'local'],
    ]);
  });
});
