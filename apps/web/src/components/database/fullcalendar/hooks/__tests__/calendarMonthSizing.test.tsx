import { act, renderHook } from '@testing-library/react';

import { CalendarViewType } from '@/components/database/fullcalendar/types';
import { getMonthWeekHeight, useDynamicDayMaxEventRows } from '../useDynamicDayMaxEventRows';

function calendarFixture(rows: number, height: number, top: number, fixed = true) {
  const wrapper = document.createElement('div');
  const calendar = document.createElement('div');

  wrapper.className = `calendar-wrapper ${fixed ? 'appflowy-scroll-container' : ''}`;
  Object.defineProperty(wrapper, 'clientHeight', { configurable: true, value: height });
  jest.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect);
  jest.spyOn(calendar, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  calendar.innerHTML = `<div class='fc-daygrid-body'><table><tbody>${'<tr><td></td></tr>'.repeat(rows)}</tbody></table></div>`;
  wrapper.append(calendar);
  document.body.append(wrapper);
  return { wrapper, calendar };
}

afterEach(() => { document.body.innerHTML = ''; });

it.each([[5, 76], [6, 63]])('fits %i weeks into the available height', (rows, expected) => {
  const { calendar } = calendarFixture(rows, 460, 80);

  expect(getMonthWeekHeight(calendar)).toBe(expected);
});

it('bounds tiny fixed viewports and leaves document height independent of monitor size', () => {
  expect(getMonthWeekHeight(calendarFixture(6, 180, 90).calendar)).toBe(56);
  expect(getMonthWeekHeight(calendarFixture(5, 1800, 80, false).calendar)).toBe(96);
});

it('recalculates when the month changes and clears its own style in week view', () => {
  const { calendar } = calendarFixture(5, 460, 80);
  const { result, rerender, unmount } = renderHook(
    ({ view }) => useDynamicDayMaxEventRows(view, calendar),
    { initialProps: { view: CalendarViewType.DAY_GRID_MONTH } }
  );

  expect(calendar.style.getPropertyValue('--calendar-day-min-height')).toBe('76px');
  expect(result.current.dayMaxEventRows).toBe(2);
  calendar.querySelector('tbody')?.append(document.createElement('tr'));
  act(() => result.current.updateDayMaxEventRows());
  expect(calendar.style.getPropertyValue('--calendar-day-min-height')).toBe('63px');
  expect(result.current.dayMaxEventRows).toBe(1);
  rerender({ view: CalendarViewType.TIME_GRID_WEEK });
  expect(calendar.style.getPropertyValue('--calendar-day-min-height')).toBe('');
  unmount();
});
