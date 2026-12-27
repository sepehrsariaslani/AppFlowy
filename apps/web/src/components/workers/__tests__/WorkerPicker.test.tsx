import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi, streamRun } from '@/components/app/agents/api';

import { WorkerPicker } from '../WorkerPicker';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'ltr', language: 'en' } }) }));
jest.mock('@mui/material/Drawer', () => ({ children }: { children: React.ReactNode }) => <div>{children}</div>);
let mockGeneratedPackage: unknown;
jest.mock('@/components/app/agents/AgentStudio', () => ({
  ChatGptControls:() => null,
  ComponentBuilderChat:({builder}: {builder:{onPackage:(value:unknown)=>void; result?:React.ReactNode}}) =>
    <><button type='button' onClick={() => builder.onPackage(mockGeneratedPackage)}>Generate in chat</button>{builder.result}</>,
}));
jest.mock('@/components/app/agents/ChatGPTModelSelector', () => ({
  getChatGPTModelSelectorLabels:() => ({}),
  ChatGPTModelSelector:({selectedModel,modelOptions,onModelChange}: {
    selectedModel:string; modelOptions:Array<{value:string;label:string}>; onModelChange:(value:string)=>void;
  }) => <select aria-label='model' value={selectedModel} onChange={event => onModelChange(event.target.value)}>
    {modelOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>,
}));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn(), streamRun: jest.fn(),
  AgentError:class AgentError extends Error { constructor(public code:string, _retry?:number, public diagnostic?:string) { super(code); } },
}));
jest.mock('../WorkerResourcePicker', () => ({ WorkerResourcePicker: ({type,onChange}: {
  type:string; onChange?:(value:string)=>void;
}) => type==='database' ? <button type='button' onClick={()=>onChange?.('database-id')}>Bind database</button> : null }));
jest.mock('../WorkerFrame', () => {
  const React = jest.requireActual('react') as typeof import('react');

  return { WorkerFrame: ({ placement, rowId,onPreviewCall }: { placement: string; rowId?: string;
    onPreviewCall?:(outcome:{method:string;binding:string;requestId:number;status:'error';code:'worker_denied';requiredAccess:'read'})=>void }) =>
    React.createElement(React.Fragment,null,
      React.createElement('div',{ 'data-testid':'worker-frame','data-placement':placement,'data-row-id':rowId }),
      React.createElement('button',{type:'button',onClick:()=>onPreviewCall?.({method:'database.query',binding:'source',requestId:1,
        status:'error',code:'worker_denied',requiredAccess:'read'})},'Simulate denied read')) };
});

const api = jest.mocked(agentApi);
const stream = jest.mocked(streamRun);

configure({asyncUtilTimeout:15000});
jest.setTimeout(120000);
const definition = {
  id: 'component-id', name: 'Team dashboard', kind: 'customBlock', current_version: 2,
  manifest: { databases: {}, placements: ['block'] },
};

beforeEach(() => { api.mockReset(); stream.mockReset(); });

it('preselects a block command without installing it before confirmation',async () => {
  api.mockImplementation(async (_workspace,path) => {
    if (path==='workers/definitions') return [{...definition,manifest:{databases:{},placements:['block'],
      block:{name:'Customer list',slashCommand:'customers'}}}] as never;
    throw new Error(path);
  });
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page' initialDefinitionId='component-id' onCreated={jest.fn()} />);
  await waitFor(()=>expect(screen.getByRole('combobox').value).toBe('component-id'));
  expect(screen.getByRole('option',{name:'Customer list'})).toBeTruthy();
  expect(api.mock.calls.every(([,path])=>path==='workers/definitions')).toBe(true);
});

it('closes the panel while a preview is pending without cancelling the chat',async () => {
  const onClose=jest.fn();
  mockGeneratedPackage={manifest:{name:'Block',kind:'customBlock',entry:'index.tsx',databases:{}},
    files:{'index.tsx':'export default function Block() { return null; }'}};
  api.mockImplementation(async (_workspace,path) => {
    if (path==='workers/definitions' || path==='models') return [] as never;
    if (path.startsWith('workers/component-drafts/')) return null as never;
    if (path==='workers/previews') return await new Promise<never>(() => {});
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page' onClose={onClose} workspaceId='workspace'
    kind='customBlock' targetType='page' targetId='page' onCreated={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  await waitFor(() => expect(api.mock.calls.some(call=>call[1]==='workers/previews')).toBe(true));
  fireEvent.click(screen.getByRole('button',{name:'button.close'}));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(api.mock.calls.some(call=>String(call[1]).includes('/cancel'))).toBe(false);
},120000);

it('uses the shared chat to revise a block and requires preview and confirmation before publishing',async () => {
  const pkg={manifest:{name:'Habit tracker',kind:'customBlock',entry:'index.tsx',databases:{}},
    files:{'index.tsx':'export default function Block() { return null; }','style.css':'p { color: red; }'}};
  const onCreated=jest.fn();
  mockGeneratedPackage=pkg;
  api.mockImplementation(async (_workspace,path,method) => {
    if (path.startsWith('workers/component-drafts/')) return (method==='PUT' ? {revision:1} : null) as never;
    if (path==='workers/definitions' && method!=='POST') return [] as never;
    if (path==='workers/previews') return {id:'preview'} as never;
    if (path==='workers/definitions' && method==='POST') return {id:'definition',version:1} as never;
    if (path==='workers/instances') return {id:'instance'} as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page' onClose={jest.fn()} workspaceId='workspace'
    kind='customBlock' targetType='page' targetId='page' onCreated={onCreated} />);
  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  await screen.findByTestId('worker-frame');
  expect(screen.queryByLabelText('workerRecovery.fileContent')).toBeNull();
  fireEvent.click(screen.getByText('workerRecovery.settings'));
  fireEvent.click(screen.getByText('workerRecovery.files'));
  expect(screen.getByText('style.css')).toBeTruthy();
  expect(screen.queryByLabelText('workerRecovery.fileContent')).toBeNull();
  mockGeneratedPackage={...pkg,files:{...pkg.files,'style.css':'p { color: blue; }'}};
  fireEvent.click(screen.getByRole('button',{name:'Generate in chat'}));
  await waitFor(()=>expect(api.mock.calls.filter(call=>call[1]==='workers/previews')).toHaveLength(2));
  await screen.findByTestId('worker-frame');
  expect(api.mock.calls.filter(call => call[1]==='workers/previews')[1][3]).toMatchObject({
    package:{files:{'style.css':'p { color: blue; }'}},
  });
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.publishAndAdd'}));
  expect(api.mock.calls.some(call => call[1]==='workers/definitions' && call[2]==='POST')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'button.confirm'}));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('instance','Habit tracker'));
},120000);

it('shows a real preview binding denial and blocks publishing until the preview is refreshed',async()=>{
  mockGeneratedPackage={manifest:{name:'Data block',kind:'customBlock',entry:'index.tsx',databases:{source:'read'}},
    files:{'index.tsx':'export default function Block() { return null; }'}};
  api.mockImplementation(async (_workspace,path,_method)=>{
    if (path==='workers/definitions' || path==='models') return [] as never;
    if (path.startsWith('workers/component-drafts/')) return null as never;
    if (path==='workers/previews') return {id:'preview'} as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page' onClose={jest.fn()} workspaceId='workspace'
    kind='customBlock' targetType='page' targetId='page' onCreated={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  fireEvent.click(await screen.findByRole('button',{name:'Bind database'}));
  await screen.findByTestId('worker-frame');
  fireEvent.click(screen.getByRole('button',{name:'Simulate denied read'}));
  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.previewAccessDenied');
  expect(screen.queryByRole('button',{name:'workerPlatform.publishAndAdd'})).toBeNull();
  expect(api.mock.calls.some(call=>call[1]==='workers/definitions' && call[2]==='POST')).toBe(false);
},120000);

it('repairs a compilation failure and previews the repaired block before publishing',async()=>{
  const {AgentError}=jest.requireMock('@/components/app/agents/api') as {AgentError:new(code:string,retry?:number,diagnostic?:string)=>Error};
  const original={manifest:{name:'Block',kind:'customBlock',entry:'index.tsx',databases:{}},files:{'index.tsx':'broken'}};
  const repaired={...original,files:{'index.tsx':'export default function Block() {}'}};
  mockGeneratedPackage=original;
  let previews=0;
  api.mockImplementation(async (_workspace,path,method)=>{
    if (path==='workers/definitions') return [] as never;
    if (path==='models') return [{id:'model'}] as never;
    if (path.startsWith('workers/component-drafts/')) return (method==='PUT' ? {revision:1} : null) as never;
    if (path==='workers/previews') {
      if (++previews===1) throw new AgentError('worker_build_failed',undefined,'Syntax error at index.tsx:4');
      return {id:'preview'} as never;
    }
    if (path==='worker-generation') return repaired as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page' onClose={jest.fn()} workspaceId='workspace'
    kind='customBlock' targetType='page' targetId='page' onCreated={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  await screen.findByTestId('worker-frame');
  expect(previews).toBe(2);
  expect(api.mock.calls.find(call=>call[1]==='worker-generation')?.[3]).toMatchObject({model:'model',package:original});
  expect(api.mock.calls.find(call=>call[1]==='worker-generation')?.[3]).toMatchObject({prompt:expect.stringContaining('index.tsx:4')});
  expect(api.mock.calls.some(call=>call[1]==='workers/definitions' && call[2]==='POST')).toBe(false);
},120000);

it.each([
  [Object.assign(new Error('codex_failed'),{code:'codex_failed'}),'workerPlatform.aiGenerationFailed'],
  [Object.assign(new Error('model_required'),{code:'model_required'}),'workerPlatform.aiModelsUnavailable'],
  [Object.assign(new Error('aborted'),{name:'AbortError'}),'workerPlatform.aiGenerationTimedOut'],
  [new Error('network failure'),'workerPlatform.aiGenerationUnavailable'],
])('shows a readable generation error for %s',async (error,key) => {
  api.mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'model'}]).mockRejectedValueOnce(error);
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  fireEvent.change(await screen.findByRole('textbox',{name:'workerPlatform.describeWhatToBuild'}),
    {target:{value:'A habit tracker'}});
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.generateCustomDraft'}));
  expect(await screen.findByText(key)).toBeTruthy();
});

it('lists only existing pages without showing source or generation controls in library mode',async () => {
  api.mockResolvedValueOnce([
    {...definition,id:'page',name:'Sales',kind:'customPage',manifest:{databases:{},placements:['page']}},
    definition,
  ]);
  render(<WorkerPicker open libraryOnly onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  expect(await screen.findByRole('option',{name:'Sales'})).toBeTruthy();
  expect(screen.queryByText('workerPlatform.createWithAI')).toBeNull();
  expect(screen.queryByText('workerPlatform.reviewGeneratedCode')).toBeNull();
  expect(api.mock.calls.some(call => call[1] === 'workers/page-drafts/page-id')).toBe(false);
});

it('uses a selected agent for two draft revisions in the same chat', async () => {
  const pkg={manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Customers() {}'}};
  const revised={...pkg,manifest:{...pkg.manifest,name:'Customers revised'}};

  api.mockResolvedValueOnce([]).mockResolvedValueOnce(null).mockResolvedValueOnce([{id:'agent-id',data:{name:'Agent'}}])
    .mockResolvedValueOnce([{id:'model-id'}]).mockResolvedValueOnce(null).mockResolvedValueOnce({id:'chat-id'})
    .mockResolvedValueOnce({revision:1}).mockResolvedValueOnce({id:'run-1'}).mockResolvedValueOnce(pkg)
    .mockResolvedValueOnce({revision:2}).mockResolvedValueOnce([{id:'run-1',prompt:'First'}])
    .mockResolvedValueOnce({revision:3}).mockResolvedValueOnce({id:'run-2'}).mockResolvedValueOnce(revised)
    .mockResolvedValueOnce({revision:4}).mockResolvedValueOnce([{id:'run-2',prompt:'Change'}]);
  stream.mockImplementation(async (_workspace,_id,_signal,receive) => { receive({type:'completed'}); });
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  await screen.findByText('workerPlatform.noDefinitions');
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.useAgent'}));
  fireEvent.change(await screen.findByRole('combobox',{name:'workerPlatform.selectAgent'}),{target:{value:'agent-id'}});
  fireEvent.change(screen.getByRole('combobox',{name:'workerPlatform.selectModel'}),{target:{value:'model-id'}});
  fireEvent.change(screen.getByRole('textbox',{name:'workerPlatform.agentRequest'}),{target:{value:'First'}});
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.askAgent'}));
  await screen.findByText('First');
  fireEvent.change(screen.getByRole('textbox',{name:'workerPlatform.agentRequest'}),{target:{value:'Change'}});
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.askAgent'}));
  await screen.findByText('Change');
  const calls=api.mock.calls.filter(call => call[1] === 'chats/chat-id/worker-draft');

  expect(calls).toHaveLength(2);
  expect(calls[1][3]).toMatchObject({prompt:'Change',package:pkg});
  expect(api.mock.calls.filter(call => call[1] === 'objects/chat')).toHaveLength(1);
});

it('restores the selected agent, model and conversation for a saved page draft', async () => {
  const source=JSON.stringify({manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Page() {}'}});
  const data={source,prompt:'Customers',bindings:{},pages:{},properties:{},agentId:'agent-id',chatId:'chat-id',model:'model-id'};

  api.mockResolvedValueOnce([]).mockResolvedValueOnce({revision:2,data})
    .mockResolvedValueOnce([{id:'agent-id',data:{name:'Agent'}}]).mockResolvedValueOnce([{id:'model-id'}])
    .mockResolvedValueOnce([{id:'run-id',prompt:'Previous request'}]);
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  await screen.findByText('workerPlatform.draftRestored');
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.useAgent'}));
  expect(await screen.findByText('Previous request')).toBeTruthy();
  expect(screen.getByRole('combobox',{name:'workerPlatform.selectAgent'}).value).toBe('agent-id');
  expect(screen.getByRole('combobox',{name:'workerPlatform.selectModel'}).value).toBe('model-id');
});

it('reviews an older draft and saves its restoration against the latest revision', async () => {
  const source = (name: string) => JSON.stringify({manifest:{name,kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Page() {}'}});
  const old={revision:1,data:{source:source('Old'),prompt:'Old',bindings:{},pages:{},properties:{}}};
  const latest={revision:2,data:{...old.data,source:source('New'),prompt:'New'}};

  api.mockResolvedValueOnce([]).mockResolvedValueOnce(null).mockResolvedValueOnce([{revision:2},{revision:1}])
    .mockResolvedValueOnce(old).mockResolvedValueOnce(latest).mockResolvedValueOnce(old)
    .mockResolvedValueOnce({revision:3,data:old.data});
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  await screen.findByText('workerPlatform.noDefinitions');
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.draftVersions'}));
  fireEvent.change(await screen.findByRole('combobox',{name:'workerPlatform.draftVersions'}),{target:{value:'1'}});
  fireEvent.click(await screen.findByRole('button',{name:'workerPlatform.restoreDraftVersion'}));
  await screen.findByText('workerPlatform.draftRestored');
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.saveDraft'}));
  await screen.findByText('workerPlatform.draftSaved');
  expect(api.mock.calls[6][3]).toEqual({expectedRevision:2,data:old.data});
});

it('restores and saves a versioned custom page draft', async () => {
  const source = JSON.stringify({ manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Customers() {}'} });
  const data = { source,prompt:'Customers',bindings:{},pages:{},properties:{} };

  api.mockResolvedValueOnce([]).mockResolvedValueOnce({ revision:3,data }).mockResolvedValueOnce({ revision:4,data });
  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customPage'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);
  expect(await screen.findByText('workerPlatform.draftRestored')).toBeTruthy();
  expect(screen.queryByRole('textbox', {name:'workerPlatform.reviewGeneratedCode'})).toBeNull();
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.saveDraft'}));
  expect(await screen.findByText('workerPlatform.draftSaved')).toBeTruthy();
  expect(api.mock.calls[2][1]).toBe('workers/page-drafts/page-id');
  expect(api.mock.calls[2][3]).toEqual({expectedRevision:3,data});
});

it('does not overwrite an existing draft that was not loaded', async () => {
  const pkg = { manifest:{name:'Customers',kind:'customPage',entry:'index.tsx',databases:{},pages:{},properties:{}},
    files:{'index.tsx':'export default function Customers() {}'} };

  api.mockResolvedValueOnce([]).mockResolvedValueOnce(null).mockResolvedValueOnce([{id:'model'}]).mockResolvedValueOnce(pkg)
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
  expect(screen.queryByRole('textbox', { name:'workerPlatform.reviewGeneratedCode' })).toBeNull();
  expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.previewDraft' }));
  await waitFor(() => expect(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }).disabled).toBe(false));
  expect(api.mock.calls[3][1]).toBe('workers/previews');
  expect(api.mock.calls[3][3]).toMatchObject({
    targetType:'page',targetId:'page-id',placement:'block',bindings:{},
    configuration:{ pages:{ current:'page-id' },properties:{} },
  });
  expect(screen.getByTestId('worker-frame').getAttribute('data-placement')).toBe('block');

  fireEvent.click(screen.getByRole('button', { name:'workerPlatform.publishAndAdd' }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('instance-id','Habit tracker'));
  expect(api.mock.calls[4][1]).toBe('workers/definitions');
  expect(api.mock.calls[4][2]).toBe('POST');
  expect(api.mock.calls[5][1]).toBe('workers/instances');
  expect(api.mock.calls[5][3]).toMatchObject({
    workerId:'published-id',version:1,targetType:'page',targetId:'page-id',placement:'block',
  });
});

it.each([
  { kind:'customView' as const,placement:'view' as const,targetType:'database' as const,targetId:'database-id' },
  { kind:'customPage' as const,placement:'page' as const,targetType:'page' as const,targetId:'page-id' },
  { kind:'customView' as const,placement:'row' as const,targetType:'database' as const,targetId:'database-id',rowId:'row-id' },
])('keeps AI drafts bound to the current $placement placement', async ({ kind,placement,targetType,targetId,rowId }) => {
  const pkg = {
    manifest:{ name:'Current placement',kind,entry:'index.tsx',placements:[placement],
      databases:kind === 'customView' ? {source:'read' as const} : {} },
    files:{ 'index.tsx':'export default function CurrentPlacement() { return null; }' },
  };

  api.mockResolvedValueOnce([]);
  if (kind === 'customPage') api.mockResolvedValueOnce(null);
  api.mockResolvedValueOnce([{ id:'model' }])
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

  expect(api.mock.calls.find(call => call[1] === 'worker-generation')?.[3]).toMatchObject({ kind,placement });
  expect(api.mock.calls.find(call => call[1] === 'workers/previews')?.[3]).toMatchObject({ targetType,targetId,placement });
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

it('binds a new custom view draft to the database that opened its builder', async () => {
  const pkg = {
    manifest:{name:'Customer view',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'}},
    files:{'index.tsx':'export default function CustomerView() { return null; }'},
  };

  mockGeneratedPackage = pkg;
  api.mockImplementation(async (_workspace,path) => {
    if (path === 'workers/definitions') return [] as never;
    if (path === 'models') return [{id:'model'}] as never;
    if (path.startsWith('workers/component-drafts/')) return null as never;
    if (path === 'workers/previews') return {id:'preview-id'} as never;
    throw new Error(path);
  });

  render(<WorkerPicker open presentation='panel' ownerPageId='database-page' builderKey='view:new:stable-key'
    onClose={jest.fn()} workspaceId='workspace' kind='customView' placement='view'
    targetType='database' targetId='database-id' onCreated={jest.fn()} />);

  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  await waitFor(() => expect(api.mock.calls.some(call => call[1] === 'workers/previews')).toBe(true));
  expect(api.mock.calls.find(call => call[1] === 'workers/previews')?.[3]).toMatchObject({
    targetType:'database',targetId:'database-id',placement:'view',bindings:{source:'database-id'},
  });
});

it.each([
  ['worker_denied','workerPlatform.permissionUnavailable'],
  ['worker_workspace_disabled','workerAdmin.policyDisabled'],
])('shows the placement failure %s', async (code, message) => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(Object.assign(new Error(code), {
    code,
  }));

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  fireEvent.change(await screen.findByRole('combobox', { name: 'workerPlatform.component' }), {
    target: { value: definition.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.add' }));

  expect((await screen.findByRole('alert')).textContent).toContain(message);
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

it('retries a temporarily unavailable publication with the same operation key', async () => {
  const pkg = { manifest:{name:'Block',kind:'customBlock',entry:'index.tsx',databases:{}},
    files:{'index.tsx':'export default function Block() { return null; }'} };
  const onCreated = jest.fn();
  let publications = 0;

  api.mockImplementation(async (_workspace,path,method) => {
    if (path === 'models') return [{id:'first',isDefault:true}] as never;
    if (path === 'workers/definitions' && method !== 'POST') return [] as never;
    if (path === 'worker-generation') return pkg as never;
    if (path === 'workers/previews') return {id:'preview'} as never;
    if (path === 'workers/definitions' && method === 'POST') {
      if (++publications === 1) throw {code:'worker_runner_unavailable'};
      return {id:'definition',version:1} as never;
    }
    if (path === 'workers/instances') return {id:'instance'} as never;
    throw new Error(path);
  });
  mockGeneratedPackage=pkg;
  render(<WorkerPicker open presentation='panel' ownerPageId='page' onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page' onCreated={onCreated} />);
  fireEvent.click(await screen.findByRole('button',{name:'Generate in chat'}));
  await screen.findByTestId('worker-frame');
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.publishAndAdd'}));
  fireEvent.click(screen.getByRole('button',{name:'button.confirm'}));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('instance','Block'));
  const calls = api.mock.calls.filter(call => call[1] === 'workers/definitions' && call[2] === 'POST');

  expect(calls).toHaveLength(2);
  expect(calls[0][3]).toEqual(calls[1][3]);
});

it('publishes an edited view as a version of the same definition and keeps its instance',async()=>{
  const pkg={manifest:{name:'SWOT',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'}},
    files:{'index.tsx':"import {useDatabase} from '@hambaft/workers/react'; export default function View(){return useDatabase('source').data;}" }};
  const onCreated=jest.fn();
  api.mockImplementation(async (_workspace,path,method)=>{
    if (path==='workers/definitions' && method!=='POST') return [] as never;
    if (path==='models') return [{id:'model'}] as never;
    if (path.startsWith('component-conversations/')) return {package:pkg,definition:{id:'definition-id',version:3,canManage:true},
      bindings:{source:'database-id'},pages:{},properties:{}} as never;
    if (path.startsWith('workers/component-drafts/')) return (method==='PUT' ? {revision:1} : null) as never;
    if (path==='workers/previews') return {id:'preview'} as never;
    if (path==='workers/definitions/definition-id' && method==='PUT') return {id:'definition-id',version:4} as never;
    if (path==='workers/instances/instance-id' && method==='PUT') return {id:'instance-id'} as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page-id' instanceId='instance-id' onClose={jest.fn()}
    workspaceId='workspace' kind='customView' placement='view' targetType='database' targetId='database-id' onCreated={onCreated} />);
  await screen.findByTestId('worker-frame');
  fireEvent.click(await screen.findByRole('button',{name:'workerPlatform.publish'}));
  fireEvent.click(screen.getByRole('button',{name:'button.confirm'}));
  await waitFor(()=>expect(onCreated).toHaveBeenCalledWith('instance-id','SWOT'));
  expect(api.mock.calls.find(call=>call[1]==='workers/definitions/definition-id')?.[3]).toMatchObject({expectedVersion:3});
  expect(api.mock.calls.find(call=>call[1]==='workers/instances/instance-id')?.[3]).toMatchObject({
    workerId:'definition-id',version:4,expectedVersion:3,expectedBindings:{source:'database-id'},confirm:true,
  });
  expect(api.mock.calls.some(call=>call[2]==='POST' && ['workers/definitions','workers/instances'].includes(String(call[1])))).toBe(false);
},120000);

it('does not create a replacement when an existing view cannot be managed',async()=>{
  const pkg={manifest:{name:'SWOT',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'}},
    files:{'index.tsx':'export default () => null'}};
  api.mockImplementation(async (_workspace,path)=>{
    if (path==='workers/definitions' || path==='models') return [] as never;
    if (path.startsWith('component-conversations/')) return {package:pkg,definition:{id:'definition-id',version:3,canManage:false},
      bindings:{source:'database-id'},pages:{},properties:{}} as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page-id' instanceId='instance-id' onClose={jest.fn()}
    workspaceId='workspace' kind='customView' placement='view' targetType='database' targetId='database-id' onCreated={jest.fn()} />);
  await screen.findByText('workerPlatform.componentUnavailable');
  expect(screen.queryByRole('button',{name:'workerPlatform.publish'})).toBeNull();
  expect(api.mock.calls.some(call=>call[2]==='POST' && call[1]==='workers/definitions')).toBe(false);
});

it('uses the selected database when repairing an existing static view',async()=>{
  const {AgentError}=jest.requireMock('@/components/app/agents/api') as {AgentError:new(code:string)=>Error};
  const original={manifest:{name:'SWOT',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'}},
    files:{'index.tsx':'export default () => null'}};
  const repaired={...original,files:{'index.tsx':"import {useDatabase} from '@hambaft/workers/react'; export default function View(){return useDatabase('source').data;}"}};
  let previews=0;
  api.mockImplementation(async (_workspace,path,method)=>{
    if (path==='workers/definitions' && method!=='POST') return [] as never;
    if (path==='models') return [{id:'model'}] as never;
    if (path.startsWith('component-conversations/')) return {package:original,definition:{id:'definition-id',version:1,canManage:true},
      bindings:{source:'database-id'},pages:{},properties:{}} as never;
    if (path.startsWith('workers/component-drafts/')) return null as never;
    if (path==='workers/previews') {
      if (++previews===1) throw new AgentError('worker_build_failed');
      return {id:'preview'} as never;
    }
    if (path==='worker-generation') return repaired as never;
    throw new Error(path);
  });
  render(<WorkerPicker open presentation='panel' ownerPageId='page-id' instanceId='instance-id' onClose={jest.fn()}
    workspaceId='workspace' kind='customView' placement='view' targetType='database' targetId='database-id' onCreated={jest.fn()} />);
  await screen.findByTestId('worker-frame');
  expect(api.mock.calls.find(call=>call[1]==='worker-generation')?.[3]).toMatchObject({
    databaseId:'database-id',package:original,kind:'customView',placement:'view',
  });
  expect(previews).toBe(2);
},120000);
