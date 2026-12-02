import {RefObject, useCallback, useEffect, useRef, useState} from 'react';

import inRange from 'lodash/inRange';
import times from 'lodash/times';
import debounce from 'lodash/debounce';

import constants from '../commons/constants';
import {generateDay} from '../dateutils';

export const PAGES_COUNT = 100;
export const NEAR_EDGE_THRESHOLD = 10;
export const INITIAL_PAGE = Math.floor(PAGES_COUNT / 2);

interface UseTimelinePagesProps {
  date: string;
  listRef: RefObject<any>;
  numberOfDays: number;
  shouldFixRTL: boolean;
}

const UseTimelinePages = ({date, listRef, numberOfDays, shouldFixRTL}: UseTimelinePagesProps) => {
  const dateRef = useRef(date);
  const numberOfDaysRef = useRef(numberOfDays);
  const resetGenerationRef = useRef(0);

  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const buildPages = useCallback((centerDate: string, span: number) => {
    return times(PAGES_COUNT, index => {
      return generateDay(centerDate, span * (index - Math.floor(PAGES_COUNT / 2)));
    });
  }, []);

  const pagesRef = useRef(buildPages(date, numberOfDays));

  const [pages, setPages] = useState<string[]>(pagesRef.current);
  const shouldResetPages = useRef(false);

  useEffect(() => {
    numberOfDaysRef.current = numberOfDays;
    resetGenerationRef.current++;
    const updatedDays = buildPages(dateRef.current, numberOfDays);
    pagesRef.current = updatedDays;
    setPages(updatedDays);
  }, [numberOfDays, buildPages]);

  const isOutOfRange = useCallback((index: number) => {
    return !inRange(index, 0, PAGES_COUNT);
  }, []);

  const isNearEdges = useCallback(index => {
    return !inRange(index, NEAR_EDGE_THRESHOLD, PAGES_COUNT - NEAR_EDGE_THRESHOLD);
  }, []);

  const isOnEdgePages = useCallback(index => {
    return !inRange(index, 1, PAGES_COUNT - 1);
  }, []);

  const scrollToPage = useCallback(
    (pageIndex: number) => {
      listRef.current?.scrollToOffset(
        shouldFixRTL ? (PAGES_COUNT - 1 - pageIndex) * constants.screenWidth : pageIndex * constants.screenWidth,
        0,
        false
      );
    },
    [listRef, shouldFixRTL]
  );

  const rebuildPages = (centerDate: string, generation: number) => {
    if (generation !== resetGenerationRef.current) {
      return;
    }

    pagesRef.current = buildPages(centerDate, numberOfDaysRef.current);
    setPages(pagesRef.current);

    setTimeout(() => {
      scrollToPage(INITIAL_PAGE);
      shouldResetPages.current = false;
    }, 0);
  };

  const rebuildPagesRef = useRef(rebuildPages);
  rebuildPagesRef.current = rebuildPages;

  const rebuildPagesDebounce = useRef(
    debounce((centerDate: string, generation: number) => rebuildPagesRef.current(centerDate, generation), 500, {
      leading: false,
      trailing: true
    })
  );

  useEffect(() => () => rebuildPagesDebounce.current.cancel(), []);

  const resetPages = useCallback(
    (centerDate: string) => {
      rebuildPagesDebounce.current.cancel();
      dateRef.current = centerDate;
      rebuildPages(centerDate, resetGenerationRef.current);
    },
    [buildPages, scrollToPage]
  );

  const resetPagesDebounce = useCallback((centerDate: string) => {
    dateRef.current = centerDate;
    const generation = ++resetGenerationRef.current;
    rebuildPagesDebounce.current(centerDate, generation);
  }, []);

  const cancelPendingReset = useCallback(() => {
    rebuildPagesDebounce.current.cancel();
  }, []);

  return {
    resetPages,
    resetPagesDebounce,
    cancelPendingReset,
    scrollToPage,
    scrollToPageDebounce: useCallback(debounce(scrollToPage, 250, {leading: false, trailing: true}), []),
    pagesRef,
    pages,
    shouldResetPages,
    isOutOfRange,
    isNearEdges,
    isOnEdgePages
  };
};

export default UseTimelinePages;
