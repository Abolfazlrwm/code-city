import { describe, expect, it } from 'vitest';
import { TieredCache } from '../github/cache.ts';
import type { FetchLike } from '../github/client.ts';
import { GitHubClient } from '../github/client.ts';
import type { TreeFile } from '../github/types.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import { buildCityModel } from '../model/cityModel.ts';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { DEFAULT_ANALYSIS, loadAnalysis, selectFilesForAnalysis } from './loadAnalysis.ts';

const REPO = { owner: 'acme', name: 'app' };

const contents: Record<string, string> = {
  'go.mod': 'module github.com/acme/app\n\ngo 1.22\n',
  'web/package.json': '{"name":"@acme/web","main":"src/index.ts","scripts":{"x":"y"}}',
  'main.go': 'package main\n\nimport "github.com/acme/app/store"\n\nfunc main() {}\n',
  'store/store.go': 'package store\n',
  'web/src/index.ts': "import { api } from './api';\nexport const x = api;\n",
  'web/src/api.ts': 'export const api = 1;\n',
  'assets/logo.svg': '<svg/>\n',
  'docs/guide.md': '# Guide\n',
  'web/dist/app.min.js': 'minified',
  'tools/blob.c': 'MZ\u0000\u0001binary',
};

const files: TreeFile[] = Object.entries(contents).map(([path, text], i) => ({
  path,
  size: text.length,
  sha: `sha${i}`,
}));

function rawClient() {
  const requested: string[] = [];
  const fetch: FetchLike = (url) => {
    const path = decodeURIComponent(
      url.replace('https://raw.githubusercontent.com/acme/app/c0ffee/', ''),
    );
    requested.push(path);
    const text = contents[path];
    return Promise.resolve(
      text === undefined ? new Response('', { status: 404 }) : new Response(text),
    );
  };
  return { client: new GitHubClient({ fetch, cache: new TieredCache() }), requested };
}

describe('selectFilesForAnalysis', () => {
  const model = buildCityModel(REPO, files);

  it('never selects files that only exist in history', () => {
    const withGhost = buildCityModel(REPO, [...files, { path: 'gone/old.ts', size: 500, sha: '' }]);
    const { selected } = selectFilesForAnalysis(withGhost, NO_ACTIVITY, DEFAULT_ANALYSIS);
    expect(selected.map((b) => b.path)).not.toContain('gone/old.ts');
  });

  it('skips docs, data, minified and oversized files', () => {
    const { selected, eligible } = selectFilesForAnalysis(model, NO_ACTIVITY, DEFAULT_ANALYSIS);
    const paths = selected.map((b) => b.path);
    expect(paths).not.toContain('docs/guide.md');
    expect(paths).not.toContain('web/dist/app.min.js');
    expect(paths).not.toContain('go.mod');
    expect(paths).toContain('assets/logo.svg');
    expect(eligible).toBe(selected.length);
  });

  it('spreads a small budget across top-level folders, import-capable code first', () => {
    const { selected } = selectFilesForAnalysis(model, NO_ACTIVITY, {
      ...DEFAULT_ANALYSIS,
      maxFiles: 3,
    });
    const folders = new Set(selected.map((b) => b.path.split('/')[0]));
    expect(selected).toHaveLength(3);
    expect(folders.size).toBe(3);
    expect(selected.every((b) => b.language.importFamily !== null)).toBe(true);
  });
});

describe('loadAnalysis', () => {
  it('downloads files, reads module metadata and caches results per blob', async () => {
    const storage = new MemoryStorage();
    const model = buildCityModel(REPO, files);
    const first = rawClient();
    const result = await loadAnalysis({
      client: first.client,
      cache: new TieredCache({ storage }),
      repo: REPO,
      commitSha: 'c0ffee',
      files,
      model,
      activity: NO_ACTIVITY,
    });

    expect(result.goModules).toEqual([{ dir: '', module: 'github.com/acme/app' }]);
    expect(result.jsPackages).toEqual([
      { dir: 'web', name: '@acme/web', entry: 'web/src/index.ts' },
    ]);
    expect(result.analyses.get('main.go')).toEqual({
      lines: 5,
      imports: [{ specifier: 'github.com/acme/app/store' }],
      branches: 0,
    });
    // Markup has no branch rules.
    expect(result.analyses.get('assets/logo.svg')).toEqual({ lines: 1, imports: [] });
    expect(result.analyses.get('web/src/index.ts')?.imports).toEqual([{ specifier: './api' }]);
    // Binary content is recognised and not analysed.
    expect(result.analyses.has('tools/blob.c')).toBe(false);
    expect(result.failed).toBe(0);
    expect(first.requested).not.toContain('docs/guide.md');

    const second = rawClient();
    const again = await loadAnalysis({
      client: second.client,
      cache: new TieredCache({ storage }),
      repo: REPO,
      commitSha: 'c0ffee',
      files,
      model,
      activity: NO_ACTIVITY,
    });
    expect(second.requested).toEqual([]);
    expect(again.downloaded).toBe(0);
    expect(again.cached).toBe(result.cached + result.downloaded - 2);
    expect(again.analyses.get('main.go')?.lines).toBe(5);
    expect(again.analyses.get('main.go')?.branches).toBe(0);
    expect(again.analyses.get('assets/logo.svg')?.branches).toBeUndefined();
  });

  it('does not carry import rules across a rename with unchanged bytes', async () => {
    const cache = new TieredCache();
    const source = "import { api } from './api';\n";
    const client = new GitHubClient({ cache, fetch: () => Promise.resolve(new Response(source)) });
    const load = (path: string) => {
      const tree = [{ path, sha: 'shared', size: source.length }];
      return loadAnalysis({
        client,
        cache,
        repo: REPO,
        commitSha: 'c0ffee',
        files: tree,
        model: buildCityModel(REPO, tree),
        activity: NO_ACTIVITY,
      });
    };
    const first = await load('index.ts');
    expect(first.analyses.get('index.ts')?.imports).toHaveLength(1);
    const renamed = await load('index.rs');
    expect(renamed.analyses.get('index.rs')?.imports).toEqual([]);
    expect((await load('moved.rs')).cached).toBe(1);
  });

  it('does not download oversized manifests to resolve imports', async () => {
    const { client, requested } = rawClient();
    const tree = [{ path: 'package.json', sha: 'large', size: DEFAULT_ANALYSIS.maxBytes + 1 }];
    const result = await loadAnalysis({
      client,
      cache: new TieredCache(),
      repo: REPO,
      commitSha: 'c0ffee',
      files: tree,
      model: buildCityModel(REPO, tree),
      activity: NO_ACTIVITY,
    });
    expect(requested).toEqual([]);
    expect(result.jsPackages).toEqual([]);
  });

  it('refreshes analyses cached before branches were counted', async () => {
    const storage = new MemoryStorage();
    const cache = new TieredCache({ storage });
    const mainSha = files.find((file) => file.path === 'main.go')?.sha ?? '';
    // The two-item format of earlier versions: [lines, imports].
    cache.set(
      'analysis:acme/app',
      { files: { [mainSha]: [5, [{ specifier: 'github.com/acme/app/store' }]] }, meta: {} },
      { persist: true },
    );
    const { client, requested } = rawClient();
    const result = await loadAnalysis({
      client,
      cache,
      repo: REPO,
      commitSha: 'c0ffee',
      files,
      model: buildCityModel(REPO, files),
      activity: NO_ACTIVITY,
    });
    expect(requested).toContain('main.go');
    expect(result.analyses.get('main.go')?.branches).toBe(0);
  });
});
