import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { Favorite } from '../Favorite';

const mockLoad = jest.fn();
const mockNavigate = jest.fn();
let mockFavorites: Array<{ view_id: string; name: string; is_pinned?: boolean }> | undefined;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({
  useAppFavorites: () => ({ favoriteViews: mockFavorites, loadFavoriteViews: mockLoad }),
  useSidebarSelectedViewId: () => 'pinned',
  useAIEnabled: () => true,
}));
jest.mock('../useFavoriteNavigation', () => ({ useFavoriteNavigation: () => mockNavigate }));
jest.mock('@/components/_shared/outline/OutlineItem', () => ({
  __esModule: true,
  default: ({ view, navigateToView }: { view: { view_id: string; name: string }; navigateToView: (id: string) => void }) =>
    <button onClick={() => navigateToView(view.view_id)}>{view.name}</button>,
}));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? <div>{children}</div> : null,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFavorites = [
    { view_id: 'pinned', name: 'Pinned', is_pinned: true },
    { view_id: 'unpinned', name: 'Other', is_pinned: false },
  ];
});

it('keeps pinned and other favorites accessible in the tab', async () => {
  render(<Favorite embedded />);
  expect(mockLoad).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
  expect(mockNavigate).toHaveBeenCalledWith('pinned');
  fireEvent.click(screen.getByRole('button', { name: 'button.more' }));
  fireEvent.click(screen.getByRole('button', { name: 'Other' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Other' })).toBeNull());
  expect(mockNavigate).toHaveBeenCalledWith('unpinned');
});

it('shows a localized empty state after loading', () => {
  mockFavorites = [];
  render(<Favorite embedded />);
  expect(screen.getByText('sideBar.emptyFavorite')).toBeTruthy();
});
