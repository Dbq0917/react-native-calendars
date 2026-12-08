import PropTypes from 'prop-types';
import XDate from 'xdate';
import isEmpty from 'lodash/isEmpty';
import React, {useRef, useState, useEffect, useCallback, useMemo} from 'react';
import {AccessibilityInfo, View, ViewStyle, StyleProp} from 'react-native';
// @ts-expect-error
import GestureRecognizer, {swipeDirections} from 'react-native-swipe-gestures';
import constants from '../commons/constants';
import {isGTE, isLTE, sameMonth} from '../dateutils';
import {xdateToData, parseDate, toMarkingFormat} from '../interface';
import {getState} from '../day-state-manager';
import {extractHeaderProps, extractDayProps} from '../componentUpdater';
import {DateData, Theme, MarkedDates, ContextProp} from '../types';
import {useDidUpdate, useLatestCallback} from '../hooks';
import {getCachedStyle} from '../styleCache';
import {getMonthGridDates} from './dayGrid';
import styleConstructor from './style';
import CalendarHeader, {CalendarHeaderProps} from './header';
import Day, {DayProps} from './day/index';
import BasicDay from './day/basic';

export interface CalendarProps extends CalendarHeaderProps, DayProps {
  /** Specify theme properties to override specific styles for calendar parts */
  theme?: Theme;
  /** Specify style for calendar container element */
  style?: StyleProp<ViewStyle>;
  /** Initially visible month */
  current?: string; // TODO: migrate to 'initialDate'
  /** Initially visible month. If changed will initialize the calendar to this value */
  initialDate?: string;
  /** Minimum date that can be selected, dates before minDate will be grayed out */
  minDate?: string;
  /** Maximum date that can be selected, dates after maxDate will be grayed out */
  maxDate?: string;
  /** Allow selection of dates before minDate or after maxDate */
  allowSelectionOutOfRange?: boolean;
  /** Collection of dates that have to be marked */
  markedDates?: MarkedDates;
  /** Do not show days of other months in month page */
  hideExtraDays?: boolean;
  /** Always show six weeks on each month (only when hideExtraDays = false) */
  showSixWeeks?: boolean;
  /** Handler which gets executed on day press */
  onDayPress?: (date: DateData) => void;
  /** Handler which gets executed on day long press */
  onDayLongPress?: (date: DateData) => void;
  /** Handler which gets executed when month changes in calendar */
  onMonthChange?: (date: DateData) => void;
  /** Handler which gets executed when visible month changes in calendar */
  onVisibleMonthsChange?: (months: DateData[]) => void;
  /** Disables changing month when click on days of other months (when hideExtraDays = false) */
  disableMonthChange?: boolean;
  /** Enable the option to swipe between months */
  enableSwipeMonths?: boolean;
  /** Style passed to the header */
  headerStyle?: StyleProp<ViewStyle>;
  /** Allow rendering a totally custom header */
  customHeader?: any;
  /** Disable days by default */
  disabledByDefault?: boolean;
  /** Disable dates by days of the week (Sunday=0) */
  disabledByWeekDays?: number[];
  /** Test ID */
  testID?: string;
}

/**
 * @description: Calendar component
 * @example: https://github.com/wix/react-native-calendars/blob/master/example/src/screens/calendars.js
 * @gif: https://github.com/wix/react-native-calendars/blob/master/demo/assets/calendar.gif
 */
const Calendar = (props: CalendarProps & ContextProp) => {
  const {
    initialDate,
    current,
    theme,
    markedDates,
    minDate,
    maxDate,
    allowSelectionOutOfRange,
    onDayPress,
    onDayLongPress,
    onMonthChange,
    onVisibleMonthsChange,
    disableMonthChange,
    enableSwipeMonths,
    hideExtraDays,
    firstDay,
    showSixWeeks,
    displayLoadingIndicator,
    customHeader,
    headerStyle,
    accessibilityElementsHidden,
    importantForAccessibility,
    testID,
    style: propsStyle
  } = props;
  const [currentMonth, setCurrentMonth] = useState(current || initialDate ? parseDate(current || initialDate) : new XDate());
  const style = useMemo(() => getCachedStyle(styleConstructor, theme), [theme]);
  const header = useRef();
  const weekNumberMarking = useRef({disabled: true, disableTouchEvent: true});
  const currentMonthRef = useRef(currentMonth);
  currentMonthRef.current = currentMonth;
  const onDayPressRef = useRef(onDayPress);
  onDayPressRef.current = onDayPress;
  const onDayLongPressRef = useRef(onDayLongPress);
  onDayLongPressRef.current = onDayLongPress;
  const interactionConfigRef = useRef({minDate, maxDate, allowSelectionOutOfRange, disableMonthChange});
  interactionConfigRef.current = {minDate, maxDate, allowSelectionOutOfRange, disableMonthChange};

  useEffect(() => {
    if (initialDate) {
      setCurrentMonth(parseDate(initialDate));
    }
  }, [initialDate]);

  useDidUpdate(() => {
    const _currentMonth = currentMonth.clone();
    onMonthChange?.(xdateToData(_currentMonth));
    onVisibleMonthsChange?.([xdateToData(_currentMonth)]);
    AccessibilityInfo.announceForAccessibility(_currentMonth.toString('MMMM yyyy'));
  }, [currentMonth]);

  const updateMonth = useCallback((newMonth: XDate) => {
    if (sameMonth(newMonth, currentMonthRef.current)) {
      return;
    }
    setCurrentMonth(newMonth);
  }, []);

  const addMonth = useCallback((count: number) => {
    const newMonth = currentMonthRef.current.clone().addMonths(count, true);
    updateMonth(newMonth);
  }, [updateMonth]);

  const handleDayInteraction = useCallback((date: DateData, kind: 'press' | 'longPress') => {
    const {minDate: rangeMinDate, maxDate: rangeMaxDate, allowSelectionOutOfRange: allowOutOfRange, disableMonthChange: disableMonthChangeFlag} = interactionConfigRef.current;
    const day = new XDate(date.dateString);

    if (allowOutOfRange || !(rangeMinDate && !isGTE(day, new XDate(rangeMinDate))) && !(rangeMaxDate && !isLTE(day, new XDate(rangeMaxDate)))) {
      if (!disableMonthChangeFlag) {
        updateMonth(day);
      }
      if (kind === 'press') {
        onDayPressRef.current?.(date);
      } else {
        onDayLongPressRef.current?.(date);
      }
    }
  }, [updateMonth]);

  const _onDayPress = useLatestCallback((date?: DateData) => {
    if (date) {
      handleDayInteraction(date, 'press');
    }
  });

  const onLongPressDay = useLatestCallback((date?: DateData) => {
    if (date) {
      handleDayInteraction(date, 'longPress');
    }
  });

  const onSwipeLeft = useCallback(() => {
    // @ts-expect-error
    header.current?.onPressRight();
  }, [header]);

  const onSwipeRight = useCallback(() => {
    // @ts-expect-error
    header.current?.onPressLeft();
  }, [header]);

  const onSwipe = useCallback((gestureName: string) => {
    const {SWIPE_UP, SWIPE_DOWN, SWIPE_LEFT, SWIPE_RIGHT} = swipeDirections;

    switch (gestureName) {
      case SWIPE_UP:
      case SWIPE_DOWN:
        break;
      case SWIPE_LEFT:
        constants.isRTL ? onSwipeRight() : onSwipeLeft();
        break;
      case SWIPE_RIGHT:
        constants.isRTL ? onSwipeLeft() : onSwipeRight();
        break;
    }
  }, [onSwipeLeft, onSwipeRight]);

  const renderWeekNumber = (weekNumber: number) => {
    return (
      <View style={style.dayContainer} key={`week-container-${weekNumber}`}>
        <BasicDay
          key={`week-${weekNumber}`}
          marking={weekNumberMarking.current}
          // state='disabled'
          theme={theme}
          testID={`${testID}.weekNumber_${weekNumber}`}
        >
          {weekNumber}
        </BasicDay>
      </View>
    );
  };

  const dayProps = extractDayProps(props);
  const disableDaySelection = isEmpty(props.context);

  const renderDay = (dateString: string, id: number) => {
    const day = new XDate(dateString);
    if (!sameMonth(day, currentMonth) && hideExtraDays) {
      return <View key={id} style={style.emptyDayContainer}/>;
    }

    return (
      <View style={style.dayContainer} key={id}>
        <Day
          {...dayProps}
          testID={`${testID}.day_${dateString}`}
          date={dateString}
          state={getState(day, currentMonth, props, disableDaySelection)}
          marking={markedDates?.[dateString]}
          onPress={_onDayPress}
          onLongPress={onLongPressDay}
        />
      </View>
    );
  };

  const renderWeek = (days: string[], id: number) => {
    const week: JSX.Element[] = [];

    days.forEach((dateString: string, id2: number) => {
      week.push(renderDay(dateString, id2));
    }, this);

    if (props.showWeekNumbers) {
      week.unshift(renderWeekNumber(new XDate(days[days.length - 1]).getWeek()));
    }

    return (
      <View style={style.week} key={id}>
        {week}
      </View>
    );
  };

  const renderMonth = () => {
    const shouldShowSixWeeks = showSixWeeks && !hideExtraDays;
    const days = getMonthGridDates(currentMonth, firstDay, shouldShowSixWeeks);
    const weeks: JSX.Element[] = [];

    for (let offset = 0; offset < days.length; offset += 7) {
      weeks.push(renderWeek(days.slice(offset, offset + 7), weeks.length));
    }

    return <View style={style.monthView}>{weeks}</View>;
  };

  const shouldDisplayIndicator = useMemo(() => {
    if (currentMonth) {
      const lastMonthOfDay = toMarkingFormat(currentMonth.clone().addMonths(1, true).setDate(1).addDays(-1));
      if (displayLoadingIndicator && !markedDates?.[lastMonthOfDay]) {
        return true;
      }
    }
    return false;
  }, [currentMonth, displayLoadingIndicator, markedDates]);

  const renderHeader = () => {
    const headerProps = extractHeaderProps(props);
    const ref = customHeader ? undefined : header;
    const CustomHeader = customHeader;
    const HeaderComponent = customHeader ? CustomHeader : CalendarHeader;

    return (
      <HeaderComponent
        {...headerProps}
        testID={`${testID}.header`}
        style={headerStyle}
        ref={ref}
        month={currentMonth}
        addMonth={addMonth}
        displayLoadingIndicator={shouldDisplayIndicator}
      />
    );
  };

  const GestureComponent = enableSwipeMonths ? GestureRecognizer : View;
  const swipeProps = {
    onSwipe: (direction: string) => onSwipe(direction)
  };
  const gestureProps = enableSwipeMonths ? swipeProps : undefined;

  return (
    <GestureComponent {...gestureProps} testID={`${testID}.container`}>
      <View
        style={[style.container, propsStyle]}
        testID={testID}
        accessibilityElementsHidden={accessibilityElementsHidden} // iOS
        importantForAccessibility={importantForAccessibility} // Android
      >
        {renderHeader()}
        {renderMonth()}
      </View>
    </GestureComponent>
  );
};

export default Calendar;
Calendar.displayName = 'Calendar';
Calendar.propTypes = {
  ...CalendarHeader.propTypes,
  ...Day.propTypes,
  theme: PropTypes.object,
  style: PropTypes.oneOfType([PropTypes.object, PropTypes.array, PropTypes.number]),
  current: PropTypes.string,
  initialDate: PropTypes.string,
  minDate: PropTypes.string,
  maxDate: PropTypes.string,
  markedDates: PropTypes.object,
  hideExtraDays: PropTypes.bool,
  showSixWeeks: PropTypes.bool,
  onDayPress: PropTypes.func,
  onDayLongPress: PropTypes.func,
  onMonthChange: PropTypes.func,
  onVisibleMonthsChange: PropTypes.func,
  disableMonthChange: PropTypes.bool,
  enableSwipeMonths: PropTypes.bool,
  disabledByDefault: PropTypes.bool,
  headerStyle: PropTypes.oneOfType([PropTypes.object, PropTypes.number, PropTypes.array]),
  customHeader: PropTypes.any,
  allowSelectionOutOfRange: PropTypes.bool
};
