import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerPicker } from '../WorkerPicker';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));
jest.mock('../WorkerFrame', () => {
  const React = jest.requireActual('react') as typeof import('react');

  return { WorkerFrame: ({ placement, rowId }: { placement: string; rowId?: string }) =>
    React.createElement('div',{ 'data-testid':'worker-frame','data-placement':placement,'data-row-id':rowId }) };
});

const api = jest.mocked(agentApi);
const definition = {
  id: 'component-id', name: 'Team dashboard', kind: 'customBlock', current_version: 2,
  manifest: { databases: {}, placements: ['block'] },
};

beforeEach(() => jest.clearAllMocks());

it('restores and saves a versioned custom page draft', async () => {
  const source = JSON.stringify({ manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Customers() {}'} });
  const data = { source,prompt:'Customers',bindings:{},pages:{},properties:{} };

  api.mockResolvedValueOnce([]).mockResolvedValueOnce({ revision:3,data }).mockResolvedValueOnce({ revision:4,data });
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  await screen.findByText('workerPlatform.noDefinitions');
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.loadDraft'}));
  expect(await screen.findByText('workerPlatform.draftRestored')).toBeTruthy();
  expect(screen.getByRole('textbox', {name:'workerPlatform.reviewGeneratedCode'}).value).toBe(source);
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.saveDraft'}));
  expect(await screen.findByText('workerPlatform.draftSaved')).toBeTruthy();
  expect(api.mock.calls[2][1]).toBe('workers/page-drafts/page-id');
  expect(api.mock.calls[2][3]).toEqual({expectedRevision:3,data});
});

it('does not overwrite an existing draft that was not loaded', async () => {
  const pkg = { manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Customers() {}'} };

  api.mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'model'}]).mockResolvedValueOnce(pkg)
    .mockResolvedValueOnce({revision:1,data:{source:'existing'}});
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  fireEvent.change(await screen.findByRole('textbox', {name:'workerPlatform.describeWhatToBuild'}),
    {target:{value:'Customers'}});
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.generateCustomDraft'}));
  await screen.findByText('workerPlatform.generatedDraftReady');
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.saveDraft'}));
  expect(await screen.findByText('workerPlatform.draftConflict')).toBeTruthy();
  expect(api.mock.calls.filter(call => call[2] === 'PUT')).toHaveLength(0);
});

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

it('generates a block with the connected account model in place, then publishes and adds it', async () => {
  const pkg = {
    manifest:{ name:'Habit tracker',kind:'customBlock',entry:'index.tsx',databases:{},pages:{current:'read'} },
    files:{ 'index.tsx':'export default function HabitTracker() { return null; }' },
  };
  const onCreated = jest.fn();

  api.mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id:'default-model',isDefault:true }])
    .mockResolvedValueOnce(pkg)
    .mockResolvedValueOnce({ id:'preview-id' })
    .mockResolvedValueOnce({ id:'preview-id-2' })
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
  expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.previewDraft' }));
  await waitFor(() => expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(false));
  expect(api.mock.calls[3][1]).toBe('workers/previews');
  expect(api.mock.calls[3][3]).toMatchObject({
    targetType:'page',targetId:'page-id',placement:'block',bindings:{},
    configuration:{ pages:{ current:'page-id' },properties:{} },
  });
  expect(screen.getByTestId('worker-frame').getAttribute('data-placement')).toBe('block');

  fireEvent.change(screen.getByRole('textbox', { name:'workerPlatform.reviewGeneratedCode' }), {
    target:{ value:JSON.stringify(pkg,null,2) + '\n' },
  });
  expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.refreshPreview' }));
  await waitFor(() => expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(false));
  expect(api.mock.calls[4][1]).toBe('workers/previews');

  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('instance-id','Habit tracker'));
  expect(api.mock.calls[5][1]).toBe('workers/definitions');
  expect(api.mock.calls[5][2]).toBe('POST');
  expect(api.mock.calls[6][1]).toBe('workers/instances');
  expect(api.mock.calls[6][3]).toMatchObject({
    workerId:'published-id',version:1,targetType:'page',targetId:'page-id',placement:'block',
  });
});

it.each([
  { kind:'customView' as const,placement:'view' as const,targetType:'database' as const,targetId:'database-id' },
  { kind:'customPage' as const,placement:'page' as const,targetType:'page' as const,targetId:'page-id' },
  { kind:'customView' as const,placement:'row' as const,targetType:'database' as const,targetId:'database-id',rowId:'row-id' },
])('keeps AI drafts bound to the current $placement placement', async ({ kind,placement,targetType,targetId,rowId }) => {
  const pkg = {
    manifest:{ name:'Current placement',kind,entry:'index.tsx',placements:[placement],databases:{} },
    files:{ 'index.tsx':'export default function CurrentPlacement() { return null; }' },
  };

  api.mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id:'model' }])
    .mockResolvedValueOnce(pkg)
    .mockResolvedValueOnce({ id:'preview-id' });

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind={kind} placement={placement}
    targetType={targetType} targetId={targetId} rowId={rowId} onCreated={jest.fn()} />);

  fireEvent.change(await screen.findByRole('textbox', { name:'workerPlatform.describeWhatToBuild' }), {
    target:{ value:'Create an interface for this location' },
  });
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.generateCustomDraft' }));
  expect(await screen.findByText('workerPlatform.generatedDraftReady')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.previewDraft' }));
  await waitFor(() => expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(false));

  expect(api.mock.calls[2][3]).toMatchObject({ kind,placement });
  expect(api.mock.calls[3][3]).toMatchObject({ targetType,targetId,placement });
  expect(screen.getByTestId('worker-frame').getAttribute('data-placement')).toBe(placement);
  expect(screen.getByTestId('worker-frame').getAttribute('data-row-id')).toBe(rowId ?? null);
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
