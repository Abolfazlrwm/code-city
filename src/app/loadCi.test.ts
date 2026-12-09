import { describe, expect, it } from 'vitest';
import { TieredCache } from '../github/cache.ts';
import type { FetchLike } from '../github/client.ts';
import { GitHubClient } from '../github/client.ts';
import { loadCiStatus } from './loadCi.ts';

const REPO = { owner: 'o', name: 'r' };

function client(routes: Record<string, unknown>) {
  const requested: string[] = [];
  const fetch: FetchLike = (url) => {
    const path = url.replace('https://api.github.com/repos/o/r', '');
    requested.push(path);
    const body = routes[path];
    return Promise.resolve(
      body === undefined
        ? new Response('{"message":"Not Found"}', { status: 404 })
        : new Response(JSON.stringify(body)),
    );
  };
  return { github: new GitHubClient({ fetch, cache: new TieredCache() }), requested };
}

const CHECKS = '/commits/abc/check-runs?per_page=100';
const STATUS = '/commits/abc/status';
const RUNS = '/actions/runs?branch=main&per_page=30&exclude_pull_requests=true';

describe('loadCiStatus', () => {
  it('uses check runs when the head has any (one request)', async () => {
    const { github, requested } = client({
      [CHECKS]: {
        check_runs: [
          { name: 'test', status: 'completed', conclusion: 'failure', html_url: 'https://x/1' },
        ],
      },
    });
    const status = await loadCiStatus(github, REPO, 'abc', 'main');
    expect(status).toMatchObject({ state: 'failing', source: 'check-runs', failing: ['test'] });
    expect(requested).toEqual([CHECKS]);
  });

  it('falls back to the combined status for external CI', async () => {
    const { github } = client({
      [CHECKS]: { check_runs: [] },
      [STATUS]: { state: 'success', total_count: 1, statuses: [{ target_url: 'https://ci/1' }] },
    });
    expect(await loadCiStatus(github, REPO, 'abc', 'main')).toMatchObject({
      state: 'passing',
      source: 'status',
      url: 'https://ci/1',
    });
  });

  it('falls back to the newest run of each workflow on the branch', async () => {
    const { github } = client({
      [CHECKS]: { check_runs: [] },
      [STATUS]: { state: 'pending', total_count: 0, statuses: [] },
      [RUNS]: {
        workflow_runs: [
          { workflow_id: 1, name: 'CI', status: 'completed', conclusion: 'success' },
          { workflow_id: 2, name: 'Docs', status: 'completed', conclusion: 'success' },
          { workflow_id: 1, name: 'CI', status: 'completed', conclusion: 'failure' },
        ],
      },
    });
    expect(await loadCiStatus(github, REPO, 'abc', 'main')).toMatchObject({
      state: 'passing',
      source: 'workflow-runs',
      checks: 2,
    });
  });

  it('degrades to "no CI" on errors', async () => {
    const { github } = client({});
    expect((await loadCiStatus(github, REPO, 'abc', 'main')).state).toBe('none');
  });
});
