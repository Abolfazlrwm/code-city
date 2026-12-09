import { Semaphore } from '../util/semaphore.ts';
import type { TieredCache } from './cache.ts';
import { classifyErrorResponse, GitHubError, wrapFetchFailure } from './errors.ts';
import type { RateLimitInfo } from './rateLimit.ts';
import { parseRateLimitHeaders } from './rateLimit.ts';
import type { RepoRef } from './repoRef.ts';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** rel → URL map parsed from a `Link` header. */
export type LinkMap = Readonly<Partial<Record<string, string>>>;

export interface ApiResult<T> {
  readonly data: T;
  readonly links: LinkMap;
  /** Served from the cache without touching the network. */
  readonly fromCache: boolean;
  /** Served from an expired cache entry because the network request failed. */
  readonly stale: boolean;
}

export interface RequestOptions<T> {
  /** How long a cached value counts as fresh. `Infinity` for immutable (SHA-addressed) data. */
  ttlMs: number;
  /** Visibility checks made with a token must fail closed, not trust expired public metadata. */
  allowStale?: boolean;
  /** Persist to localStorage. A predicate lets callers refuse to persist e.g. private data. */
  persist?: boolean | ((data: T) => boolean);
  /** Convert the raw JSON into the (usually more compact) shape that gets cached. */
  transform?: (raw: unknown) => T;
  signal?: AbortSignal | undefined;
}

export interface GitHubClientOptions {
  cache: TieredCache;
  fetch?: FetchLike;
  apiBase?: string;
  rawBase?: string;
  now?: () => number;
  /** Concurrent api.github.com requests; GitHub asks clients to avoid bursts. */
  apiConcurrency?: number;
  /** Concurrent raw.githubusercontent.com downloads (not API-rate-limited). */
  rawConcurrency?: number;
}

interface CachedPayload<T> {
  readonly data: T;
  readonly links: LinkMap;
}

type RateLimitListener = (info: RateLimitInfo | null) => void;

const API_VERSION = '2022-11-28';

/** Parse an RFC 8288 `Link` header into a rel → URL map. */
export function parseLinkHeader(header: string | null): LinkMap {
  const links: Record<string, string> = {};
  if (!header) {
    return links;
  }
  for (const part of header.split(',')) {
    const match = /<([^>]+)>\s*;\s*rel="([^"]+)"/.exec(part);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      links[match[2]] = match[1];
    }
  }
  return links;
}

/** Page number of the `rel="last"` link, e.g. the total count when `per_page=1`. */
export function lastPageNumber(links: LinkMap): number | null {
  const last = links.last;
  if (last === undefined) {
    return null;
  }
  const page = new URL(last).searchParams.get('page');
  return page === null ? null : Number(page);
}

/** Encode each segment of a repository path for use in a URL. */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

/**
 * Minimal GitHub REST client for the browser: memory + localStorage caching,
 * de-duplication of identical in-flight requests, a concurrency cap,
 * rate-limit tracking with fail-fast once the quota is known to be exhausted,
 * and stale-while-error fallback. The optional token lives only in memory.
 */
export class GitHubClient {
  private readonly cache: TieredCache;
  private readonly fetchImpl: FetchLike;
  private readonly apiBase: string;
  private readonly rawBase: string;
  private readonly now: () => number;
  private readonly apiPool: Semaphore;
  private readonly rawPool: Semaphore;
  private readonly inflight = new Map<string, Promise<ApiResult<unknown>>>();
  // Independent navigations must not inherit an earlier visitor action's cancellation.
  private readonly scopedInflight = new WeakMap<
    AbortSignal,
    Map<string, Promise<ApiResult<unknown>>>
  >();
  private authGeneration = 0;
  private staleResponses = 0;
  private readonly listeners = new Set<RateLimitListener>();
  private token: string | null = null;
  private latestRateLimit: RateLimitInfo | null = null;
  private apiRequestCount = 0;
  /** Entries with a lifetime stored before this moment must be revalidated (see revalidate). */
  private revalidateBefore = Number.NEGATIVE_INFINITY;

  constructor(options: GitHubClientOptions) {
    this.cache = options.cache;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.apiBase = options.apiBase ?? 'https://api.github.com';
    this.rawBase = options.rawBase ?? 'https://raw.githubusercontent.com';
    this.now = options.now ?? Date.now;
    this.apiPool = new Semaphore(options.apiConcurrency ?? 4);
    this.rawPool = new Semaphore(options.rawConcurrency ?? 8);
  }

  /** Set or clear the personal access token. It is never written to storage. */
  setToken(token: string | null): void {
    const normalized = token?.trim() ?? '';
    this.token = normalized === '' ? null : normalized;
    this.authGeneration++;
    // Authenticated and anonymous requests use different quota buckets.
    this.updateRateLimit(null);
  }

  get hasToken(): boolean {
    return this.token !== null;
  }

  get rateLimit(): RateLimitInfo | null {
    return this.latestRateLimit;
  }

  /** Number of api.github.com requests that actually went over the network. */
  get networkRequests(): number {
    return this.apiRequestCount;
  }

  /** Expired cache entries served as a fallback during this session. */
  get staleHits(): number {
    return this.staleResponses;
  }

  onRateLimitChange(listener: RateLimitListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Treat everything cached until now with a limited lifetime as stale: the
   * next requests revalidate it (repository metadata, commit lists). Data
   * addressed by SHA never changes and stays cached.
   */
  revalidate(): void {
    this.revalidateBefore = this.now();
  }

  /** GET an API path (e.g. `/repos/o/n`) through the cache. */
  async request<T>(path: string, options: RequestOptions<T>): Promise<ApiResult<T>> {
    options.signal?.throwIfAborted();
    const key = `api:${path}`;
    const cached = this.cache.get<CachedPayload<T>>(key);
    const fresh =
      cached !== undefined &&
      (options.ttlMs === Number.POSITIVE_INFINITY ||
        (this.now() - cached.storedAt < options.ttlMs && cached.storedAt > this.revalidateBefore));
    if (cached && fresh) {
      return { ...cached.value, fromCache: true, stale: false };
    }
    const signal = options.signal;
    let inflight = this.inflight;
    if (signal) {
      inflight = this.scopedInflight.get(signal) ?? new Map<string, Promise<ApiResult<unknown>>>();
      this.scopedInflight.set(signal, inflight);
    }
    const pendingKey = `${this.authGeneration}:${key}`;
    const pending = inflight.get(pendingKey);
    if (pending) {
      return pending as Promise<ApiResult<T>>;
    }
    const promise = this.fetchAndCache(path, key, cached?.value, cached?.etag, options).finally(
      () => {
        inflight.delete(pendingKey);
      },
    );
    inflight.set(pendingKey, promise);
    return promise;
  }

  /** Query the quota without spending it (`/rate_limit` is free). */
  async refreshRateLimit(signal?: AbortSignal): Promise<RateLimitInfo | null> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.apiBase}/rate_limit`, {
        headers: this.apiHeaders(undefined),
        signal: signal ?? null,
      });
    } catch (error) {
      throw wrapFetchFailure(error);
    }
    if (!response.ok) {
      throw classifyErrorResponse(response.status, response.headers, '', this.now());
    }
    const body = (await response.json()) as {
      resources?: { core?: { limit: number; remaining: number; used: number; reset: number } };
    };
    const core = body.resources?.core;
    if (!core) {
      return null;
    }
    const info: RateLimitInfo = {
      limit: core.limit,
      remaining: core.remaining,
      used: core.used,
      resetAt: core.reset * 1000,
      resource: 'core',
    };
    this.updateRateLimit(info);
    return info;
  }

  /**
   * Download a file's text from raw.githubusercontent.com. These downloads do
   * not count against the API quota; callers cache derived data, not contents.
   */
  async fetchRawText(
    repo: RepoRef,
    ref: string,
    path: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const url = `${this.rawBase}/${encodeURIComponent(repo.owner)}/${encodeURIComponent(
      repo.name,
    )}/${encodeURIComponent(ref)}/${encodePath(path)}`;
    return this.rawPool.run(async () => {
      let response: Response;
      try {
        response = await this.fetchImpl(url, { signal: signal ?? null });
      } catch (error) {
        throw wrapFetchFailure(error);
      }
      if (!response.ok) {
        throw classifyErrorResponse(response.status, response.headers, '', this.now());
      }
      return response.text();
    });
  }

  private async fetchAndCache<T>(
    path: string,
    key: string,
    cached: CachedPayload<T> | undefined,
    etag: string | undefined,
    options: RequestOptions<T>,
  ): Promise<ApiResult<T>> {
    const known = this.latestRateLimit;
    const allowStale = options.allowStale !== false;
    if (known && known.remaining <= 0 && known.resetAt > this.now()) {
      if (cached && allowStale) {
        this.staleResponses++;
        return { ...cached, fromCache: true, stale: true };
      }
      throw new GitHubError('rate-limited', 'GitHub API rate limit exhausted', {
        resetAt: known.resetAt,
      });
    }

    try {
      const response = await this.apiPool.run(() => {
        options.signal?.throwIfAborted();
        this.apiRequestCount++;
        return this.fetchImpl(`${this.apiBase}${path}`, {
          headers: this.apiHeaders(cached ? etag : undefined),
          // Only public, transformed data goes to our persistent cache.
          cache: this.hasToken ? 'no-store' : 'default',
          credentials: 'omit',
          signal: options.signal ?? null,
        });
      });
      const rate = parseRateLimitHeaders(response.headers);
      if (rate) {
        this.updateRateLimit(rate);
      }

      if (response.status === 304 && cached) {
        this.cache.touch(key);
        return { ...cached, fromCache: true, stale: false };
      }
      if (!response.ok) {
        const message = await readErrorMessage(response);
        throw classifyErrorResponse(response.status, response.headers, message, this.now());
      }

      const raw: unknown = await response.json();
      const data = options.transform ? options.transform(raw) : (raw as T);
      const links = parseLinkHeader(response.headers.get('link'));
      const persist =
        typeof options.persist === 'function' ? options.persist(data) : options.persist === true;
      this.cache.set<CachedPayload<T>>(
        key,
        { data, links },
        { persist, etag: response.headers.get('etag') ?? undefined },
      );
      return { data, links, fromCache: false, stale: false };
    } catch (error) {
      const wrapped = wrapFetchFailure(error);
      const recoverable =
        wrapped.isRateLimit || wrapped.kind === 'network' || wrapped.kind === 'server';
      if (cached && recoverable && allowStale) {
        this.staleResponses++;
        return { ...cached, fromCache: true, stale: true };
      }
      throw wrapped;
    }
  }

  private apiHeaders(etag: string | undefined): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    // Anonymous requests stay CORS-"simple" (no preflight) and conditional
    // requests do not save anonymous quota, so extra headers only go with a token.
    if (this.token !== null) {
      headers.Authorization = `Bearer ${this.token}`;
      headers['X-GitHub-Api-Version'] = API_VERSION;
      if (etag !== undefined) {
        headers['If-None-Match'] = etag;
      }
    }
    return headers;
  }

  private updateRateLimit(info: RateLimitInfo | null): void {
    this.latestRateLimit = info;
    for (const listener of this.listeners) {
      listener(info);
    }
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body.message === 'string' ? body.message : '';
  } catch {
    return '';
  }
}
