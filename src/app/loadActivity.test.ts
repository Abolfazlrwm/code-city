import { describe, expect, it } from 'vitest';
import { TieredCache } from '../github/cache.ts';
import type { FetchLike } from '../github/client.ts';
import { GitHubClient } from '../github/client.ts';
import type { CommitSummary } from '../github/types.ts';
import { loadActivity, planActivityBudget } from './loadActivity.ts';

const REPO = { owner: 'o', name: 'r' };
const rate = (remaining: number, limit = 60) => ({
  limit,
  remaining,
  used: limit - remaining,
  resetAt: 0,
  resource: 'core',
});

function commit(sha: string, day: number, message = 'work'): CommitSummary {
  return {
    sha,
    treeSha: `t${sha}`,
    message,
    date: `2026-11-${String(day).padStart(2, '0')}T00:00:00Z`,
    author: 'a',
  };
}

describe('planActivityBudget', () => {
  it('uses modest anonymous defaults and keeps a reserve', () => {
    expect(planActivityBudget(null, false)).toEqual({ detailed: 6, fixes: 3, window: true });
    expect(planActivityBudget(rate(60), false)).toEqual({ detailed: 6, fixes: 3, window: true });
    expect(planActivityBudget(rate(12), false)).toEqual({ detailed: 3, fixes: 0, window: true });
    expect(planActivityBudget(rate(5), false)).toEqual({ detailed: 0, fixes: 0, window: false });
  });

  it('samples much more with a token', () => {
    expect(planActivityBudget(rate(4000, 5000), true)).toEqual({
      detailed: 20,
      fixes: 15,
      window: true,
    });
  });
});

describe('loadActivity', () => {
  const commits = [
    commit('c4', 20),
    commit('c3', 15, 'fix: bad thing'),
    commit('c2', 10, 'fix: older bug'),
    commit('c1', 1),
  ];

  function fakeGitHub(failDetails: Set<string>) {
    const requested: string[] = [];
    const fetch: FetchLike = (url) => {
      const path = url.replace('https://api.github.com/repos/o/r', '');
      requested.push(path);
      if (path.startsWith('/compare/c1...c4')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_commits: 3,
              files: [{ filename: 'a.ts', status: 'modified', changes: 9 }],
            }),
          ),
        );
      }
      const sha = path.replace('/commits/', '');
      if (failDetails.has(sha)) {
        return Promise.resolve(
          new Response('{"message":"API rate limit exceeded"}', {
            status: 403,
            headers: {
              'x-ratelimit-remaining': '0',
              'x-ratelimit-limit': '60',
              'x-ratelimit-reset': '1',
            },
          }),
        );
      }
      const source = commits.find((c) => c.sha === sha);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            sha,
            commit: {
              message: source?.message ?? '',
              tree: { sha: 't' },
              committer: { date: source?.date },
            },
            files: [{ filename: 'a.ts', status: 'modified', changes: 3 }],
          }),
        ),
      );
    };
    return { client: new GitHubClient({ fetch, cache: new TieredCache() }), requested };
  }

  it('fetches the window comparison, the newest commits and older fix commits', async () => {
    const { client, requested } = fakeGitHub(new Set());
    const result = await loadActivity(client, REPO, commits, {
      detailed: 1,
      fixes: 1,
      window: true,
    });
    expect(requested.sort()).toEqual(['/commits/c3', '/commits/c4', '/compare/c1...c4?per_page=1']);
    expect(result.apiRequests).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.data.byPath.get('a.ts')?.fixes).toBe(1);
  });

  it('keeps whatever arrived when the quota runs out part-way', async () => {
    const { client } = fakeGitHub(new Set(['c3']));
    const result = await loadActivity(client, REPO, commits, {
      detailed: 2,
      fixes: 0,
      window: true,
    });
    expect(result.truncated).toBe(true);
    expect(result.data.sampledCommits).toBe(1);
    expect(result.data.byPath.get('a.ts')?.changedSince).not.toBeNull();
  });
});
