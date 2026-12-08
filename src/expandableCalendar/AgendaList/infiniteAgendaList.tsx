import PropTypes from 'prop-types';

import isUndefined from 'lodash/isUndefined';
import debounce from 'lodash/debounce';
import InfiniteList from '../../infinite-list';

import React, {useCallback, useContext, useEffect, useMemo, useRef} from 'react';
import {
  DefaultSectionT,
  SectionListData
} from 'react-native';

import {useDidUpdate} from '../../hooks';
import {UpdateSources} from '../commons';
import styleConstructor from '../style';
import Context from '../Context';
import constants from '../../commons/constants';
import {LayoutProvider} from 'recyclerlistview/dist/reactnative/core/dependencies/LayoutProvider';
import {AgendaSectionHeader, AgendaListProps} from './commons';
import {buildSectionsIndex, findNextSectionDataIndex, findSectionDataIndex, formatSectionTitle} from './sectionsIndex';

/**
 * @description: AgendaList component that use InfiniteList to improve performance
 * @note: Should be wrapped with 'CalendarProvider'
 * @extends: InfiniteList
 * @example: https://github.com/wix/react-native-calendars/blob/master/example/src/screens/expandableCalendar.js
 */
const InfiniteAgendaList = ({
  theme,
  sections,
  scrollToNextEvent,
  avoidDateUpdates,
  onScroll,
  renderSectionHeader,
  sectionStyle,
  dayFormatter,
  dayFormat = 'dddd, MMM d',
  useMoment,
  markToday = true,
  infiniteListProps,
  renderItem,
  onEndReached,
  onEndReachedThreshold,
  ...others
}: Omit<AgendaListProps, 'viewOffset'>) => {
  const {date, updateSource, setDate} = useContext(Context);

  const style = useRef(styleConstructor(theme));
  const list = useRef<any>();
  const _topSection = useRef(sections[0]?.title);
  const didScroll = useRef(false);
  const sectionScroll = useRef(false);
  const dataRef = useRef<any[]>([]);

  // Landing points and flattened layout are computed once per sections array,
  // so tapping a day and spreading a whole year of events stay O(1)/O(n)
  const sectionsIndex = useMemo(() => buildSectionsIndex(sections), [sections]);
  const data = sectionsIndex.data;
  dataRef.current = data;

  useEffect(() => {
    if (date !== _topSection.current) {
      setTimeout(() => {
        scrollToSection(date);
      }, 500);
    }
  }, [sections]);

  useDidUpdate(() => {
    // NOTE: on first init data should set first section to the current date!!!
    if (updateSource !== UpdateSources.LIST_DRAG && updateSource !== UpdateSources.CALENDAR_INIT) {
      scrollToSection(date);
    }
  }, [date]);

  // Formatted titles are cached per raw title string; the cache is dropped
  // whenever sections or the formatting props change so new data is re-rendered
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const titleFormatCache = useMemo(() => new Map<string, string>(), [sections, dayFormatter, dayFormat, useMoment]);

  const getSectionTitle = useCallback((title: string) => {
    return formatSectionTitle(title, {dayFormatter, dayFormat, useMoment, markToday}, titleFormatCache);
  }, [dayFormatter, dayFormat, useMoment, markToday, titleFormatCache]);

  const scrollToSection = useCallback(debounce((requestedDate) => {
    const sectionIndex = scrollToNextEvent ?
      findNextSectionDataIndex(sectionsIndex, requestedDate) :
      findSectionDataIndex(sectionsIndex, requestedDate);
    if (isUndefined(sectionIndex)) {
      return;
    }

    if (list?.current && sectionIndex !== undefined) {
      sectionScroll.current = true; // to avoid setDate() in _onVisibleIndicesChanged
      if (requestedDate !== _topSection.current) {
        _topSection.current = sections[findItemTitleIndex(sectionIndex)]?.title;
        list.current?.scrollToIndex(sectionIndex, true);
      }

      setTimeout(() => {
        _onMomentumScrollEnd(); // the RecyclerListView doesn't trigger onMomentumScrollEnd when calling scrollToSection
      }, 500);
    }
  }, 1000, {leading: true, trailing: true}), [sectionsIndex, scrollToNextEvent]);

  const layoutProvider = useMemo(
    () => new LayoutProvider(
      (index) => dataRef.current[index]?.isTitle ? 'title' : dataRef.current[index]?.itemCustomHeightType ?? 'page',
      (type, dim) => {
        dim.width = constants.screenWidth;
        switch (type) {
          case 'title':
            dim.height = infiniteListProps?.titleHeight ?? 60;
            break;
          case 'page':
            dim.height = infiniteListProps?.itemHeight ?? 80;
            break;
          default:
            dim.height = infiniteListProps?.itemHeightByType?.[type] ?? infiniteListProps?.itemHeight ?? 80;
        }
      }
    ),
    []
  );

  const _onScroll = useCallback((rawEvent: any) => {
    if (!didScroll.current) {
      didScroll.current = true;
      scrollToSection.cancel();
    }

    // Convert to a format similar to NativeSyntheticEvent<NativeScrollEvent>
    const event = {
      nativeEvent: {
        contentOffset: rawEvent.nativeEvent.contentOffset,
        layoutMeasurement: rawEvent.nativeEvent.layoutMeasurement,
        contentSize: rawEvent.nativeEvent.contentSize
      }
    };
    onScroll?.(event as any);
  }, [onScroll]);

  const _onVisibleIndicesChanged = useCallback((all: number[]) => {
    if (all && all.length && !sectionScroll.current) {
      const topItemIndex = all[0];
      const topSection = data[findItemTitleIndex(topItemIndex)];
      if (topSection && topSection !== _topSection.current) {
        _topSection.current = topSection.title;
        if (didScroll.current && !avoidDateUpdates) {
          // to avoid setDate() on first load (while setting the initial context.date value)
          setDate?.(topSection.title, UpdateSources.LIST_DRAG);
        }
      }
    }
  }, [avoidDateUpdates, setDate, data]);

  const findItemTitleIndex = useCallback((itemIndex: number) => {
    let titleIndex = itemIndex;
    while (titleIndex > 0 && !data[titleIndex]?.isTitle) {
      titleIndex--;
    }

    return titleIndex;
  }, [data]);

  const _onMomentumScrollEnd = useCallback(() => {
    sectionScroll.current = false;
  }, []);

  const headerTextStyle = useMemo(() => [style.current.sectionText, sectionStyle], [sectionStyle]);

  const _renderSectionHeader = useCallback((info: {section: SectionListData<any, DefaultSectionT>}) => {
    const title = info?.section?.title;

    if (renderSectionHeader) {
      return renderSectionHeader(title);
    }

    const headerTitle = getSectionTitle(title);
    return <AgendaSectionHeader title={headerTitle} style={headerTextStyle}/>;
  }, [headerTextStyle, renderSectionHeader, getSectionTitle]);

  const _renderItem = useCallback((_type: any, item: any) => {
    if (item?.isTitle) {
      return _renderSectionHeader({section: item});
    }

    if (renderItem) {
      return renderItem({item} as any);
    }

    return <></>;
  }, [renderItem]);

  const _onEndReached = useCallback(() => {
    if (onEndReached) {
      onEndReached({distanceFromEnd: 0}); // The RecyclerListView doesn't provide the distanceFromEnd, so we just pass 0
    }
  }, [onEndReached]);

  return (
    <InfiniteList
      ref={list}
      renderItem={_renderItem}
      data={data}
      style={style.current.container}
      layoutProvider={layoutProvider}
      onScroll={_onScroll}
      onVisibleIndicesChanged={_onVisibleIndicesChanged}
      scrollViewProps={{nestedScrollEnabled: true, ...others, onMomentumScrollEnd: _onMomentumScrollEnd}}
      onEndReached={_onEndReached}
      onEndReachedThreshold={onEndReachedThreshold as number | undefined}
      disableScrollOnDataChange
      renderFooter={infiniteListProps?.renderFooter}
    />
  );
};


export default InfiniteAgendaList;

InfiniteAgendaList.displayName = 'InfiniteAgendaList';
InfiniteAgendaList.propTypes = {
  dayFormat: PropTypes.string,
  dayFormatter: PropTypes.func,
  useMoment: PropTypes.bool,
  markToday: PropTypes.bool,
  sectionStyle: PropTypes.oneOfType([PropTypes.object, PropTypes.number, PropTypes.array]),
  avoidDateUpdates: PropTypes.bool
};
