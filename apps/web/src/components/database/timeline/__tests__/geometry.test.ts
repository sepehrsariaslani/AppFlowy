import { TimelineLayout } from '@/application/database-yjs';

import {
  addColumns,
  buildHeaderColumns,
  buildHeaderSegments,
  dateToX,
  getBarRect,
  MIN_BAR_WIDTH,
  snapDate,
  TimelineGeometry,
  totalWidth,
  xToDate,
} from '../scale/geometry';
import { getTimelinePreset, timelinePersianEndpoint, timelinePersianRange, timelineUsesPersianCalendar, TIMELINE_SCALE_PRESETS, TIMELINE_LAYOUT_ORDER } from '../scale/presets';

const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

function geometryFor(zoom: TimelineLayout, origin: Date, columnCount = 60): TimelineGeometry {
  return { preset: getTimelinePreset(zoom), origin, columnCount };
}

describe('presets', () => {
  test('every Notion zoom level has a preset in menu order', () => {
    expect(TIMELINE_LAYOUT_ORDER).toEqual([
      TimelineLayout.Hours,
      TimelineLayout.Day,
      TimelineLayout.Week,
      TimelineLayout.BiWeek,
      TimelineLayout.Month,
      TimelineLayout.Quarter,
      TimelineLayout.Year,
    ]);
    TIMELINE_LAYOUT_ORDER.forEach((zoom) => expect(TIMELINE_SCALE_PRESETS[zoom].zoom).toBe(zoom));
  });

  test('unknown layout falls back to month', () => {
    expect(getTimelinePreset(99 as TimelineLayout).zoom).toBe(TimelineLayout.Month);
  });
});

describe('day-unit geometry', () => {
  const origin = local(2020, 11, 1);
  const geometry = geometryFor(TimelineLayout.Month, origin);
  const { columnWidth } = geometry.preset;

  test('maps midnights to column edges and round-trips through xToDate', () => {
    expect(dateToX(geometry, local(2020, 11, 9))).toBe(8 * columnWidth);
    expect(xToDate(geometry, 8 * columnWidth)).toEqual(local(2020, 11, 9));
    expect(dateToX(geometry, local(2020, 11, 9, 12))).toBeCloseTo(8.5 * columnWidth, 5);
    expect(xToDate(geometry, 8.5 * columnWidth)).toEqual(local(2020, 11, 9, 12));
  });

  test('all-day ranges are end-inclusive and single days span one column', () => {
    expect(getBarRect(geometry, local(2020, 11, 9), local(2020, 11, 12), true)).toEqual({
      left: 8 * columnWidth,
      width: 4 * columnWidth,
    });
    expect(getBarRect(geometry, local(2020, 11, 9), undefined, true)).toEqual({
      left: 8 * columnWidth,
      width: columnWidth,
    });
    // A stale end before the start still yields a one-column bar.
    expect(getBarRect(geometry, local(2020, 11, 9), local(2020, 11, 2), true).width).toBe(columnWidth);
  });

  test('timed events keep a whole day column on day scales, like a calendar month cell', () => {
    const start = local(2020, 11, 9, 9);

    expect(getBarRect(geometry, start, local(2020, 11, 9, 15), false).width).toBe(columnWidth);
    expect(getBarRect(geometry, start, undefined, false).width).toBe(columnWidth);
    // A timed span longer than a day is still true to its length.
    expect(getBarRect(geometry, start, local(2020, 11, 11, 9), false).width).toBeCloseTo(columnWidth * 2, 5);
  });

  test('snaps to whole days from local midnight', () => {
    expect(snapDate(geometry.preset, local(2020, 11, 9, 13), 'round')).toEqual(local(2020, 11, 10));
    expect(snapDate(geometry.preset, local(2020, 11, 9, 13), 'floor')).toEqual(local(2020, 11, 9));
    expect(snapDate(geometry.preset, local(2020, 11, 9, 1), 'ceil')).toEqual(local(2020, 11, 10));
  });

  test('header columns are clamped to the range, flag weekends and today, and skip out-of-window indexes', () => {
    const now = local(2020, 11, 9, 10);
    const columns = buildHeaderColumns(geometry, -3, 10, 0, now);

    expect(columns.map((column) => column.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // The first of a month names the month so boundaries read while scrolling.
    expect(columns[0].label).toBe('Nov 1');
    expect(columns[1].label).toBe('2');
    expect(columns.find((column) => column.isToday)?.index).toBe(8);
    // 1 Nov 2020 is a Sunday; 7 and 8 Nov are the next Saturday and Sunday.
    expect(columns.filter((column) => column.isWeekend).map((column) => column.index)).toEqual([0, 6, 7]);
    expect(columns.every((column) => column.gridLine)).toBe(true);
  });

  test('month segments are clamped to the rendered range so the sticky label stays inside', () => {
    const wide = geometryFor(TimelineLayout.Month, local(2020, 10, 25), 30);
    const segments = buildHeaderSegments(wide, 0, 30);

    expect(segments.map((segment) => segment.label)).toEqual(['October 2020', 'November 2020']);
    expect(segments[0]).toMatchObject({ x: 0, width: 7 * wide.preset.columnWidth });
    expect(segments[1].x).toBe(7 * wide.preset.columnWidth);
    expect(segments[1].x + segments[1].width).toBe(totalWidth(wide));
  });

  test('Persian timeline headers follow Jalali month boundaries and weekend days', () => {
    const appLocale = 'fa-IR-u-ca-persian';
    const geometry = geometryFor(TimelineLayout.Year, local(2026, 11, 20), 45);
    const columns = buildHeaderColumns(geometry, 0, 5, 0, local(2000, 1, 1), false, appLocale);
    const monthGeometry = geometryFor(TimelineLayout.Month, local(2026, 11, 1), 60);
    const weekendGeometry = geometryFor(TimelineLayout.Month, local(2026, 11, 20), 5);
    const weekendColumns = buildHeaderColumns(weekendGeometry, 0, 5, 0, local(2000, 1, 1), false, appLocale);
    const segments = buildHeaderSegments(monthGeometry, 0, 60, appLocale);

    expect(columns.filter((column) => column.gridLine).map((column) => column.index)).toContain(2);
    expect(weekendColumns.filter((column) => column.isWeekend).map((column) => column.index)).toEqual([0, 1]);
    expect(segments.map((segment) => segment.label)).toEqual(['آبان ۱۴۰۵', 'آذر ۱۴۰۵', 'دی ۱۴۰۵']);
    expect(segments[1].x).toBe(21 * monthGeometry.preset.columnWidth);
  });

  test('quarter and year presets only draw week or month gridlines', () => {
    const quarter = buildHeaderColumns(geometryFor(TimelineLayout.Quarter, origin, 14), 0, 14, 1, local(2000, 1, 1));

    // Mondays in Nov 2020: 2, 9; the first week of the month carries the month name.
    expect(quarter.filter((column) => column.gridLine).map((column) => column.index)).toEqual([1, 8]);
    expect(quarter.filter((column) => column.label).map((column) => column.label)).toEqual(['Nov 2', '9']);

    const year = buildHeaderColumns(
      geometryFor(TimelineLayout.Year, local(2020, 10, 30), 5),
      0,
      5,
      0,
      local(2000, 1, 1)
    );

    expect(year.filter((column) => column.gridLine).map((column) => column.index)).toEqual([2]);
    expect(year.every((column) => column.label === '' && !column.isWeekend)).toBe(true);
  });
});

describe('hour-unit geometry', () => {
  const origin = local(2020, 11, 7);
  const geometry = geometryFor(TimelineLayout.Day, origin, 48);
  const { columnWidth } = geometry.preset;

  test('timed events are true to their duration on hour scales, never thinner than the minimum', () => {
    const start = local(2020, 11, 7, 9);

    expect(getBarRect(geometry, start, local(2020, 11, 7, 15), false).width).toBeCloseTo(columnWidth * 6, 5);
    expect(getBarRect(geometry, start, undefined, false).width).toBeCloseTo(columnWidth / 2, 5);
    expect(getBarRect(geometry, start, local(2020, 11, 7, 9, 1), false).width).toBe(MIN_BAR_WIDTH);
  });

  test('positions by wall-clock hours and snaps to quarter hours', () => {
    expect(dateToX(geometry, local(2020, 11, 7, 14, 30))).toBeCloseTo(14.5 * columnWidth, 5);
    expect(xToDate(geometry, 14.5 * columnWidth)).toEqual(local(2020, 11, 7, 14, 30));
    expect(snapDate(geometry.preset, local(2020, 11, 7, 14, 37))).toEqual(local(2020, 11, 7, 14, 30));
    expect(addColumns(geometry.preset, origin, 24)).toEqual(local(2020, 11, 8));
  });

  test('hour labels follow the 24-hour preference like the calendar time grid', () => {
    const columns = buildHeaderColumns(geometry, 13, 16, 0, local(2000, 1, 1), true);

    expect(columns.map((column) => column.label)).toEqual(['13:00', '14:00', '15:00']);
  });

  test('day segments carry the full date and hour columns are labelled', () => {
    const segments = buildHeaderSegments(geometry, 0, 48);

    expect(segments.map((segment) => segment.label)).toEqual(['November 7, 2020', 'November 8, 2020']);
    const columns = buildHeaderColumns(geometry, 13, 16, 0, local(2020, 11, 7, 14, 5));

    expect(columns.map((column) => column.label)).toEqual(['1 PM', '2 PM', '3 PM']);
    expect(columns.find((column) => column.isToday)?.index).toBe(14);
  });
});

describe('Persian timeline headers', () => {
  test('changes labels and month boundaries at Nowruz without changing event positions', () => {
    const origin = local(2024, 3, 18);
    const year = geometryFor(TimelineLayout.Year, origin, 8);
    const persian = buildHeaderSegments(year, 0, 8, true);
    const english = buildHeaderSegments(year, 0, 8);
    const { columnWidth } = year.preset;

    expect(persian.map((s) => [s.x, s.width])).toEqual([[0, 2 * columnWidth], [2 * columnWidth, 6 * columnWidth]]);
    expect(persian[0].label).toContain('اسفند');
    expect(persian[1].label).toContain('فروردین');
    expect(persian[1].start).toEqual(local(2024, 3, 20));
    expect(english).toHaveLength(1);
    expect(dateToX(year, local(2024, 3, 20))).toBe(2 * columnWidth);
    const columns = buildHeaderColumns(year, 0, 8, 0, origin, false, true);

    expect(columns.filter((c) => c.gridLine).map((c) => c.index)).toEqual([2]);
  });

  test('uses Persian day labels and shades Friday and Saturday', () => {
    const month = geometryFor(TimelineLayout.Month, local(2024, 3, 20), 4);
    const columns = buildHeaderColumns(month, 0, 4, 0, local(2024, 3, 20), false, true);

    expect(columns[0].label).toContain('فروردین');
    expect(columns[1].label).toBe('۲');
    expect(columns.map((c) => c.isWeekend)).toEqual([false, false, true, true]);
  });
});

describe('Persian timeline task labels', () => {
  it('uses a Jalali label for Persian tags only', () => {
    expect(timelineUsesPersianCalendar('fa-IR')).toBe(true);
    expect(timelineUsesPersianCalendar('en')).toBe(false);
    expect(timelinePersianEndpoint(new Date(2024, 2, 20), true, false)).toContain('فروردین');
  });

  it('shows the inclusive all-day end without repeating a single day', () => {
    const nowruz = new Date(2024, 2, 20);
    const nextDay = new Date(2024, 2, 21);

    expect(timelinePersianRange(nowruz, nextDay, true, false)).toBe(timelinePersianEndpoint(nowruz, true, false));
    expect(timelinePersianRange(new Date(2024, 2, 19), nextDay, true, false)).toBe(
      `${timelinePersianEndpoint(new Date(2024, 2, 19), true, false)} – ${timelinePersianEndpoint(nowruz, true, false)}`
    );
  });

  it('shows both dates across midnight and respects the 24-hour preference', () => {
    const start = new Date(2024, 2, 19, 23, 5);
    const end = new Date(2024, 2, 20, 1, 15);
    const range = timelinePersianRange(start, end, false, true);

    expect(range).toContain('اسفند');
    expect(range).toContain('فروردین');
    expect(range).toContain('۲۳:۰۵');
    expect(range).toContain('۰۱:۱۵');
    expect(timelinePersianRange(start, end, false, false)).not.toContain('۲۳:۰۵');
  });
});
