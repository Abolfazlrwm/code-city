import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import {
  expandTree,
  fetchCommitAt,
  fetchCommitPage,
  fetchComparison,
  fetchLanguages,
  fetchRepoInfo,
  fetchTree,
  toCommitDetail,
  toCommitSummary,
  toCompactTree,
  toComparison,
  toRepoInfo,
} from './api.ts';
import { TieredCache } from './cache.ts';
import type { FetchLike } from './client.ts';
import { GitHubClient } from './client.ts';

const REPO = { owner: 'octo', name: 'city' };

const repoJson = {
  name: 'city',
  full_name: 'octo/city',
  owner: { login: 'octo' },
  description: 'A test repository',
  default_branch: 'trunk',
  stargazers_count: 1200,
  forks_count: 30,
  open_issues_count: 4,
  html_url: 'https://github.com/octo/city',
  created_at: '2020-01-01T00:00:00Z',
  pushed_at: '2026-11-30T10:00:00Z',
  size: 2048,
  private: false,
  fork: false,
  archived: false,
  language: 'TypeScript',
};

const commitJson = {
  sha: 'c0ffee',
  commit: {
    message: 'fix: handle empty folders\n\nLonger body that should be dropped',
    tree: { sha: 'tree123' },
    author: { name: 'Ada', date: '2026-11-29T09:00:00Z' },
    committer: { name: 'GitHub', date: '2026-11-29T10:00:00Z' },
  },
  author: { login: 'ada' },
};

const treeJson = {
  sha: 'tree123',
  truncated: false,
  tree: [
    { path: 'src', type: 'tree', sha: 'aaa' },
    { path: 'src/index.ts', type: 'blob', sha: '0123456789abcdef0123', size: 512 },
    { path: 'README.md', type: 'blob', sha: 'fedcba9876543210fedc', size: 2048 },
    { path: 'vendor/lib', type: 'commit', sha: 'submodule' },
  ],
};

function clientFor(routes: Record<string, unknown>, storage?: MemoryStorage) {
  const calls: string[] = [];
  const fetch: FetchLike = (url) => {
    calls.push(url);
    const path = url.replace('https://api.github.com', '');
    const body = routes[path];
    if (body === undefined) {
      return Promise.resolve(new Response('{"message":"Not Found"}', { status: 404 }));
    }
    const headers: Record<string, string> = {};
    if (path.includes('/commits')) {
      headers.link = `<https://api.github.com${path.replace(/&page=1$/, '&page=7')}>; rel="last"`;
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers }));
  };
  const client = new GitHubClient({ fetch, cache: new TieredCache({ storage: storage ?? null }) });
  return { client, calls };
}

describe('response mappers', () => {
  it('maps repository metadata', () => {
    expect(toRepoInfo(repoJson)).toMatchObject({
      owner: 'octo',
      fullName: 'octo/city',
      defaultBranch: 'trunk',
      stars: 1200,
      sizeKb: 2048,
      isPrivate: false,
      primaryLanguage: 'TypeScript',
    });
  });

  it('keeps only the first line of commit messages and prefers logins', () => {
    expect(toCommitSummary(commitJson)).toEqual({
      sha: 'c0ffee',
      treeSha: 'tree123',
      message: 'fix: handle empty folders',
      date: '2026-11-29T10:00:00Z',
      author: 'ada',
    });
  });

  it('keeps blobs only and abbreviates SHAs in compact trees', () => {
    const compact = toCompactTree(treeJson);
    expect(compact.paths).toEqual(['src/index.ts', 'README.md']);
    expect(compact.shas).toEqual(['0123456789ab', 'fedcba987654']);
    expect(expandTree(compact).files[1]).toEqual({
      path: 'README.md',
      size: 2048,
      sha: 'fedcba987654',
    });
  });

  it('rejects malformed payloads with a GitHubError', () => {
    expect(() => toRepoInfo(null)).toThrow(/Unexpected response/);
    expect(() => toCompactTree({ tree: 'nope' })).toThrow(/Unexpected response/);
    expect(() => toCommitSummary({ sha: 1 })).toThrow(/Unexpected response/);
  });

  it('maps commit details with file changes, including renames', () => {
    const detail = toCommitDetail({
      ...commitJson,
      files: [
        { filename: 'src/a.ts', status: 'modified', changes: 12 },
        { filename: 'src/b.ts', status: 'renamed', changes: 0, previous_filename: 'src/old.ts' },
        { filename: 'gone.txt', status: 'removed', changes: 40 },
        { status: 'modified' },
        { filename: 'weird', status: 'mystery', changes: 1 },
      ],
    });
    expect(detail.message).toBe('fix: handle empty folders');
    expect(detail.files).toEqual([
      { path: 'src/a.ts', status: 'modified', changes: 12 },
      { path: 'src/b.ts', status: 'renamed', changes: 0, previousPath: 'src/old.ts' },
      { path: 'gone.txt', status: 'removed', changes: 40 },
      { path: 'weird', status: 'modified', changes: 1 },
    ]);
  });

  it('maps comparisons', () => {
    expect(
      toComparison({ total_commits: 42, files: [{ filename: 'x', status: 'added', changes: 3 }] }),
    ).toEqual({ totalCommits: 42, files: [{ path: 'x', status: 'added', changes: 3 }] });
    expect(toComparison({}).files).toEqual([]);
  });
});

describe('endpoint helpers', () => {
  it('fetches repository info, commits, tree and languages', async () => {
    const { client } = clientFor({
      '/repos/octo/city': repoJson,
      '/repos/octo/city/commits?sha=trunk&per_page=100&page=1': [commitJson],
      '/repos/octo/city/git/trees/tree123?recursive=1': treeJson,
      '/repos/octo/city/languages': { TypeScript: 9000, CSS: 100 },
    });
    const info = await fetchRepoInfo(client, REPO);
    const page = await fetchCommitPage(client, REPO, info.defaultBranch);
    const tree = await fetchTree(client, REPO, page.commits[0]?.treeSha ?? '');
    const languages = await fetchLanguages(client, REPO);

    expect(page.lastPage).toBe(7);
    expect(tree.files.map((file) => file.path)).toEqual(['src/index.ts', 'README.md']);
    expect(languages).toEqual({ TypeScript: 9000, CSS: 100 });
  });

  it('caches trees forever in persistent storage', async () => {
    const storage = new MemoryStorage();
    const route = { '/repos/octo/city/git/trees/tree123?recursive=1': treeJson };
    const first = clientFor(route, storage);
    await fetchTree(first.client, REPO, 'tree123');
    const second = clientFor(route, storage);
    const tree = await fetchTree(second.client, REPO, 'tree123');
    expect(tree.files).toHaveLength(2);
    expect(second.calls).toHaveLength(0);
  });

  it('requires an explicit visibility flag before caching metadata', async () => {
    const storage = new MemoryStorage();
    const { client } = clientFor(
      { '/repos/octo/city': { ...repoJson, private: undefined } },
      storage,
    );
    client.setToken('unit-test-only');
    await expect(fetchRepoInfo(client, REPO)).rejects.toMatchObject({ kind: 'unknown' });
    expect(storage.length).toBe(0);
  });

  it('refuses private repositories without persisting them', async () => {
    const storage = new MemoryStorage();
    const { client } = clientFor({ '/repos/octo/city': { ...repoJson, private: true } }, storage);
    await expect(fetchRepoInfo(client, REPO)).rejects.toMatchObject({
      kind: 'private-repository',
    });
    expect(storage.length).toBe(0);
  });

  it('revalidates visibility even within the public TTL when a token is present', async () => {
    const meta = { ...repoJson };
    const { client, calls } = clientFor({ '/repos/octo/city': meta });
    await fetchRepoInfo(client, REPO);
    meta.private = true;
    client.setToken('unit-test-only');
    await expect(fetchRepoInfo(client, REPO)).rejects.toMatchObject({ kind: 'private-repository' });
    expect(calls).toHaveLength(2);
  });

  it('does not accept stale public status when token revalidation goes offline', async () => {
    let offline = false;
    const client = new GitHubClient({
      cache: new TieredCache(),
      fetch: () =>
        offline
          ? Promise.reject(new TypeError('offline'))
          : Promise.resolve(new Response(JSON.stringify(repoJson))),
    });
    await fetchRepoInfo(client, REPO);
    offline = true;
    client.setToken('unit-test-only');
    await expect(fetchRepoInfo(client, REPO)).rejects.toMatchObject({ kind: 'network' });
  });

  it('surfaces missing repositories as not-found', async () => {
    const { client } = clientFor({});
    await expect(fetchRepoInfo(client, { owner: 'nobody', name: 'nothing' })).rejects.toMatchObject(
      { kind: 'not-found' },
    );
  });

  it('finds the newest commit at a point in time', async () => {
    const { client, calls } = clientFor({
      '/repos/octo/city/commits?sha=trunk&until=2020-01-01T00%3A00%3A00.000Z&per_page=1': [
        commitJson,
      ],
      '/repos/octo/city/commits?sha=trunk&until=2000-01-01T00%3A00%3A00.000Z&per_page=1': [],
    });
    const found = await fetchCommitAt(client, REPO, 'trunk', '2020-01-01T00:00:00.000Z');
    expect(found?.sha).toBe('c0ffee');
    expect(await fetchCommitAt(client, REPO, 'trunk', '2000-01-01T00:00:00.000Z')).toBeNull();
    // Cached forever: asking again costs nothing.
    await fetchCommitAt(client, REPO, 'trunk', '2020-01-01T00:00:00.000Z');
    expect(calls).toHaveLength(2);
  });

  it('compares two commits with a tiny commit page', async () => {
    const { client, calls } = clientFor({
      '/repos/octo/city/compare/aaa...bbb?per_page=1': {
        total_commits: 7,
        files: [{ filename: 'src/index.ts', status: 'modified', changes: 5 }],
      },
    });
    const comparison = await fetchComparison(client, REPO, 'aaa', 'bbb');
    expect(comparison).toMatchObject({ base: 'aaa', head: 'bbb', totalCommits: 7 });
    expect(calls[0]).toContain('per_page=1');
  });
});
