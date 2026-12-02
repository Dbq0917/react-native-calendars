import isFunction from 'lodash/isFunction';
import PropTypes from 'prop-types';
import XDate from 'xdate';

import React, {Component} from 'react';
import {ActivityIndicator, View, FlatList, StyleProp, ViewStyle, TextStyle, NativeSyntheticEvent, NativeScrollEvent, LayoutChangeEvent} from 'react-native';

import {extractReservationProps} from '../../componentUpdater';
import {sameDate} from '../../dateutils';
import {toMarkingFormat} from '../../interface';
import styleConstructor from './style';
import Reservation, {ReservationProps} from './reservation';
import {AgendaEntry, AgendaSchedule, DayAgenda} from '../../types';
import {
  attachRowKeys,
  findFirstRowIndexForDay,
  findRowIndexByKey,
  getRowDay,
  getRowKey,
  ReservationRow
} from './utils';


export type ReservationListProps = ReservationProps & {
  /** the list of items that have to be displayed in agenda. If you want to render item as empty date
  the value of date key kas to be an empty array []. If there exists no value for date key it is
  considered that the date in question is not yet loaded */
  items?: AgendaSchedule;
  selectedDay?: XDate;
  topDay?: XDate;
  /** Show items only for the selected date. Default = false */
  showOnlySelectedDayItems?: boolean;
  /** callback that gets called when day changes while scrolling agenda list */
  onDayChange?: (day: XDate) => void;
  /** specify what should be rendered instead of ActivityIndicator */
  renderEmptyData?: () => JSX.Element;
  style?: StyleProp<ViewStyle>;

  /** onScroll FlatList event */
  onScroll?: (yOffset: number) => void;
  /** Called when the user begins dragging the agenda list **/
  onScrollBeginDrag?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Called when the user stops dragging the agenda list **/
  onScrollEndDrag?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Called when the momentum scroll starts for the agenda list **/
  onMomentumScrollBegin?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Called when the momentum scroll stops for the agenda list **/
  onMomentumScrollEnd?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** A RefreshControl component, used to provide pull-to-refresh functionality for the ScrollView */
  refreshControl?: JSX.Element;
  /** Set this true while waiting for new data from a refresh */
  refreshing?: boolean;
  /** If provided, a standard RefreshControl will be added for "Pull to Refresh" functionality. Make sure to also set the refreshing prop correctly */
  onRefresh?: () => void;
  /** Extractor for underlying FlatList. Ensure that this is unique per item, or else scrolling may have duplicated and / or missing items.  */
  reservationsKeyExtractor?: (item: DayAgenda, index: number) => string;
};

interface State {
  reservations: ReservationRow[];
}

class ReservationList extends Component<ReservationListProps, State> {
  static displayName = 'ReservationList';

  static propTypes = {
    ...Reservation.propTypes,
    items: PropTypes.object,
    selectedDay: PropTypes.instanceOf(XDate),
    topDay: PropTypes.instanceOf(XDate),
    onDayChange: PropTypes.func,
    
    showOnlySelectedDayItems: PropTypes.bool,
    renderEmptyData: PropTypes.func,

    onScroll: PropTypes.func,
    onScrollBeginDrag: PropTypes.func,
    onScrollEndDrag: PropTypes.func,
    onMomentumScrollBegin: PropTypes.func,
    onMomentumScrollEnd: PropTypes.func,
    refreshControl: PropTypes.element,
    refreshing: PropTypes.bool,
    onRefresh: PropTypes.func,
    reservationsKeyExtractor: PropTypes.func
  };
  
  static defaultProps = {
    refreshing: false,
    selectedDay: new XDate(true)
  };

  private style: {[key: string]: ViewStyle | TextStyle};
  private heights: {[key: string]: number};
  private layoutVersion: number;
  private currentScrollOffset: number;
  private selectedDay?: XDate;
  private scrollOver: boolean;
  private list: React.RefObject<FlatList> = React.createRef();


  constructor(props: ReservationListProps) {
    super(props);

    this.style = styleConstructor(props.theme);

    this.state = {
      reservations: []
    };

    this.heights = {};
    this.layoutVersion = 0;
    this.currentScrollOffset = 0;
    this.selectedDay = props.selectedDay;
    this.scrollOver = true;
  }

  componentDidMount() {
    this.updateDataSource(this.getReservations(this.props).reservations);
  }

  componentDidUpdate(prevProps: ReservationListProps) {
    const topDayChanged = Boolean(this.props.topDay && prevProps.topDay && !sameDate(prevProps.topDay, this.props.topDay));
    const selectedDayChanged = !sameDate(prevProps.selectedDay, this.props.selectedDay);
    const itemsChanged = prevProps.items !== this.props.items;

    if (topDayChanged) {
      this.setState({reservations: []},
        () => this.updateReservations(this.props)
      );
    } else if (selectedDayChanged || itemsChanged) {
      this.updateReservations(this.props);
    }
  }

  updateDataSource(reservations: ReservationRow[]) {
    const rowKeys = new Set(reservations.map((row) => row.key));
    Object.keys(this.heights).forEach((key) => {
      if (!rowKeys.has(key)) {
        delete this.heights[key];
      }
    });

    this.layoutVersion += 1;
    this.setState({reservations});
  }

  updateReservations(props: ReservationListProps) {
    const {selectedDay, showOnlySelectedDayItems} = props;
    const reservations = this.getReservations(props);
    let scrollOffset: number | undefined;
    let animated = false;

    if (!showOnlySelectedDayItems && this.list && !sameDate(selectedDay, this.selectedDay)) {
      scrollOffset = this.getOffsetForDay(reservations.reservations, selectedDay);
      animated = true;
    } else {
      const topRow = this.getTopRow(this.state.reservations, this.currentScrollOffset);
      const nextIndex = findRowIndexByKey(reservations.reservations, topRow?.row.key);
      if (topRow && nextIndex > -1) {
        const nextOffset = this.getOffsetForRows(reservations.reservations, nextIndex) + topRow.offsetInRow;
        if (nextOffset !== this.currentScrollOffset) {
          scrollOffset = nextOffset;
        }
      }
    }

    this.selectedDay = selectedDay;
    this.updateDataSource(reservations.reservations);

    if (scrollOffset !== undefined) {
      this.currentScrollOffset = scrollOffset;
      this.scrollOver = false;
      this.list?.current?.scrollToOffset({offset: scrollOffset, animated});
    }
  }

  getReservationsForDay(iterator: XDate, props: ReservationListProps) {
    const day = iterator.clone();
    const res = props.items?.[toMarkingFormat(day)];
    
    if (res && res.length) {
      return res.map((reservation: AgendaEntry, i: number) => {
        return {
          reservation,
          date: i ? undefined : day,
          day: day.clone()
        };
      });
    } else if (res) {
      return [
        {
          date: iterator.clone(),
          day: iterator.clone()
        }
      ];
    } else {
      return false;
    }
  }

  getReservations(props: ReservationListProps) {
    const {selectedDay, showOnlySelectedDayItems} = props;
    
    if (!props.items || !selectedDay) {
      return {reservations: [], scrollPosition: 0};
    }

    let reservations: DayAgenda[] = [];
    if (this.state.reservations && this.state.reservations.length) {
      const iterator = (this.state.reservations[0].day ?? this.state.reservations[0].date)?.clone();
      if (iterator) {
        while (iterator.getTime() < selectedDay.getTime()) {
          const res = this.getReservationsForDay(iterator, props);
          if (!res) {
            reservations = [];
            break;
          } else {
            reservations = reservations.concat(res);
          }
          iterator.addDays(1);
        }
      }
    }

    const scrollPosition = reservations.length;
    const iterator = selectedDay.clone();
    if (showOnlySelectedDayItems) {
      const res = this.getReservationsForDay(iterator, props);

      if (res) {
        reservations = res;
      }
      iterator.addDays(1);
    } else {
      for (let i = 0; i < 31; i++) {
        const res = this.getReservationsForDay(iterator, props);

        if (res) {
          reservations = reservations.concat(res);
        }
        iterator.addDays(1);
      }
    }

    return {reservations: attachRowKeys(reservations), scrollPosition};
  }

  onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const yOffset = event.nativeEvent.contentOffset.y;
    this.currentScrollOffset = yOffset;
    this.props.onScroll?.(yOffset);

    const topRow = this.getTopRow(this.state.reservations, yOffset);
    const day = topRow ? (topRow.row.day ?? topRow.row.date) : undefined;
    if (day) {
      if (!sameDate(day, this.selectedDay) && this.scrollOver) {
        this.selectedDay = day.clone();
        this.props.onDayChange?.(day.clone());
      }
    }
  };

  onListTouch() {
    this.scrollOver = true;
  }

  onRowLayoutChange(key: string, version: number, event: LayoutChangeEvent) {
    if (version !== this.layoutVersion) {
      return;
    }

    this.heights[key] = event.nativeEvent.layout.height;
  }

  onMoveShouldSetResponderCapture = () => {
    this.onListTouch();
    return false;
  };

  onScrollBeginDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    this.onListTouch();
    this.props.onScrollBeginDrag?.(event);
  };

  renderRow = ({item, index}: {item: DayAgenda; index: number}) => {
    const reservationProps = extractReservationProps(this.props);
    const key = item.key ?? getRowKey(getRowDay(this.state.reservations, index), item.reservation);
    const version = this.layoutVersion;

    return (
      <View onLayout={this.onRowLayoutChange.bind(this, key, version)}>
        <Reservation {...reservationProps} item={item.reservation} date={item.date} rowKey={key}/>
      </View>
    );
  };

  keyExtractor = (item: DayAgenda, index: number) => {
    return this.props.reservationsKeyExtractor?.(item, index) ||
      item.key ||
      getRowKey(getRowDay(this.state.reservations, index), item.reservation);
  };

  getOffsetForRows(reservations: ReservationRow[], endIndex: number) {
    let offset = 0;
    for (let i = 0; i < endIndex; i++) {
      offset += this.getRowHeight(reservations[i]);
    }
    return offset;
  }

  getRowHeight(reservation?: ReservationRow) {
    if (!reservation) {
      return 0;
    }

    const measuredHeight = this.heights[reservation.key];
    return measuredHeight === undefined ? reservation.reservation?.height ?? 0 : measuredHeight;
  }

  getOffsetForDay(reservations: ReservationRow[], day?: XDate) {
    const index = findFirstRowIndexForDay(reservations, day);
    return index > -1 ? this.getOffsetForRows(reservations, index) : 0;
  }

  getTopRow(reservations: ReservationRow[], offset: number) {
    let rowTop = 0;
    let index = 0;

    for (; index < reservations.length; index++) {
      const height = this.getRowHeight(reservations[index]);
      if (rowTop + height / 2 >= offset) {
        break;
      }
      rowTop += height;
    }

    const row = reservations[index];
    return row ? {row, offsetInRow: Math.max(0, offset - rowTop)} : undefined;
  }

  render() {
    const {items, selectedDay, theme, style} = this.props;
    const noItems = !items || selectedDay && !items[toMarkingFormat(selectedDay)];
    const noReservations = !this.state.reservations || this.state.reservations.length === 0;
    if (noItems || noReservations) {
      if (isFunction(this.props.renderEmptyData)) {
        return this.props.renderEmptyData?.();
      }
      return <ActivityIndicator style={this.style.indicator} color={theme?.indicatorColor}/>;
    }

    return (
      <FlatList
        ref={this.list}
        style={style}
        contentContainerStyle={this.style.content}
        data={this.state.reservations}
        renderItem={this.renderRow}
        keyExtractor={this.keyExtractor}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={200}
        onMoveShouldSetResponderCapture={this.onMoveShouldSetResponderCapture}
        onScroll={this.onScroll}
        refreshControl={this.props.refreshControl}
        refreshing={this.props.refreshing}
        onRefresh={this.props.onRefresh}
        onScrollBeginDrag={this.onScrollBeginDrag}
        onScrollEndDrag={this.props.onScrollEndDrag}
        onMomentumScrollBegin={this.props.onMomentumScrollBegin}
        onMomentumScrollEnd={this.props.onMomentumScrollEnd}
      />
    );
  }
}

export default ReservationList;
