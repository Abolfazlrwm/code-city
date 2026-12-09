import type { Locale } from '../i18n/i18n.ts';
import { setLocale, textDirection } from '../i18n/i18n.ts';

/** Use `locale` for strings and formats, and for the page's language and direction. */
export function useLocale(locale: Locale): void {
  setLocale(locale);
  document.documentElement.lang = locale;
  document.documentElement.dir = textDirection();
}
