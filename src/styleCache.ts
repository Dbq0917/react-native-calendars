import * as defaultStyle from './style';
import {Theme} from './types';

/** How many recent theme stylesheets are kept per style constructor */
const MAX_CACHED_THEMES = 10;

type StyleConstructor<T> = (theme?: Theme) => T;

const caches = new WeakMap<StyleConstructor<unknown>, Map<string, unknown>>();

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'undefined';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
};

const getThemeKey = (theme: Theme): string => {
  // Persisted user preferences often hold only a few color keys;
  // fill in the defaults so equivalent themes share a single cache entry
  return stableStringify({...defaultStyle, ...theme});
};

/**
 * Returns the stylesheet for the given theme from a centralized cache.
 * The cache is keyed by the theme's content, so re-renders with an equal theme
 * return the same stylesheet reference, while a theme change builds (and caches)
 * a new stylesheet synchronously. Only the most recent themes are kept.
 */
export function getCachedStyle<T>(styleConstructor: StyleConstructor<T>, theme: Theme = {}): T {
  let cache = caches.get(styleConstructor as StyleConstructor<unknown>);
  if (!cache) {
    cache = new Map<string, unknown>();
    caches.set(styleConstructor as StyleConstructor<unknown>, cache);
  }
  const key = getThemeKey(theme);
  const cached = cache.get(key) as T | undefined;
  if (cached !== undefined) {
    // mark as most recently used
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const style = styleConstructor(theme);
  cache.set(key, style);
  while (cache.size > MAX_CACHED_THEMES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  return style;
}
