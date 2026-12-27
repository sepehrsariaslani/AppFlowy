import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

import MobileMore from './MobileMore';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ children, open }: { children: ReactNode; open: boolean }) => open ? <div>{children}</div> : null,
}));

it('opens shared settings and closes the mobile workspace menu', () => {
  const onClose = jest.fn();
  const onOpenSettings = jest.fn();

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <MobileMore onClose={onClose} onOpenSettings={onOpenSettings} />
  </MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'button.more' }));
  fireEvent.click(screen.getByRole('button', { name: 'web.settings' }));
  expect(onOpenSettings).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});
