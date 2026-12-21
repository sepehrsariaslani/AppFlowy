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
    return Promise.resolve([{ id: 'j1', worker_id: 'w1', enabled: true, kind: 'schedule', last_error: null }]);
  });
});

test('shows accessible workers, filters them, and pauses a real job', async () => {
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('cell', { name: 'Alpha' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('workerSettings.search'), { target: { value: 'beta' } });
  expect(screen.queryByRole('cell', { name: 'Alpha' })).toBeNull();
  expect(screen.getByRole('cell', { name: 'Beta' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.pause' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('ws', 'workers/jobs/j1', 'POST', { enabled: false }));
});

test('shows a retry when the service is unavailable', async () => {
  api.mockRejectedValueOnce(new Error('unavailable'));
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.retry' }));
  expect(await screen.findByRole('cell', { name: 'Alpha' })).toBeTruthy();
});
