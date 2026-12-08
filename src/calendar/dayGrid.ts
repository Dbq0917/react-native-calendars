import XDate from 'xdate';

import {page} from '../dateutils';
import {toMarkingFormat} from '../interface';
import {LruCache} from '../utils/lruCache';

/**
 * Keep the expanded week grid for recently visited months in the process.
 * Keyed by year/month/firstDay/showSixWeeks so paging back and forth (for
 * example while dragging) reuses the previous expansion instead of rebuilding
 * every XDate cell. The LRU cap keeps resident growth bounded.
 */
const MAX_MONTH_GRIDS = 256;
const monthGridCache = new LruCache<string, string[]>(MAX_MONTH_GRIDS);

export function getMonthGridDates(month: XDate, firstDayOfWeek = 0, showSixWeeks = false): string[] {
  const key = `${month.getFullYear()}-${month.getMonth()}-${firstDayOfWeek}-${showSixWeeks ? 1 : 0}`;
  return monthGridCache.getOrCompute(key, () => {
    return page(month, firstDayOfWeek, showSixWeeks).map(day => toMarkingFormat(day));
  });
}

export function clearMonthGridCache(): void {
  monthGridCache.clear();
}

export function getMonthGridCacheSize(): number {
  return monthGridCache.size;
}
