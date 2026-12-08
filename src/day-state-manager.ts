import {isToday, isDateNotInRange, sameMonth} from './dateutils';
import {toMarkingFormat} from './interface';
import {DayState} from './types';
import {LruCache} from './utils/lruCache';

/**
 * Bound the process-level state cache. A month page has ~35-42 cells and a
 * year ~500; keeping a few thousand composite keys covers several years of
 * paging while the resident footprint stays negligible.
 */
const MAX_DAY_STATE_ENTRIES = 2048;
const dayStateCache = new LruCache<string, DayState | undefined>(MAX_DAY_STATE_ENTRIES);

const NO_SELECTION_KEY = '\u0000no-selection\u0000';
const KEY_SEPARATOR = '\u001f';

/**
 * Local calendar day key (`yyyy-MM-dd`) using the same clock source as the
 * rest of the app. Including it in cache keys makes the "today" state recompute
 * immediately after crossing midnight (or when the clock is mocked).
 */
export function getCurrentDayKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const day = `${now.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildStateKey(
  dateString: string,
  currentKey: string,
  todayKey: string,
  selectionKey: string,
  minDate: string | undefined,
  maxDate: string | undefined,
  disabledByDefault: boolean | undefined,
  disabledByWeekDays: number[] | undefined
): string {
  const weekDaysKey = disabledByWeekDays ? [...disabledByWeekDays].sort((a, b) => a - b).join(',') : '';
  return [
    dateString,
    currentKey,
    todayKey,
    selectionKey,
    minDate ?? '',
    maxDate ?? '',
    disabledByDefault ? '1' : '0',
    weekDaysKey
  ].join(KEY_SEPARATOR);
}

function computeState(day: XDate, current: XDate, props: any, disableDaySelection: boolean): DayState | undefined {
  const {minDate, maxDate, disabledByDefault, disabledByWeekDays, context} = props;
  let state: DayState | undefined;

  if (!disableDaySelection && (context?.selectedDate ?? toMarkingFormat(current)) === toMarkingFormat(day)) {
    state = 'selected';
  } else if (isToday(day)) {
    state = 'today';
  } else if (disabledByDefault) {
    state = 'disabled';
  } else if (isDateNotInRange(day, minDate, maxDate)) {
    state = 'disabled';
  } else if (!sameMonth(day, current)) {
    state = 'disabled';
  } else if (disabledByWeekDays && disabledByWeekDays.indexOf(day.getDay()) !== -1) {
    state = 'disabled';
  }

  return state;
}

export function getState(day: XDate, current: XDate, props: any, disableDaySelection: boolean): DayState | undefined {
  const {minDate, maxDate, disabledByDefault, disabledByWeekDays, context} = props || {};
  const dateString = toMarkingFormat(day);
  const currentKey = toMarkingFormat(current);
  const todayKey = getCurrentDayKey();
  const selectionKey = disableDaySelection ? NO_SELECTION_KEY : context?.selectedDate ?? currentKey;
  const key = buildStateKey(
    dateString,
    currentKey,
    todayKey,
    selectionKey,
    minDate,
    maxDate,
    disabledByDefault,
    disabledByWeekDays
  );

  return dayStateCache.getOrCompute(key, () => computeState(day, current, props || {}, disableDaySelection));
}

/** Test/debug helper: drop all cached day states. */
export function clearDayStateCache(): void {
  dayStateCache.clear();
}

/** Test/debug helper: number of retained day-state entries. */
export function getDayStateCacheSize(): number {
  return dayStateCache.size;
}
