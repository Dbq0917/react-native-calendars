import React from 'react';
import {render, waitFor} from '@testing-library/react-native';
import XDate from 'xdate';

import ReservationList from '../reservation-list';
import {attachRowKeys, getRowKey} from '../reservation-list/utils';

const createReservation = (day, name, height = 50) => ({name, height, day});

const createItems = (reservationsByDay) => {
  return Object.keys(reservationsByDay).reduce((items, day) => {
    items[day] = reservationsByDay[day].map((name) => createReservation(day, name));
    return items;
  }, {});
};

const layoutEvent = (height) => ({nativeEvent: {layout: {height}}});

describe('ReservationList', () => {
  describe('Layout', () => {
    it('should ignore late layout callbacks from a previous data version', async () => {
      const items = createItems({
        '2022-09-01': ['First'],
        '2022-09-02': ['Second']
      });
      const tree = render(
        <ReservationList
          items={items}
          selectedDay={new XDate('2022-09-01')}
          topDay={new XDate('2022-09-01')}
        />
      );
      const list = tree.UNSAFE_getByType(ReservationList).instance;
      const firstRow = list.state.reservations[0];
      const previousVersion = list.layoutVersion;

      list.onRowLayoutChange(firstRow.key, previousVersion, layoutEvent(80));
      expect(list.heights[firstRow.key]).toBe(80);

      const nextItems = createItems({
        '2022-09-01': ['First', 'Inserted'],
        '2022-09-02': ['Second']
      });
      tree.rerender(
        <ReservationList
          items={nextItems}
          selectedDay={new XDate('2022-09-01')}
          topDay={new XDate('2022-09-01')}
        />
      );

      expect(list.layoutVersion).not.toBe(previousVersion);
      list.onRowLayoutChange(firstRow.key, previousVersion, layoutEvent(999));
      expect(list.heights[firstRow.key]).toBe(80);
    });

    it('should calculate the day offset from keyed row heights after rows are prepended', async () => {
      const items = createItems({
        '2022-09-01': ['First', 'Second'],
        '2022-09-02': ['Third']
      });
      const topDay = new XDate('2022-09-01');
      const scrollToOffset = jest.fn();
      const tree = render(
        <ReservationList
          items={items}
          selectedDay={new XDate('2022-09-01')}
          topDay={topDay}
        />
      );
      const list = tree.UNSAFE_getByType(ReservationList).instance;
      list.list.current.scrollToOffset = scrollToOffset;

      const rows = list.state.reservations;
      rows.forEach((row) => {
        list.onRowLayoutChange(row.key, list.layoutVersion, layoutEvent(100));
      });
      list.onRowLayoutChange(getRowKey(new XDate('2022-09-01'), createReservation('2022-09-01', 'Inserted one')),
        list.layoutVersion,
        layoutEvent(40));
      list.onRowLayoutChange(getRowKey(new XDate('2022-09-01'), createReservation('2022-09-01', 'Inserted two')),
        list.layoutVersion,
        layoutEvent(50));

      const nextItems = createItems({
        '2022-09-01': ['Inserted one', 'Inserted two', 'First'],
        '2022-09-02': ['Third']
      });
      tree.rerender(
        <ReservationList
          items={nextItems}
          selectedDay={new XDate('2022-09-02')}
          topDay={topDay}
        />
      );

      await waitFor(() => {
        expect(scrollToOffset).toHaveBeenCalledWith({offset: 190, animated: true});
      });
    });

    it('should backfill missing row dates with the first row date when building keys', () => {
      const rows = [
        {date: new XDate('2022-09-01'), reservation: createReservation('2022-09-01', 'First')},
        {reservation: createReservation('2022-09-01', 'Second')}
      ];
      const keyedRows = attachRowKeys(rows);

      expect(keyedRows[0].key).toBe('2022-09-01First');
      expect(keyedRows[1].key).toBe('2022-09-01Second');
    });
  });
});
