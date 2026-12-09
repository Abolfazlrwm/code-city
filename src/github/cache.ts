/** The subset of the Web Storage API the cache needs (localStorage satisfies it). */
export interface KeyValueStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CacheRecord<T> {
  readonly value: T;
  /** Epoch ms when the value was stored (or last revalidated). */
  readonly storedAt: number;
  readonly etag?: string | undefined;
}

export interface CacheSetOptions {
  /** Also write to persistent storage. Only use for public, non-sensitive data. */
  persist?: boolean;
  etag?: string | undefined;
}

export interface TieredCacheOptions {
  storage?: KeyValueStorage | null;
  /** Prefix for persisted keys; bump the version to invalidate old formats. */
  namespace?: string;
  maxMemoryEntries?: number;
  /** Entries larger than this (in UTF-16 chars) stay in memory only. */
  maxPersistedChars?: number;
  now?: () => number;
}

interface PersistedRecord {
  v: unknown;
  t: number;
  e?: string;
}

const DEFAULT_NAMESPACE = 'codecity:v1:';

/**
 * Two-level cache: an LRU map in memory in front of (optional) localStorage.
 * Persisted writes that exceed the storage quota evict the oldest entries of
 * this namespace and retry once; if that still fails the value simply stays in
 * memory. Freshness (TTL) is decided by the caller from `storedAt`.
 */
export class TieredCache {
  private readonly memory = new Map<string, CacheRecord<unknown>>();
  private readonly storage: KeyValueStorage | null;
  private readonly namespace: string;
  private readonly maxMemoryEntries: number;
  private readonly maxPersistedChars: number;
  private readonly now: () => number;

  constructor(options: TieredCacheOptions = {}) {
    this.storage = options.storage ?? null;
    this.namespace = options.namespace ?? DEFAULT_NAMESPACE;
    this.maxMemoryEntries = options.maxMemoryEntries ?? 400;
    this.maxPersistedChars = options.maxPersistedChars ?? 1_500_000;
    this.now = options.now ?? Date.now;
  }

  get<T>(key: string): CacheRecord<T> | undefined {
    const inMemory = this.memory.get(key);
    if (inMemory) {
      // Refresh LRU position.
      this.memory.delete(key);
      this.memory.set(key, inMemory);
      return inMemory as CacheRecord<T>;
    }
    const persisted = this.readPersisted(key);
    if (persisted) {
      this.remember(key, persisted);
      return persisted as CacheRecord<T>;
    }
    return undefined;
  }

  set<T>(key: string, value: T, options: CacheSetOptions = {}): CacheRecord<T> {
    const record: CacheRecord<T> = { value, storedAt: this.now(), etag: options.etag };
    this.remember(key, record);
    if (options.persist === true) {
      this.writePersisted(key, record);
    }
    return record;
  }

  /** Mark an entry as freshly validated (e.g. after a 304 Not Modified). */
  touch(key: string): void {
    const record = this.get(key);
    if (!record) {
      return;
    }
    const refreshed = { ...record, storedAt: this.now() };
    this.remember(key, refreshed);
    const persisted = this.safeGet(this.namespace + key);
    if (persisted !== null && persisted !== undefined) {
      this.writePersisted(key, refreshed);
    }
  }

  delete(key: string): void {
    this.memory.delete(key);
    this.safeRemove(this.namespace + key);
  }

  /** Remove everything in this namespace, in memory and in storage. */
  clear(): void {
    this.memory.clear();
    for (const storageKey of this.namespacedKeys()) {
      this.safeRemove(storageKey);
    }
  }

  stats(): { memoryEntries: number; persistedEntries: number; persistedChars: number } {
    let persistedChars = 0;
    const keys = this.namespacedKeys();
    for (const storageKey of keys) {
      persistedChars += this.safeGet(storageKey)?.length ?? 0;
    }
    return { memoryEntries: this.memory.size, persistedEntries: keys.length, persistedChars };
  }

  private remember(key: string, record: CacheRecord<unknown>): void {
    this.memory.delete(key);
    this.memory.set(key, record);
    while (this.memory.size > this.maxMemoryEntries) {
      const oldest = this.memory.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.memory.delete(oldest);
    }
  }

  private readPersisted(key: string): CacheRecord<unknown> | undefined {
    const raw = this.safeGet(this.namespace + key);
    if (raw === null || raw === undefined) {
      return undefined;
    }
    try {
      const parsed = JSON.parse(raw) as PersistedRecord;
      if (typeof parsed.t !== 'number' || !('v' in parsed)) {
        throw new Error('malformed cache record');
      }
      return { value: parsed.v, storedAt: parsed.t, etag: parsed.e };
    } catch {
      this.safeRemove(this.namespace + key);
      return undefined;
    }
  }

  private writePersisted(key: string, record: CacheRecord<unknown>): void {
    if (!this.storage) {
      return;
    }
    const payload: PersistedRecord = { v: record.value, t: record.storedAt };
    if (record.etag !== undefined) {
      payload.e = record.etag;
    }
    const serialized = JSON.stringify(payload);
    if (serialized.length > this.maxPersistedChars) {
      return;
    }
    const storageKey = this.namespace + key;
    if (this.trySet(storageKey, serialized)) {
      return;
    }
    this.evictOldest(0.3);
    this.trySet(storageKey, serialized);
  }

  /** Drop the oldest `fraction` of persisted entries in this namespace. */
  private evictOldest(fraction: number): void {
    const entries = this.namespacedKeys().map((storageKey) => ({
      storageKey,
      storedAt: this.persistedTimestamp(storageKey),
    }));
    entries.sort((a, b) => a.storedAt - b.storedAt);
    const count = Math.max(1, Math.ceil(entries.length * fraction));
    for (const { storageKey } of entries.slice(0, count)) {
      this.safeRemove(storageKey);
    }
  }

  /** Timestamp of a persisted record; corrupt records sort first (evicted first). */
  private persistedTimestamp(storageKey: string): number {
    try {
      const parsed = JSON.parse(this.safeGet(storageKey) ?? '{}') as Partial<PersistedRecord>;
      return parsed.t ?? 0;
    } catch {
      return 0;
    }
  }

  private namespacedKeys(): string[] {
    if (!this.storage) {
      return [];
    }
    const keys: string[] = [];
    try {
      for (let i = 0; i < this.storage.length; i++) {
        const key = this.storage.key(i);
        if (key?.startsWith(this.namespace) === true) {
          keys.push(key);
        }
      }
    } catch {
      return keys;
    }
    return keys;
  }

  private trySet(storageKey: string, value: string): boolean {
    try {
      this.storage?.setItem(storageKey, value);
      return true;
    } catch {
      return false;
    }
  }

  private safeGet(storageKey: string): string | null | undefined {
    try {
      return this.storage?.getItem(storageKey);
    } catch {
      return null;
    }
  }

  private safeRemove(storageKey: string): void {
    try {
      this.storage?.removeItem(storageKey);
    } catch {
      // Storage may be unavailable (private mode); nothing to clean up then.
    }
  }
}

/** localStorage if the browser allows it, otherwise null (private mode, disabled storage). */
export function browserStorage(): KeyValueStorage | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const probe = '__codecity_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}
