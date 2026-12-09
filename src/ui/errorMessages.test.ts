import { describe, expect, it } from 'vitest';
import type { GitHubErrorKind } from '../github/errors.ts';
import { GitHubError } from '../github/errors.ts';
import { describeError, InvalidInputError } from './errorMessages.ts';

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const anon = { now: NOW, hasToken: false };

describe('describeError', () => {
  it('explains anonymous rate limits with reset time and alternatives', () => {
    const error = new GitHubError('rate-limited', 'API rate limit exceeded', {
      status: 403,
      resetAt: NOW + 23 * 60_000,
    });
    const friendly = describeError(error, { ...anon, galleryAvailable: true });
    expect(friendly.title).toMatch(/hourly limit/);
    expect(friendly.body).toContain('60 GitHub API requests per hour');
    expect(friendly.body).toContain('in 23 minutes');
    expect(friendly.retryAt).toBe(NOW + 23 * 60_000);
    expect(friendly.hints).toHaveLength(3);
    expect(friendly.hints.join(' ')).toMatch(/gallery/);
    expect(friendly.hints.join(' ')).toMatch(/token/);
  });

  it('only suggests the gallery when it exists', () => {
    const error = new GitHubError('rate-limited', 'x', { resetAt: NOW + 60_000 });
    const friendly = describeError(error, anon);
    expect(friendly.hints.some((hint) => hint.includes('gallery'))).toBe(false);
  });

  it('does not suggest a token to someone who already has one', () => {
    const error = new GitHubError('rate-limited', 'x', { resetAt: NOW + 60_000 });
    const friendly = describeError(error, { now: NOW, hasToken: true, limit: 5000 });
    expect(friendly.body).toContain('5,000');
    expect(friendly.hints.some((hint) => hint.includes('personal access token'))).toBe(false);
  });

  it('explains secondary rate limits with a retry delay', () => {
    const error = new GitHubError('secondary-rate-limit', 'slow down', { retryAfterSeconds: 90 });
    const friendly = describeError(error, anon);
    expect(friendly.body).toContain('in 2 minutes');
    expect(friendly.retryAt).toBe(NOW + 90_000);
  });

  it.each<[GitHubErrorKind, RegExp]>([
    ['not-found', /not found/i],
    ['private-repository', /private/i],
    ['bad-token', /token/i],
    ['empty-repository', /empty/i],
    ['network', /reach GitHub/i],
    ['server', /trouble/i],
    ['unavailable', /unavailable/i],
  ])('has a message for %s', (kind, title) => {
    const friendly = describeError(new GitHubError(kind, 'raw'), anon);
    expect(friendly.title).toMatch(title);
    expect(friendly.body).not.toContain('{');
  });

  it('handles invalid input and unexpected errors', () => {
    expect(describeError(new InvalidInputError('bad'), anon).kind).toBe('invalid-input');
    const unknown = describeError(new Error('kaboom'), anon);
    expect(unknown.kind).toBe('unknown');
    expect(unknown.body).toBe('kaboom');
  });
});
