import { describe, expect, it } from 'vitest';
import type { ArchitectureInput } from './architecture.ts';
import { reportFor } from './cache.ts';
import type { ArchitectureProvider } from './provider.ts';
import { localRulesProvider } from './provider.ts';

function inputOf(path: string): ArchitectureInput {
  return {
    files: [{ path, size: 100, sha: 'aaaaaaaaaaaa' }],
    analysis: { lines: new Map([[path, 3]]), edges: [], analyzedFiles: 1, failed: false },
    activity: null,
  };
}

describe('reportFor', () => {
  it('reuses the report for the same data and recomputes for new data', async () => {
    let calls = 0;
    const counting: ArchitectureProvider = {
      ...localRulesProvider,
      analyze: (input, signal) => {
        calls++;
        return localRulesProvider.analyze(input, signal);
      },
    };
    const input = inputOf('a.ts');
    const first = await reportFor(input, counting);
    const again = await reportFor(input, counting);
    expect(again).toBe(first);
    expect(calls).toBe(1);
    await reportFor({ ...input, activity: null, files: [...input.files] }, counting);
    expect(calls).toBe(2);
  });

  it('forgets failures so a later call can succeed', async () => {
    let fail = true;
    const flaky: ArchitectureProvider = {
      ...localRulesProvider,
      analyze: (input, signal) =>
        fail ? Promise.reject(new Error('boom')) : localRulesProvider.analyze(input, signal),
    };
    const input = inputOf('b.ts');
    await expect(reportFor(input, flaky)).rejects.toThrow('boom');
    fail = false;
    await expect(reportFor(input, flaky)).resolves.toMatchObject({ coverage: { files: 1 } });
  });
});
