import type { KeyValueStorage } from '../github/cache.ts';
import { browserStorage } from '../github/cache.ts';
import type { Locale } from '../i18n/i18n.ts';
import { isLocale } from '../i18n/i18n.ts';
import type { HeightScale } from '../model/metrics.ts';
import type { Look } from '../render/look.ts';
import { DEFAULT_LOOK, sanitizeLook } from '../render/look.ts';
import { HEIGHT_SCALES } from '../model/metrics.ts';

/** Non-sensitive UI preferences remembered between visits. */
export interface Preferences {
  heightScale: HeightScale;
  roads: boolean;
  /** Weather particles, clouds, lightning and fire. */
  life: boolean;
  /** Interface language chosen by the visitor (null: follow the browser). */
  locale: Locale | null;
  /** Visual style, time of day, quality and comfort settings. */
  look: Look;
}

const KEY = 'codecity:prefs';
const DEFAULTS: Preferences = {
  heightScale: 'sqrt',
  roads: true,
  life: true,
  locale: null,
  look: DEFAULT_LOOK,
};

export function loadPreferences(storage: KeyValueStorage | null = browserStorage()): Preferences {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) {
      return { ...DEFAULTS, look: { ...DEFAULT_LOOK } };
    }
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const scale = parsed.heightScale;
    return {
      heightScale:
        scale !== undefined && HEIGHT_SCALES.includes(scale) ? scale : DEFAULTS.heightScale,
      roads: typeof parsed.roads === 'boolean' ? parsed.roads : DEFAULTS.roads,
      life: typeof parsed.life === 'boolean' ? parsed.life : DEFAULTS.life,
      locale: isLocale(parsed.locale) ? parsed.locale : DEFAULTS.locale,
      look: parsed.look === undefined ? { ...DEFAULT_LOOK } : sanitizeLook(parsed.look),
    };
  } catch {
    return { ...DEFAULTS, look: { ...DEFAULT_LOOK } };
  }
}

export function savePreferences(
  preferences: Preferences,
  storage: KeyValueStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(preferences));
  } catch {
    // Storage full or unavailable: preferences simply are not remembered.
  }
}
