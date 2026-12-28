import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import MobileFolder from './MobileFolder';

let language = 'fa';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language } }) }));
jest.mock('react-swipeable-views', () => ({ __esModule: true, default: ({ children, axis, animateHeight, className }: { children: React.ReactNode; axis: string; animateHeight?: boolean; className?: string }) => <div data-testid='page-tabs' data-axis={axis} data-auto-height={String(animateHeight === true)} className={className}>{children}</div> }));
jest.mock('@/components/_shared/scroller', () => ({ AFScroller: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
jest.mock('@/components/_shared/tabs/ViewTabs', () => ({ ViewTabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, ViewTab: ({ label }: { label: string }) => <span>{label}</span> }));
jest.mock('@/components/app/app.hooks', () => ({ useAppOutline: () => [], useAppViewId: () => 'page', useToView: () => jest.fn() }));
jest.mock('@/components/app/agents/navigation', () => ({ AgentSidebar: () => null, useAgentNav: () => ({ area: undefined }) }));
jest.mock('@/components/_shared/mobile-topbar/MobileMore', () => ({ __esModule: true, default: ({ onOpenSettings }: { onOpenSettings: () => void }) => <button onClick={onOpenSettings}>settings</button> }));
jest.mock('@/components/app/workspaces/MobileWorkspaces', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/app/calendar/CalendarNavButton', () => ({ CalendarNavButton: () => null }));
jest.mock('@/components/app/meetings/MeetingsNavButton', () => ({ MeetingsNavButton: () => null }));
jest.mock('@/components/app/library/LibraryNavButton', () => ({ LibraryNavButton: () => null }));
jest.mock('@/components/app/file-explorer/FileExplorerPage', () => ({ FileExplorerNavButton: ({ onNavigate }: { onNavigate: () => void }) => <button onClick={onNavigate}>files</button> }));
jest.mock('@/components/app/workspace-chat/WorkspaceChatNavButton', () => ({ WorkspaceChatNavButton: ({ onNavigate }: { onNavigate: () => void }) => <button onClick={onNavigate}>chat</button> }));
jest.mock('@/components/app/favorite/MobileFavorite', () => ({ __esModule: true, default: () => <div>favorites</div> }));
jest.mock('@/components/app/recent/MobileRecent', () => ({ __esModule: true, default: () => <div>recent</div> }));
jest.mock('src/components/_shared/mobile-outline/MobileOutline', () => ({ __esModule: true, default: () => <div>outline</div> }));

it.each([['fa', 'x-reverse'], ['en', 'x']])('uses the reading direction for %s page tabs', (locale, axis) => {
  language = locale;
  render(<MobileFolder onClose={jest.fn()} />);
  expect(screen.getByTestId('page-tabs').getAttribute('data-axis')).toBe(axis);
  expect(screen.getByTestId('page-tabs').getAttribute('data-auto-height')).toBe('false');
  expect(screen.getByTestId('page-tabs').className).toContain('shrink-0');
  expect(screen.getByTestId('mobile-folder-scroller').contains(screen.getByTestId('page-tabs'))).toBe(true);
  expect(screen.getByText('sideBar.recent')).toBeTruthy();
  expect(screen.getByText('sideBar.favorites')).toBeTruthy();
});

it('opens settings and closes navigation after selecting files or chat', () => {
  const onClose = jest.fn();
  const onOpenSettings = jest.fn();

  render(<MobileFolder onClose={onClose} onOpenSettings={onOpenSettings} />);
  fireEvent.click(screen.getByText('settings'));
  fireEvent.click(screen.getByText('files'));
  fireEvent.click(screen.getByText('chat'));
  expect(onOpenSettings).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(2);
});
