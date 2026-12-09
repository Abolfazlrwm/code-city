import { describe, expect, it } from 'vitest';
import { formatRelativeTime, t, tn } from './i18n.ts';

const NOW = Date.UTC(2026, 0, 1, 12);

describe('t', () => {
  it('returns strings and substitutes parameters', () => {
    expect(t('form.submit')).toBe('Build city');
    expect(t('rate.remaining', { remaining: 12, limit: 60 })).toBe('12/60 requests left');
  });

  it('chooses plural forms', () => {
    expect(tn('summary.files', 1)).toBe('1 file');
    expect(tn('summary.files', 12345)).toBe('12,345 files');
    expect(tn('summary.languages', 0)).toBe('0 languages');
  });

  it('leaves unknown placeholders untouched', () => {
    expect(t('rate.remaining', { remaining: 1 })).toBe('1/{limit} requests left');
  });
});

describe('formatRelativeTime', () => {
  it('picks a sensible unit', () => {
    expect(formatRelativeTime(NOW + 23 * 60_000, NOW)).toBe('in 23 minutes');
    expect(formatRelativeTime(NOW - 3 * 24 * 3600_000, NOW)).toBe('3 days ago');
    expect(formatRelativeTime(NOW + 30_000, NOW)).toBe('in 30 seconds');
    expect(formatRelativeTime(NOW, NOW)).toBe('now');
  });
});
