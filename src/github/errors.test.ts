import { describe, expect, it } from 'vitest';
import { classifyErrorResponse, GitHubError, wrapFetchFailure } from './errors.ts';
import { minutesUntilReset, parseRateLimitHeaders, parseRetryAfter } from './rateLimit.ts';

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

describe('parseRateLimitHeaders', () => {
  it('reads the x-ratelimit headers', () => {
    const headers = new Headers({
      'x-ratelimit-limit': '60',
      'x-ratelimit-remaining': '12',
      'x-ratelimit-used': '48',
      'x-ratelimit-reset': String(NOW / 1000 + 600),
      'x-ratelimit-resource': 'core',
    });
    expect(parseRateLimitHeaders(headers)).toEqual({
      limit: 60,
      remaining: 12,
      used: 48,
      resetAt: NOW + 600_000,
      resource: 'core',
    });
  });

  it('derives `used` and defaults the resource', () => {
    const headers = new Headers({
      'x-ratelimit-limit': '5000',
      'x-ratelimit-remaining': '4990',
      'x-ratelimit-reset': '1700000000',
    });
    expect(parseRateLimitHeaders(headers)).toMatchObject({ used: 10, resource: 'core' });
  });

  it('returns null without headers', () => {
    expect(parseRateLimitHeaders(new Headers())).toBeNull();
  });
});

describe('parseRetryAfter', () => {
  it('accepts seconds and HTTP dates', () => {
    expect(parseRetryAfter(new Headers({ 'retry-after': '30' }), NOW)).toBe(30);
    const date = new Date(NOW + 90_000).toUTCString();
    expect(parseRetryAfter(new Headers({ 'retry-after': date }), NOW)).toBe(90);
    expect(parseRetryAfter(new Headers(), NOW)).toBeNull();
  });
});

describe('minutesUntilReset', () => {
  it('rounds up and never goes negative', () => {
    expect(minutesUntilReset({ resetAt: NOW + 61_000 }, NOW)).toBe(2);
    expect(minutesUntilReset({ resetAt: NOW - 5_000 }, NOW)).toBe(0);
  });
});

describe('classifyErrorResponse', () => {
  it('detects an exhausted primary rate limit', () => {
    const headers = new Headers({
      'x-ratelimit-limit': '60',
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(NOW / 1000 + 1200),
    });
    const error = classifyErrorResponse(403, headers, 'API rate limit exceeded for 1.2.3.4.', NOW);
    expect(error.kind).toBe('rate-limited');
    expect(error.resetAt).toBe(NOW + 1_200_000);
    expect(error.isRateLimit).toBe(true);
  });

  it('detects secondary rate limits via retry-after or message', () => {
    const viaHeader = classifyErrorResponse(429, new Headers({ 'retry-after': '45' }), '', NOW);
    expect(viaHeader.kind).toBe('secondary-rate-limit');
    expect(viaHeader.retryAfterSeconds).toBe(45);

    const viaMessage = classifyErrorResponse(
      403,
      new Headers(),
      'You have exceeded a secondary rate limit.',
      NOW,
    );
    expect(viaMessage.kind).toBe('secondary-rate-limit');
    expect(viaMessage.retryAfterSeconds).toBe(60);
  });

  it.each([
    [401, 'bad-token'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [409, 'empty-repository'],
    [451, 'unavailable'],
    [502, 'server'],
    [418, 'unknown'],
  ] as const)('maps HTTP %i to %s', (status, kind) => {
    const error = classifyErrorResponse(status, new Headers(), '', NOW);
    expect(error).toBeInstanceOf(GitHubError);
    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
    expect(error.message).toContain(String(status));
  });
});

describe('wrapFetchFailure', () => {
  it('distinguishes aborts from network failures', () => {
    expect(wrapFetchFailure(new DOMException('stop', 'AbortError')).kind).toBe('aborted');
    expect(wrapFetchFailure(new TypeError('Failed to fetch')).kind).toBe('network');
    const original = new GitHubError('not-found', 'x');
    expect(wrapFetchFailure(original)).toBe(original);
  });
});
