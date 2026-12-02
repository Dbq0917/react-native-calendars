import {act, renderHook} from '@testing-library/react-native';

import useTimelinePages, {INITIAL_PAGE, PAGES_COUNT} from '../useTimelinePages';
import {generateDay} from '../../dateutils';

const DATE = '2022-09-09';

const renderPagesHook = (initialProps = {}) => {
  const listRef = {current: {scrollToOffset: jest.fn()}};
  const props = {
    date: DATE,
    listRef,
    numberOfDays: 1,
    shouldFixRTL: false,
    ...initialProps
  };

  return renderHook(currentProps => useTimelinePages(currentProps), {initialProps: props});
};

describe('useTimelinePages', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('pagination window', () => {
    it('should rebuild pages with the new span after switching numberOfDays', () => {
      const {result, rerender} = renderPagesHook();

      expect(result.current.pages).toHaveLength(PAGES_COUNT);
      expect(result.current.pages[INITIAL_PAGE]).toBe(DATE);
      expect(result.current.pages[INITIAL_PAGE + 1]).toBe(generateDay(DATE, 1));

      act(() => {
        rerender({date: DATE, listRef: {current: {scrollToOffset: jest.fn()}}, numberOfDays: 7, shouldFixRTL: false});
      });

      expect(result.current.pages[INITIAL_PAGE]).toBe(DATE);
      expect(result.current.pages[INITIAL_PAGE + 1]).toBe(generateDay(DATE, 7));
      expect(result.current.pages[INITIAL_PAGE - 1]).toBe(generateDay(DATE, -7));
    });

    it('should keep using the current span when the debounced reset fires', () => {
      const {result, rerender} = renderPagesHook();

      act(() => {
        rerender({date: DATE, listRef: {current: {scrollToOffset: jest.fn()}}, numberOfDays: 7, shouldFixRTL: false});
      });

      const targetDate = generateDay(DATE, 700);
      act(() => {
        result.current.resetPagesDebounce(targetDate);
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(result.current.pagesRef.current[INITIAL_PAGE]).toBe(targetDate);
      expect(result.current.pagesRef.current[INITIAL_PAGE + 1]).toBe(generateDay(targetDate, 7));
      expect(result.current.pagesRef.current[INITIAL_PAGE - 1]).toBe(generateDay(targetDate, -7));
    });

    it('should drop a debounced reset that became stale after an immediate reset', () => {
      const {result} = renderPagesHook();
      const staleDate = generateDay(DATE, 700);
      const freshDate = generateDay(DATE, -30);

      act(() => {
        result.current.resetPagesDebounce(staleDate);
      });
      act(() => {
        result.current.resetPages(freshDate);
      });

      expect(result.current.pagesRef.current[INITIAL_PAGE]).toBe(freshDate);

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(result.current.pagesRef.current[INITIAL_PAGE]).toBe(freshDate);
      expect(result.current.pagesRef.current).not.toContain(staleDate);
    });

    it('should expose the current window through pagesRef after a reset', () => {
      const {result} = renderPagesHook();
      const targetDate = generateDay(DATE, 30);

      act(() => {
        result.current.resetPages(targetDate);
      });

      expect(result.current.pagesRef.current).toBe(result.current.pages);
      expect(result.current.pagesRef.current[INITIAL_PAGE]).toBe(targetDate);
    });
  });
});
