import { useCallback, useEffect, useState } from 'react';

import { CalendarViewType, isTimeGridView } from '@/components/database/fullcalendar/types';

// Keep every week visible in an ordinary document without scaling with a very
// tall monitor. A small fixed viewport can scroll when even one event per day
// would otherwise become unreadable.
const DEFAULT_WEEK_HEIGHT = 96;
const MIN_WEEK_HEIGHT = 56;
const MAX_WEEK_HEIGHT = 120;

export function getMonthWeekHeight(calendarElement: HTMLElement): number {
  const wrapper = calendarElement.closest<HTMLElement>('.calendar-wrapper');
  const rowCount = calendarElement.querySelectorAll('.fc-daygrid-body > table > tbody > tr').length || 6;

  if (!wrapper?.classList.contains('appflowy-scroll-container') || !wrapper.clientHeight) return DEFAULT_WEEK_HEIGHT;

  const contentTop = calendarElement.getBoundingClientRect().top - wrapper.getBoundingClientRect().top + wrapper.scrollTop;
  const paddingBottom = parseFloat(window.getComputedStyle(wrapper).paddingBottom) || 0;
  const availableHeight = wrapper.clientHeight - Math.max(0, contentTop) - paddingBottom;

  return Math.max(MIN_WEEK_HEIGHT, Math.min(MAX_WEEK_HEIGHT, Math.floor(availableHeight / rowCount)));
}

export const useDynamicDayMaxEventRows = (currentView: CalendarViewType, calendarElement: HTMLElement | null) => {
  const [dayMaxEventRows, setDayMaxEventRows] = useState(3);

  const updateDayMaxEventRows = useCallback(() => {
    if (!calendarElement) return;
    if (isTimeGridView(currentView)) {
      calendarElement.style.removeProperty('--calendar-day-min-height');
      return;
    }

    const weekHeight = getMonthWeekHeight(calendarElement);

    calendarElement.style.setProperty('--calendar-day-min-height', `${weekHeight}px`);
    // Reserve room for the day number; FullCalendar's more link exposes the rest.
    setDayMaxEventRows(Math.max(1, Math.min(4, Math.floor((weekHeight - 28) / 22))));
  }, [calendarElement, currentView]);

  useEffect(() => {
    updateDayMaxEventRows();
    const wrapper = calendarElement?.closest<HTMLElement>('.calendar-wrapper');
    const observer = wrapper && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateDayMaxEventRows) : null;

    if (wrapper) observer?.observe(wrapper);
    window.addEventListener('resize', updateDayMaxEventRows);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateDayMaxEventRows);
      calendarElement?.style.removeProperty('--calendar-day-min-height');
    };
  }, [calendarElement, updateDayMaxEventRows]);

  return { dayMaxEventRows, updateDayMaxEventRows };
};
