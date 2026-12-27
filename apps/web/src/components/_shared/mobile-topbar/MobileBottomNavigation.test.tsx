import { act, fireEvent, render, screen } from '@testing-library/react';

import MobileBottomNavigation from './MobileBottomNavigation';

const mockUserWorkspaceInfo = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({
  useUserWorkspaceInfoOptional: () => mockUserWorkspaceInfo(),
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
    mockUserWorkspaceInfo.mockReturnValue({ selectedWorkspace: { role: 'Member' } });
  });

  it('shows workspace home, search, notifications, and page creation actions', () => {
    render(<MobileBottomNavigation onOpenHome={jest.fn()} />);

    expect(screen.getByRole('navigation', { name: 'mobileNavigation.navigation' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.search' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.notifications' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'mobileNavigation.newPage' })).toBeTruthy();
  });

  it('opens the existing workspace navigation from the home action', () => {
    const onOpenHome = jest.fn();

    render(<MobileBottomNavigation onOpenHome={onOpenHome} />);
    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.home' }));

    expect(onOpenHome).toHaveBeenCalledTimes(1);
  });

  it('hides page creation for guest workspaces', () => {
    mockUserWorkspaceInfo.mockReturnValue({ selectedWorkspace: { role: 'Guest' } });

    render(<MobileBottomNavigation onOpenHome={jest.fn()} />);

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
      render(<MobileBottomNavigation onOpenHome={jest.fn()} />);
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
