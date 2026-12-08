import XDate from 'xdate';

import {isGTE, isToday} from '../../dateutils';
import {parseDate} from '../../interface';
import {getMoment} from '../../momentResolver';
import {getDefaultLocale} from '../../services';
import {todayString} from '../commons';

/**
 * Precomputed, read-only view over the agenda sections.
 * Built once per `sections` array so that scroll landings and list layout
 * are O(1)/O(sections) lookups instead of re-parsing every section on each tap.
 * Instances are component-local: two lists rendering the same day under
 * different date string formats never share parsed results.
 */
export interface SectionsIndex {
  /** sections flattened into a single list of title/item entries */
  data: any[];
  /** section title -> index of its title entry in `data` (first occurrence wins) */
  dataIndexByTitle: Map<string, number>;
  /** parseDate(section.title) per section, in the original sections order */
  parsedTitles: (XDate | undefined)[];
  /** index of each section's title entry in `data`, in the original sections order */
  sectionDataIndices: number[];
}

export function buildSectionsIndex(sections: readonly any[]): SectionsIndex {
  const data: any[] = [];
  const dataIndexByTitle = new Map<string, number>();
  const parsedTitles: (XDate | undefined)[] = [];
  const sectionDataIndices: number[] = [];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const title = section?.title;
    sectionDataIndices.push(data.length);
    parsedTitles.push(parseDate(title));
    if (!dataIndexByTitle.has(title)) {
      dataIndexByTitle.set(title, data.length);
    }
    data.push({title, isTitle: true});
    const items = section?.data;
    if (items) {
      for (let j = 0; j < items.length; j++) {
        data.push(items[j]);
      }
    }
  }

  return {data, dataIndexByTitle, parsedTitles, sectionDataIndices};
}

/** Exact title match, mirroring the previous linear scan: first occurrence wins */
export function findSectionDataIndex(index: SectionsIndex, date: string): number | undefined {
  return index.dataIndexByTitle.get(date);
}

/**
 * First section (in the original sections order) whose date is GTE the requested one.
 * Sections are intentionally NOT sorted here: duplicates and unsorted input must
 * land exactly where the previous linear scan landed.
 */
export function findNextSectionDataIndex(index: SectionsIndex, date: string): number | undefined {
  const cur = new XDate(date);
  const {parsedTitles, sectionDataIndices} = index;
  for (let i = 0; i < parsedTitles.length; i++) {
    // parsedTitles entries may be undefined for unparseable titles; isGTE guards falsy inputs
    if (isGTE(parsedTitles[i] as XDate, cur)) {
      return sectionDataIndices[i];
    }
  }
  return undefined;
}

export interface SectionTitleFormatOptions {
  dayFormatter?: (title: string) => string;
  dayFormat?: string;
  useMoment?: boolean;
  markToday?: boolean;
}

/**
 * Formats a section title. The `cache` (keyed by the raw title string) stores only
 * the date-formatting part; the "today" prefix is resolved live on every call so it
 * correctly appears/disappears when the day rolls over at midnight.
 */
export function formatSectionTitle(
  title: string,
  options: SectionTitleFormatOptions,
  cache?: Map<string, string>
): string | undefined {
  if (!title) {
    return;
  }
  const {dayFormatter, dayFormat, useMoment, markToday = true} = options;

  const formatTitle = (): string => {
    if (dayFormatter) {
      return dayFormatter(title);
    }
    if (dayFormat) {
      if (useMoment) {
        const moment = getMoment();
        return moment(title).format(dayFormat);
      }
      return new XDate(title).toString(dayFormat);
    }
    return title;
  };

  let sectionTitle = cache?.get(title);
  if (sectionTitle === undefined) {
    sectionTitle = formatTitle();
    cache?.set(title, sectionTitle);
  }

  if (markToday) {
    const string = getDefaultLocale().today || todayString;
    sectionTitle = isToday(title) ? `${string}, ${sectionTitle}` : sectionTitle;
  }

  return sectionTitle;
}
