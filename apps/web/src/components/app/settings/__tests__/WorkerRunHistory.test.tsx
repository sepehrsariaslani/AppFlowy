import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerRunHistory } from '../WorkerRunHistory';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa' } }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));
const api = agentApi as jest.Mock;
const run = { id: 'run-1', worker_id: 'worker-1', version: 2, status: 'completed',
  created_at: '2026-12-21T12:00:00Z', finished_at: '2026-12-21T12:01:00Z' };

beforeEach(() => {
  api.mockReset();
  api.mockImplementation((_workspace, path) => Promise.resolve(path === 'workers/runs/summary'
    ? [run] : { ...run, result: { count: 3 }, logs: [{ values: ['done'] }] }));
});

test('shows scoped summaries and loads results only when details are opened', async () => {
  render(<WorkerRunHistory workspaceId='ws' workers={[{ id: 'worker-1', name: 'Tasks' }]} />);
  expect(await screen.findByRole('cell', { name: /Tasks/ })).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'workerHistory.details' }));
  const dialog = await screen.findByRole('dialog');

  await waitFor(() => expect(within(dialog).getByText(/"count": 3/)).toBeTruthy());
  expect(within(dialog).getByText(/"done"/)).toBeTruthy();
  expect(api).toHaveBeenCalledWith('ws', 'workers/runs/run-1', 'GET', undefined, expect.any(AbortSignal));
});

test('keeps history failure independent and retries the summary', async () => {
  api.mockRejectedValueOnce(new Error('offline'));
  render(<WorkerRunHistory workspaceId='ws' workers={[]} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerHistory.refresh' }));
  expect(await screen.findByRole('button', { name: 'workerHistory.details' })).toBeTruthy();
});

test('shows rate-limited runs with their recorded retry information', async () => {
  api.mockImplementation((_workspace, path) => Promise.resolve(path === 'workers/runs/summary'
    ? [{ ...run, status:'rate_limited' }] : { ...run, status:'rate_limited',
      result:{error:'rate_limit_error',retryAfterSeconds:42},logs:[] }));
  render(<WorkerRunHistory workspaceId='ws' workers={[]} />);
  expect(await screen.findByText('workerHistory.rate_limited')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name:'workerHistory.details' }));
  expect(await screen.findByText(/"retryAfterSeconds": 42/)).toBeTruthy();
});
