import { describe, expect, it } from 'vitest';
import { TieredCache } from '../github/cache.ts';
import type { FetchLike } from '../github/client.ts';
import { GitHubClient } from '../github/client.ts';
import type { LoadStep } from './loadRepository.ts';
import { loadRepository } from './loadRepository.ts';

const REPO = { owner: 'octo', name: 'city' };

function routes(commits: unknown[]): Record<string, unknown> {
  return {
    '/repos/octo/city': {
      name: 'city',
      full_name: 'octo/city',
      owner: { login: 'octo' },
      default_branch: 'main',
      private: false,
    },
    '/repos/octo/city/commits?sha=main&per_page=100&page=1': commits,
    '/repos/octo/city/git/trees/t1?recursive=1': {
      sha: 't1',
      truncated: false,
      tree: [{ path: 'a.ts', type: 'blob', sha: 'abc', size: 10 }],
    },
    '/repos/octo/city/languages': { TypeScript: 10 },
    // The year-old probe: the branch looked the same a year ago.
    '/repos/octo/city/commits?sha=main&until=2025-01-01T00%3A00%3A00.000Z&per_page=1': commits,
  };
}

const commit = {
  sha: 's1',
  commit: { message: 'init', tree: { sha: 't1' }, committer: { date: '2026-01-15T00:00:00Z' } },
};

function client(table: Record<string, unknown>) {
  const fetch: FetchLike = (url) => {
    const body = table[url.replace('https://api.github.com', '')];
    return Promise.resolve(
      body === undefined
        ? new Response('{"message":"Not Found"}', { status: 404 })
        : new Response(JSON.stringify(body)),
    );
  };
  return new GitHubClient({ fetch, cache: new TieredCache() });
}

describe('loadRepository', () => {
  it('loads metadata, head commit, tree, languages and the year-old probe', async () => {
    const github = client(routes([commit]));
    const steps: LoadStep[] = [];
    const data = await loadRepository(github, REPO, { onStep: (step) => steps.push(step) });
    expect(data.head.sha).toBe('s1');
    expect(data.tree.files).toHaveLength(1);
    expect(data.languages).toEqual({ TypeScript: 10 });
    expect(data.probe?.commit.sha).toBe('s1');
    expect(data.probe?.files).toHaveLength(1);
    // repo, commits, tree, languages, probe lookup (the probe tree is the same tree, cached).
    expect(data.apiRequests).toBe(5);
    expect(steps).toEqual(['repo', 'commits', 'tree', 'languages']);

    const again = await loadRepository(github, REPO);
    expect(again.apiRequests).toBe(0);
  });

  it('reports repositories without commits as empty', async () => {
    await expect(loadRepository(client(routes([])), REPO)).rejects.toMatchObject({
      kind: 'empty-repository',
    });
  });
});
