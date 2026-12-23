import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { updatePageExtraIfUnchanged } from '@/application/services/js-services/http/page-api';
import { agentApi } from '@/components/app/agents/api';
import { AppOperationsContext, type AppOperationsContextType } from '@/components/app/contexts/AppOperationsContext';

import { CustomPageBuilder } from '../CustomPageBuilder';
import { CustomPageBuilderContext } from '../CustomPageBuilderContext';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t:(key: string) => key, i18n:{dir:() => 'rtl'} }) }));
jest.mock('@mui/material/Drawer', () => ({ children }: { children: React.ReactNode }) => <div>{children}</div>);
jest.mock('sonner', () => ({ toast:{success:jest.fn(),warning:jest.fn()} }));
jest.mock('@/application/services/js-services/http/core', () => ({
  executeAPIVoidRequest:jest.fn(), getAxios:jest.fn(),
}));
jest.mock('@/application/services/js-services/http/page-api', () => ({updatePageExtraIfUnchanged:jest.fn()}));
jest.mock('@/components/app/agents/api', () => ({
  agentApi:jest.fn(), AgentError:class AgentError extends Error { constructor(public code: string) { super(code); } },
}));
jest.mock('@/components/app/agents/AgentStudio', () => ({
  ComponentBuilderChat:({builder,chatId}: {builder:{intro:string; result?:React.ReactNode; onSend:(text:string,model:string)=>void};chatId?:string}) => {
    const React = jest.requireActual('react') as typeof import('react');
    const [model,setModel] = React.useState('first');
    const [text,setText] = React.useState('');
    return <div data-testid='shared-chat' data-chat-id={chatId}>
      <p>{builder.intro}</p>
      <select aria-label='model' value={model} onChange={event => setModel(event.target.value)}>
        <option value='first'>First</option><option value='second'>Second</option>
      </select>
      <textarea aria-label='message' value={text} onChange={event => setText(event.target.value)} />
      <button onClick={() => builder.onSend(text,model)}>Send</button>
      {builder.result}
    </div>;
  },
}));
jest.mock('../WorkerResourcePicker', () => ({ WorkerResourcePicker:() => null }));
jest.mock('../WorkerPropertyMapping', () => ({ WorkerPropertyMapping:() => null }));

const api = agentApi as jest.Mock;
const pkg = {manifest:{name:'Sales',kind:'customPage',entry:'index.tsx',placements:['page'],databases:{}},
  files:{'index.tsx':'export default function Page() {}'}};
const target = {workspaceId:'workspace',pageId:'page'};
const setPreview = jest.fn();
const markInstalled = jest.fn();
const onClose = jest.fn();
let saved: {revision:number; data:Record<string, unknown>} | null;
let runs: Array<{id:string; prompt:string; status:string}>;

configure({asyncUtilTimeout:15000});

beforeEach(() => {
  saved = null; runs = [];
  jest.clearAllMocks();
  api.mockImplementation(async (_workspace:string,path:string,method='GET',data?:{data:Record<string, unknown>; requestId:string; prompt:string}) => {
    if (path === 'models') return [{id:'first',name:'First'},{id:'second',name:'Second'}];
    if (path === 'workers/page-drafts/page') {
      if (method === 'GET') return saved;
      saved = {revision:(saved?.revision ?? 0)+1,data:data!.data};
      return saved;
    }

    if (path === 'objects/chat') return {id:'chat'};
    if (path === 'runs?chatId=chat') return runs;
    if (path.startsWith('runs/') && path.includes('/page-draft?pageId=')) return {message:'Your page is ready.',package:pkg};
    if (path.startsWith('runs/')) {
      const run = runs.find(item => item.id === path.split('/')[1]);

      if (!run) {
        const {AgentError} = jest.requireMock('@/components/app/agents/api') as {AgentError:new(code:string) => Error};

        throw new AgentError('not_found');
      }

      return run;
    }

    if (path === 'chats/chat/page-draft') {
      const run = {id:data!.requestId,prompt:data!.prompt,status:'completed'};

      runs.push(run); return run;
    }

    if (path === 'workers/previews') return {id:'preview'};
    if (path === 'workers/definitions') return {id:'definition',version:1};
    if (path === 'workers/instances') return {id:'instance'};
    throw new Error(path);
  });
});

function mount() {
  const context = {open:jest.fn(),close:onClose,markInstalled,setPreview};
  const operations = {loadViewMeta:jest.fn().mockResolvedValue({view_id:'page',is_locked:false,extra:{}})};

  return render(<AppOperationsContext.Provider value={operations as unknown as AppOperationsContextType}>
    <CustomPageBuilderContext.Provider value={context}>
      <CustomPageBuilder target={target} onClose={onClose} />
    </CustomPageBuilderContext.Provider>
  </AppOperationsContext.Provider>);
}

it('builds through chat, previews and publishes only after confirmation',async () => {
  mount();
  await screen.findByText('customPageChat.intro');
  fireEvent.change(screen.getByLabelText('model'),{target:{value:'second'}});
  fireEvent.change(screen.getByLabelText('message'),{target:{value:'Build a sales page'}});
  fireEvent.click(screen.getByRole('button',{name:'Send'}));
  await waitFor(() => expect(saved?.data.source).toContain('Sales'));
  expect(api.mock.calls.find(call => call[1] === 'chats/chat/page-draft')?.[3])
    .toMatchObject({model:'second',prompt:'Build a sales page'});
  expect(screen.queryByText(/export default/)).toBeNull();
  fireEvent.click(await screen.findByText('workerPlatform.previewDraft'));
  await waitFor(() => expect(setPreview).toHaveBeenCalledWith(expect.objectContaining({id:'preview',pageId:'page'})));
  fireEvent.click(screen.getByText('customPageChat.publish'));
  expect(api.mock.calls.some(call => call[1] === 'workers/definitions')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'button.confirm'}));
  await waitFor(() => expect(markInstalled).toHaveBeenCalledWith({...target,instanceId:'instance'}));
  expect(updatePageExtraIfUnchanged).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
},30000);

it('recovers a saved pending request without creating a second run',async () => {
  saved = {revision:2,data:{source:'',prompt:'',bindings:{},pages:{},properties:{},chatId:'chat',
    conversationVersion:1,pending:{id:'run',prompt:'Build again',model:'first'}}};
  runs = [{id:'run',prompt:'Build again',status:'completed'}];
  mount();
  await waitFor(() => expect(saved?.data.pending).toBeUndefined());
  expect(screen.getByTestId('shared-chat').getAttribute('data-chat-id')).toBe('chat');
  expect(api.mock.calls.some(call => call[1] === 'chats/chat/page-draft')).toBe(false);
  await waitFor(() => expect(saved?.data.pending).toBeUndefined());
});

it('uses the shared chat for the page builder',async () => {
  mount();
  expect(await screen.findByTestId('shared-chat')).toBeTruthy();
  expect(screen.getByText('customPageChat.intro')).toBeTruthy();
});
