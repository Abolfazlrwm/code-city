import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { TieredCache } from './cache.ts';
import type { FetchLike } from './client.ts';
import { encodePath, GitHubClient, lastPageNumber, parseLinkHeader } from './client.ts';
import { GitHubError } from './errors.ts';

const NOW = Date.UTC(2026, 5, 1);

interface Call {
  url: string;
  headers: Record<string, string>;
}

function jsonResponse(body: unknown, init: { status?: number; headers?: HeadersInit } = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

function rateHeaders(remaining: number, limit = 60) {
  return {
    'x-ratelimit-limit': String(limit),
    'x-ratelimit-remaining': String(remaining),
    'x-ratelimit-reset': String(NOW / 1000 + 1800),
  };
}

/** Fake fetch that records calls and answers from a queue of responders. */
function fakeFetch(...responders: ((call: Call) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  const fetch: FetchLike = (input, init) => {
    const call = { url: input, headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(call);
    const responder = responders.length > 1 ? responders.shift() : responders[0];
    if (!responder) {
      throw new Error(`unexpected request ${input}`);
    }
    return Promise.resolve(responder(call));
  };
  return { fetch, calls };
}

function makeClient(
  fetch: FetchLike,
  options: { storage?: MemoryStorage; now?: () => number } = {},
) {
  const now = options.now ?? (() => NOW);
  return new GitHubClient({
    fetch,
    now,
    cache: new TieredCache({ storage: options.storage ?? null, now }),
  });
}

describe('link helpers', () => {
  it('parses Link headers and the last page', () => {
    const links = parseLinkHeader(
      '<https://api.github.com/repositories/1/commits?per_page=1&page=2>; rel="next", ' +
        '<https://api.github.com/repositories/1/commits?per_page=1&page=4410>; rel="last"',
    );
    expect(links.next).toContain('page=2');
    expect(lastPageNumber(links)).toBe(4410);
    expect(lastPageNumber(parseLinkHeader(null))).toBeNull();
  });

  it('encodes path segments but keeps slashes', () => {
    expect(encodePath('docs/a b/#1?.md')).toBe('docs/a%20b/%231%3F.md');
  });
});

describe('GitHubClient.request', () => {
  it('serves fresh cache hits without touching the network', async () => {
    const { fetch, calls } = fakeFetch(() => jsonResponse({ ok: 1 }, { headers: rateHeaders(59) }));
    const client = makeClient(fetch);
    const first = await client.request<{ ok: number }>('/repos/a/b', { ttlMs: 60_000 });
    const second = await client.request<{ ok: number }>('/repos/a/b', { ttlMs: 60_000 });
    expect(first).toMatchObject({ data: { ok: 1 }, fromCache: false });
    expect(second).toMatchObject({ data: { ok: 1 }, fromCache: true, stale: false });
    expect(calls).toHaveLength(1);
    expect(client.networkRequests).toBe(1);
  });

  it('revalidates expiring entries on demand, but never SHA-addressed ones', async () => {
    let time = NOW;
    const { fetch, calls } = fakeFetch(() => jsonResponse({ ok: 1 }, { headers: rateHeaders(59) }));
    const client = makeClient(fetch, { now: () => time });
    await client.request('/repos/a/b', { ttlMs: 60_000 });
    await client.request('/repos/a/b/git/trees/abc', { ttlMs: Number.POSITIVE_INFINITY });
    time += 1000;
    client.revalidate();
    time += 1;
    await client.request('/repos/a/b', { ttlMs: 60_000 });
    await client.request('/repos/a/b/git/trees/abc', { ttlMs: Number.POSITIVE_INFINITY });
    expect(calls.map((call) => call.url.replace('https://api.github.com', ''))).toEqual([
      '/repos/a/b',
      '/repos/a/b/git/trees/abc',
      '/repos/a/b',
    ]);
    // What was just fetched again is fresh.
    await client.request('/repos/a/b', { ttlMs: 60_000 });
    expect(calls).toHaveLength(3);
  });

  it('sends only CORS-simple headers without a token', async () => {
    const { fetch, calls } = fakeFetch(() => jsonResponse({}));
    await makeClient(fetch).request('/repos/a/b', { ttlMs: 0 });
    expect(calls[0]?.headers).toEqual({ Accept: 'application/vnd.github+json' });
  });

  it('authenticates and revalidates with ETags when a token is set', async () => {
    let time = NOW;
    const { fetch, calls } = fakeFetch(
      () => jsonResponse({ v: 1 }, { headers: { etag: 'W/"abc"' } }),
      () => new Response(null, { status: 304 }),
    );
    const client = makeClient(fetch, { now: () => time });
    client.setToken('  ghp_example  ');
    await client.request('/repos/a/b', { ttlMs: 1_000 });
    time += 5_000;
    const revalidated = await client.request('/repos/a/b', { ttlMs: 1_000 });
    expect(calls[0]?.headers.Authorization).toBe('Bearer ghp_example');
    expect(calls[1]?.headers['If-None-Match']).toBe('W/"abc"');
    expect(revalidated).toMatchObject({ data: { v: 1 }, fromCache: true, stale: false });
  });

  it('tracks rate limits and notifies listeners', async () => {
    const { fetch } = fakeFetch(() => jsonResponse({}, { headers: rateHeaders(42) }));
    const client = makeClient(fetch);
    const seen: (number | undefined)[] = [];
    client.onRateLimitChange((info) => seen.push(info?.remaining));
    await client.request('/x', { ttlMs: 0 });
    expect(client.rateLimit?.remaining).toBe(42);
    expect(seen).toEqual([42]);
  });

  it('fails fast once the quota is known to be exhausted', async () => {
    const { fetch, calls } = fakeFetch(() =>
      jsonResponse(
        { message: 'API rate limit exceeded' },
        { status: 403, headers: rateHeaders(0) },
      ),
    );
    const client = makeClient(fetch);
    const failure = await client.request('/a', { ttlMs: 0 }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(GitHubError);
    expect((failure as GitHubError).kind).toBe('rate-limited');
    expect((failure as GitHubError).resetAt).toBe(NOW + 1_800_000);

    await expect(client.request('/b', { ttlMs: 0 })).rejects.toMatchObject({
      kind: 'rate-limited',
    });
    expect(calls).toHaveLength(1);
  });

  it('falls back to stale cache when rate limited or offline', async () => {
    let time = NOW;
    const { fetch } = fakeFetch(
      () => jsonResponse({ v: 'old' }),
      () => Promise.reject(new TypeError('Failed to fetch')),
    );
    const client = makeClient(fetch, { now: () => time });
    await client.request('/r', { ttlMs: 1_000 });
    time += 10_000;
    const result = await client.request('/r', { ttlMs: 1_000 });
    expect(result).toMatchObject({ data: { v: 'old' }, fromCache: true, stale: true });
    expect(client.staleHits).toBe(1);
  });

  it('does not hide hard errors such as 404 behind stale data', async () => {
    const { fetch } = fakeFetch(() => jsonResponse({ message: 'Not Found' }, { status: 404 }));
    await expect(makeClient(fetch).request('/missing', { ttlMs: 0 })).rejects.toMatchObject({
      kind: 'not-found',
      status: 404,
    });
  });

  it('de-duplicates identical in-flight requests', async () => {
    const { fetch, calls } = fakeFetch(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(jsonResponse({ n: 1 }));
          }, 5);
        }),
    );
    const client = makeClient(fetch);
    const [a, b] = await Promise.all([
      client.request('/same', { ttlMs: 0 }),
      client.request('/same', { ttlMs: 0 }),
    ]);
    expect(a.data).toEqual(b.data);
    expect(calls).toHaveLength(1);
  });

  it('lets a new navigation retry an in-flight request independently', async () => {
    const old = new AbortController();
    const fresh = new AbortController();
    const fetch: FetchLike = (_url, init) =>
      init?.signal === old.signal
        ? new Promise((_resolve, reject) => {
            old.signal.addEventListener('abort', () => {
              reject(new DOMException('cancelled', 'AbortError'));
            });
          })
        : Promise.resolve(jsonResponse('new'));
    const client = makeClient(fetch);
    const original = client.request('/same', { ttlMs: 0, signal: old.signal });
    await Promise.resolve();
    const next = client.request('/same', { ttlMs: 0, signal: fresh.signal });
    old.abort();
    await expect(original).rejects.toMatchObject({ kind: 'aborted' });
    await expect(next).resolves.toMatchObject({ data: 'new' });
  });

  it('caps concurrent API requests', async () => {
    let active = 0;
    let peak = 0;
    const fetch: FetchLike = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      return jsonResponse({});
    };
    const client = makeClient(fetch);
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => client.request(`/p/${i}`, { ttlMs: 0 })),
    );
    expect(peak).toBe(4);
  });

  it('caches the transformed value and honours the persist predicate', async () => {
    const storage = new MemoryStorage();
    const { fetch } = fakeFetch(
      () => jsonResponse({ private: false, big: 'x'.repeat(10) }),
      () => jsonResponse({ private: true }),
    );
    const client = makeClient(fetch, { storage });
    const options = {
      ttlMs: 60_000,
      transform: (raw: unknown) => ({ private: (raw as { private: boolean }).private }),
      persist: (data: { private: boolean }) => !data.private,
    };
    const result = await client.request('/repos/pub/lic', options);
    await client.request('/repos/secret/repo', options);
    expect(result.data).toEqual({ private: false });
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    expect(keys).toEqual(['codecity:v1:api:/repos/pub/lic']);
  });

  it('returns Link headers with the data, including from cache', async () => {
    const { fetch } = fakeFetch(() =>
      jsonResponse([], { headers: { link: '<https://x.test/c?page=9>; rel="last"' } }),
    );
    const client = makeClient(fetch);
    await client.request('/c', { ttlMs: 60_000 });
    const cached = await client.request('/c', { ttlMs: 60_000 });
    expect(lastPageNumber(cached.links)).toBe(9);
  });
});

describe('GitHubClient.refreshRateLimit', () => {
  it('reads the core bucket from /rate_limit', async () => {
    const { fetch, calls } = fakeFetch(() =>
      jsonResponse({ resources: { core: { limit: 60, remaining: 55, used: 5, reset: 100 } } }),
    );
    const client = makeClient(fetch);
    const info = await client.refreshRateLimit();
    expect(calls[0]?.url).toBe('https://api.github.com/rate_limit');
    expect(info).toEqual({ limit: 60, remaining: 55, used: 5, resetAt: 100_000, resource: 'core' });
  });

  it('reports a rejected token', async () => {
    const { fetch } = fakeFetch(() =>
      jsonResponse({ message: 'Bad credentials' }, { status: 401 }),
    );
    const client = makeClient(fetch);
    client.setToken('nope');
    await expect(client.refreshRateLimit()).rejects.toMatchObject({ kind: 'bad-token' });
  });
});

describe('GitHubClient.fetchRawText', () => {
  it('downloads from raw.githubusercontent.com without credentials', async () => {
    const { fetch, calls } = fakeFetch(() => new Response('line 1\nline 2\n'));
    const client = makeClient(fetch);
    client.setToken('secret');
    const text = await client.fetchRawText({ owner: 'o', name: 'n' }, 'abc123', 'src/a b.ts');
    expect(text).toBe('line 1\nline 2\n');
    expect(calls[0]?.url).toBe('https://raw.githubusercontent.com/o/n/abc123/src/a%20b.ts');
    expect(calls[0]?.headers).toEqual({});
    expect(client.networkRequests).toBe(0);
  });
});
