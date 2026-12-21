import { fireEvent, render, screen } from '@testing-library/react';

import { AppHeader } from '../AppHeader';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/outline/outline.hooks', () => ({
  useOutlinePopover: () => ({
    openPopover: false,
    debounceClosePopover: jest.fn(),
    handleOpenPopover: jest.fn(),
    debounceOpenPopover: jest.fn(),
    handleClosePopover: jest.fn(),
  }),
}));
jest.mock('@/components/app/app.hooks', () => ({
  useAppRendered: () => false,
  useToView: () => jest.fn(),
  useBreadcrumb: () => [],
}));
jest.mock('@/components/app/header/LockedBadge', () => () => null);
jest.mock('@/components/app/recent/Recent', () => () => null);

it('opens and closes the ChatGPT side panel from the workspace header', () => {
  const onToggleAssistantPanel = jest.fn();

  render(<AppHeader
    drawerWidth={280}
    openDrawer
    onOpenDrawer={jest.fn()}
    onCloseDrawer={jest.fn()}
    assistantPanelOpen={false}
    onToggleAssistantPanel={onToggleAssistantPanel}
  />);

  const trigger = screen.getByRole('button', { name:'agentStudio.openAssistantPanel' });

  expect(trigger.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(trigger);
  expect(onToggleAssistantPanel).toHaveBeenCalledTimes(1);
});
