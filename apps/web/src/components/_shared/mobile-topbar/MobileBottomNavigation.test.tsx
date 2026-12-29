import { act, fireEvent, render, screen } from '@testing-library/react';

import MobileBottomNavigation from './MobileBottomNavigation';

const mockUserWorkspaceInfo = jest.fn();
const mockCurrentWorkspaceId = jest.fn();
const mockNavigate = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('@/components/app/app.hooks', () => ({
  useUserWorkspaceInfoOptional: () => mockUserWorkspaceInfo(),
  useCurrentWorkspaceIdOptional: () => mockCurrentWorkspaceId(),
}));
jest.mock('@/components/app/search', () => ({
  Search: () => <button aria-label='mobileNavigation.search'>search</button>,
}));
jest.mock('@/components/notifications', () => ({
  NotificationBell: () => <button aria-label='mobileNavigation.notifications'>notifications</button>,
}));
jest.mock('@/components/app/view-actions/NewPage', () => ({
  __esModule: true,
  default: () => <button aria-label='mobileNavigation.newPage'>new page</button>,
}));

describe('MobileBottomNavigation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentWorkspaceId.mockReturnValue('workspace');
    mockUserWorkspaceInfo.mockReturnValue({ selectedWorkspace: { role: 'Member' } });
  });

  it('shows workspace home, search, notifications, and page creation actions', () => {
    render(<MobileBottomNavigation onFolderOpenChange={jest.fn()} />);

    expect(screen.getByRole('navigation', { name: 'mobileNavigation.navigation' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.menu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.aiChat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.search' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.notifications' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.newPage' })).toBeTruthy();
  });

  it('toggles the workspace menu from the menu action', () => {
    const onFolderOpenChange = jest.fn();
    const view = render(<MobileBottomNavigation onFolderOpenChange={onFolderOpenChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.menu' }));
    expect(onFolderOpenChange).toHaveBeenLastCalledWith(true);

    view.rerender(<MobileBottomNavigation folderOpen onFolderOpenChange={onFolderOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.menu' }));

    expect(onFolderOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('opens a new AI chat and closes the workspace menu', () => {
    const onFolderOpenChange = jest.fn();

    render(<MobileBottomNavigation folderOpen onFolderOpenChange={onFolderOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.aiChat' }));

    expect(onFolderOpenChange).toHaveBeenCalledWith(false);
    expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?agents=chats&item=new');
  });

  it('keeps the navigation and each action fully rounded', () => {
    render(<MobileBottomNavigation onFolderOpenChange={jest.fn()} />);

    const navigation = screen.getByRole('navigation', { name: 'mobileNavigation.navigation' });

    expect(navigation.className).toContain('rounded-full');
    expect(navigation.className).toContain('[&_button]:rounded-full');
  });

  it('hides page creation for guest workspaces', () => {
    mockUserWorkspaceInfo.mockReturnValue({ selectedWorkspace: { role: 'Guest' } });

    render(<MobileBottomNavigation onFolderOpenChange={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'mobileNavigation.newPage' })).toBeNull();
  });

  it('hides the navigation while the on-screen keyboard reduces the visual viewport', () => {
    const previousVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const listeners = new Map<string, () => void>();
    const visualViewport = {
      height: window.innerHeight,
      scale: 1,
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    };

    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visualViewport });
    try {
      render(<MobileBottomNavigation onFolderOpenChange={jest.fn()} />);
      expect(screen.getByTestId('mobile-bottom-navigation')).toBeTruthy();

      visualViewport.height = window.innerHeight - 240;
      act(() => listeners.get('resize')?.());
      expect(screen.getByTestId('mobile-bottom-navigation').style.display).toBe('none');

      visualViewport.scale = 2;
      act(() => listeners.get('resize')?.());
      expect(screen.getByTestId('mobile-bottom-navigation').style.display).toBe('');

      visualViewport.height = (window.innerHeight - 240) / 2;
      act(() => listeners.get('resize')?.());
      expect(screen.getByTestId('mobile-bottom-navigation').style.display).toBe('none');

      visualViewport.scale = 1;
      visualViewport.height = window.innerHeight;
      act(() => listeners.get('resize')?.());
      expect(screen.getByTestId('mobile-bottom-navigation').style.display).toBe('');
    } finally {
      if (previousVisualViewport) Object.defineProperty(window, 'visualViewport', previousVisualViewport);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});
