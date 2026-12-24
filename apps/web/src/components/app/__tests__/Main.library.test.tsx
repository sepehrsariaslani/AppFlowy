import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import Main from '../Main';

let mockSearch = 'library=1';
let mockViewId: string | undefined;

jest.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useParams: () => ({ viewId: mockViewId }),
  Outlet: () => <div data-testid='native-page' />,
}));
jest.mock('@/components/app/library/LibraryPage', () => ({ LibraryPage: () => <div data-testid='library-entry' /> }));
jest.mock('@/components/app/library/LibraryTableActions', () => ({
  LibraryTableActions: ({ children }: { children: ReactNode }) => <div data-testid='library-actions'>{children}</div>,
}));
jest.mock('@/components/app/agents/AgentStudio', () => ({ AgentStudio: () => null }));
jest.mock('@/components/app/calendar/WorkspaceCalendar', () => ({ WorkspaceCalendar: () => null }));
jest.mock('@/components/app/file-explorer/FileExplorerPage', () => ({ FileExplorerPage: () => null }));
jest.mock('@/components/app/mail/MailWorkspace', () => ({ MailWorkspace: () => null }));
jest.mock('@/components/app/meetings/MeetingsPage', () => ({ MeetingsPage: () => null }));
jest.mock('@/components/app/workspace-chat/WorkspaceChatPage', () => () => null);
jest.mock('@/components/workers/WorkerPreviewPage', () => ({ WorkerPreviewPage: () => null }));

it('renders the library entry and then the native database outlet', () => {
  mockSearch = 'library=1';
  mockViewId = undefined;
  const page = render(<Main />);

  expect(screen.getByTestId('library-entry')).toBeTruthy();
  page.unmount();
  mockSearch = 'library=1&nativeLibrary=1';
  mockViewId = 'native-view';
  render(<Main />);
  expect(screen.getByTestId('native-page')).toBeTruthy();
  expect(screen.getByTestId('library-actions')).toBeTruthy();
  expect(screen.queryByTestId('library-entry')).toBeNull();
});
