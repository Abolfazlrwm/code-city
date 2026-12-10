import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { en } from './en.ts';
import { fa } from './fa.ts';
import {
  detectLocale,
  formatDate,
  formatNumber,
  formatRelativeTime,
  joinList,
  loadLocale,
  setLocale,
  t,
  textDirection,
  tn,
} from './i18n.ts';

beforeAll(async () => {
  await loadLocale('fa');
});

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

describe('detectLocale', () => {
  it('prefers a saved choice, then the browser languages, then English', () => {
    expect(detectLocale('fa', ['en-US'])).toBe('fa');
    expect(detectLocale(null, ['fa-IR', 'en'])).toBe('fa');
    expect(detectLocale(undefined, ['de-DE', 'fa'])).toBe('fa');
    expect(detectLocale('xx', ['de-DE'])).toBe('en');
    expect(detectLocale(null, [])).toBe('en');
  });
});

describe('Persian', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('translates, uses Persian digits and reads right to left', () => {
    setLocale('fa');
    expect(textDirection()).toBe('rtl');
    expect(t('form.submit')).toBe('ساختن شهر');
    expect(tn('summary.files', 3)).toBe('۳ فایل');
    expect(formatNumber(12345)).toBe('۱۲٬۳۴۵');
    expect(formatRelativeTime(NOW - 3 * 24 * 3600_000, NOW)).toBe('۳ روز پیش');
    // Dates use the Solar Hijri calendar: 1 January 2026 is 11 Dey 1404.
    expect(formatDate(NOW)).toContain('۱۴۰۴');
  });

  it('isolates text parameters so paths keep their direction', () => {
    setLocale('fa');
    expect(t('award.tallest.value', { subject: 'src/a.ts', value: 12 })).toBe(
      '۱۲ خط در \u2068src/a.ts\u2069',
    );
    expect(joinList(['a', '', 'b'])).toBe('a، b');
    setLocale('en');
    expect(t('award.tallest.value', { subject: 'src/a.ts', value: 12 })).toBe(
      'src/a.ts · 12 lines',
    );
    expect(joinList(['a', 'b'])).toBe('a · b');
  });

  it('switches back to English formats', () => {
    setLocale('fa');
    setLocale('en');
    expect(textDirection()).toBe('ltr');
    expect(formatNumber(12345)).toBe('12,345');
  });

  it('has every string, with the same placeholders as English', () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, english] of Object.entries(en)) {
      const persian = fa[key as keyof typeof en];
      expect(persian.trim(), key).not.toBe('');
      expect(placeholders(persian), key).toEqual(placeholders(english));
    }
  });
});

describe('loadLocale', () => {
  it('loads Persian only when asked, and refuses to switch to it before', async () => {
    vi.resetModules();
    const fresh = await import('./i18n.ts');
    expect(fresh.localeLoaded('en')).toBe(true);
    expect(fresh.localeLoaded('fa')).toBe(false);
    expect(() => {
      fresh.setLocale('fa');
    }).toThrow(/not loaded/);
    await fresh.loadLocale('fa');
    fresh.setLocale('fa');
    expect(fresh.t('form.submit')).toBe(fa['form.submit']);
    expect(fresh.textDirection()).toBe('rtl');
    fresh.setLocale('en');
  });
});
