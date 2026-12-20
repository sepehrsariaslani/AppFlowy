import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

import mockTranslations from '@/@types/translations/en.json';
import { agentApi } from '@/components/app/agents/api';

import { SearchConsolePanel } from '../SearchConsolePanel';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown>)?.[k], mockTranslations) ?? key,
    i18n: { resolvedLanguage: 'en' },
  }),
}));
jest.mock('@/components/app/agents/api', () => ({
  agentApi: jest.fn(),
  AgentError: class AgentError extends Error { code = 'unavailable'; },
}));
jest.mock('@/components/ui/calendar', () => ({ Calendar: () => null }));

const api = jest.mocked(agentApi);
const account = '12345678-1234-4234-8234-123456789abc';
let mockJobs: unknown[] = [];

configure({ asyncUtilTimeout: 15000 });
jest.setTimeout(60000);

beforeEach(() => {
  jest.clearAllMocks();
  mockJobs = [];
  Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: () => account });
  api.mockImplementation(async (_workspace, path, method) => {
    if (path === 'search-console/connections') return { available: true, connections: [{ id: account, name: 'me@example.test' }] };
    if (path === 'search-console/jobs' && method === 'POST') return { id: account };
    if (path === 'search-console/jobs') return mockJobs;
    if (path.endsWith('/sites')) return [{ property: 'sc-domain:example.test', permission: 'siteOwner' }];
    if (path.endsWith('/report')) return { start: '2025-01-01', end: '2025-01-28', next: null,
      rows: [{ keys: ['shoes'], clicks: 2, impressions: 4, ctr: 0.5, position: 3 }] };
    throw new Error('Unexpected request');
  });
});

it('links to the private space when table creation was interrupted', async () => {
  mockJobs = [{
    id: account, connectionId: account, enabled: false, requested: false, pausedReason: 'provision_failed',
    config: { property: 'sc-domain:example.test', tables: {}, progress: { spaceId: 'private-space', tables: {} } },
  }];
  render(<SearchConsolePanel workspaceId='workspace' />);
  const link = await screen.findByRole('link', { name: 'Open private space' });

  expect(link.getAttribute('href')).toBe('/app/workspace/private-space');
});

it('shows a report and only creates a sync after confirmation', async () => {
  render(<SearchConsolePanel workspaceId='workspace' />);
  await screen.findByText('sc-domain:example.test');
  fireEvent.click(screen.getByRole('button', { name: 'Show report' }));
  expect(await screen.findByText('shoes')).toBeTruthy();
  const create = screen.getByRole('button', { name: 'Create and run sync' });

  expect(create.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('I confirm sending this property’s data to the selected tables.'));
  expect(create.disabled).toBe(false);
  fireEvent.click(create);
  await waitFor(() => expect(api).toHaveBeenCalledWith('workspace', 'search-console/jobs', 'POST',
    expect.objectContaining({ connectionId: account, property: 'sc-domain:example.test', confirm: true,
      destination: { mode: 'new' }, daily: true })));
});

it('reports a blocked OAuth popup without requesting authorization', async () => {
  const open = jest.spyOn(window, 'open').mockReturnValue(null);

  render(<SearchConsolePanel workspaceId='workspace' />);
  const button = await screen.findByRole('button', { name: 'Connect Google account' });

  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe('Your browser blocked the connection window.');
  expect(api).not.toHaveBeenCalledWith('workspace', 'oauth/google-search-console', 'POST', expect.anything());
  open.mockRestore();
});

it('shows the specific safe reason returned by the Google OAuth callback', async () => {
  const popup = { closed: false, location: { href: '' }, close: jest.fn() } as unknown as Window;
  const open = jest.spyOn(window, 'open').mockReturnValue(popup);

  api.mockImplementation(async (_workspace, path) => {
    if (path === 'oauth/google-search-console') return { url: 'https://accounts.google.test/authorize' };
    if (path === 'search-console/connections') return { available: true, connections: [] };
    if (path === 'search-console/jobs') return [];
    throw new Error('Unexpected request');
  });

  render(<SearchConsolePanel workspaceId='workspace' />);
  const connect = await screen.findByRole('button', { name: 'Connect Google account' });

  await waitFor(() => expect((connect as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(connect);
  await waitFor(() => expect(api).toHaveBeenCalledWith('workspace', 'oauth/google-search-console', 'POST', { reconnectId: undefined }));
  fireEvent(window, new MessageEvent('message', { origin: window.location.origin, source: popup,
    data: { type: 'hambaft:search-console-oauth', ok: false, error: 'google_oauth_config' } }));

  expect((await screen.findByRole('alert')).textContent).toMatch(/OAuth client settings do not match Google/);
  open.mockRestore();
});

it('explains how to configure Google OAuth and copies the exact callback when unavailable', async () => {
  api.mockImplementation(async (_workspace, path) => {
    if (path === 'search-console/connections') return { available: false, connections: [] };
    if (path === 'search-console/jobs') return [];
    throw new Error('Unexpected request');
  });
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = jest.fn().mockResolvedValue(undefined);

  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<SearchConsolePanel workspaceId='workspace' />);

  const connectButton = await screen.findByRole('button', { name: 'Connect Google account' });

  expect((connectButton as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/workspace administrator needs to do this once/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open OAuth clients in Google Cloud' }).getAttribute('href'))
    .toBe('https://console.cloud.google.com/auth/clients');
  expect(screen.getByText(`${window.location.origin}/agent-api/oauth/callback`)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Copy callback address' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/agent-api/oauth/callback`));
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();

  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
  else Reflect.deleteProperty(navigator, 'clipboard');
});

it('sends explicit consent for shared or unverified destinations', async () => {
  render(<SearchConsolePanel workspaceId='workspace' />);
  await screen.findByText('sc-domain:example.test');
  fireEvent.click(screen.getByLabelText('I agree to send Google data to tables whose access is shared or cannot be verified.'));
  fireEvent.click(screen.getByLabelText('I confirm sending this property’s data to the selected tables.'));
  fireEvent.click(screen.getByRole('button', { name: 'Create and run sync' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('workspace', 'search-console/jobs', 'POST',
    expect.objectContaining({ sharedConfirmed: true })));
});
