import {LruCache} from './utils/lruCache';
import {Theme} from './types';

/**
 * Maximum number of distinct theme stylesheets kept per style constructor.
 * Theme switches are rare and the cache is intentionally small so the
 * process footprint stays bounded.
 */
const MAX_CACHED_THEMES = 16;

type StyleConstructor<T> = (theme?: Theme, ...rest: any[]) => T;

const caches = new WeakMap<StyleConstructor<unknown>, LruCache<string, unknown>>();

/**
 * Deterministic string key for a theme object. Object keys are sorted so two
 * themes with the same content but different key insertion order share an
 * entry, while any actual value change produces a different key.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? 'undefined' : serialized;
  }
  if (Array.isArray(value)) {
    return `[${value.map(item => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

/**
 * Returns a stylesheet built by `styleConstructor` for the given theme.
 *
 * The result is cached per constructor and theme *content* with a bounded
 * LRU. Re-renders that receive an equal theme (even a fresh object literal)
 * reuse the same stylesheet reference, and a theme change builds (and
 * caches) a new stylesheet synchronously so the new theme is reflected on
 * the next render.
 */
export function getCachedStyle<T>(styleConstructor: StyleConstructor<T>, theme?: Theme): T {
  let cache = caches.get(styleConstructor as StyleConstructor<unknown>);
  if (!cache) {
    cache = new LruCache<string, unknown>(MAX_CACHED_THEMES);
    caches.set(styleConstructor as StyleConstructor<unknown>, cache);
  }
  const key = stableStringify(theme ?? {});
  return cache.getOrCompute(key, () => styleConstructor(theme)) as T;
}
