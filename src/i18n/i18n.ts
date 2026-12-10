import type { StringKey, StringTable } from './en.ts';
import { en } from './en.ts';

export type Locale = 'en' | 'fa';
export type Params = Readonly<Record<string, string | number>>;

export const LOCALES: readonly Locale[] = ['en', 'fa'];

/** English ships with the app; other languages load on first use (see loadLocale). */
const tables: Partial<Record<Locale, StringTable>> = { en };
const directions: Record<Locale, 'ltr' | 'rtl'> = { en: 'ltr', fa: 'rtl' };
let current: Locale = 'en';

export function isStringKey(value: string): value is StringKey {
  return Object.hasOwn(en, value);
}

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/**
 * The interface language: a saved choice wins, then the first supported
 * language among the browser's preferences, then English.
 */
export function detectLocale(saved: unknown, languages: readonly string[]): Locale {
  if (isLocale(saved)) {
    return saved;
  }
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (isLocale(base)) {
      return base;
    }
  }
  return 'en';
}

/** Intl formatters are costly to create: keep one per locale and options. */
const formatters = new Map<string, unknown>();

function cached<T>(kind: string, options: object | undefined, create: () => T): T {
  const key = `${kind}|${current}|${options === undefined ? '' : JSON.stringify(options)}`;
  let formatter = formatters.get(key) as T | undefined;
  if (formatter === undefined) {
    formatter = create();
    formatters.set(key, formatter);
  }
  return formatter;
}

/** Writing direction of the current locale. */
export function textDirection(): 'ltr' | 'rtl' {
  return directions[current];
}

export function getLocale(): Locale {
  return current;
}

/** Fetch a language's strings (once) so that it can be used. */
export async function loadLocale(locale: Locale): Promise<void> {
  if (tables[locale]) return;
  if (locale === 'fa') tables.fa = (await import('./fa.ts')).fa;
}

/** Whether a language's strings are available without waiting. */
export function localeLoaded(locale: Locale): boolean {
  return tables[locale] !== undefined;
}

/** Switch the language; its strings must have been loaded (see loadLocale). */
export function setLocale(locale: Locale): void {
  if (!tables[locale]) throw new Error(`Strings for "${locale}" are not loaded`);
  current = locale;
}

/**
 * Wrap text whose direction is unknown (paths, repository names, commit
 * messages) in Unicode first-strong isolates, so an English path inside a
 * Persian sentence keeps its own order and does not reorder its neighbours.
 * Left-to-right locales need no isolation.
 */
export function isolate(text: string): string {
  return directions[current] === 'rtl' && text !== '' ? `\u2068${text}\u2069` : text;
}

/** Join short phrases with the locale's list separator (" · " or "، "). */
export function joinList(parts: readonly string[]): string {
  return parts.filter((part) => part !== '').join(t('list.separator'));
}

/**
 * Translate `key` in the current locale, substituting `{param}` placeholders.
 * Numbers are formatted for the locale; text is isolated in right-to-left
 * locales (see isolate).
 */
export function t(key: StringKey, params: Params = {}): string {
  const template = (tables[current] ?? en)[key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) {
      return match;
    }
    return typeof value === 'number' ? formatNumber(value) : isolate(value);
  });
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return cached('number', options, () => new Intl.NumberFormat(current, options)).format(value);
}

/** Keys that exist in `.one` / `.other` plural forms. */
export type PluralBase = {
  [K in StringKey]: K extends `${infer Base}.one` ? Base : never;
}[StringKey];

/** Translate a counted phrase, choosing the plural form with Intl.PluralRules. */
export function tn(base: PluralBase, count: number, params: Params = {}): string {
  const category = cached('plural', undefined, () => new Intl.PluralRules(current)).select(count);
  const key = (category === 'one' ? `${base}.one` : `${base}.other`) as StringKey;
  return t(key, { count, ...params });
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600_000],
  ['month', 30 * 24 * 3600_000],
  ['week', 7 * 24 * 3600_000],
  ['day', 24 * 3600_000],
  ['hour', 3600_000],
  ['minute', 60_000],
  ['second', 1000],
];

/** "in 5 minutes" / "3 days ago" relative to `now`. */
export function formatRelativeTime(target: number, now: number): string {
  const delta = target - now;
  const formatter = cached(
    'relative',
    undefined,
    () => new Intl.RelativeTimeFormat(current, { numeric: 'auto' }),
  );
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(delta) >= size || unit === 'second') {
      return formatter.format(Math.round(delta / size), unit);
    }
  }
  return formatter.format(0, 'second');
}

/** Clock time such as "14:32". */
export function formatClock(epochMs: number): string {
  return cached(
    'clock',
    undefined,
    () => new Intl.DateTimeFormat(current, { hour: '2-digit', minute: '2-digit' }),
  ).format(new Date(epochMs));
}

export function formatDate(epochMs: number): string {
  return cached(
    'date',
    undefined,
    () => new Intl.DateTimeFormat(current, { year: 'numeric', month: 'short', day: 'numeric' }),
  ).format(new Date(epochMs));
}
