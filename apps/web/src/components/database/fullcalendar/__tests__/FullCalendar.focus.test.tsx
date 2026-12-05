import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { useContext } from 'react';

import { DatabaseContext } from '@/application/database-yjs/context';

import { Calendar } from '../FullCalendar';

let mockViewport: { isDocumentBlock?: boolean; embeddedHeight?: number; variant?: string; activeViewId?: string; navigateToRow?: jest.Mock } = {};
let mockNativeExtra: unknown = null;

jest.mock('@/application/database-yjs', () => ({ useDatabaseContext: () => mockViewport, useFieldsSelector: () => [] }));
jest.mock('@/components/database/components/cell/Cell', () => ({ Cell: () => null }));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: (enabled: boolean) => ({ extra: enabled ? mockNativeExtra : null }),
}));
jest.mock('@/utils/platform', () => ({ getPlatform: () => ({ isMobile: false }) }));
jest.mock('../CalendarUnsupportedPage', () => ({ CalendarUnsupportedPage: () => null }));
jest.mock('../StickyCalendarToolbar', () => ({ StickyCalendarToolbar: () => null }));
jest.mock('../StickyWeekHeader', () => ({ StickyWeekHeader: () => null }));
jest.mock('../CalendarContent', () => ({
  CalendarContent: () => {
    const context = useContext(DatabaseContext);

    return (
      <div>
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

afterEach(() => { cleanup(); mockViewport = {}; mockNativeExtra = null; });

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
