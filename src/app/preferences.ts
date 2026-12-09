import type { KeyValueStorage } from '../github/cache.ts';
import { browserStorage } from '../github/cache.ts';
import type { HeightScale } from '../model/metrics.ts';
import { HEIGHT_SCALES } from '../model/metrics.ts';

/** Non-sensitive UI preferences remembered between visits. */
export interface Preferences {
  heightScale: HeightScale;
}

const KEY = 'codecity:prefs';
const DEFAULTS: Preferences = { heightScale: 'sqrt' };

export function loadPreferences(storage: KeyValueStorage | null = browserStorage()): Preferences {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) {
      return { ...DEFAULTS };
    }
    const scale = (JSON.parse(raw) as Partial<Preferences>).heightScale;
    return {
      heightScale:
        scale !== undefined && HEIGHT_SCALES.includes(scale) ? scale : DEFAULTS.heightScale,
    };
  } catch {
    return { ...DEFAULTS };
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
