import type XDate from 'xdate';

import {toMarkingFormat} from '../../interface';
import type {AgendaEntry, DayAgenda} from '../../types';

export interface ReservationRow extends DayAgenda {
  key: string;
}

export function getRowKey(date: XDate | undefined, reservation?: AgendaEntry): string {
  return `${date ? toMarkingFormat(date) : 'unknown'}${reservation?.name ?? ''}`;
}

function getOwnDay(row?: DayAgenda): XDate | undefined {
  return row?.day ?? row?.date;
}

export function getRowDay(reservations: DayAgenda[], index: number): XDate | undefined {
  const ownDay = getOwnDay(reservations[index]);
  if (ownDay) {
    return ownDay;
  }

  for (let i = index - 1; i >= 0; i--) {
    const previousDay = getOwnDay(reservations[i]);
    if (previousDay) {
      return previousDay;
    }
  }

  for (let i = index + 1; i < reservations.length; i++) {
    const nextDay = getOwnDay(reservations[i]);
    if (nextDay) {
      return nextDay;
    }
  }
}

export function attachRowKeys(reservations: DayAgenda[]): ReservationRow[] {
  const firstKnownDay = reservations.reduce<XDate | undefined>((result, row) => {
    return result ?? getOwnDay(row);
  }, undefined);
  let currentDay = firstKnownDay;

  return reservations.map((row) => {
    const ownDay = getOwnDay(row);
    if (ownDay) {
      currentDay = ownDay;
    }

    const day = ownDay ?? currentDay ?? firstKnownDay;

    return {
      ...row,
      ...(day ? {day} : {}),
      key: getRowKey(day, row.reservation)
    };
  });
}

export function findFirstRowIndexForDay(reservations: ReservationRow[], day?: XDate): number {
  if (!day) {
    return -1;
  }

  const dayString = toMarkingFormat(day);
  return reservations.findIndex((row) => row.day ? toMarkingFormat(row.day) >= dayString : false);
}

export function findRowIndexByKey(reservations: ReservationRow[], key?: string): number {
  if (!key) {
    return -1;
  }
  return reservations.findIndex((row) => row.key === key);
}
