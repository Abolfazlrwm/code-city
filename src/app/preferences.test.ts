import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { loadPreferences, savePreferences } from './preferences.ts';

describe('preferences', () => {
  it('round-trips through storage', () => {
    const storage = new MemoryStorage();
    savePreferences({ heightScale: 'log', roads: false, life: false }, storage);
    expect(loadPreferences(storage)).toEqual({ heightScale: 'log', roads: false, life: false });
  });

  it('falls back to defaults for missing or invalid data', () => {
    const storage = new MemoryStorage();
    expect(loadPreferences(storage)).toEqual({ heightScale: 'sqrt', roads: true, life: true });
    storage.setItem('codecity:prefs', '{"heightScale":"cubic"}');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    storage.setItem('codecity:prefs', 'nope');
    expect(loadPreferences(storage).heightScale).toBe('sqrt');
    expect(loadPreferences(null).heightScale).toBe('sqrt');
  });
});
