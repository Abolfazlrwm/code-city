import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { loadPreferences, savePreferences } from './preferences.ts';

describe('preferences', () => {
  it('round-trips through storage', () => {
    const storage = new MemoryStorage();
    const preferences = { heightScale: 'log', roads: false, life: false, locale: 'fa' } as const;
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
    });
    storage.setItem('codecity:prefs', '{"heightScale":"cubic","locale":"klingon"}');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    expect(loadPreferences(storage).locale).toBeNull();
    storage.setItem('codecity:prefs', 'nope');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    expect(loadPreferences(null).heightScale).toBe('sqrt');
  });
});
