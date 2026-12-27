import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import MobileWorkspaces from '../MobileWorkspaces';

const mockSwitchWorkspace = jest.fn();
const mockError = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: (...args: unknown[]) => mockError(...args) } }));
jest.mock('@/components/app/app.hooks', () => ({
  useAppOperations: () => ({ onChangeWorkspace: mockSwitchWorkspace }),
  useCurrentWorkspaceId: () => 'workspace-a',
  useUserWorkspaceInfo: () => ({ workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] }),
}));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUser: () => ({ email: 'user@example.com' }) }));
jest.mock('@/components/app/workspaces/CurrentWorkspace', () => ({ __esModule: true, default: () => <span>Workspace A</span> }));
jest.mock('@/components/app/workspaces/WorkspaceList', () => ({
  __esModule: true,
  default: ({ onChange }: { onChange: (id: string) => void }) => <button onClick={() => onChange('workspace-b')}>Workspace B</button>,
}));
jest.mock('@/components/_shared/mobile-drawer', () => ({
  MobileDrawer: ({ triggerNode, children, open, onOpen }: { triggerNode: React.ReactElement; children: React.ReactNode; open: boolean; onOpen: () => void }) => (
    <>{React.cloneElement(triggerNode, { onClick: onOpen })}{open && <div role='dialog'>{children}</div>}</>
  ),
}));

beforeEach(() => jest.clearAllMocks());

it('keeps the workspace picker open after a failed switch and permits retry', async () => {
  const onClose = jest.fn();

  mockSwitchWorkspace.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(undefined);
  render(<MobileWorkspaces onClose={onClose} />);
  const trigger = screen.getByRole('button', { name: 'workspace.menuTitle' });
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByText('Workspace B'));
  await waitFor(() => expect(mockError).toHaveBeenCalledWith('workspaceNavigation.switchFailed'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Workspace B'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(mockSwitchWorkspace).toHaveBeenCalledTimes(2);
});

it('does not start a second workspace switch while the first is pending', async () => {
  let resolve!: () => void;
  const pending = new Promise<void>((done) => { resolve = done; });
  const onClose = jest.fn();

  mockSwitchWorkspace.mockReturnValue(pending);
  render(<MobileWorkspaces onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'workspace.menuTitle' }));
  fireEvent.click(screen.getByText('Workspace B'));
  fireEvent.click(screen.getByText('Workspace B'));
  expect(mockSwitchWorkspace).toHaveBeenCalledTimes(1);
  await act(async () => { resolve(); await pending; });
  expect(onClose).toHaveBeenCalledTimes(1);
});
