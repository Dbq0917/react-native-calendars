import React from 'react';
import {render} from '@testing-library/react-native';

import Agenda from '../index';
import CalendarList from '../../calendar-list';
import {markingIndex} from '../../utils/markingIndex';

describe('Agenda markingIndex integration', () => {
  beforeEach(() => {
    markingIndex.clear();
  });

  const renderAgenda = (markedDates, selected = '2026-12-03') =>
    render(
      <Agenda
        testID="agenda"
        selected={selected}
        markedDates={markedDates}
        loadItemsForMonth={jest.fn()}
      />
    );

  const getCalendarListMarkings = tree => tree.UNSAFE_getByType(CalendarList).props.markedDates;

  it('updates the calendar markings after mutating the same markedDates object in place', () => {
    const dateString = '2026-12-03';
    const markedDates = {
      [dateString]: {marked: true, shift: 'day'}
    };

    const tree = renderAgenda(markedDates);

    expect(getCalendarListMarkings(tree)[dateString]).toMatchObject({shift: 'day', selected: true});

    markedDates[dateString].shift = 'night';
    tree.rerender(
      <Agenda
        testID="agenda"
        selected={dateString}
        markedDates={markedDates}
        loadItemsForMonth={jest.fn()}
      />
    );

    const updatedMarkings = getCalendarListMarkings(tree);
    expect(updatedMarkings[dateString]).toMatchObject({shift: 'night', selected: true});
  });

  it('keeps passing the same cached markings object to CalendarList across repeated renders', () => {
    const dateString = '2026-12-03';
    const markedDates = {
      [dateString]: {marked: true}
    };

    const tree = renderAgenda(markedDates);
    const firstMarkings = getCalendarListMarkings(tree);

    tree.rerender(
      <Agenda
        testID="agenda"
        selected={dateString}
        markedDates={markedDates}
        loadItemsForMonth={jest.fn()}
      />
    );

    expect(getCalendarListMarkings(tree)).toBe(firstMarkings);
  });
});
