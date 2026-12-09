import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { applyPreset, DEFAULT_LOOK } from '../render/look.ts';
import { loadPreferences, savePreferences } from './preferences.ts';

describe('preferences', () => {
  it('round-trips through storage', () => {
    const storage = new MemoryStorage();
    const preferences = {
      heightScale: 'log' as const,
      roads: false,
      life: false,
      locale: 'fa' as const,
      look: { ...applyPreset(DEFAULT_LOOK, 'wireframe'), quality: 'low' as const },
    };
    savePreferences(preferences, storage);
    expect(loadPreferences(storage)).toEqual(preferences);
  });

  it('falls back to defaults for missing or invalid data', () => {
    const storage = new MemoryStorage();
    expect(loadPreferences(storage)).toEqual({
      heightScale: 'sqrt',
      roads: true,
      life: true,
      locale: null,
      look: DEFAULT_LOOK,
    });
    storage.setItem('codecity:prefs', '{"heightScale":"cubic","locale":"klingon"}');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    expect(loadPreferences(storage).locale).toBeNull();
    storage.setItem('codecity:prefs', '{"look":{"palette":"sepia","quality":"high"}}');
    expect(loadPreferences(storage).look).toMatchObject({ palette: 'standard', quality: 'high' });
    storage.setItem('codecity:prefs', 'nope');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    expect(loadPreferences(null).heightScale).toBe('sqrt');
  });
});
