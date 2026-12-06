import { act, renderHook } from '@testing-library/react';

import { TimelineLayout } from '@/application/database-yjs';

import { useTimelineRange } from '../hooks/useTimelineRange';
import { dateToX, xToDate } from '../scale/geometry';

test.each([-365, 365])('pixel navigation reaches a bar %i days away', (days) => {
  const scroller = document.createElement('div');

  Object.defineProperty(scroller, 'clientWidth', { value: 1280 });
  scroller.scrollTo = jest.fn((options: ScrollToOptions) => {
    scroller.scrollLeft = options.left ?? 0;
  });
  const { result } = renderHook(() =>
    useTimelineRange({
      layout: TimelineLayout.Month,
      scrollerRef: { current: scroller },
      sidebarWidth: 280,
    })
  );
  const target = new Date();

  target.setDate(target.getDate() + days);
  act(() => result.current.scrollToX(dateToX(result.current.geometry, target), 0.25));
  const geometry = result.current.geometry;

  expect(geometry.origin.getTime()).toBeLessThan(target.getTime());
  expect(xToDate(geometry, geometry.columnCount * geometry.preset.columnWidth).getTime()).toBeGreaterThan(
    target.getTime()
  );
  expect(scroller.scrollLeft).toBeCloseTo(dateToX(geometry, target) - 250, 3);
});

test('resizing keeps navigation callbacks stable and uses the current canvas width', () => {
  const scroller = document.createElement('div');
  const scrollerRef = { current: scroller };

  Object.defineProperty(scroller, 'clientWidth', { value: 1280 });
  scroller.scrollTo = jest.fn();
  const { result, rerender } = renderHook(
    ({ sidebarWidth }) => useTimelineRange({ layout: TimelineLayout.Month, scrollerRef, sidebarWidth }),
    { initialProps: { sidebarWidth: 280 } }
  );
  const { scrollToX, scrollToDate, scrollByColumns } = result.current;

  rerender({ sidebarWidth: 480 });
  expect(result.current.scrollToX).toBe(scrollToX);
  expect(result.current.scrollToDate).toBe(scrollToDate);
  expect(result.current.scrollByColumns).toBe(scrollByColumns);
  const target = new Date();
  const x = dateToX(result.current.geometry, target);

  act(() => scrollToDate(target, 0.25));
  expect(scroller.scrollTo).toHaveBeenLastCalledWith({ left: x - 200, behavior: 'smooth' });
});

test.each([2020, 2033])('rebases the hourly canvas instead of filling the years before %i', (year) => {
  const scroller = document.createElement('div');

  Object.defineProperty(scroller, 'clientWidth', { value: 1280 });
  scroller.scrollTo = jest.fn();
  const ref = { current: scroller };
  const { result } = renderHook(() =>
    useTimelineRange({ layout: TimelineLayout.Hours, scrollerRef: ref, sidebarWidth: 280 })
  );
  const date = new Date(year, 2, 21, 0);
  const previousColumnCount = result.current.geometry.columnCount;

  act(() => result.current.jumpToDate(date));
  const geometry = result.current.geometry;

  expect(geometry.columnCount).toBe(previousColumnCount);
  expect(geometry.preset.zoom).toBe(TimelineLayout.Hours);
  expect(scroller.scrollTo).toHaveBeenLastCalledWith({ left: dateToX(geometry, date) - 250, behavior: 'auto' });
});

test.each([1990, 2045])('reveals a distant hourly row and returns to today without widening the canvas: %i', (year) => {
  const scroller = document.createElement('div');

  Object.defineProperty(scroller, 'clientWidth', { value: 1280 });
  scroller.scrollTo = jest.fn();
  const ref = { current: scroller };
  const { result } = renderHook(() =>
    useTimelineRange({ layout: TimelineLayout.Hours, scrollerRef: ref, sidebarWidth: 280 })
  );
  const { columnCount } = result.current.geometry;
  const target = new Date(year, 2, 21, 14, 15);
  const currentYear = new Date().getFullYear();
  const today = new Date(currentYear, 0, 10, 15, 45);

  act(() => result.current.scrollToX(dateToX(result.current.geometry, target), 0.25));
  expect(result.current.geometry.columnCount).toBe(columnCount);
  expect(scroller.scrollTo).toHaveBeenLastCalledWith({
    left: dateToX(result.current.geometry, target) - 250, behavior: 'auto',
  });

  act(() => result.current.jumpToDate(today, 0.25, 'smooth'));
  expect(result.current.geometry.columnCount).toBe(columnCount);
  expect(scroller.scrollTo).toHaveBeenLastCalledWith({
    left: dateToX(result.current.geometry, today) - 250, behavior: 'auto',
  });

  const near = new Date(today.getTime() + 3_600_000);

  act(() => result.current.scrollToX(dateToX(result.current.geometry, near), 0.25));
  expect(scroller.scrollTo).toHaveBeenLastCalledWith({
    left: dateToX(result.current.geometry, near) - 250, behavior: 'smooth',
  });
});
