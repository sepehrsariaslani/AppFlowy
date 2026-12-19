import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SignupOnboardingGate, readSignupDetails } from '../SignupOnboardingGate';
import { Role, UserWorkspaceInfo } from '@/application/types';

const mockGetUser = jest.fn();
const mockUpdateName = jest.fn();
const mockUpdateWorkspace = jest.fn();
const mockUpdateProfile = jest.fn();
let mockTokenUserId = 'user-1';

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
  getTokenParsed: () => ({ user: { id: mockTokenUserId, user_metadata: { name: 'سارا', hambaft_onboarding: { version: 1, workspace_name: 'تیم من' } } } }),
}));

const workspaceInfo = {
  userId: 'user-1',
  selectedWorkspace: { id: 'workspace-1', name: 'Default', role: Role.Owner },
  workspaces: [{ id: 'workspace-1', name: 'Default', role: Role.Owner }],
} as UserWorkspaceInfo;

beforeEach(() => {
  jest.clearAllMocks();
  mockTokenUserId = 'user-1';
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

it('does not write when workspace information belongs to another account', async () => {
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={{ ...workspaceInfo, userId: 'other-user' }} />);
  await waitFor(() => expect((screen.getByRole('button', { name: 'signUp.onboardingContinue' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 10000 });
  fireEvent.click(screen.getByRole('button', { name: 'signUp.onboardingContinue' }));
  await screen.findByRole('alert');
  expect(mockUpdateName).not.toHaveBeenCalled();
  expect(mockUpdateWorkspace).not.toHaveBeenCalled();
  expect(mockUpdateProfile).not.toHaveBeenCalled();
});

it('shows a retry error when the loaded profile belongs to another account', async () => {
  mockGetUser.mockResolvedValue({ uuid: 'other-user', uid: '8', metadata: {} });
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'button.retry' })).toBeTruthy();
  expect(mockUpdateName).not.toHaveBeenCalled();
});

it('does not rename the workspace if the account changes during profile update', async () => {
  let finishUpdate!: () => void;
  mockUpdateName.mockReturnValueOnce(new Promise<void>((resolve) => { finishUpdate = resolve; }));
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  await waitFor(() => expect((screen.getByRole('button', { name: 'signUp.onboardingContinue' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 10000 });
  fireEvent.click(screen.getByRole('button', { name: 'signUp.onboardingContinue' }));
  await waitFor(() => expect(mockUpdateName).toHaveBeenCalled());
  mockTokenUserId = 'other-user';
  finishUpdate();
  await screen.findByRole('alert');
  expect(mockUpdateWorkspace).not.toHaveBeenCalled();
  expect(mockUpdateProfile).not.toHaveBeenCalled();
});

it('never shows the setup form while checking a completed account', async () => {
  let finishCheck!: (profile: unknown) => void;
  mockGetUser.mockReturnValueOnce(new Promise((resolve) => { finishCheck = resolve; }));
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  expect(mockGetUser).toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => finishCheck({ uuid: 'user-1', uid: '7', metadata: { hambaft_onboarding_complete: true } }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('shows setup only after the profile confirms it is needed', async () => {
  let finishCheck!: (profile: unknown) => void;
  mockGetUser.mockReturnValueOnce(new Promise((resolve) => { finishCheck = resolve; }));
  render(<SignupOnboardingGate isAuthenticated workspaceInfo={workspaceInfo} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => finishCheck({ uuid: 'user-1', uid: '7', metadata: {} }));
  expect(screen.getByRole('dialog')).toBeTruthy();
});
