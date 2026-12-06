import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SignupOnboardingGate, readSignupDetails } from '../SignupOnboardingGate';
import { Role, UserWorkspaceInfo } from '@/application/types';

const mockGetUser = jest.fn();
const mockUpdateName = jest.fn();
const mockUpdateWorkspace = jest.fn();
const mockUpdateProfile = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/services/domains', () => ({
  UserService: {
    getCurrentRaw: (...args: unknown[]) => mockGetUser(...args),
    updateUserName: (...args: unknown[]) => mockUpdateName(...args),
    updateProfile: (...args: unknown[]) => mockUpdateProfile(...args),
  },
  WorkspaceService: { update: (...args: unknown[]) => mockUpdateWorkspace(...args) },
}));
jest.mock('@/application/session/token', () => ({
  getTokenParsed: () => ({ user: { id: 'user-1', user_metadata: { name: 'سارا', hambaft_onboarding: { version: 1, workspace_name: 'تیم من' } } } }),
}));

const workspaceInfo = {
  userId: 'user-1',
  selectedWorkspace: { id: 'workspace-1', name: 'Default', role: Role.Owner },
  workspaces: [{ id: 'workspace-1', name: 'Default', role: Role.Owner }],
} as UserWorkspaceInfo;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUser.mockResolvedValue({ uuid: 'user-1', uid: '7', metadata: {} });
  mockUpdateName.mockResolvedValue(undefined);
  mockUpdateWorkspace.mockResolvedValue(undefined);
  mockUpdateProfile.mockResolvedValue(undefined);
});

it('accepts only complete, bounded signup metadata', () => {
  expect(readSignupDetails({ name: ' Sara ', hambaft_onboarding: { version: 1, workspace_name: ' Team ' } })).toEqual({ name: 'Sara', workspaceName: 'Team' });
  expect(readSignupDetails({ name: 'Sara', hambaft_onboarding: { version: 1, workspace_name: ' ' } })).toBeNull();
  expect(readSignupDetails({ name: 'Sara', hambaft_onboarding: { version: 2, workspace_name: 'Team' } })).toBeNull();
});

it('does not mark onboarding complete when naming the workspace fails', async () => {
  mockUpdateWorkspace.mockRejectedValueOnce(new Error('unavailable'));
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  await waitFor(() => expect((screen.getByRole('button', { name: 'signUp.onboardingContinue' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 10000 });
  fireEvent.click(screen.getByRole('button', { name: 'signUp.onboardingContinue' }));
  await screen.findByRole('alert');
  expect(mockUpdateName).toHaveBeenCalledWith('سارا');
  expect(mockUpdateWorkspace).toHaveBeenCalledWith('workspace-1', { workspace_name: 'تیم من' });
  expect(mockUpdateProfile).not.toHaveBeenCalled();
});

it('does not change a workspace the user does not own', async () => {
  const guestInfo = { ...workspaceInfo, workspaces: [{ ...workspaceInfo.workspaces[0], role: Role.Guest }] };
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={guestInfo} />);
  await waitFor(() => expect((screen.getByRole('button', { name: 'signUp.onboardingContinue' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 10000 });
  fireEvent.click(screen.getByRole('button', { name: 'signUp.onboardingContinue' }));
  await screen.findByRole('alert');
  expect(mockUpdateName).not.toHaveBeenCalled();
  expect(mockUpdateWorkspace).not.toHaveBeenCalled();
});

it('does not prompt after completion stored on the profile', async () => {
  mockGetUser.mockResolvedValue({ uuid: 'user-1', uid: '7', metadata: { hambaft_onboarding_complete: true } });
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  await waitFor(() => expect(mockGetUser).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
