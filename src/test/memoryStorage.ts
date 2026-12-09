import type { KeyValueStorage } from '../github/cache.ts';

/**
 * In-memory Web Storage stand-in for tests. `quotaChars` simulates the browser
 * quota: writes that would exceed it throw like a QuotaExceededError.
 */
export class MemoryStorage implements KeyValueStorage {
  private readonly items = new Map<string, string>();
  private readonly quotaChars: number;

  constructor(quotaChars = Number.POSITIVE_INFINITY) {
    this.quotaChars = quotaChars;
  }

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const current = this.usedChars() - (this.items.get(key)?.length ?? 0);
    if (current + value.length > this.quotaChars) {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    }
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  usedChars(): number {
    let total = 0;
    for (const value of this.items.values()) {
      total += value.length;
    }
    return total;
  }
}
