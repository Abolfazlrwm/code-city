import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memoryStorage.ts';
import { TieredCache } from './cache.ts';

function clock(start = 1_000) {
  let time = start;
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe('TieredCache', () => {
  it('stores values in memory with timestamps and etags', () => {
    const time = clock();
    const cache = new TieredCache({ now: time.now });
    cache.set('a', { x: 1 }, { etag: 'W/"1"' });
    expect(cache.get('a')).toEqual({ value: { x: 1 }, storedAt: 1_000, etag: 'W/"1"' });
    expect(cache.get('missing')).toBeUndefined();
  });

  it('persists only when asked and reloads from storage', () => {
    const storage = new MemoryStorage();
    const first = new TieredCache({ storage });
    first.set('kept', [1, 2, 3], { persist: true });
    first.set('memory-only', 'secret-ish');

    const second = new TieredCache({ storage });
    expect(second.get('kept')?.value).toEqual([1, 2, 3]);
    expect(second.get('memory-only')).toBeUndefined();
  });

  it('evicts least recently used memory entries', () => {
    const cache = new TieredCache({ maxMemoryEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // a becomes most recent
    cache.set('c', 3);
    expect(cache.get('a')?.value).toBe(1);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')?.value).toBe(3);
  });

  it('touch() refreshes storedAt in memory and storage', () => {
    const time = clock();
    const storage = new MemoryStorage();
    const cache = new TieredCache({ storage, now: time.now });
    cache.set('k', 'v', { persist: true });
    time.advance(5_000);
    cache.touch('k');
    expect(cache.get('k')?.storedAt).toBe(6_000);
    expect(new TieredCache({ storage }).get('k')?.storedAt).toBe(6_000);
  });

  it('evicts the oldest persisted entries when the quota is exceeded', () => {
    const time = clock();
    const storage = new MemoryStorage(200);
    const cache = new TieredCache({ storage, now: time.now, namespace: 't:' });
    for (const key of ['one', 'two', 'three']) {
      cache.set(key, 'x'.repeat(30), { persist: true });
      time.advance(10);
    }
    cache.set('four', 'y'.repeat(60), { persist: true });

    const reloaded = new TieredCache({ storage, namespace: 't:' });
    expect(reloaded.get('one')).toBeUndefined();
    expect(reloaded.get('four')?.value).toBe('y'.repeat(60));
    expect(storage.usedChars()).toBeLessThanOrEqual(200);
  });

  it('keeps oversized entries in memory only', () => {
    const storage = new MemoryStorage();
    const cache = new TieredCache({ storage, maxPersistedChars: 50 });
    cache.set('big', 'z'.repeat(100), { persist: true });
    expect(cache.get('big')?.value).toHaveLength(100);
    expect(storage.length).toBe(0);
  });

  it('drops corrupt persisted records instead of throwing', () => {
    const storage = new MemoryStorage();
    storage.setItem('codecity:v1:bad', '{not json');
    const cache = new TieredCache({ storage });
    expect(cache.get('bad')).toBeUndefined();
    expect(storage.getItem('codecity:v1:bad')).toBeNull();
  });

  it('clear() only removes its own namespace', () => {
    const storage = new MemoryStorage();
    storage.setItem('other-app', 'keep me');
    const cache = new TieredCache({ storage });
    cache.set('a', 1, { persist: true });
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
    expect(storage.getItem('other-app')).toBe('keep me');
    expect(cache.stats().persistedEntries).toBe(0);
  });

  it('survives a storage that throws on every call', () => {
    const hostile = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const cache = new TieredCache({ storage: hostile });
    cache.set('a', 1, { persist: true });
    expect(cache.get('a')?.value).toBe(1);
    expect(() => {
      cache.clear();
    }).not.toThrow();
  });
});
