import { describe, expect, it } from 'vitest';
import { TieredCache } from '../github/cache.ts';
import type { FetchLike } from '../github/client.ts';
import { GitHubClient } from '../github/client.ts';
import type { CommitSummary } from '../github/types.ts';
import { historyCost, loadHistory, planHistorySamples, sampleTimes } from './loadHistory.ts';
import type { RepoData } from './loadRepository.ts';

const REPO = { owner: 'o', name: 'r' };
const rate = (remaining: number, limit = 60) => ({
  limit,
  remaining,
  used: limit - remaining,
  resetAt: 0,
  resource: 'core',
});

function commitJson(sha: string, iso: string) {
  return { sha, commit: { message: sha, tree: { sha: `tree-${sha}` }, committer: { date: iso } } };
}

function summary(sha: string, iso: string): CommitSummary {
  return { sha, treeSha: `tree-${sha}`, message: sha, date: iso, author: 'a' };
}

describe('planning', () => {
  it('samples 8 moments anonymously and 24 with a token', () => {
    expect(planHistorySamples(null, false)).toBe(8);
    expect(planHistorySamples(rate(60), false)).toBe(8);
    expect(planHistorySamples(rate(4000, 5000), true)).toBe(24);
  });

  it('shrinks with the quota and gives up below three moments', () => {
    expect(planHistorySamples(rate(14), false)).toBe(5);
    expect(planHistorySamples(rate(8), false)).toBe(0);
    expect(historyCost(8)).toBe(14);
  });

  it('spaces sample times evenly including both ends', () => {
    expect(sampleTimes(0, 100, 5)).toEqual([0, 25, 50, 75, 100]);
    expect(sampleTimes(10, 10, 4)).toEqual([10]);
  });
});

describe('loadHistory', () => {
  // Two pages of history: the recent page covers 2026, the oldest commit is from 2020.
  const head = summary('h', '2026-12-01T00:00:00Z');
  const recent = [
    head,
    summary('r1', '2026-06-01T00:00:00Z'),
    summary('r2', '2026-01-01T00:00:00Z'),
  ];
  const data = {
    ref: REPO,
    info: { defaultBranch: 'main' },
    head,
    recentCommits: recent,
    commitPages: 3,
    tree: {
      sha: 'tree-h',
      truncated: false,
      files: [{ path: 'README.md', size: 40, sha: 'head-blob' }],
    },
  } as unknown as RepoData;

  function github() {
    const requested: string[] = [];
    const fetch: FetchLike = (url) => {
      const path = decodeURIComponent(url.replace('https://api.github.com/repos/o/r', ''));
      requested.push(path);
      if (path === '/commits?sha=h&per_page=100&page=3') {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              commitJson('x', '2020-05-01T00:00:00Z'),
              commitJson('first', '2020-01-01T00:00:00Z'),
            ]),
          ),
        );
      }
      if (path.startsWith('/commits?sha=h&until=')) {
        const until = path.slice('/commits?sha=h&until='.length, path.indexOf('&per_page'));
        // A quiet period: everything before 2023 maps to the same commit.
        const answer =
          until < '2023'
            ? commitJson('mid-2022', '2022-06-01T00:00:00Z')
            : commitJson('mid-2024', '2024-06-01T00:00:00Z');
        return Promise.resolve(new Response(JSON.stringify([answer])));
      }
      if (path.startsWith('/git/trees/')) {
        const sha = path.slice('/git/trees/tree-'.length, path.indexOf('?'));
        const files =
          sha === 'first'
            ? [{ path: 'README.md', type: 'blob', sha: 'r', size: 10 }]
            : [
                { path: 'README.md', type: 'blob', sha: 'r', size: 10 },
                { path: `src/${sha}.ts`, type: 'blob', sha: sha, size: 100 },
              ];
        return Promise.resolve(
          new Response(JSON.stringify({ sha: `tree-${sha}`, truncated: false, tree: files })),
        );
      }
      return Promise.resolve(new Response('{"message":"Not Found"}', { status: 404 }));
    };
    return { client: new GitHubClient({ fetch, cache: new TieredCache() }), requested };
  }

  it('samples from the first commit to the head with de-duplicated snapshots', async () => {
    const { client, requested } = github();
    const progress: number[] = [];
    const result = await loadHistory(client, REPO, data, 5, {
      onProgress: (done) => progress.push(done),
    });
    const shas = result.snapshots.map((snapshot) => snapshot.commit.sha);
    expect(shas[0]).toBe('first');
    expect(shas[shas.length - 1]).toBe('h');
    expect(new Set(shas).size).toBe(shas.length);
    // Three inner moments are older than the recent page; two of them hit the same commit.
    expect(requested.filter((path) => path.includes('until='))).toHaveLength(3);
    expect(shas).toEqual(['first', 'mid-2022', 'mid-2024', 'h']);
    expect(result.apiRequests).toBe(1 + 3 + 3);
    expect(requested).not.toContain('/git/trees/tree-h?recursive=1');
    expect(result.snapshots.at(-1)?.files).toBe(data.tree.files);
    expect(result.snapshots.map((s) => s.date)).toEqual(
      [...result.snapshots.map((s) => s.date)].sort((a, b) => a - b),
    );
    expect(result.partial).toBe(false);
    expect(progress[progress.length - 1]).toBe(5 + 4);
    expect(result.snapshots[0]?.files.map((f) => f.path)).toEqual(['README.md']);
  });
});
