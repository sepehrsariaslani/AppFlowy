import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SidebarPageTabs } from '../SidebarPageTabs';

jest.mock('@/components/app/favorite', () => ({ Favorite: () => <div>Favorite pages</div> }));
jest.mock('@/components/app/SidebarRecents', () => ({ SidebarRecents: () => <div>Recent pages</div> }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa', dir: () => 'rtl' } }) }));

it('switches between favorites and recent pages with accessible RTL tabs', async () => {
  render(<SidebarPageTabs />);
  const favorites = screen.getByRole('tab', { name: 'sideBar.favorites' });
  const recent = screen.getByRole('tab', { name: 'recentPages' });

  expect(favorites.getAttribute('aria-selected')).toBe('true');
  expect(screen.getByText('Favorite pages')).toBeTruthy();
  expect(screen.queryByText('Recent pages')).toBeNull();

  fireEvent.mouseDown(recent, { button: 0 });
  expect(recent.getAttribute('aria-selected')).toBe('true');
  expect(screen.getByText('Recent pages')).toBeTruthy();
  expect(screen.queryByText('Favorite pages')).toBeNull();

  recent.focus();
  fireEvent.keyDown(recent, { key: 'Home' });
  await waitFor(() => expect(favorites.getAttribute('aria-selected')).toBe('true'));
});
