import XDate from 'xdate';

import {toMarkingFormat} from '../interface';
import {sameMonth} from '../dateutils';
import type {AgendaSchedule, MarkedDates} from '../types';

/**
 * Content format of the records stored in {@link MarkingIndex}.
 * Bumping the version (and the key prefix) makes records produced by an
 * older implementation invisible: they are discarded and rebuilt in the new
 * format instead of being reused.
 */
export const MARKING_INDEX_FORMAT_VERSION = 2;
export const MARKING_INDEX_KEY_PREFIX = `marking-index:v${MARKING_INDEX_FORMAT_VERSION}`;

/** The index keeps only the most recent dozen marking builds (LRU). */
export const MAX_MARKING_ENTRIES = 12;

export type MarkingDateInput = XDate | string | number | Date | null | undefined;

export interface MarkingIndexInput {
  /** The day that is selected; its marking is always overlaid on top. */
  selectedDay?: MarkingDateInput;
  /** Raw markings keyed by `YYYY-MM-DD`. Mutated in place by some parents. */
  markedDates?: MarkedDates;
  /** Agenda schedule used to derive `{marked: true}` when no markings are given. */
  items?: AgendaSchedule;
}

interface MarkingIndexRecord {
  formatVersion: number;
  markings: MarkedDates;
}

export interface MarkingIndexOptions {
  maxEntries?: number;
}

/**
 * Deterministic, key-order-independent serialization for plain marking data.
 * Object references are irrelevant: equal content always yields the same key.
 */
export function stableStringify(value: unknown): string {
  const seen = new WeakSet<object>();

  const serialize = (current: unknown): string => {
    if (current === null) {
      return 'null';
    }
    if (current === undefined) {
      return 'undefined';
    }
    if (typeof current === 'string') {
      return JSON.stringify(current);
    }
    if (typeof current === 'number' || typeof current === 'boolean') {
      return String(current);
    }
    if (typeof current === 'function' || typeof current === 'symbol' || typeof current === 'bigint') {
      return JSON.stringify('__non_serializable__');
    }
    if (current instanceof Date) {
      return JSON.stringify(current.toISOString());
    }
    if (current instanceof XDate) {
      return JSON.stringify(toMarkingFormat(current));
    }
    if (Array.isArray(current)) {
      return `[${current.map(item => serialize(item)).join(',')}]`;
    }
    if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (seen.has(record)) {
        return JSON.stringify('__circular__');
      }
      seen.add(record);
      const body = Object.keys(record)
        .sort()
        .map(key => `${JSON.stringify(key)}:${serialize(record[key])}`)
        .join(',');
      seen.delete(record);
      return `{${body}}`;
    }
    return JSON.stringify(String(current));
  };

  return serialize(value);
}

/** Normalize any supported date representation to a `YYYY-MM-DD` key. */
export function toMarkingDateKey(date: MarkingDateInput): string | undefined {
  if (date === null || date === undefined || date === '') {
    return undefined;
  }
  if (date instanceof XDate) {
    return toMarkingFormat(date);
  }
  if (date instanceof Date) {
    return toMarkingFormat(new XDate(date.getTime(), true));
  }
  if (typeof date === 'number') {
    return toMarkingFormat(new XDate(date, true));
  }
  if (typeof date === 'string') {
    return toMarkingFormat(new XDate(date));
  }
  return undefined;
}

/**
 * Build the effective markings map from the raw inputs.
 *
 * When `markedDates` is not provided it is derived from `items` (days with at
 * least one reservation get `{marked: true}`). The selected day is merged
 * last so its `selected: true` overlay always wins, even if the raw marking
 * carries its own `selected` value. The returned objects contain only marking
 * fields — no index/cache metadata is attached.
 */
export function buildMarkings(input: MarkingIndexInput): MarkedDates {
  const {selectedDay, markedDates, items} = input;
  const markings: MarkedDates = markedDates ? {...markedDates} : {};

  if (!markedDates && items) {
    Object.keys(items).forEach(dateKey => {
      if (items[dateKey] && items[dateKey].length > 0) {
        markings[dateKey] = {marked: true};
      }
    });
  }

  const selectedKey = toMarkingDateKey(selectedDay) ?? toMarkingFormat(new XDate(true));
  const selectedMarking = markings[selectedKey];
  markings[selectedKey] = {
    ...(selectedMarking || {}),
    selected: true
  };

  return markings;
}

/** Content-derived cache key for a set of marking inputs. */
export function getMarkingContentKey(input: MarkingIndexInput): string {
  const payload = {
    selectedDay: toMarkingDateKey(input.selectedDay),
    markedDates: input.markedDates ?? null,
    items: input.items ?? null
  };
  return `${MARKING_INDEX_KEY_PREFIX}:${stableStringify(payload)}`;
}

const isMarkingIndexInput = (value: unknown): value is MarkingIndexInput => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (value instanceof XDate || value instanceof Date) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return 'selectedDay' in record || 'markedDates' in record || 'items' in record;
};

/**
 * A bounded, content-keyed index of built marking maps.
 *
 * Cache hits return the exact same object reference (so repeated draws with
 * unchanged content share one marking object), while any in-place mutation of
 * the inputs changes the content key and triggers a rebuild. Entries are
 * evicted LRU once the index exceeds {@link MarkingIndex.maxEntries}.
 */
export class MarkingIndex {
  /** Exposed for inspection and for seeding compatibility scenarios. */
  readonly entries = new Map<string, MarkingIndexRecord>();

  private readonly maxEntries: number;

  constructor(maxEntriesOrOptions: number | MarkingIndexOptions = MAX_MARKING_ENTRIES) {
    if (typeof maxEntriesOrOptions === 'number') {
      this.maxEntries = maxEntriesOrOptions;
    } else {
      this.maxEntries = maxEntriesOrOptions.maxEntries ?? MAX_MARKING_ENTRIES;
    }
  }

  get size(): number {
    return this.entries.size;
  }

  getMarkings(input: MarkingIndexInput): MarkedDates;
  getMarkings(selectedDay: MarkingDateInput, markedDates?: MarkedDates, items?: AgendaSchedule): MarkedDates;
  getMarkings(first: MarkingIndexInput | MarkingDateInput, second?: MarkedDates, third?: AgendaSchedule): MarkedDates {
    const input = this.resolveInput(first, second, third);
    this.pruneLegacyEntries();

    const key = getMarkingContentKey(input);
    const cached = this.entries.get(key);
    if (cached) {
      if (cached.formatVersion === MARKING_INDEX_FORMAT_VERSION) {
        this.touch(key, cached);
        return cached.markings;
      }
      // A record left by an older format: drop it and rebuild in the new format.
      this.entries.delete(key);
    }

    const markings = buildMarkings(input);
    this.entries.set(key, {formatVersion: MARKING_INDEX_FORMAT_VERSION, markings});
    this.evictIfNeeded();
    return markings;
  }

  /** Alias for the build-and-cache entry point. */
  build(input: MarkingIndexInput): MarkedDates;
  build(selectedDay: MarkingDateInput, markedDates?: MarkedDates, items?: AgendaSchedule): MarkedDates;
  build(first: MarkingIndexInput | MarkingDateInput, second?: MarkedDates, third?: AgendaSchedule): MarkedDates {
    return this.getMarkings(this.resolveInput(first, second, third));
  }

  /**
   * Month-scoped read used by CalendarList items. Preserves the list's
   * behavior of passing the full marking map to a month calendar that owns at
   * least one marked date, and routes the read through the shared index.
   */
  getMarkingsForMonth(month: MarkingDateInput, markedDates?: MarkedDates): MarkedDates | undefined {
    if (!markedDates) {
      return undefined;
    }
    const monthKey = toMarkingDateKey(month);
    if (!monthKey) {
      return undefined;
    }
    const monthDate = new XDate(monthKey);
    const hasMonthMarking = Object.keys(markedDates).some(dateKey => sameMonth(new XDate(dateKey), monthDate));
    return hasMonthMarking ? markedDates : undefined;
  }

  /** Drop every cached record (used by tests and full resets). */
  clear(): void {
    this.entries.clear();
  }

  reset(): void {
    this.clear();
  }

  private resolveInput(
    first: MarkingIndexInput | MarkingDateInput,
    markedDates?: MarkedDates,
    items?: AgendaSchedule
  ): MarkingIndexInput {
    if (isMarkingIndexInput(first)) {
      return first;
    }
    return {selectedDay: first as MarkingDateInput, markedDates, items};
  }

  private touch(key: string, record: MarkingIndexRecord): void {
    this.entries.delete(key);
    this.entries.set(key, record);
  }

  private evictIfNeeded(): void {
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.entries.delete(oldestKey);
    }
  }

  /**
   * Remove records written by older key formats (keys not carrying the
   * current version prefix). They are incompatible with the new content key
   * scheme and must be rebuilt on demand.
   */
  private pruneLegacyEntries(): void {
    this.entries.forEach((_record, key) => {
      if (!key.startsWith(MARKING_INDEX_KEY_PREFIX)) {
        this.entries.delete(key);
      }
    });
  }
}

/**
 * Process-wide shared index. Agenda builds markings through this instance and
 * CalendarList resolves month reads through the same one, so both read the
 * same cached copy.
 */
export const markingIndex = new MarkingIndex();

/** Functional convenience wrapper around the shared singleton. */
export function getMarkings(
  selectedDay: MarkingDateInput,
  markedDates?: MarkedDates,
  items?: AgendaSchedule
): MarkedDates {
  return markingIndex.getMarkings(selectedDay, markedDates, items);
}

export default markingIndex;
