import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerSettingsPanel } from '../WorkerSettingsPanel';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));
jest.mock('@/components/workers/WorkerStudioDialog', () => ({
  WorkerStudioSurface: ({ workerId, workspaceAdmin, embedded, onDirtyChange, onManageAI }: {
    workerId?: string; workspaceAdmin?: boolean; embedded?: boolean;
    onDirtyChange?: (dirty: boolean) => void; onManageAI: () => void;
  }) => <div data-testid='studio-surface' data-worker={workerId ?? 'new'} data-admin={String(!!workspaceAdmin)}
    data-embedded={String(!!embedded)}>
    <button onClick={() => onDirtyChange?.(true)}>dirty</button>
    <button onClick={onManageAI}>manage AI</button>
    <input aria-label='draft' />
  </div>,
}));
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
    if (path === 'workers/creation-access') return Promise.resolve({ canCreate: true });
    if (path === 'workers/runs/summary') return Promise.resolve([]);
    return Promise.resolve([{ id: 'j1', worker_id: 'w1', enabled: true, kind: 'schedule', last_error: null }]);
  });
});

test('creation is unavailable when the workspace denies it or the access check fails', async () => {
  const implementation = api.getMockImplementation()!;
  let unavailable = false;

  api.mockImplementation((workspace, path, ...args) => path === 'workers/creation-access'
    ? unavailable ? Promise.reject(new Error('unavailable')) : Promise.resolve({ canCreate: false })
    : implementation(workspace, path, ...args));
  const { unmount } = render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);

  expect(await screen.findByText('workerCreation.denied')).toBeTruthy();
  expect(screen.getByRole('button', { name:'workerSettings.createWorker' })).toHaveProperty('disabled',true);
  unmount();
  unavailable = true;
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByText('workerCreation.loadError')).toBeTruthy();
  expect(screen.getByRole('button', { name:'workerSettings.createWorker' })).toHaveProperty('disabled',true);
});

afterEach(() => jest.restoreAllMocks());

test('shows accessible workers, filters them, and pauses a real job', async () => {
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('cell', { name: 'Alpha' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'workerSettings.manageWorker' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'workerSettings.manageWorker' })).toBeNull();
  fireEvent.change(screen.getByLabelText('workerSettings.search'), { target: { value: 'beta' } });
  expect(screen.queryByRole('cell', { name: 'Alpha' })).toBeNull();
  expect(screen.getByRole('cell', { name: 'Beta' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.pause' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('ws', 'workers/jobs/j1', 'POST', { enabled: false }));
});

test('groups project capabilities into one workspace row and opens the project editor', async () => {
  const implementation = api.getMockImplementation()!;

  api.mockImplementation((workspace, path, ...args) => path === 'workers/definitions' ? Promise.resolve([
    {id:'c1',name:'CRM · lookup',kind:'tool',current_version:4,can_manage:true,project_id:'p1',project_name:'CRM',project_version:2},
    {id:'c2',name:'CRM · events',kind:'webhook',current_version:4,can_manage:true,project_id:'p1',project_name:'CRM',project_version:2},
  ]) : implementation(workspace, path, ...args));
  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('cell', {name:'CRM'})).toBeTruthy();
  expect(screen.getAllByRole('button', {name:'workerSettings.manageWorker'})).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', {name:'workerSettings.manageWorker'}));
  expect(screen.getByTestId('studio-surface').getAttribute('data-worker')).toBe('c1');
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

test('opens worker settings in place and retains drafts when returning to the list', async () => {
  const manageAI = jest.fn();

  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={manageAI} />);
  fireEvent.click(await screen.findByRole('button', { name: 'workerSettings.manageWorker' }));
  const surface = screen.getByTestId('studio-surface');

  expect(surface.getAttribute('data-worker')).toBe('w1');
  expect(surface.getAttribute('data-embedded')).toBe('true');
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'unfinished' } });
  fireEvent.click(screen.getByRole('button',{name:'workerSettings.backToWorkers'}));
  fireEvent.click(await screen.findByRole('button',{name:'workerSettings.manageWorker'}));
  expect(screen.getByLabelText('draft')).toHaveProperty('value','unfinished');
  fireEvent.click(screen.getByRole('button', { name: 'manage AI' }));
  expect(manageAI).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'workerSettings.adminTab' })).toBeNull();
});

test('opens a dedicated worker page with its details and restores list focus', async () => {
  const onDetailChange = jest.fn();

  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} onDetailChange={onDetailChange} />);
  fireEvent.click(await screen.findByRole('button', { name:'workerSettings.manageWorker' }));
  const heading = screen.getByRole('heading', { name:'workerSettings.detailTitle' });

  expect(document.activeElement).toBe(heading);
  expect(screen.getByText('workerSettings.version')).toBeTruthy();
  expect(screen.getByText('2')).toBeTruthy();
  expect(onDetailChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name:'workerSettings.backToWorkers' }));
  expect(onDetailChange).toHaveBeenLastCalledWith(false);
  expect(document.activeElement).toBe(screen.getByRole('button', { name:'workerSettings.manageWorker' }));
});

test('only owners get workspace controls and replacing a dirty editor requires consent', async () => {
  const implementation = api.getMockImplementation()!;

  api.mockImplementation((workspace, path, ...args) => path === 'workers/workspace-admin/access'
    ? Promise.resolve({ allowed: true }) : implementation(workspace, path, ...args));
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);

  render(<WorkerSettingsPanel workspaceId='ws' onManageAIAccount={jest.fn()} />);
  expect(await screen.findByRole('button', { name: 'workerSettings.adminTab' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'workerSettings.manageWorker' }));
  fireEvent.click(screen.getByRole('button', { name: 'dirty' }));
  fireEvent.click(screen.getByRole('button',{name:'workerSettings.backToWorkers'}));
  fireEvent.click(await screen.findByRole('button', { name: 'workerSettings.createWorker' }));
  expect(confirm).toHaveBeenCalledWith('workerSettings.replaceEditorNotice');
  expect(screen.getByTestId('studio-surface').getAttribute('data-worker')).toBe('w1');
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'workerSettings.createWorker' }));
  expect(screen.getByTestId('studio-surface').getAttribute('data-worker')).toBe('new');
  fireEvent.click(screen.getByRole('button',{name:'workerSettings.backToWorkers'}));
  fireEvent.click(screen.getByRole('button',{name:'workerSettings.adminTab'}));
  expect(screen.getAllByTestId('studio-surface').some(surface => surface.getAttribute('data-admin') === 'true')).toBe(true);
});
