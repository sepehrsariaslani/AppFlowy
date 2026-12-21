import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerPicker } from '../WorkerPicker';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

const api = jest.mocked(agentApi);
const definition = {
  id: 'component-id', name: 'Team dashboard', kind: 'customBlock', current_version: 2,
  manifest: { databases: {}, placements: ['block'] },
};

beforeEach(() => jest.clearAllMocks());

it('explains a failed definition load and retries without showing it as a permission failure', async () => {
  api.mockRejectedValueOnce(new Error('temporary network error')).mockResolvedValueOnce([definition]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.definitionsUnavailable');
  expect(screen.queryByRole('combobox', { name: 'workerPlatform.component' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.retry' }));

  expect(await screen.findByRole('option', { name: 'Team dashboard' })).toBeTruthy();
  const select = screen.getByRole('combobox', { name: 'workerPlatform.component' });

  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect((select as HTMLSelectElement).disabled).toBe(false);
  expect(api).toHaveBeenCalledTimes(2);
});

it('shows the empty state only after a successful empty response', async () => {
  api.mockResolvedValueOnce([]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('workerPlatform.noDefinitions')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'workerPlatform.component' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'workerPlatform.describeWhatToBuild' })).toBeTruthy();
});

it('generates a block with the connected account model in place, then publishes and adds it', async () => {
  const pkg = {
    manifest:{ name:'Habit tracker',kind:'customBlock',entry:'index.tsx',databases:{} },
    files:{ 'index.tsx':'export default function HabitTracker() { return null; }' },
  };
  const onCreated = jest.fn();

  api.mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id:'default-model',isDefault:true }])
    .mockResolvedValueOnce(pkg)
    .mockResolvedValueOnce({ id:'published-id',version:1,digest:'digest' })
    .mockResolvedValueOnce({ id:'instance-id' });

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={onCreated} />);

  fireEvent.change(await screen.findByRole('textbox', { name:'workerPlatform.describeWhatToBuild' }), {
    target:{ value:'A habit tracker with daily checkboxes' },
  });
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.generateCustomDraft' }));

  expect(await screen.findByText('workerPlatform.generatedDraftReady')).toBeTruthy();
  expect(api.mock.calls[1][1]).toBe('models');
  expect(api.mock.calls[2][1]).toBe('worker-generation');
  expect(api.mock.calls[2][3]).toEqual({
    model:'default-model',prompt:'A habit tracker with daily checkboxes',kind:'customBlock',placement:'block',
  });
  expect(screen.getByRole('textbox', { name:'workerPlatform.reviewGeneratedCode' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('instance-id','Habit tracker'));
  expect(api.mock.calls[3][1]).toBe('workers/definitions');
  expect(api.mock.calls[3][2]).toBe('POST');
  expect(api.mock.calls[4][1]).toBe('workers/instances');
  expect(api.mock.calls[4][3]).toMatchObject({
    workerId:'published-id',version:1,targetType:'page',targetId:'page-id',placement:'block',
  });
});

it('keeps the AI creation path available when a published component already exists', async () => {
  api.mockResolvedValueOnce([definition]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  expect(await screen.findByRole('option', { name:'Team dashboard' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name:'workerPlatform.describeWhatToBuild' })).toBeTruthy();
  expect(screen.getByRole('combobox', { name:'workerPlatform.component' }).disabled).toBe(false);
});

it('shows the permission reason returned by the placement service', async () => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(Object.assign(new Error('worker_denied'), {
    code: 'worker_denied',
  }));

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  fireEvent.change(await screen.findByRole('combobox', { name: 'workerPlatform.component' }), {
    target: { value: definition.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.add' }));

  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.permissionUnavailable');
});

it('clears a revoked component selection and its stale error after refreshing the list', async () => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(Object.assign(new Error('worker_denied'), {
    code: 'worker_denied',
  })).mockResolvedValueOnce([]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  const select = await screen.findByRole('combobox', { name: 'workerPlatform.component' });

  fireEvent.change(select, { target: { value: definition.id } });
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.add' }));
  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.permissionUnavailable');

  fireEvent(window, new Event('focus'));
  await waitFor(() => {
    expect(api).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('combobox', { name:'workerPlatform.component' })).toBeNull();
  });
  expect(screen.queryByRole('option', { name: 'Team dashboard' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reuses the created instance when saving the placement fails', async () => {
  api.mockResolvedValueOnce([definition]).mockResolvedValueOnce({ id:'instance-id' });
  const onCreated = jest.fn().mockRejectedValueOnce(new Error('save failed')).mockResolvedValueOnce(undefined);
  const onClose = jest.fn();

  render(<WorkerPicker open onClose={onClose} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={onCreated} />);
  fireEvent.change(await screen.findByRole('combobox', { name:'workerPlatform.component' }),
    { target:{ value:'component-id' } });
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.add' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.add' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onCreated).toHaveBeenCalledTimes(2);
  expect(onCreated).toHaveBeenLastCalledWith('instance-id','Team dashboard');
  expect(api.mock.calls.filter(call => call[1] === 'workers/instances')).toHaveLength(1);
});

it('reuses the installation operation key after a lost response', async () => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(new Error('connection lost'))
    .mockResolvedValueOnce({ id:'instance-id' });
  const onCreated = jest.fn();
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={onCreated} />);
  fireEvent.change(await screen.findByRole('combobox', { name:'workerPlatform.component' }),
    { target:{ value:'component-id' } });
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.add' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.add' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  const calls = api.mock.calls.filter(call => call[1] === 'workers/instances');
  expect(calls).toHaveLength(2);
  expect(calls[0][3].idempotencyKey).toBeTruthy();
  expect(calls[1][3].idempotencyKey).toBe(calls[0][3].idempotencyKey);
});

it('finishes installation if the window regains focus during the request', async () => {
  let finish!: (value: { id: string }) => void;
  const pending = new Promise<{ id: string }>(resolve => { finish = resolve; });
  api.mockResolvedValueOnce([definition]).mockReturnValueOnce(pending).mockResolvedValueOnce([definition]);
  const onCreated = jest.fn();
  const onClose = jest.fn();
  render(<WorkerPicker open onClose={onClose} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={onCreated} />);
  fireEvent.change(await screen.findByRole('combobox', { name:'workerPlatform.component' }),
    { target:{ value:'component-id' } });
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.add' }));
  fireEvent.focus(window);
  finish({ id:'instance-id' });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onCreated).toHaveBeenCalledWith('instance-id','Team dashboard');
});
