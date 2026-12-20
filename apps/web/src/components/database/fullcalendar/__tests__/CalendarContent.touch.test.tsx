import { render } from '@testing-library/react';

import { CalendarContent } from '../CalendarContent';

let mockDateClick: (info: { jsEvent: { type: string; cancelable?: boolean; preventDefault?: jest.Mock }; date: Date; allDay: boolean }) => void;
let mockCanAdd = true;
let mockSelectable = true;
let mockBulkActive = false;
const mockStartDraft = jest.fn();
const mockRef = () => jest.requireActual('react').useRef(null);

jest.mock('@fullcalendar/react', () => ({
  __esModule: true,
  default: jest.requireActual('react').forwardRef((props: { dateClick: typeof mockDateClick }) => {
    mockDateClick = props.dateClick;
    return null;
  }),
}));
jest.mock('@fullcalendar/daygrid', () => ({}));
jest.mock('@fullcalendar/timegrid', () => ({}));
jest.mock('@fullcalendar/interaction', () => ({}));
jest.mock('@/application/database-yjs', () => ({ useDatabaseContext: () => ({ canWrite: mockCanAdd }) }));
jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa' }));
jest.mock('@/components/database/components/conditions/context', () => ({ useConditionsContext: () => null }));
jest.mock('../draft/useCalendarDraft', () => ({
  useCalendarDraft: () => ({ startDraft: mockStartDraft, finishDraft: jest.fn(), discardDraft: jest.fn() }),
}));
jest.mock('../FullCalendar.hooks', () => ({
  useFullCalendarSetup: () => ({ events: [], emptyEvents: [], firstDayOfWeek: 6, loading: false }),
}));
jest.mock('../hooks', () => ({
  useCalendarHandlers: () => ({ currentView: 'dayGridMonth' }),
  useCalendarPermissions: () => ({ permissions: { selectable: mockSelectable }, isAddButtonEnabled: () => mockCanAdd }),
  useTimeFormat: () => ({ formatSlotLabel: jest.fn() }),
  useCalendarResize: () => mockRef(),
  useScrollNavigation: () => ({ containerRef: mockRef() }),
  useDynamicDayMaxEventRows: () => ({ dayMaxEventRows: 3, updateDayMaxEventRows: jest.fn() }),
  useCalendarStickyHeader: () => ({ parentRef: mockRef() }),
  useCalendarStickyWeekHeader: () => ({ parentRef: mockRef(), headerCells: [] }),
  useAddButton: () => ({ ref: mockRef(), addButtonState: { visible: false } }),
  useScrollDetection: jest.fn(),
  useCurrentTimeIndicator: jest.fn(),
}));
jest.mock('../CalendarBulkSelection', () => ({
  CalendarBulkSelectionContext: jest.requireActual('react').createContext(null),
  CalendarBulkToolbar: () => null,
  useCalendarBulkSelection: () => ({ active: mockBulkActive, changeRange: jest.fn() }),
}));
jest.mock('../AddButton', () => ({ AddButton: () => null }));
jest.mock('../event/EventWithPopover', () => ({ EventWithPopover: () => null }));
jest.mock('../event/MoreLinkContent', () => ({ MoreLinkContent: () => null }));

afterEach(() => {
  mockStartDraft.mockClear();
  mockCanAdd = true;
  mockSelectable = true;
  mockBulkActive = false;
});

it('opens an all-day or timed draft on a touch tap without changing mouse behavior', () => {
  render(<CalendarContent />);
  const date = new Date(2026, 11, 20, 10);
  const preventDefault = jest.fn();
  const jsEvent = { type: 'touchend', cancelable: true, preventDefault };

  mockDateClick({ jsEvent: { type: 'mouseup' }, date, allDay: true });
  expect(mockStartDraft).not.toHaveBeenCalled();
  mockDateClick({ jsEvent, date, allDay: true });
  mockDateClick({ jsEvent, date, allDay: false });
  expect(preventDefault).toHaveBeenCalledTimes(2);
  expect(mockStartDraft.mock.calls).toEqual([[{ start: date, allDay: true }], [{ start: date, allDay: false }]]);
});

it('does not open drafts without add access, during bulk selection, or for a non-selectable timed field', () => {
  mockCanAdd = false;
  const { rerender } = render(<CalendarContent />);
  const click = { jsEvent: { type: 'touchend' }, date: new Date(2026, 11, 20), allDay: true };

  mockDateClick(click);
  mockCanAdd = true;
  mockSelectable = false;
  rerender(<CalendarContent />);
  mockDateClick({ ...click, allDay: false });
  mockBulkActive = true;
  rerender(<CalendarContent />);
  mockDateClick(click);
  expect(mockStartDraft).not.toHaveBeenCalled();
});
