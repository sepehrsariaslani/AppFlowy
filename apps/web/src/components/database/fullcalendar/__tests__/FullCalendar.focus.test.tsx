import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { useContext } from 'react';

import { DatabaseContext } from '@/application/database-yjs/context';

import { calendarAnchorKey, formatCalendarAnchor, parseCalendarAnchor } from '../calendarAnchor';
import { Calendar } from '../FullCalendar';

let mockViewport: {
  isDocumentBlock?: boolean;
  embeddedHeight?: number;
  variant?: string;
  activeViewId?: string;
  workspaceId?: string;
  dataSource?: { type: 'history' };
  isDashboardWidget?: boolean;
  navigateToRow?: jest.Mock;
} = {};
let mockAccount: string | undefined;
let mockMobile = false;

jest.mock('@/components/main/app.hooks', () => ({
  ...jest.requireActual('@/components/main/app.hooks'),
  useAuthenticatedUserIdOptional: () => mockAccount,
  useIsAuthenticatedOptional: () => Boolean(mockAccount),
}));
let mockNativeExtra: unknown = null;

jest.mock('@/application/database-yjs', () => ({ useDatabaseContext: () => mockViewport, useFieldsSelector: () => [] }));
jest.mock('@/components/database/components/cell/Cell', () => ({ Cell: () => null }));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: (enabled: boolean) => ({ extra: enabled ? mockNativeExtra : null }),
}));
jest.mock('@/utils/platform', () => ({ getPlatform: () => ({ isMobile: mockMobile }) }));
jest.mock('../StickyCalendarToolbar', () => ({ StickyCalendarToolbar: () => null }));
jest.mock('../StickyWeekHeader', () => ({ StickyWeekHeader: () => null }));
jest.mock('../CalendarContent', () => ({
  CalendarContent: ({ initialDate, onAnchorChange }: { initialDate?: Date; onAnchorChange?: (date: Date) => void }) => {
    const context = useContext(DatabaseContext);

    return (
      <div>
        <output data-testid='restored-calendar-date'>{initialDate && formatCalendarAnchor(initialDate)}</output>
        <button type='button' onClick={() => onAnchorChange?.(new Date(2028, 2, 20, 23))}>Browse another day</button>
        <button type='button' onClick={() => context?.navigateToRow?.('event-id')}>Open event page</button>
        <div data-testid='blank-calendar-cell'>Empty day</div>
        <input aria-label='Event title' />
        <div role='dialog'>
          <div data-testid='dialog-content'>Event details</div>
          <button type='button'>Dialog action</button>
        </div>
        {jest.requireActual('react-dom').createPortal(
          <>
            <div role='menu'>
              <div role='menuitem' data-testid='portal-menu-item'>Menu action</div>
            </div>
            <div role='dialog'>
              <div data-testid='portal-dialog-content'>Portal dialog content</div>
            </div>
          </>,
          document.body
        )}
      </div>
    );
  },
}));

afterEach(() => {
  cleanup();
  mockViewport = {};
  mockNativeExtra = null;
  mockAccount = undefined;
  mockMobile = false;
  window.localStorage.clear();
});

it('renders the calendar and honors its opening settings on a phone', () => {
  mockMobile = true;
  const navigateToRow = jest.fn();

  mockViewport = { activeViewId: 'calendar', navigateToRow };
  mockNativeExtra = { appflowy_calendar_view_settings: { open_mode: 'fullPage' } };
  render(<Calendar />);

  expect(screen.getByTestId('blank-calendar-cell')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open event page' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('event-id', undefined, { openPagesIn: 'full_page' });
});

it.each(['textbox', 'dialog'] as const)('focuses a calendar inside a containing %s without scrolling', (role) => {
  render(
    <div role={role} contentEditable={role === 'textbox'} suppressContentEditableWarning>
      <div contentEditable={false}>
        <Calendar />
      </div>
    </div>
  );
  const cell = screen.getByTestId('blank-calendar-cell');
  const wrapper = cell.closest('.calendar-wrapper') as HTMLElement;
  const focus = jest.spyOn(wrapper, 'focus');

  fireEvent.pointerDown(cell);
  expect(document.activeElement).toBe(wrapper);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
});

it('preserves focus inside an event input or a nested event dialog', () => {
  render(<Calendar />);
  const wrapper = screen.getByTestId('blank-calendar-cell').closest('.calendar-wrapper') as HTMLElement;
  const focus = jest.spyOn(wrapper, 'focus');
  const input = screen.getByRole('textbox', { name: 'Event title' });

  input.focus();
  fireEvent.pointerDown(input);
  expect(document.activeElement).toBe(input);
  const dialogAction = screen.getByRole('button', { name: 'Dialog action' });

  dialogAction.focus();
  fireEvent.pointerDown(screen.getByTestId('dialog-content'));
  expect(document.activeElement).toBe(dialogAction);
  expect(focus).not.toHaveBeenCalled();
});

it.each(['portal-menu-item', 'portal-dialog-content'])('does not steal focus from React portal content: %s', (testId) => {
  render(<Calendar />);
  const wrapper = screen.getByTestId('blank-calendar-cell').closest('.calendar-wrapper') as HTMLElement;
  const focus = jest.spyOn(wrapper, 'focus');
  const target = screen.getByTestId(testId);

  expect(wrapper.contains(target)).toBe(false);
  fireEvent.pointerDown(target);
  expect(focus).not.toHaveBeenCalled();
});

it.each([
  [{}, true],
  [{ isDocumentBlock: true, embeddedHeight: 450 }, true],
  [{ isDocumentBlock: true }, false],
  [{ variant: 'publish' }, false],
])('uses an inner scroll area only for a fixed viewport: %j', (context, scrollable) => {
  mockViewport = context;
  render(<Calendar />);
  const wrapper = screen.getByTestId('blank-calendar-cell').closest('.calendar-wrapper');

  expect(wrapper?.classList.contains('overflow-y-auto')).toBe(scrollable);
  expect(wrapper?.classList.contains('appflowy-scroll-container')).toBe(scrollable);
});

it('uses the installed Calendar mode for event pages, but not for a published calendar', () => {
  const navigateToRow = jest.fn();

  mockViewport = { activeViewId: 'calendar', navigateToRow };
  mockNativeExtra = { appflowy_calendar_view_settings: { open_mode: 'fullPage' } };
  const { rerender } = render(<Calendar />);

  fireEvent.click(screen.getByRole('button', { name: 'Open event page' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('event-id', undefined, { openPagesIn: 'full_page' });

  mockViewport = { ...mockViewport, variant: 'publish' };
  rerender(<Calendar />);
  fireEvent.click(screen.getByRole('button', { name: 'Open event page' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('event-id');
});

it('restores a calendar’s own last civil date and never leaks it to another view or account', () => {
  mockViewport = { workspaceId: 'ws', activeViewId: 'view-one' };
  mockAccount = 'first-account';
  const restored = () => screen.getByTestId('restored-calendar-date').textContent;
  const browse = () => fireEvent.click(screen.getByRole('button', { name: 'Browse another day' }));
  const { rerender, unmount } = render(<Calendar />);

  expect(restored()).toBe('');
  browse();
  expect(window.localStorage.getItem(calendarAnchorKey('first-account', 'ws', 'view-one')!)).toBe('2028-03-20');

  mockViewport = { ...mockViewport, activeViewId: 'view-two' };
  rerender(<Calendar />);
  expect(restored()).toBe('');

  mockViewport = { ...mockViewport, activeViewId: 'view-one' };
  mockAccount = 'second-account';
  rerender(<Calendar />);
  expect(restored()).toBe('');

  mockAccount = 'first-account';
  rerender(<Calendar />);
  expect(restored()).toBe('2028-03-20');
  unmount();
  render(<Calendar />);
  expect(restored()).toBe('2028-03-20');
});

it.each([{ variant: 'publish' }, { dataSource: { type: 'history' as const } }, { isDocumentBlock: true }, { isDashboardWidget: true }])(
  'does not read or write a calendar date in non-standalone or historical context %j',
  (mode) => {
    mockAccount = 'owner';
    mockViewport = { workspaceId: 'ws', activeViewId: 'private-view', ...mode };
    const key = calendarAnchorKey('owner', 'ws', 'private-view')!;
    window.localStorage.setItem(key, '2026-03-21');
    render(<Calendar />);

    expect(screen.getByTestId('restored-calendar-date').textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Browse another day' }));
    expect(window.localStorage.getItem(key)).toBe('2026-03-21');
  }
);

it('rejects invalid or ambiguous serialized dates without rolling over into another month', () => {
  for (const invalid of ['2025-02-29', '2026-13-01', '2026-03-21T00:00:00Z', '1405-1-1']) {
    expect(parseCalendarAnchor(invalid)).toBeUndefined();
  }

  expect(formatCalendarAnchor(parseCalendarAnchor('2028-02-29')!)).toBe('2028-02-29');
});
