import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CalendarEvent, useDatabaseContext } from '@/application/database-yjs';
import { DatabaseContext } from '@/application/database-yjs/context';
import { useNativeRowOpeningContext } from '@/application/database-yjs/hooks/useNativeRowOpeningContext';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { readNativeCardPropertyIds } from '@/application/database-yjs/native-board-properties';
import { UIVariant } from '@/application/types';
import { useAuthenticatedUserIdOptional, useIsAuthenticatedOptional } from '@/components/main/app.hooks';
import DatabaseStickyTopOverlay from '@/components/database/components/sticky-overlay/DatabaseStickyTopOverlay';
import { shouldUseFixedDatabaseViewport } from '@/components/database/layout';
import { Log } from '@/utils/log';
import { getPlatform } from '@/utils/platform';

import { calendarAnchorKey, readCalendarAnchor, rememberCalendarAnchor } from './calendarAnchor';
import { CalendarContent } from './CalendarContent';
import { CalendarEventPropertyProvider } from './event/CalendarEventPropertyPreview';
import { CalendarUnsupportedPage } from './CalendarUnsupportedPage';
import { StickyCalendarToolbar } from './StickyCalendarToolbar';
import { StickyWeekHeader } from './StickyWeekHeader';
import { CalendarViewType } from './types';
import { useAppLocale } from '@/i18n/useAppLocale';
import { getPersianDateParts, usesPersianCalendar } from '@/utils/time';

import type { CalendarApi } from '@fullcalendar/core';

/**
 * Calendar data interface from CalendarContent
 */
interface CalendarData {
  calendarApi: CalendarApi | null;
  currentView: CalendarViewType;
  showStickyToolbar: boolean;
  shouldShowWeekHeader: boolean;
  weekHeaderCells: Array<{
    date: Date;
    dayName: string;
    dayNumber: string;
    isToday: boolean;
    isWeekend: boolean;
  }>;
  weekHeaderScrollLeft: number;
  handleViewChange: (view: CalendarViewType) => void;
  emptyEvents: CalendarEvent[];
}

/**
 * Main Calendar component with separated toolbar and sticky header support
 */
function Calendar() {
  const accountId = useAuthenticatedUserIdOptional();
  const authenticated = useIsAuthenticatedOptional();
  const { activeViewId, workspaceId, variant, dataSource, isDocumentBlock, isDashboardWidget, templateEditingRowId } =
    useDatabaseContext();
  const canRemember = authenticated && variant !== UIVariant.Publish && dataSource?.type !== 'history' &&
    !isDocumentBlock && !isDashboardWidget && !templateEditingRowId;
  const anchorKey = canRemember ? calendarAnchorKey(accountId, workspaceId, activeViewId) : undefined;

  // Switching accounts, spaces or views must not keep the previous FullCalendar instance.
  return <CalendarSurface key={anchorKey ?? 'unremembered-calendar'} anchorKey={anchorKey} />;
}

function CalendarSurface({ anchorKey }: { anchorKey?: string }) {
  const [initialDate] = useState(() => readCalendarAnchor(anchorKey));
  const onAnchorChange = useCallback((date: Date) => rememberCalendarAnchor(anchorKey, date), [anchorKey]);
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const normalToolbarRef = useRef<HTMLDivElement>(null);

  const [slideDirection, setSlideDirection] = useState<'up' | 'down' | null>(null);
  const prevMonthRef = useRef<number>();

  // Drag state management
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);

  // Drag handlers
  const handleDragStart = useCallback((rowId: string) => {
    Log.debug('🎯 Drag started for rowId:', rowId);
    setDraggingRowId(rowId);
  }, []);

  const handleDragEnd = useCallback(() => {
    Log.debug('🎯 Drag ended');
    setDraggingRowId(null);
  }, []);

  // Mobile detection
  const [isMobile, setIsMobile] = useState(false);
  const databaseContext = useDatabaseContext();
  const { onRendered, embeddedHeight, isDocumentBlock, variant, isDashboardWidget, dataSource } = databaseContext;
  const useNativeSettings = !isMobile && !isDocumentBlock && !isDashboardWidget &&
    variant !== UIVariant.Publish && dataSource?.type !== 'history';
  const { extra } = useNativeViewExtra(useNativeSettings);
  const scopedDatabaseContext = useNativeRowOpeningContext(databaseContext, useNativeSettings ? extra : null, 'calendar');
  const cardPropertyIds = useMemo(() => useNativeSettings ? readNativeCardPropertyIds(extra, 'calendar') : null,
    [extra, useNativeSettings]);
  const fixedViewport = shouldUseFixedDatabaseViewport({ embeddedHeight, isDocumentBlock, variant });
  const appLocale = useAppLocale();

  // Check for mobile device on component mount
  useEffect(() => {
    const { isMobile } = getPlatform();

    setIsMobile(isMobile);
  }, []);

  // Notify parent when calendar data is ready (rendered)
  useEffect(() => {
    if (calendarData) {
      onRendered?.();
    }
  }, [calendarData, onRendered]);

  // Handle calendar data changes from CalendarContent
  const handleCalendarDataChange = useCallback((data: CalendarData) => {
    if (data.calendarApi) {
      const currentDate = data.calendarApi.getDate();
      const { year, month } = usesPersianCalendar(appLocale)
        ? getPersianDateParts(currentDate)
        : { year: currentDate.getFullYear(), month: currentDate.getMonth() + 1 };
      const currentMonth = year * 12 + month;
      const prevMonth = prevMonthRef.current;

      if (prevMonth !== undefined && currentMonth !== prevMonth) {
        if (currentMonth > prevMonth) {
          setSlideDirection('up');
        } else {
          setSlideDirection('down');
        }

        setTimeout(() => {
          setSlideDirection(null);
        }, 300);
      }

      prevMonthRef.current = currentMonth;
    }

    setCalendarData(data);
  }, [appLocale]);

  // Return unsupported page for mobile devices
  if (isMobile) {
    return <CalendarUnsupportedPage />;
  }

  const content = (
    <div
      className={`calendar-wrapper pb-5 outline-none ${fixedViewport ? 'appflowy-scroll-container min-h-0 flex-1 overflow-y-auto' : ''}`}
      tabIndex={0}
      onPointerDownCapture={(event) => {
        const target = event.target as HTMLElement;

        // React portal events reach this handler even when the menu is outside the calendar.
        if (!event.currentTarget.contains(target)) return;
        const editable = target.closest('[contenteditable]');
        const control = target.closest(
          'input, textarea, select, button, a, [role="textbox"], [role="dialog"], [role="menu"], [role="listbox"], [role="button"]'
        );

        if (
          (!editable || editable.getAttribute('contenteditable') === 'false') &&
          (!control || !event.currentTarget.contains(control))
        ) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
    >
      {/* Normal toolbar - always visible */}
      <div ref={normalToolbarRef}>
        <StickyCalendarToolbar
          calendar={calendarData?.calendarApi}
          currentView={calendarData?.currentView}
          onViewChange={calendarData?.handleViewChange}
          slideDirection={slideDirection}
          emptyEvents={calendarData?.emptyEvents}
          onDragStart={handleDragStart}
          draggingRowId={draggingRowId}
          onDragEnd={handleDragEnd}
        />
      </div>

      {/* Normal week header - always visible for comparison */}
      <StickyWeekHeader
        headerCells={calendarData?.weekHeaderCells}
        visible={true}
        scrollLeft={calendarData?.weekHeaderScrollLeft}
        currentView={calendarData?.currentView}
      />

      {/* Calendar content without toolbar */}
      <CalendarContent
        onDataChange={handleCalendarDataChange}
        initialDate={initialDate}
        onAnchorChange={anchorKey ? onAnchorChange : undefined}
        normalToolbarRef={normalToolbarRef}
        onDragEnd={handleDragEnd}
      />

      {/* Sticky toolbar and week header via DatabaseStickyTopOverlay */}
      {calendarData?.showStickyToolbar && (
        <DatabaseStickyTopOverlay>
          <StickyCalendarToolbar
            calendar={calendarData.calendarApi}
            currentView={calendarData.currentView}
            onViewChange={calendarData.handleViewChange}
            slideDirection={slideDirection}
            emptyEvents={calendarData.emptyEvents}
            onDragStart={handleDragStart}
            draggingRowId={draggingRowId}
            onDragEnd={handleDragEnd}
          />
          <StickyWeekHeader
            headerCells={calendarData.weekHeaderCells}
            visible={true}
            isSticky={true}
            scrollLeft={calendarData.weekHeaderScrollLeft}
            currentView={calendarData.currentView}
          />
        </DatabaseStickyTopOverlay>
      )}
    </div>
  );

  return (
    <DatabaseContext.Provider value={scopedDatabaseContext}>
      <CalendarEventPropertyProvider allowed={cardPropertyIds}>{content}</CalendarEventPropertyProvider>
    </DatabaseContext.Provider>
  );
}

// Export the memoized component
export default memo(Calendar);

// Named export for backward compatibility
export { Calendar };
