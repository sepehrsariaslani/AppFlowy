import { fireEvent, render, screen } from '@testing-library/react';

import { ThemeModeContext } from '@/components/main/useAppThemeMode';

import SideBarBottom from '../SideBarBottom';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => jest.fn() }));
jest.mock('@/components/app/hooks/useServerInfo', () => ({ useIsOfficialHosted: () => false }));
jest.mock('@/components/app/SidebarUpdates', () => ({ SidebarUpdates: () => null }));
jest.mock('@/components/quick-note', () => ({ QuickNote: () => null }));

it('shows a persistent accessible theme toggle at the bottom of the sidebar', () => {
  const setDark = jest.fn();
  const { rerender } = render(
    <ThemeModeContext.Provider value={{ isDark: false, setDark }}>
      <SideBarBottom showWorkspaceActions={false} />
    </ThemeModeContext.Provider>,
  );

  const darkModeButton = screen.getByRole('button', { name: 'settings.appearance.themeMode.dark' });

  expect(darkModeButton.getAttribute('data-testid')).toBe('sidebar-theme-toggle');
  fireEvent.click(darkModeButton);
  expect(setDark).toHaveBeenLastCalledWith(true);

  rerender(
    <ThemeModeContext.Provider value={{ isDark: true, setDark }}>
      <SideBarBottom showWorkspaceActions={false} />
    </ThemeModeContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'settings.appearance.themeMode.light' }));
  expect(setDark).toHaveBeenLastCalledWith(false);
});
