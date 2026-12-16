import { fireEvent, render, screen } from '@testing-library/react';

import { Role } from '@/application/types';

import { WorkspaceChatNavButton } from '../WorkspaceChatNavButton';

const mockNavigate = jest.fn();
let mockWorkspaceRole: Role | undefined = Role.Member;
let mockSearchParams = new URLSearchParams();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams],
}));

jest.mock('@/components/app/app.hooks', () => ({
  useCurrentWorkspaceId: () => 'workspace-id',
  useUserWorkspaceInfo: () => ({ selectedWorkspace: { role: mockWorkspaceRole } }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWorkspaceRole = Role.Member;
  mockSearchParams = new URLSearchParams();
});

it('opens workspace messaging from the global sidebar navigation', () => {
  render(<WorkspaceChatNavButton />);

  fireEvent.click(screen.getByRole('button', { name: 'workspaceChat.nav' }));

  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace-id?workspaceChat=1');
});

it('keeps the item visible but disabled for guests with a localized hint', () => {
  mockWorkspaceRole = Role.Guest;

  render(<WorkspaceChatNavButton />);

  const button = screen.getByRole('button', { name: 'workspaceChat.nav' });

  expect(button.getAttribute('disabled')).toBe('');
  expect(button.title).toBe('workspaceChat.guestUnavailable');

  fireEvent.click(button);
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('marks workspace messaging active on its route', () => {
  mockSearchParams = new URLSearchParams('workspaceChat=1');

  render(<WorkspaceChatNavButton />);

  expect(screen.getByRole('button', { name: 'workspaceChat.nav' }).getAttribute('aria-current')).toBe('page');
});
