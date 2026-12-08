import XDate from 'xdate';

import {isGTE} from '../../dateutils';
import {parseDate} from '../../interface';
import {getDefaultLocale} from '../../services';
import {todayString} from '../commons';
import {buildSectionsIndex, findSectionDataIndex, findNextSectionDataIndex, formatSectionTitle} from './sectionsIndex';

const {advanceTo, clear} = require('jest-date-mock');

// The pre-optimization implementations, kept here verbatim to assert
// that the precomputed index lands bit-for-bit where the linear scans did
function legacyFlatten(sections: any[]) {
  return sections.reduce((acc: any, cur: any) => {
    return [...acc, {title: cur.title, isTitle: true}, ...cur.data];
  }, []);
}

function legacyGetSectionIndex(sections: any[], date: string) {
  let dataIndex = 0;
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].title === date) {
      return dataIndex;
    }
    dataIndex += sections[i].data.length + 1;
  }
  return undefined;
}

function legacyGetNextSectionIndex(sections: any[], date: string) {
  const cur = new XDate(date);
  let dataIndex = 0;
  for (let i = 0; i < sections.length; i++) {
    const titleDate = parseDate(sections[i].title);
    if (isGTE(titleDate, cur)) {
      return dataIndex;
    }
    dataIndex += sections[i].data.length + 1;
  }
  return undefined;
}

// deterministic PRNG so the fuzz test is reproducible
function lcg(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const DATE_POOL = [
  '2026-01-05',
  '2026-1-5',
  '2026/01/05', // same day, different writings
  '2026-01-20',
  '2026-02-01',
  '2026-02-14',
  '2026-03-10',
  '2026-06-30',
  '2026-12-31',
  '2025-12-31',
  '2027-01-01'
];

function randomSections(rand: () => number) {
  const count = Math.floor(rand() * 12);
  const sections: any[] = [];
  for (let i = 0; i < count; i++) {
    const title = DATE_POOL[Math.floor(rand() * DATE_POOL.length)];
    const items: any[] = [];
    const itemCount = Math.floor(rand() * 4);
    for (let j = 0; j < itemCount; j++) {
      items.push({id: `item-${i}-${j}`});
    }
    sections.push({title, data: items});
  }
  return sections;
}

describe('sectionsIndex', () => {
  describe('buildSectionsIndex', () => {
    it('flattens sections exactly like the legacy reduce', () => {
      const rand = lcg(42);
      for (let round = 0; round < 50; round++) {
        const sections = randomSections(rand);
        expect(buildSectionsIndex(sections).data).toEqual(legacyFlatten(sections));
      }
    });

    it('handles a full year of sections with thousands of items', () => {
      const sections: any[] = [];
      for (let day = 0; day < 365; day++) {
        const date = new XDate(2026, 0, 1).addDays(day);
        const data: any[] = [];
        for (let j = 0; j < 4; j++) {
          data.push({id: `${day}-${j}`});
        }
        sections.push({title: date.toString('yyyy-MM-dd'), data});
      }
      const index = buildSectionsIndex(sections);
      expect(index.data.length).toBe(365 * 5);
      expect(index.sectionDataIndices[364]).toBe(364 * 5);
    });
  });

  describe('findSectionDataIndex', () => {
    it('returns the first occurrence when a title appears twice', () => {
      const sections = [
        {title: '2026-01-05', data: [{id: 'a'}]},
        {title: '2026-01-05', data: [{id: 'b'}, {id: 'c'}]}
      ];
      const index = buildSectionsIndex(sections);
      expect(findSectionDataIndex(index, '2026-01-05')).toBe(0);
    });

    it('does not match a different writing of the same day', () => {
      const sections = [{title: '2026-01-05', data: [{id: 'a'}]}];
      const index = buildSectionsIndex(sections);
      expect(findSectionDataIndex(index, '2026-1-5')).toBeUndefined();
      expect(findSectionDataIndex(index, '2026/01/05')).toBeUndefined();
    });
  });

  describe('findNextSectionDataIndex', () => {
    it('scans in sections order instead of sorting unsorted dates', () => {
      const sections = [
        {title: '2026-03-10', data: [{id: 'a'}]},
        {title: '2026-01-05', data: [{id: 'b'}]},
        {title: '2026-02-01', data: [{id: 'c'}]}
      ];
      const index = buildSectionsIndex(sections);
      // a sorted implementation would land on '2026-02-01' (index 4);
      // the legacy scan returns the first GTE section in array order
      expect(findNextSectionDataIndex(index, '2026-01-20')).toBe(0);
    });

    it('returns the first duplicate section', () => {
      const sections = [
        {title: '2026-01-05', data: [{id: 'a'}]},
        {title: '2026-01-05', data: [{id: 'b'}, {id: 'c'}]}
      ];
      const index = buildSectionsIndex(sections);
      expect(findNextSectionDataIndex(index, '2026-01-01')).toBe(0);
      expect(findNextSectionDataIndex(index, '2026-01-05')).toBe(0);
    });

    it('returns undefined when every section is before the requested date', () => {
      const sections = [{title: '2026-01-05', data: [{id: 'a'}]}];
      const index = buildSectionsIndex(sections);
      expect(findNextSectionDataIndex(index, '2026-01-06')).toBeUndefined();
    });
  });

  describe('parity with the legacy linear scans', () => {
    it('lands bit-for-bit identically for exact and next-event lookups', () => {
      const rand = lcg(20261209);
      for (let round = 0; round < 200; round++) {
        const sections = randomSections(rand);
        const index = buildSectionsIndex(sections);
        const requests = [...DATE_POOL, ...sections.map(s => s.title), 'not-a-date', ''];
        for (const request of requests) {
          expect(findSectionDataIndex(index, request)).toBe(legacyGetSectionIndex(sections, request));
          expect(findNextSectionDataIndex(index, request)).toBe(legacyGetNextSectionIndex(sections, request));
        }
      }
    });
  });

  describe('formatSectionTitle', () => {
    afterEach(() => {
      clear();
    });

    it('returns undefined for an empty title', () => {
      expect(formatSectionTitle('', {})).toBeUndefined();
    });

    it('caches the formatted part per raw title string', () => {
      const dayFormatter = jest.fn().mockReturnValue('formatted');
      const cache = new Map<string, string>();
      formatSectionTitle('2026-01-05', {dayFormatter, markToday: false}, cache);
      formatSectionTitle('2026-01-05', {dayFormatter, markToday: false}, cache);
      expect(dayFormatter).toHaveBeenCalledTimes(1);
      expect(formatSectionTitle('2026-01-06', {dayFormatter, markToday: false}, cache)).toBe('formatted');
      expect(dayFormatter).toHaveBeenCalledTimes(2);
    });

    it('drops the "today" prefix after midnight even with a warm cache', () => {
      const todayPrefix = getDefaultLocale().today || todayString;
      const cache = new Map<string, string>();
      const title = '2026-01-05';
      const formatted = new XDate(title).toString('dddd, MMM d');

      advanceTo(new Date(2026, 0, 5, 10, 0, 0));
      expect(formatSectionTitle(title, {dayFormat: 'dddd, MMM d'}, cache)).toBe(`${todayPrefix}, ${formatted}`);

      advanceTo(new Date(2026, 0, 6, 0, 30, 0));
      expect(formatSectionTitle(title, {dayFormat: 'dddd, MMM d'}, cache)).toBe(formatted);
    });

    it('does not add the prefix for other days', () => {
      advanceTo(new Date(2026, 0, 5, 10, 0, 0));
      const title = '2026-01-06';
      expect(formatSectionTitle(title, {dayFormat: 'dddd, MMM d'})).toBe(new XDate(title).toString('dddd, MMM d'));
    });
  });
});
