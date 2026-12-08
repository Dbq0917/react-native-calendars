/**
 * A small bounded LRU cache backed by a Map.
 *
 * Entries are moved to the most-recently-used position on every read, and the
 * oldest entries are evicted once `maxSize` is exceeded. This keeps the
 * process-level memoization footprint bounded no matter how many months or
 * dates the calendar pages through.
 */
export class LruCache<K, V> {
  private readonly entries = new Map<K, V>();
  private readonly maxSize: number;

  constructor(maxSize = 256) {
    this.maxSize = Math.max(1, Math.floor(maxSize));
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: K): boolean {
    return this.entries.has(key);
  }

  get(key: K): V | undefined {
    if (!this.entries.has(key)) {
      return undefined;
    }
    const value = this.entries.get(key) as V;
    this.touch(key);
    return value;
  }

  set(key: K, value: V): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, value);
    this.evict();
  }

  /**
   * Returns the cached value for `key` or computes and stores it.
   * `undefined` results are cached as well so that "no state" days do not
   * trigger repeated evaluation.
   */
  getOrCompute(key: K, compute: () => V): V {
    if (this.entries.has(key)) {
      const value = this.entries.get(key) as V;
      this.touch(key);
      return value;
    }
    const value = compute();
    this.set(key, value);
    return value;
  }

  clear(): void {
    this.entries.clear();
  }

  private touch(key: K): void {
    const value = this.entries.get(key) as V;
    this.entries.delete(key);
    this.entries.set(key, value);
  }

  private evict(): void {
    while (this.entries.size > this.maxSize) {
      const oldestKey = this.entries.keys().next().value as K | undefined;
      if (oldestKey === undefined) {
        break;
      }
      this.entries.delete(oldestKey);
    }
  }
}
