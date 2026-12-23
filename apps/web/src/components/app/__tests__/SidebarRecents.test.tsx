import { fireEvent, render, screen } from '@testing-library/react';

import { SidebarRecents } from '../SidebarRecents';

const mockToView = jest.fn();
const mockViews = [
  { view_id: 'old', name: 'Old page', last_viewed_at: '2026-01-01T00:00:00Z' },
  { view_id: 'new', name: 'صفحه جدید', last_viewed_at: '2026-12-01T00:00:00Z' },
];
jest.mock('@/components/_shared/view-icon/PageIcon', () => ({ __esModule: true, default: () => <span /> }));
jest.mock('@/components/app/app.hooks', () => ({ useSidebarSelectedViewId: () => 'new' }));
jest.mock('@/components/app/favorite/useFavoriteNavigation', () => ({ useFavoriteNavigation: () => mockToView }));
jest.mock('@/components/app/recent/useRecent', () => ({ useRecent: () => ({ views: mockViews }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('shows actual recent pages in order, highlights the current page and opens it', () => {
  render(<SidebarRecents />);
  const buttons = screen.getAllByRole('button');

  expect(buttons.map((button) => button.textContent)).toEqual(['صفحه جدید', 'Old page']);
  expect(buttons[0].getAttribute('aria-current')).toBe('page');
  expect(buttons[0].querySelector('[dir=auto]')).not.toBeNull();
  fireEvent.click(buttons[1]);
  expect(mockToView).toHaveBeenCalledWith('old');
});

it('shows a localized empty state in the tab', () => {
  const { rerender } = render(<SidebarRecents embedded />);
  const saved = mockViews.splice(0);
  try {
    rerender(<SidebarRecents embedded />);
    expect(screen.getByText('sideBar.emptyRecent')).toBeTruthy();
  } finally {
    mockViews.push(...saved);
  }
});

it('shows additional recent pages on request', () => {
  const extra = Array.from({ length: 8 }, (_, index) => ({
    view_id: `extra-${index}`, name: `Page ${index}`, last_viewed_at: '2025-01-01T00:00:00Z',
  }));
  mockViews.push(...extra);
  try {
    render(<SidebarRecents embedded />);
    expect(screen.getAllByRole('button')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: 'button.more' }));
    expect(screen.getAllByRole('button')).toHaveLength(10);
  } finally {
    mockViews.splice(-extra.length);
  }
});
