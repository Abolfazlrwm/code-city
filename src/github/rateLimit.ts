/** Snapshot of a GitHub API rate-limit bucket, taken from response headers. */
export interface RateLimitInfo {
  readonly limit: number;
  readonly remaining: number;
  readonly used: number;
  /** Epoch milliseconds when the bucket refills. */
  readonly resetAt: number;
  /** Bucket name, e.g. `core` or `search`. */
  readonly resource: string;
}

function toNumber(value: string | null): number | null {
  if (value === null || value.trim() === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Read `x-ratelimit-*` headers. Returns `null` when the response carried none. */
export function parseRateLimitHeaders(headers: Headers): RateLimitInfo | null {
  const limit = toNumber(headers.get('x-ratelimit-limit'));
  const remaining = toNumber(headers.get('x-ratelimit-remaining'));
  const reset = toNumber(headers.get('x-ratelimit-reset'));
  if (limit === null || remaining === null || reset === null) {
    return null;
  }
  return {
    limit,
    remaining,
    used: toNumber(headers.get('x-ratelimit-used')) ?? Math.max(0, limit - remaining),
    resetAt: reset * 1000,
    resource: headers.get('x-ratelimit-resource') ?? 'core',
  };
}

/** Seconds from `retry-after` (delta-seconds or HTTP date). */
export function parseRetryAfter(headers: Headers, now: number): number | null {
  const value = headers.get('retry-after');
  if (value === null) {
    return null;
  }
  const seconds = toNumber(value);
  if (seconds !== null) {
    return Math.max(0, Math.ceil(seconds));
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - now) / 1000));
}

/** Minutes until the bucket resets, rounded up, never negative. */
export function minutesUntilReset(info: Pick<RateLimitInfo, 'resetAt'>, now: number): number {
  return Math.max(0, Math.ceil((info.resetAt - now) / 60_000));
}
