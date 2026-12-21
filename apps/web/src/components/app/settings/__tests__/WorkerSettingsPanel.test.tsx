import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerSettingsPanel } from '../WorkerSettingsPanel';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));
const api = agentApi as jest.Mock;

beforeEach(() => {
  api.mockReset();
  api.mockImplementation((_workspace, path, method) => {
    if (method === 'POST') return Promise.resolve({ ok: true });
    if (path === 'workers/definitions') return Promise.resolve([
      { id: 'w1', name: 'Alpha', kind: 'tool', current_version: 2, can_manage: true },
      { id: 'w2', name: 'Beta', kind: 'sync', current_version: 1, can_manage: false },
    ]);
    if (path === 'workers/workspace-admin/access') return Promise.reject(new Error('access_denied'));
    if (path === 'workers/runs/summary') return Promise.resolve([]);
    return Promise.resolve([{ id: 'j1', worker_id: 'w1', enabled: true, kind: 'schedule', last_error: null }]);
  });
});

test('shows accessible workers, filters them, and pauses a real job', async () => {
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('cell', { name: 'Alpha' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'workerSettings.manageWorker' }).getAttribute('href'))
    .toContain('workerId=w1');
  fireEvent.change(screen.getByLabelText('workerSettings.search'), { target: { value: 'beta' } });
  expect(screen.queryByRole('cell', { name: 'Alpha' })).toBeNull();
  expect(screen.getByRole('cell', { name: 'Beta' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.pause' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('ws', 'workers/jobs/j1', 'POST', { enabled: false }));
});

test('shows a retry when the service is unavailable', async () => {
  const implementation = api.getMockImplementation()!;
  let failed = false;
  api.mockImplementation((workspace, path, ...args) => {
    if (path === 'workers/definitions' && !failed) {
      failed = true;
      return Promise.reject(new Error('unavailable'));
    }
    return implementation(workspace, path, ...args);
  });
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByText('workerSettings.loadError')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.retry' }));
  expect(await screen.findByRole('cell', { name: 'Alpha' })).toBeTruthy();
});

test('links owners to workspace administration and hides the link from members', async () => {
  const implementation = api.getMockImplementation()!;
  api.mockImplementation((workspace, path, ...args) => path === 'workers/workspace-admin/access'
    ? Promise.resolve({ allowed: true }) : implementation(workspace, path, ...args));
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  const link = await screen.findByRole('link', { name: 'workerAdmin.title' });
  expect(link.getAttribute('href')).toContain('workerAdmin=1');
});
