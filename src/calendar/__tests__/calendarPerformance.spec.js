import React from 'react';
import {render, fireEvent} from '@testing-library/react-native';
import {Text} from 'react-native';
import {advanceTo, clear} from 'jest-date-mock';
import XDate from 'xdate';

import Calendar from '..';
import {extractStyles} from '../../testUtils';
import {LruCache} from '../../utils/lruCache';
import {getState, clearDayStateCache, getDayStateCacheSize} from '../../day-state-manager';
import {getMonthGridDates, clearMonthGridCache, getMonthGridCacheSize} from '../dayGrid';

const TEST_ID = 'calendar-perf';
const APRIL = '2020-04-01';

function flattenStyle(style) {
  if (Array.isArray(style)) {
    return style.flat(Infinity).filter(Boolean);
  }
  return style ? [style] : [];
}

function findViewsWithBackgroundColor(instance, color, found = []) {
  for (const child of instance.children ?? []) {
    if (typeof child === 'string') {
      continue;
    }
    const styles = flattenStyle(child.props?.style);
    if (styles.some(styleItem => styleItem && styleItem.backgroundColor === color)) {
      found.push(child);
    }
    findViewsWithBackgroundColor(child, color, found);
  }
  return found;
}

describe('Calendar paging performance safeguards', () => {
  beforeEach(() => {
    clearDayStateCache();
    clearMonthGridCache();
  });

  afterEach(() => {
    clear();
    jest.restoreAllMocks();
  });

  describe('bounded process caches', () => {
    it('LRU evicts oldest entries and keeps undefined results', () => {
      const cache = new LruCache(3);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      expect(cache.get('a')).toBe(1);

      cache.set('d', 4);
      expect(cache.has('b')).toBe(false);
      expect(cache.has('a')).toBe(true);
      expect(cache.has('d')).toBe(true);

      cache.set('e', undefined);
      expect(cache.has('e')).toBe(true);
      expect(cache.get('e')).toBeUndefined();
    });

    it('keeps cache residency bounded after walking many years of months', () => {
      let month = new XDate('2000-01-01');
      for (let i = 0; i < 400; i++) {
        const days = getMonthGridDates(month, 0, false);
        for (const dateString of days) {
          getState(new XDate(dateString), month, {}, true);
        }
        month = month.clone().addMonths(1, true);
      }

      expect(getMonthGridCacheSize()).toBeLessThanOrEqual(256);
      expect(getDayStateCacheSize()).toBeLessThanOrEqual(2048);
    });
  });

  describe('day state cache correctness', () => {
    it('computes selected/today/disabled states and recomputes after midnight', () => {
      advanceTo(new Date('2020-04-01T12:00:00Z'));
      const april = new XDate(APRIL);

      expect(getState(new XDate('2020-04-01'), april, {}, true)).toBe('today');
      expect(getState(new XDate('2020-04-10'), april, {context: {selectedDate: '2020-04-10'}}, false)).toBe('selected');
      expect(getState(new XDate('2020-03-31'), april, {}, false)).toBe('disabled');
      expect(getState(new XDate('2020-04-10'), april, {minDate: '2020-04-15'}, false)).toBe('disabled');

      advanceTo(new Date('2020-04-02T12:00:00Z'));
      expect(getState(new XDate('2020-04-01'), april, {}, true)).toBeUndefined();
      expect(getState(new XDate('2020-04-02'), april, {}, true)).toBe('today');
    });
  });

  describe('fresh callback and reactive updates', () => {
    it('press always invokes the latest onDayPress passed to Calendar', () => {
      const firstPress = jest.fn();
      const secondPress = jest.fn();
      const {getByTestId, rerender} = render(<Calendar testID={TEST_ID} initialDate={APRIL} onDayPress={firstPress}/>);

      fireEvent.press(getByTestId(`${TEST_ID}.day_2020-04-09`));
      expect(firstPress).toHaveBeenCalledTimes(1);
      expect(firstPress).toHaveBeenLastCalledWith(expect.objectContaining({dateString: '2020-04-09'}));

      rerender(<Calendar testID={TEST_ID} initialDate={APRIL} onDayPress={secondPress}/>);
      fireEvent.press(getByTestId(`${TEST_ID}.day_2020-04-09`));
      expect(secondPress).toHaveBeenCalledTimes(1);
      expect(secondPress).toHaveBeenLastCalledWith(expect.objectContaining({dateString: '2020-04-09'}));
      expect(firstPress).toHaveBeenCalledTimes(1);
    });

    it('updates container and day text styles immediately when theme changes', () => {
      const {getByTestId, rerender} = render(
        <Calendar
          testID={TEST_ID}
          initialDate={APRIL}
          theme={{calendarBackground: '#FFFFFF', dayTextColor: '#111111'}}
        />
      );

      expect(extractStyles(getByTestId(TEST_ID))).toEqual(expect.objectContaining({backgroundColor: '#FFFFFF'}));
      expect(extractStyles(getByTestId(`${TEST_ID}.day_2020-04-09.text`))).toEqual(
        expect.objectContaining({color: '#111111'})
      );

      rerender(
        <Calendar
          testID={TEST_ID}
          initialDate={APRIL}
          theme={{calendarBackground: '#000000', dayTextColor: '#EEEEEE'}}
        />
      );

      expect(extractStyles(getByTestId(TEST_ID))).toEqual(expect.objectContaining({backgroundColor: '#000000'}));
      expect(extractStyles(getByTestId(`${TEST_ID}.day_2020-04-09.text`))).toEqual(
        expect.objectContaining({color: '#EEEEEE'})
      );
    });

    it('removes marker visuals when markedDates goes from present to absent', () => {
      const markedDate = '2020-04-10';
      const dotColor = '#ff0000';
      const {getByTestId, rerender} = render(
        <Calendar testID={TEST_ID} initialDate={APRIL} markedDates={{[markedDate]: {marked: true, dotColor}}}/>
      );

      const dayNode = getByTestId(`${TEST_ID}.day_${markedDate}`);
      expect(findViewsWithBackgroundColor(dayNode, dotColor).length).toBeGreaterThan(0);

      rerender(<Calendar testID={TEST_ID} initialDate={APRIL} markedDates={{}}/>);
      const updatedDayNode = getByTestId(`${TEST_ID}.day_${markedDate}`);
      expect(findViewsWithBackgroundColor(updatedDayNode, dotColor)).toHaveLength(0);
    });

    it('reflects the new today after crossing midnight and keeps accessibility labels', () => {
      advanceTo(new Date('2020-04-01T12:00:00Z'));
      const {getByTestId, rerender} = render(<Calendar testID={TEST_ID} initialDate={APRIL}/>);

      expect(getByTestId(`${TEST_ID}.day_2020-04-01`).props.accessibilityLabel.trim()).toBe(
        'today Wednesday 1 April 2020'
      );

      advanceTo(new Date('2020-04-02T12:00:00Z'));
      rerender(<Calendar testID={TEST_ID} initialDate={APRIL}/>);

      expect(getByTestId(`${TEST_ID}.day_2020-04-02`).props.accessibilityLabel.trim()).toBe(
        'today Thursday 2 April 2020'
      );
      expect(getByTestId(`${TEST_ID}.day_2020-04-01`).props.accessibilityLabel.trim()).toBe('Wednesday 1 April 2020');
      expect(getByTestId(`${TEST_ID}.day_2020-04-10`).props.accessibilityLabel.trim()).toBe('Friday 10 April 2020');
    });

    it('keeps custom day components and their press wiring', () => {
      const onDayPress = jest.fn();
      const CustomDay = jest.fn(props => (
        <Text testID={props.testID} onPress={() => props.onPress?.(props.date)}>
          {`custom-${props.children}`}
        </Text>
      ));
      const {getByTestId} = render(
        <Calendar testID={TEST_ID} initialDate={APRIL} dayComponent={CustomDay} onDayPress={onDayPress}/>
      );

      const customCell = getByTestId(`${TEST_ID}.day_2020-04-09`);
      expect(customCell.props.children).toBe('custom-9');
      fireEvent.press(customCell);
      expect(onDayPress).toHaveBeenCalledTimes(1);
      expect(onDayPress).toHaveBeenLastCalledWith(expect.objectContaining({dateString: '2020-04-09'}));
    });
  });
});
