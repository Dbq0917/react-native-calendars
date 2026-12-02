import XDate from 'xdate';

import {
  MarkingIndex,
  markingIndex,
  getMarkings,
  buildMarkings,
  getMarkingContentKey,
  MAX_MARKING_ENTRIES,
  MARKING_INDEX_FORMAT_VERSION
} from '../markingIndex';

describe('markingIndex', () => {
  beforeEach(() => {
    markingIndex.clear();
  });

  it('rebuilds the day marking when the same object is mutated in place', () => {
    const dateString = '2026-12-03';
    const markedDates = {
      [dateString]: {marked: true, shift: 'day', dotColor: '#ffffff'}
    };

    const before = markingIndex.getMarkings(new XDate(dateString), markedDates);
    expect(before[dateString]).toMatchObject({shift: 'day', selected: true});

    // The parent updates the schedule by mutating the very same object it passed in.
    markedDates[dateString].shift = 'night';

    const after = markingIndex.getMarkings(new XDate(dateString), markedDates);
    expect(after[dateString]).toMatchObject({shift: 'night', selected: true});
    expect(after[dateString].dotColor).toBe('#ffffff');
    expect(after).not.toBe(before);
  });

  it('returns the same marking object for repeated draws with unchanged content', () => {
    const dateString = '2026-12-03';
    const markedDates = {
      [dateString]: {marked: true, dotColor: '#123456'}
    };

    const firstDraw = markingIndex.getMarkings(new XDate(dateString), markedDates);
    const secondDraw = markingIndex.getMarkings(new XDate(dateString), markedDates);

    expect(secondDraw).toBe(firstDraw);
    expect(secondDraw[dateString]).toBe(firstDraw[dateString]);
  });

  it('keys by content rather than object identity', () => {
    const dateString = '2026-12-04';
    const firstInput = {[dateString]: {marked: true, shift: 'day'}};
    const secondInput = {[dateString]: {marked: true, shift: 'day'}};

    const first = markingIndex.getMarkings(dateString, firstInput);
    const second = markingIndex.getMarkings(dateString, secondInput);

    expect(second).toBe(first);

    secondInput[dateString].shift = 'night';
    const changed = markingIndex.getMarkings(dateString, secondInput);
    expect(changed[dateString].shift).toBe('night');
    expect(changed).not.toBe(first);
  });

  it('overlays the selected day on top without leaking internal fields', () => {
    const dateString = '2026-12-03';
    const markedDates = {
      [dateString]: {marked: true, selected: false, dotColor: '#ff0000'},
      '2026-12-04': {marked: true, dots: [{color: '#00ff00'}]}
    };

    const result = markingIndex.getMarkings(dateString, markedDates);

    expect(result[dateString].selected).toBe(true);
    expect(result[dateString].marked).toBe(true);
    expect(result[dateString].dotColor).toBe('#ff0000');

    Object.keys(result).forEach(key => {
      expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const marking = result[key];
      Object.keys(marking).forEach(field => {
        expect(field.startsWith('__')).toBe(false);
        expect(['formatVersion', 'cacheKey', 'contentKey', 'indexKey']).not.toContain(field);
      });
    });
  });

  it('derives markings from non-empty agenda items when markedDates is absent', () => {
    const items = {
      '2026-12-01': [{name: 'Night shift', height: 60, day: '2026-12-01'}],
      '2026-12-02': []
    };

    const result = markingIndex.getMarkings('2026-12-03', undefined, items);

    expect(result['2026-12-01']).toEqual({marked: true});
    expect(result['2026-12-02']).toBeUndefined();
    expect(result['2026-12-03']).toEqual({selected: true});
  });

  it('rebuilds records left by an older format in the new format', () => {
    const index = new MarkingIndex();
    const input = {
      selectedDay: '2026-12-03',
      markedDates: {'2026-12-03': {marked: true, shift: 'day'}}
    };
    const currentKey = getMarkingContentKey(input);
    const legacyMarkings = {'2026-12-03': {marked: true, shift: 'legacy'}};

    index.entries.set(currentKey, {formatVersion: MARKING_INDEX_FORMAT_VERSION - 1, markings: legacyMarkings});
    index.entries.set('memoize-one:last-args', legacyMarkings);

    const result = index.getMarkings(input);

    expect(result['2026-12-03'].shift).toBe('day');
    expect(result).not.toBe(legacyMarkings);
    expect(index.entries.get(currentKey).formatVersion).toBe(MARKING_INDEX_FORMAT_VERSION);
    expect(index.entries.has('memoize-one:last-args')).toBe(false);
  });

  it('keeps only about a dozen entries with LRU eviction', () => {
    const index = new MarkingIndex(MAX_MARKING_ENTRIES);

    for (let day = 1; day <= MAX_MARKING_ENTRIES + 3; day += 1) {
      index.getMarkings(`2026-01-${String(day).padStart(2, '0')}`);
    }

    expect(index.size).toBe(MAX_MARKING_ENTRIES);
    expect(index.entries.has(getMarkingContentKey({selectedDay: '2026-01-01'}))).toBe(false);
    expect(
      index.entries.has(
        getMarkingContentKey({selectedDay: `2026-01-${String(MAX_MARKING_ENTRIES + 3).padStart(2, '0')}`})
      )
    ).toBe(true);
  });

  it('refreshes LRU order on cache hits', () => {
    const index = new MarkingIndex({maxEntries: 3});

    const first = index.getMarkings('2026-02-01');
    index.getMarkings('2026-02-02');
    index.getMarkings('2026-02-03');

    expect(index.getMarkings('2026-02-01')).toBe(first);

    index.getMarkings('2026-02-04');

    expect(index.size).toBe(3);
    expect(index.entries.has(getMarkingContentKey({selectedDay: '2026-02-01'}))).toBe(true);
    expect(index.entries.has(getMarkingContentKey({selectedDay: '2026-02-02'}))).toBe(false);
    expect(index.entries.has(getMarkingContentKey({selectedDay: '2026-02-04'}))).toBe(true);
  });

  it('shares one singleton between the functional wrapper and the index', () => {
    expect(markingIndex).toBeInstanceOf(MarkingIndex);

    const wrapped = getMarkings('2026-12-03', {'2026-12-03': {marked: true}});
    const viaSingleton = markingIndex.getMarkings('2026-12-03', {'2026-12-03': {marked: true}});

    expect(viaSingleton).toBe(wrapped);
  });

  it('supports the single-object input form and pure build helper', () => {
    const input = {selectedDay: '2026-12-03', markedDates: {'2026-12-03': {marked: true}}};

    const fromIndex = markingIndex.getMarkings(input);
    const fromBuilder = buildMarkings(input);

    expect(fromIndex['2026-12-03']).toMatchObject({marked: true, selected: true});
    expect(fromBuilder['2026-12-03']).toMatchObject({marked: true, selected: true});
  });

  it('serves a cross-month interval to every month read through the same index copy', () => {
    const index = new MarkingIndex();
    const markedDates = {
      '2026-11-30': {marked: true, shift: 'leave'},
      '2026-12-01': {marked: true, shift: 'leave'},
      '2026-12-02': {marked: true, shift: 'leave'}
    };

    const built = index.getMarkings('2026-12-03', markedDates);
    const novemberMarkings = index.getMarkingsForMonth(new XDate('2026-11-01'), built);
    const decemberMarkings = index.getMarkingsForMonth(new XDate('2026-12-01'), built);

    expect(novemberMarkings).toBe(built);
    expect(decemberMarkings).toBe(built);
    expect(novemberMarkings['2026-11-30']).toMatchObject({shift: 'leave'});
    expect(decemberMarkings['2026-12-01']).toMatchObject({shift: 'leave'});
    expect(decemberMarkings['2026-12-02']).toMatchObject({shift: 'leave'});
  });
});
