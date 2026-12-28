import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { UIVariant } from '@/application/types';
import MobileTopBar from './MobileTopBar';

let language = 'fa';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language } }),
}));
jest.mock('@mui/material', () => ({ IconButton: ({ children, ...props }: React.ComponentProps<'button'>) => <button {...props}>{children}</button> }));
jest.mock('@/components/_shared/mobile-drawer', () => ({
  MobileDrawer: ({ triggerNode, anchor, onOpen }: { triggerNode: React.ReactElement; anchor: string; onOpen: () => void }) => (
    <div data-testid={`drawer-${anchor}`}>{React.cloneElement(triggerNode, { onClick: onOpen })}</div>
  ),
}));
jest.mock('@/components/_shared/breadcrumb', () => ({ Breadcrumb: () => null }));
jest.mock('@/components/_shared/breadcrumb/withAppBreadcrumb', () => ({ withAppBreadcrumb: (component: React.ComponentType) => component }));
jest.mock('@/components/_shared/breadcrumb/withPublishBreadcrumb', () => ({ withPublishBreadcrumb: (component: React.ComponentType) => component }));
jest.mock('@/components/_shared/mobile-topbar/MobileFolder', () => () => null);
jest.mock('@/components/_shared/mobile-topbar/PublishMobileFolder', () => () => null);
jest.mock('@/components/_shared/more-actions/MoreActionsContent', () => () => null);
jest.mock('@/utils/platform', () => ({ getPlatform: () => ({ isMobile: true }) }));

it.each([['fa', 'left'], ['en', 'right']])('opens the %s workspace drawer on the physical right', (locale, anchor) => {
  language = locale;
  const onFolderOpenChange = jest.fn();

  render(<MobileTopBar variant={UIVariant.App} folderOpen={false} onFolderOpenChange={onFolderOpenChange} />);

  expect(screen.getByTestId(`drawer-${anchor}`)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.home' }));
  expect(onFolderOpenChange).toHaveBeenCalledWith(true);
});
