import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import NotificationPanel from '../NotificationPanel';
import type { UseNotificationsReturn } from '../useNotifications';

const mockError = jest.fn();
const mockSuccess = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: (...args: unknown[]) => mockError(...args), success: (...args: unknown[]) => mockSuccess(...args) } }));
jest.mock('../NotificationTab', () => ({ __esModule: true, default: () => <div>notification-tab</div> }));
jest.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => <button onClick={onClick}>{children}</button>,
}));

function hook(overrides: Partial<UseNotificationsReturn> = {}): UseNotificationsReturn {
  return {
    notifications: [], inboxNotifications: [], unreadNotifications: [], archivedNotifications: [], unreadCount: 0,
    hasLoaded: false, hasLoadError: true, isLoading: false, isLoadingMore: false, hasMoreInbox: false, hasMoreArchive: false,
    refresh: jest.fn(async () => undefined), loadMore: jest.fn(async () => undefined),
    markRead: jest.fn(async () => true), markAllRead: jest.fn(async () => true),
    archive: jest.fn(async () => true), archiveAll: jest.fn(async () => true), ...overrides,
  };
}

beforeEach(() => { mockError.mockClear(); mockSuccess.mockClear(); });

it('shows a retryable failure instead of an empty inbox when loading fails', () => {
  const state = hook();

  render(<NotificationPanel hook={state} onClose={() => undefined} />);
  expect(screen.getByRole('alert').textContent).toContain('settings.notifications.loadFailed');
  expect(screen.queryByText('notification-tab')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'settings.notifications.retry' }));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});

it('reports failure and never reports success when a server action fails', async () => {
  const state = hook({ hasLoadError: false, hasLoaded: true, markAllRead: jest.fn(async () => false) });

  render(<NotificationPanel hook={state} onClose={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: 'settings.notifications.settings.markAllAsRead' }));
  await waitFor(() => expect(mockError).toHaveBeenCalledWith('settings.notifications.actionFailed'));
  expect(mockSuccess).not.toHaveBeenCalled();
});
