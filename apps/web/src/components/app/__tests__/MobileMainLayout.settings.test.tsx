import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import MobileMainLayout from '../MobileMainLayout';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({
  useAppViewId: () => 'page',
  useViewErrorStatus: () => ({ deleted: false, noAccess: false, notFound: false }),
}));
jest.mock('@/components/_shared/scroller', () => ({ AFScroller: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
jest.mock('@/components/_shared/mobile-topbar/MobileTopBar', () => ({
  __esModule: true,
  default: ({ onOpenSettings }: { onOpenSettings: () => void }) => <button onClick={onOpenSettings}>open settings</button>,
}));
jest.mock('@/components/_shared/mobile-topbar/MobileBottomNavigation', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/app/settings/Settings', () => ({
  SettingsDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) => open ? <button onClick={onClose}>close settings</button> : null,
}));
jest.mock('@/components/app/compatibility/ClientCompatibilityBanner', () => ({ ClientCompatibilityBanner: () => null }));
jest.mock('@/components/app/Main', () => ({ __esModule: true, default: () => <div>page content</div> }));
jest.mock('@/components/error/PageHasBeenDeleted', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/error/RecordNotFound', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/error/SomethingError', () => ({ __esModule: true, default: () => null }));

it('opens and closes the shared settings dialog from the mobile menu', async () => {
  render(<MobileMainLayout />);

  fireEvent.click(await screen.findByText('open settings'));
  fireEvent.click(await screen.findByText('close settings'));
  expect(screen.queryByText('close settings')).toBeNull();
  expect(screen.getByText('page content')).toBeTruthy();
});
