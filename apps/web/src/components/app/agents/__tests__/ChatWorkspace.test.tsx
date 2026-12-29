import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import { createSpeechSynthesisAdapter } from '@/components/chat/assistant-ui-adapters';

import { AgentChatDrawer, AgentStudio } from '../AgentStudio';

const mockApi = jest.fn();
const mockSave = jest.fn();
const mockGo = jest.fn();
const mockStream = jest.fn();
let mockItem: string | null = null;
let mockArea: 'agents' | 'chats' | 'connections' = 'chats';

jest.mock('@/components/app/app.hooks', () => ({ useAppOutline: () => [] }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUserOptional: () => ({ id:'user' }) }));
jest.mock('@/components/workers/WorkerStudioDialog', () => ({ WorkerStudioDialog: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n:{ language:'fa', dir:()=>'rtl', getResource:()=>undefined } }) }));
jest.mock('../navigation', () => ({
  useAgentNav: () => ({ workspace:'workspace', area:mockArea, item:mockItem, go:mockGo }),
}));
jest.mock('../api', () => ({
  AgentError: class AgentError extends Error {},
  agentApi: (...args: unknown[]) => mockApi(...args),
  loadSkillOptions: (workspace: string) => mockApi(workspace, 'objects/skill'),
  saveItem: (...args: unknown[]) => mockSave(...args),
  streamRun: (...args: unknown[]) => mockStream(...args),
  notifyAgentsChanged: jest.fn(),
}));

const status = {
  activeChatgptId:null, connections:[], chatgptAvailable:false, chatgptImportAvailable:false,
  chatgptEnrollmentAvailable:true, googleAvailable:false, githubAvailable:false, mcpServers:[], tools:[],
};

mockResizeObserver();

async function waitForModelSelector(expectedModel?: string) {
  let selector: HTMLElement | null = null;

  await waitFor(() => {
    selector = document.querySelector('chatgpt-model-selector');
    expect(selector?.shadowRoot).toBeTruthy();
    if (expectedModel) expect(selector?.shadowRoot?.querySelector('.model-v')?.textContent).toBe(expectedModel);
  });
  return selector as HTMLElement;
}

it('speaks with the selected language and reports speech status', () => {
  let spoken: EventTarget & { lang: string; text: string } | undefined;

  class MockUtterance extends EventTarget {
    lang='';
    constructor(public text: string) { super(); }
  }
  const synthesis={speak:jest.fn((utterance: MockUtterance) => { spoken=utterance; }),cancel:jest.fn()};
  const speechDescriptor=Object.getOwnPropertyDescriptor(window,'speechSynthesis');
  const utteranceDescriptor=Object.getOwnPropertyDescriptor(globalThis,'SpeechSynthesisUtterance');

  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:synthesis});
  Object.defineProperty(globalThis,'SpeechSynthesisUtterance',{configurable:true,value:MockUtterance});
  try {
    const session=createSpeechSynthesisAdapter('fa-IR').speak('سلام');
    const changed=jest.fn();

    expect(spoken?.lang).toBe('fa-IR');
    expect(spoken?.text).toBe('سلام');
    session.subscribe(changed);
    spoken?.dispatchEvent(new Event('start'));
    expect(session.status).toEqual({type:'running'});
    spoken?.dispatchEvent(new Event('end'));
    expect(session.status).toEqual({type:'ended',reason:'finished'});
    expect(changed).toHaveBeenCalledTimes(2);
  } finally {
    if (speechDescriptor) Object.defineProperty(window,'speechSynthesis',speechDescriptor);
    else Reflect.deleteProperty(window,'speechSynthesis');
    if (utteranceDescriptor) Object.defineProperty(globalThis,'SpeechSynthesisUtterance',utteranceDescriptor);
    else Reflect.deleteProperty(globalThis,'SpeechSynthesisUtterance');
  }
});

it('uses the workspace direction for the Persian conversation', async () => {
  render(<AgentStudio />);

  const heading=await screen.findByRole('heading',{name:'agentStudio.chatWelcome'});

  expect(heading.closest('[dir="rtl"]')).toBeTruthy();
});

it('uses server model dictation without personal setup and docks the composer below the welcome', async () => {
  render(<AgentStudio />);

  expect(await screen.findByRole('button', { name: 'localDictation.start' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'agentStudio.dictate' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'chat.input.stopDictation' })).toBeNull();
  expect(screen.queryByText('agentStudio.composerShortcuts')).toBeNull();
  const dock = await screen.findByTestId('chat-composer-dock');

  expect(dock.className.includes('shrink-0')).toBe(true);
  expect(dock.parentElement?.className.includes('flex-col')).toBe(true);
  expect(dock.parentElement?.lastElementChild).toBe(dock);
  const toolbar = await screen.findByTestId('chat-composer-toolbar');

  expect(toolbar.className).toContain('flex-nowrap');
  expect(screen.getByRole('button', { name:'agentStudio.addAttachment' })).toBeTruthy();
  expect(screen.getByRole('button', { name:'localDictation.start' })).toBeTruthy();
  expect(screen.queryByRole('button', { name:'localDictation.settings' })).toBeNull();
  expect(screen.getByRole('button', { name:'agentStudio.send' })).toBeTruthy();
});

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  mockItem = null;
  mockArea = 'chats';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve(status);
    return Promise.resolve({});
  });
  mockSave.mockResolvedValue({ id:'new-chat' });
  mockStream.mockResolvedValue(undefined);
});

it('loads persisted runs through the isolated agent studio bridge', async () => {
  mockArea = 'agents';
  const runs = [{ id:'run-1', chat_id:'chat-1', agent_id:'agent-1', status:'approval', prompt:'بررسی قراردادها' }];

  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'studio/runs') return Promise.resolve(runs);
    return Promise.resolve({});
  });
  const { getByTitle } = render(<AgentStudio />);
  const frame = getByTitle('agentStudio.agents') as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');

  expect(frame.getAttribute('src')).toBe('/agent-studio/index.html');
  fireEvent(window, new MessageEvent('message', {
    origin: window.location.origin, source: frame.contentWindow,
    data: { type:'agent-studio-request', id:'11111111-1111-4111-8111-111111111111', operation:'runList' },
  }));
  await waitFor(() => expect(post).toHaveBeenCalledWith({
    type:'agent-studio-response', id:'11111111-1111-4111-8111-111111111111', result:runs,
  }, window.location.origin));
});

it('removes the usage tab and saves a personal default model without request caps', async () => {
  mockArea = 'connections';
  const settings = { id:'settings-1', version:4, data:{ name:'Agent preferences', dailyRequests:25, monthlyRequests:500, defaultModel:'model-1' } };

  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'model-1', name:'Model 1' }, { id:'model-2', name:'Model 2' }]);
    if (path === 'objects/settings') return Promise.resolve([settings]);
    return Promise.resolve({});
  });

  render(<AgentStudio />);

  const selector = await waitForModelSelector('Model 1');

  expect(screen.queryByRole('button', { name:'agentStudio.usage' })).toBeNull();
  const selectorShadow = selector.shadowRoot!;

  fireEvent.click(selectorShadow.querySelector('.pill') as HTMLButtonElement);
  fireEvent.click(Array.from(selectorShadow.querySelectorAll<HTMLButtonElement>('.selection-option'))
    .find(button => button.dataset.value === 'model-2')!);
  expect(selectorShadow.querySelector('.model-v')?.textContent).toBe('Model 2');
  fireEvent.click(within(screen.getByRole('heading',{name:'agentStudio.defaultModelTitle'}).closest('section')!)
    .getByRole('button',{name:'agentStudio.save'}));

  await waitFor(() => expect(mockSave).toHaveBeenCalledWith('workspace','settings',{
    name:'Agent preferences', defaultModel:'model-2', workspaceContext:'',
  },settings));
});

it('saves one shared workspace description for every model, chat, and agent', async () => {
  mockArea='connections';
  const settings={id:'settings-1',version:3,data:{name:'Agent preferences',dailyRequests:30,monthlyRequests:600,
    defaultModel:'model-1',workspaceContext:'پروژه‌های شرکت را پیگیری می‌کنیم.'}};

  mockApi.mockImplementation((_workspace: string,path: string) => {
    if (path==='status') return Promise.resolve(status);
    if (path==='objects/settings') return Promise.resolve([settings]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  const context=await screen.findByRole('textbox',{name:'agentStudio.workspaceContextLabel'});

  fireEvent.change(context,{target:{value:'تسک‌های تیم طراحی در جدول کارها هستند.'}});
  fireEvent.click(screen.getByRole('button',{name:'agentStudio.save'}));

  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('workspace','settings',{
    name:'Agent preferences',defaultModel:'model-1',
    workspaceContext:'تسک‌های تیم طراحی در جدول کارها هستند.',
  },settings));
});

it('creates the first shared workspace context before any preference record exists', async () => {
  mockArea='connections';
  mockApi.mockImplementation((_workspace: string,path: string) => {
    if (path==='status') return Promise.resolve(status);
    if (path==='objects/settings') return Promise.resolve([]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  fireEvent.change(await screen.findByRole('textbox',{name:'agentStudio.workspaceContextLabel'}),
    {target:{value:'این workspace برای مدیریت تسک‌های روزانه است.'}});
  fireEvent.click(screen.getByRole('button',{name:'agentStudio.save'}));

  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('workspace','settings',{
    name:'agentStudio.preferences',defaultModel:'',
    workspaceContext:'این workspace برای مدیریت تسک‌های روزانه است.',
  },undefined));
});

it('shows reported input context and token details for a completed response', async () => {
  mockItem='chat-1';
  const run={id:'run-1',chat_id:'chat-1',status:'completed',prompt:'سلام',created_at:'2026-12-24T10:00:00Z'};

  mockApi.mockImplementation((_workspace: string,path: string) => {
    if (path==='objects/chat/chat-1') return Promise.resolve({id:'chat-1',data:{name:'Chat',agentId:null}});
    if (path==='runs?chatId=chat-1') return Promise.resolve([run]);
    if (path==='status') return Promise.resolve(status);
    return Promise.resolve([]);
  });
  mockStream.mockImplementation((_workspace: string,_id: string,_signal: AbortSignal,receive: (event: unknown)=>void) => {
    receive({type:'usage',tokens:27,inputTokens:19,outputTokens:8,cachedInputTokens:4,reasoningTokens:2});
    receive({type:'completed',text:'پاسخ'});
    return Promise.resolve();
  });

  render(<AgentStudio />);

  expect(await screen.findByText('agentStudio.contextInputTokens')).toBeTruthy();
  expect(screen.getByText('agentStudio.outputTokens')).toBeTruthy();
  expect(screen.getByText('agentStudio.cachedInputTokens')).toBeTruthy();
  expect(screen.getByText('agentStudio.reasoningTokens')).toBeTruthy();
  expect(screen.getByText('agentStudio.contextInputTokens').parentElement?.textContent).toContain((19).toLocaleString('fa'));
  expect(screen.getByText('agentStudio.outputTokens').parentElement?.textContent).toContain((8).toLocaleString('fa'));
});

it('uses the saved personal default model for a new chat', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'model-1', name:'Model 1' }, { id:'model-2', name:'Model 2' }]);
    if (path === 'objects/settings') return Promise.resolve([{ id:'settings-1', version:1,
      data:{ name:'Agent preferences', dailyRequests:100, monthlyRequests:1000, defaultModel:'model-2' } }]);
    return Promise.resolve({});
  });
  window.localStorage.setItem('hambaft-agent-model:v1:workspace:', 'model-1');
  render(<AgentStudio />);

  const selector = await waitForModelSelector('Model 2');

  expect(selector.shadowRoot?.querySelector('.model-v')?.textContent).toBe('Model 2');
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'Use my default' } });
  fireEvent.keyDown(input, { key:'Enter' });
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    { prompt:'Use my default', model:'model-2', effort:'' }));
});

it('opens the connection setup in place and links to the official ChatGPT site', async () => {
  render(<AgentStudio />);
  const connect = screen.getByRole('button', { name:'agentStudio.connectChatgpt' });

  expect(screen.getByRole('link', { name:'agentStudio.openChatgpt' }).getAttribute('href')).toBe('https://chatgpt.com/');
  fireEvent.click(connect);
  const dialog = await screen.findByRole('dialog');

  expect(within(dialog).getByRole('link', { name:'agentStudio.openChatgptWebsite' }).getAttribute('href')).toBe('https://chatgpt.com/');
  expect(await within(dialog).findByText('agentStudio.chatgptWebUnavailable')).toBeTruthy();
  const setup = within(dialog).getByText('agentStudio.chatgptPersonalSetup').closest('details');

  expect(setup?.hasAttribute('open')).toBe(false);
  fireEvent.click(within(dialog).getByText('agentStudio.chatgptPersonalSetup'));
  expect(setup?.hasAttribute('open')).toBe(true);
  expect(await within(dialog).findByLabelText('agentStudio.chatgptEnrollmentCode')).toBeTruthy();
  expect(mockSave).not.toHaveBeenCalled();
});

it('starts the hosted authorization only when the server reports it available', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, chatgptAvailable:true, chatgptEnrollmentAvailable:false });
    if (path === 'oauth/chatgpt') return Promise.reject(new Error('Unavailable'));
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.connectChatgpt' }));
  const dialog = await screen.findByRole('dialog');
  const connect = await within(dialog).findByRole('button', { name:'agentStudio.continueWithChatgpt' });

  expect(within(dialog).queryByText('agentStudio.chatgptWebUnavailable')).toBeNull();
  fireEvent.click(connect);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','oauth/chatgpt','POST',{}));
});

it('opens OpenAI device sign-in and refreshes the account after authorization', async () => {
  const replace=jest.fn();
  const tab={opener:window,location:{replace},close:jest.fn()};
  const open=jest.spyOn(window,'open').mockReturnValue(tab as unknown as Window);

  mockApi.mockImplementation((_workspace: string, path: string, method?: string) => {
    if (path==='status') return Promise.resolve({ ...status, chatgptCodexAvailable:true, chatgptEnrollmentAvailable:false });
    if (path==='chatgpt/codex-login' && method==='POST')
      return Promise.resolve({id:'login',verificationUrl:'https://auth.openai.com/codex/device',userCode:'ABCD-1234'});
    if (path==='chatgpt/codex-login/login') return Promise.resolve({state:'completed'});
    return Promise.resolve({});
  });
  try {
    render(<AgentStudio />);
    fireEvent.click(screen.getByRole('button', {name:'agentStudio.connectChatgpt'}));
    const dialog=await screen.findByRole('dialog');

    fireEvent.click(await within(dialog).findByRole('button',{name:'agentStudio.continueWithChatgpt'}));
    expect(await within(dialog).findByText('ABCD-1234')).toBeTruthy();
    expect(tab.opener).toBeNull();
    expect(replace).toHaveBeenCalledWith('https://auth.openai.com/codex/device');
    await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','chatgpt/codex-login/login'),{timeout:6000});
  } finally { open.mockRestore(); }
});

it('creates a chat on first send using the connected account model', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account', chatgptEnrollmentAvailable:false });
    if (path === 'models') return Promise.resolve([{ id:'model-1', name:'Model 1' }]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  await waitForModelSelector('Model 1');
  fireEvent.change(input, { target:{ value:'Hello world' } });
  fireEvent.keyDown(input, { key:'Enter', shiftKey:true });
  expect(mockSave).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key:'Enter' });
  await waitFor(() => expect(mockGo).toHaveBeenCalledWith('chats','new-chat'));
  expect(mockSave).toHaveBeenCalledWith('workspace','chat',{ name:'Hello world' });
  expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',{ prompt:'Hello world', model:'model-1', effort:'' });
});

it('opens slash commands, switches to Codex Plan mode, and sends that mode with the task', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account', chatgptEnrollmentAvailable:false });
    if (path === 'models') return Promise.resolve([{ id:'model-1', name:'Model 1' }]);
    if (path === 'objects/skill') return Promise.resolve([]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const input=screen.getByRole('textbox',{name:'agentStudio.message'});

  await waitForModelSelector('Model 1');
  fireEvent.change(input,{target:{value:'/pl'}});
  expect(await screen.findByRole('listbox',{name:'agentStudio.commandMenu'})).toBeTruthy();
  fireEvent.keyDown(input,{key:'Enter'});
  expect(await screen.findByText('agentStudio.modePlan')).toBeTruthy();
  fireEvent.change(input,{target:{value:'/model'}});
  fireEvent.keyDown(input,{key:'Enter'});
  const selector = await waitForModelSelector('Model 1');

  await waitFor(()=>expect(selector.shadowRoot?.querySelector('.view-selection')?.classList.contains('is-hidden')).toBe(false));
  fireEvent.change(input,{target:{value:'Plan this task'}});
  fireEvent.keyDown(input,{key:'Enter'});
  await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    {prompt:'Plan this task',model:'model-1',effort:'',mode:'plan'}));
});

it('lets the @ menu attach a saved skill to the next Codex request', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account', chatgptEnrollmentAvailable:false });
    if (path === 'models') return Promise.resolve([{ id:'model-1', name:'Model 1' }]);
    if (path === 'objects/skill') return Promise.resolve([{id:'skill-1',version:1,data:{name:'Research',description:'Use sources'}}]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const input=screen.getByRole('textbox',{name:'agentStudio.message'});

  await waitForModelSelector('Model 1');
  fireEvent.change(input,{target:{value:'@Res'}});
  fireEvent.click(await screen.findByRole('option',{name:'Research Use sources'}));
  expect(await screen.findByText('Research')).toBeTruthy();
  fireEvent.change(input,{target:{value:'Use this skill'}});
  fireEvent.keyDown(input,{key:'Enter'});
  await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    {prompt:'Use this skill',model:'model-1',effort:'',skillIds:['skill-1']}));
});

it('keeps the chosen model after the first message creates and opens a chat', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account', chatgptEnrollmentAvailable:false });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' },{ id:'two', name:'Two' }]);
    if (path === 'objects/chat/new-chat') return Promise.resolve({ id:'new-chat', data:{ name:'گفتگو' } });
    if (path === 'runs?chatId=new-chat') return Promise.resolve([]);
    return Promise.resolve({});
  });
  const view=render(<AgentStudio />);
  const selector=await waitForModelSelector('One');
  const shadow=selector.shadowRoot!;

  fireEvent.click(shadow.querySelector('.model-row') as HTMLButtonElement);
  fireEvent.click(Array.from(shadow.querySelectorAll<HTMLButtonElement>('.selection-option'))
    .find(button=>button.dataset.value==='two')!);
  fireEvent.change(screen.getByRole('textbox',{name:'agentStudio.message'}),{target:{value:'پیام اول'}});
  fireEvent.keyDown(screen.getByRole('textbox',{name:'agentStudio.message'}),{key:'Enter'});
  await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    {prompt:'پیام اول',model:'two',effort:''}));

  mockItem='new-chat';
  view.rerender(<AgentStudio />);
  const reopenedSelector=await waitForModelSelector('Two');

  expect(reopenedSelector.shadowRoot?.querySelector('.model-v')?.textContent).toBe('Two');
  fireEvent.change(screen.getByRole('textbox',{name:'agentStudio.message'}),{target:{value:'پیام دوم'}});
  fireEvent.keyDown(screen.getByRole('textbox',{name:'agentStudio.message'}),{key:'Enter'});
  await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    {prompt:'پیام دوم',model:'two',effort:''}));
});

it('gives a new agent workspace scope and selects the available built-in tools', async () => {
  mockArea='agents';
  mockItem='advanced:new';
  const toolNames=['list_chats','read_chat','create_database','create_database_field','create_database_row','update_database_row'];

  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path==='status') return Promise.resolve({...status,tools:toolNames.map(name=>({name}))});
    if (path==='objects/skill') return Promise.resolve([]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  const workspaceAccess=await screen.findByRole('checkbox',{name:'agentStudio.workspaceAccess'});

  expect((workspaceAccess as HTMLInputElement).checked).toBe(true);
  const allTools = await screen.findByRole('checkbox', { name:'agentWorkspace.allTools' });

  expect((allTools as HTMLInputElement).checked).toBe(true);
  fireEvent.click(allTools);
  await waitFor(() => {
    expect(toolNames.filter(name => !(screen.getByLabelText('agentWorkspace.tools.'+name) as HTMLInputElement).checked)).toEqual([]);
  },{timeout:15000});
});

it('preserves the access scope and selected tools of an existing agent', async () => {
  mockArea='agents';
  mockItem='advanced:agent-1';
  const toolNames=['list_chats','read_chat','search_pages'];
  const existing={id:'agent-1',data:{name:'Existing agent',description:'',instructions:'Review pages',model:'',skills:[],
    connections:[],tools:['read_chat'],sources:[],workspaceAccess:true,autoSkills:false,memory:'',memoryEnabled:false,maxSteps:8}};

  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path==='status') return Promise.resolve({...status,activeChatgptId:'account',connections:[{data:{provider:'chatgpt'}}],tools:toolNames.map(name=>({name}))});
    if (path==='models') return Promise.resolve([{id:'model-1',name:'Model 1'},{id:'model-2',name:'Model 2'}]);
    if (path==='objects/agent/agent-1') return Promise.resolve(existing);
    if (path==='objects/skill') return Promise.resolve([]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  await screen.findByRole('checkbox',{name:'agentStudio.workspaceAccess'});
  await waitFor(()=>expect(screen.queryByRole('spinbutton',{name:'agentStudio.maxSteps'})).toBeNull());
  expect((screen.getByRole('checkbox',{name:'agentWorkspace.tools.read_chat'})).checked).toBe(true);
  expect((screen.getByRole('checkbox',{name:'agentWorkspace.tools.list_chats'})).checked).toBe(false);
  expect((screen.getByRole('checkbox',{name:'agentWorkspace.tools.search_pages'})).checked).toBe(false);
  const modelPicker = await waitForModelSelector('agentStudio.selectModel');

  fireEvent.click(modelPicker.shadowRoot!.querySelector('.pill') as HTMLButtonElement);
  fireEvent.click(Array.from(modelPicker.shadowRoot!.querySelectorAll<HTMLButtonElement>('.selection-option'))
    .find(button => button.dataset.value === 'model-2')!);
  fireEvent.click(screen.getByRole('button',{name:'agentStudio.save'}));
  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('workspace','agent',expect.objectContaining({model:'model-2'}),existing));
});

it('lets a chat grant workspace reading and choose a one-approval-per-run write policy', async () => {
  mockItem='chat-1';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path==='status') return Promise.resolve(status);
    if (path==='objects/chat/chat-1') return Promise.resolve({id:'chat-1',version:2,data:{name:'Chat',workspaceAccess:false,approvalMode:'ask'}});
    if (path==='runs?chatId=chat-1') return Promise.resolve([]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  fireEvent.click(await screen.findByRole('button',{name:'agentStudio.chatAccess'}));
  const workspaceAccess=await screen.findByRole('checkbox',{name:'agentStudio.workspaceAccess'});

  fireEvent.click(workspaceAccess);
  fireEvent.change(screen.getByRole('combobox',{name:'agentStudio.approvalMode'}),{target:{value:'run'}});
  fireEvent.click(screen.getByRole('button',{name:'agentStudio.save'}));

  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('workspace','chat',expect.objectContaining({
    name:'Chat',workspaceAccess:true,approvalMode:'run',
  }),expect.objectContaining({id:'chat-1',version:2})));
});

it('sends the effort supported by the selected model and resets it when changing models', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([
      { id:'one', name:'One', supportedEfforts:['low','medium'] },
      { id:'two', name:'Two', supportedEfforts:['high'] },
    ]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const selector = await waitFor(() => {
    const element = document.querySelector('chatgpt-model-selector');

    if (!element?.shadowRoot) throw new Error('Model selector is not ready');
    return element;
  });
  const shadow = selector.shadowRoot!;
  const pick = (kind:'model'|'effort', value:string) => {
    fireEvent.click(shadow.querySelector(`.${kind}-row`) as HTMLButtonElement);
    const option = Array.from(shadow.querySelectorAll<HTMLButtonElement>('.selection-option'))
      .find(button => button.dataset.value === value);

    if (!option) throw new Error(`Missing ${kind} option: ${value}`);
    fireEvent.click(option);
  };

  pick('effort','medium');
  pick('model','two');
  expect(shadow.querySelector('.effort-v')?.textContent).toBe('agentStudio.defaultEffort');
  expect(shadow.querySelector<HTMLButtonElement>('.adv-chip')?.disabled).toBe(true);
  pick('effort','high');
  expect(shadow.querySelector('.slider')?.getAttribute('aria-valuetext')).toBe('agentStudio.effortLevels.high');
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'Hello' } });
  fireEvent.keyDown(input, { key:'Enter' });
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    { prompt:'Hello', model:'two', effort:'high' }));
});

it('restores the full reference selector and maps Advanced slider stops to supported efforts', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([
      { id:'model-1', name:'Model 1', supportedEfforts:['low','medium','high','xhigh','max','ultra'] },
      { id:'model-2', name:'Model 2', supportedEfforts:['low','medium','high','xhigh','max','ultra'] },
    ]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);

  const selector = await waitForModelSelector('Model 1');
  const shadow = selector.shadowRoot!;
  const speedRow = shadow.querySelector('.speed-row');
  const advanced = shadow.querySelector<HTMLButtonElement>('.adv-chip');

  expect(shadow.querySelectorAll('.view-menu [data-row]')).toHaveLength(3);
  expect(speedRow?.getAttribute('aria-disabled')).toBe('true');
  expect(speedRow?.querySelector('.speed-v')?.textContent).toBe('agentStudio.speedUnavailable');
  expect(advanced?.disabled).toBe(false);
  fireEvent.click(advanced!);
  const advancedModel = shadow.querySelector<HTMLButtonElement>('.advanced-model-picker');

  expect(advancedModel?.textContent).toContain('Model 1');
  fireEvent.click(advancedModel!);
  expect(shadow.querySelector('.view-selection')?.classList.contains('is-hidden')).toBe(false);
  fireEvent.click(shadow.querySelector('.selection-back')!);
  expect(shadow.querySelector('.view-advanced')?.classList.contains('is-hidden')).toBe(false);
  fireEvent.click(advancedModel!);
  const model2 = Array.from(shadow.querySelectorAll<HTMLButtonElement>('.selection-option'))
    .find(button => button.dataset.value === 'model-2');

  expect(model2).toBeTruthy();
  fireEvent.click(model2!);
  await waitFor(() => expect(shadow.querySelector('.advanced-model-name')?.textContent).toBe('Model 2'));
  expect(shadow.querySelector('.view-advanced')?.classList.contains('is-hidden')).toBe(false);

  const slider = shadow.querySelector<HTMLElement>('.slider');

  expect(slider).toBeTruthy();
  fireEvent.keyDown(slider!, { key:'ArrowRight' });
  await waitFor(() => expect(shadow.querySelector('.effort-v')?.textContent).toBe('agentStudio.effortLevels.max'));
  fireEvent.click(shadow.querySelector('.back-btn')!);
  expect(shadow.querySelector('.view-menu')?.classList.contains('is-hidden')).toBe(false);
  expect(shadow.activeElement).toBe(advanced);

  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'Choose a supported effort' } });
  fireEvent.keyDown(input, { key:'Enter' });
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    { prompt:'Choose a supported effort', model:'model-2', effort:'max' }));
});

it('shows existing messages and streams an answer through the conversation', async () => {
  mockItem = 'chat-1';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id:'chat-1', data:{ name:'گفتگو' } });
    if (path === 'runs?chatId=chat-1') return Promise.resolve([{ id:'run-1', status:'completed', prompt:'سلام' }]);
    return Promise.resolve({});
  });
  mockStream.mockImplementation((_workspace, _id, _signal, receive) => {
    receive({ type:'user', text:'سلام' });
    receive({ type:'delta', text:'درود' });
    receive({ type:'completed' });
    return Promise.resolve();
  });
  render(<AgentStudio />);

  expect(await screen.findByText('درود')).toBeTruthy();
  expect(screen.getAllByText('سلام')).toHaveLength(1);
});

it('shows assistant actions and persists feedback for the completed run', async () => {
  mockItem = 'chat-1';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id:'chat-1', data:{ name:'گفتگو' } });
    if (path === 'runs?chatId=chat-1') return Promise.resolve([{ id:'run-1', status:'completed', prompt:'سلام' }]);
    return Promise.resolve({});
  });
  mockStream.mockImplementation((_workspace, _id, _signal, receive) => {
    receive({ type:'tool', name:'search_pages', args:{ query:'برنامه' } });
    receive({ type:'tool_result', name:'search_pages', result:'{"count":1}' });
    receive({ type:'delta', text:'درود' });
    receive({ type:'completed' });
    return Promise.resolve();
  });
  render(<AgentStudio />);

  expect(await screen.findByText('درود')).toBeTruthy();
  fireEvent.click(screen.getByText('agentStudio.toolCompleted'));
  expect(screen.getByText('agentStudio.toolResult')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.feedbackPositive' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','runs/run-1/feedback','POST',{ feedback:'positive' }));
});

it('keeps the message when sending fails', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'chats/new-chat/run') return Promise.reject(new Error('Unavailable'));
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  await waitForModelSelector('One');
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'پیام من' } });
  fireEvent.keyDown(input, { key:'Enter' });
  await screen.findByRole('alert');
  await waitFor(() => expect(input.value).toBe('پیام من'));
  expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST', expect.anything());
});

it('edits a completed message into a separate conversation', async () => {
  mockItem = 'chat-1';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id:'chat-1', data:{ name:'گفتگو' } });
    if (path === 'runs?chatId=chat-1') return Promise.resolve([{ id:'run-1', status:'completed', prompt:'سلام' }]);
    if (path === 'chats/chat-1/fork') return Promise.resolve({ id:'branch-1' });
    return Promise.resolve({});
  });
  mockStream.mockResolvedValue(undefined);
  render(<AgentStudio />);
  const edit = await screen.findByRole('button', { name:'agentStudio.editMessage' });

  fireEvent.click(edit);
  fireEvent.change(screen.getByRole('textbox', { name:'agentStudio.editMessage' }), { target:{ value:'سلام دوباره' } });
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.saveAsBranch' }));
  await waitFor(() => expect(mockGo).toHaveBeenCalledWith('chats','branch-1'));
  expect(mockApi).toHaveBeenCalledWith('workspace','chats/chat-1/fork','POST',
    expect.objectContaining({ runId:'run-1', prompt:'سلام دوباره', model:'one' }));
});

it('sends an attached text file with the message', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    return Promise.resolve({});
  });
  const { container } = render(<AgentStudio />);

  await waitForModelSelector('One');
  const file = new File(['متن فایل'],'notes.txt',{type:'text/plain'});

  fireEvent.change(container.querySelector('input[type=file]')!, { target:{ files:[file] } });
  expect(await screen.findByText('notes.txt')).toBeTruthy();
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'خلاصه کن' } });
  fireEvent.keyDown(input, { key:'Enter' });
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    expect.objectContaining({ prompt:'خلاصه کن', attachments:[{name:'notes.txt',mediaType:'text/plain',text:'متن فایل'}] })));
});

it('previews and sends an image attachment to the connected agent', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    return Promise.resolve({});
  });
  const { container } = render(<AgentStudio />);

  await waitForModelSelector('One');
  const image = new File([new Uint8Array([0x89,0x50,0x4e,0x47])], 'chart.png', { type:'image/png' });

  fireEvent.change(container.querySelector('input[type=file]')!, { target:{ files:[image] } });
  await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/png;base64,/));
  fireEvent.change(screen.getByRole('textbox', { name:'agentStudio.message' }), { target:{ value:'Describe this chart' } });
  fireEvent.keyDown(screen.getByRole('textbox', { name:'agentStudio.message' }), { key:'Enter' });

  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    expect.objectContaining({ prompt:'Describe this chart', attachments:[expect.objectContaining({ name:'chart.png', mediaType:'image/png', data:expect.any(String) })] })));
});

it('fills the composer from a suggestion without sending it', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const suggestion = await screen.findByRole('button', { name:'agentStudio.suggestion.summary' });

  fireEvent.click(suggestion);
  expect((screen.getByRole('textbox', { name:'agentStudio.message' })).value)
    .toBe('agentStudio.suggestion.summary');
  expect(mockSave).not.toHaveBeenCalled();
});

it('stops the active run from the composer', async () => {
  mockItem = 'chat-1';
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id:'chat-1', data:{ name:'گفتگو' } });
    if (path === 'runs?chatId=chat-1') return Promise.resolve([{ id:'run-1', status:'running', prompt:'سلام' }]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  fireEvent.click(await screen.findByRole('button', { name:'agentStudio.stop' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','runs/run-1/cancel','POST',{}));
});

it('opens recent chats from the side panel and can return to a new chat', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat') return Promise.resolve([{ id:'chat-1', data:{ name:'گفتگوی پروژه' } }]);
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id:'chat-1', data:{ name:'گفتگوی پروژه' } });
    if (path === 'runs?chatId=chat-1') return Promise.resolve([]);
    return Promise.resolve({});
  });
  const onChatIdChange = jest.fn();
  const onClose = jest.fn();

  render(<AgentChatDrawer chatId='chat-1' onChatIdChange={onChatIdChange} onClose={onClose} />);

  expect(await screen.findByTestId('agent-chat-side-panel')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.chatHistory' }));
  fireEvent.click(await screen.findByRole('button', { name:'گفتگوی پروژه' }));
  expect(onChatIdChange).toHaveBeenCalledWith('chat-1');

  fireEvent.click(screen.getByRole('button', { name:'agentStudio.newChat' }));
  expect(onChatIdChange).toHaveBeenLastCalledWith(undefined);
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.closeAssistantPanel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('sends through the connected ChatGPT chat service without changing the app route', async () => {
  mockApi.mockImplementation((_workspace: string, path: string) => {
    if (path === 'status') return Promise.resolve({ ...status, activeChatgptId:'account' });
    if (path === 'models') return Promise.resolve([{ id:'one', name:'One' }]);
    if (path === 'objects/chat') return Promise.resolve([]);
    return Promise.resolve({});
  });
  const onChatIdChange = jest.fn();

  render(<AgentChatDrawer onChatIdChange={onChatIdChange} onClose={jest.fn()} />);

  await waitForModelSelector('One');
  const input = screen.getByRole('textbox', { name:'agentStudio.message' });

  fireEvent.change(input, { target:{ value:'از روی این صفحه خلاصه بساز' } });
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.send' }));

  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('workspace','chats/new-chat/run','POST',
    { prompt:'از روی این صفحه خلاصه بساز', model:'one', effort:'' }));
  expect(onChatIdChange).toHaveBeenCalledWith('new-chat');
  expect(mockGo).not.toHaveBeenCalled();
});

it('requires explicit worker tool selection and database scope before saving an agent',async()=>{
  mockArea='agents'; mockItem='advanced:new';
  const name='worker_11111111111141118111111111111111';
  const database='22222222-2222-4222-8222-222222222222';
  mockApi.mockImplementation((_workspace:string,path:string)=>{
    if (path==='status') return Promise.resolve({...status,tools:[
      {name:'read_chat',write:false},{name,title:'Find customer',description:'Search customers',write:false,workerId:'worker-id',databases:{customers:'read'}},
    ]});
    if (path==='objects/skill') return Promise.resolve([]);
    if (path==='workers/catalog') return Promise.resolve([{id:database,name:'Customers'}]);
    return Promise.resolve({});
  });
  render(<AgentStudio />);
  const tool=await screen.findByRole('checkbox',{name:'Find customer'},{timeout:15000});
  expect((tool as HTMLInputElement).checked).toBe(false);
  fireEvent.change(screen.getByLabelText('agentStudio.name'),{target:{value:'CRM agent'}});
  fireEvent.change(screen.getByLabelText('agentStudio.instructions'),{target:{value:'Find customers'}});
  fireEvent.click(tool);
  const save=screen.getByRole('button',{name:'agentStudio.save'});
  expect((save as HTMLButtonElement).disabled).toBe(true);
  const binding=screen.getByLabelText(/agentStudio.workerToolDatabase.*customers/);
  fireEvent.change(binding,{target:{value:database}});
  expect((save as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('checkbox',{name:'agentStudio.workspaceAccess'}));
  expect((save as HTMLButtonElement).disabled).toBe(true);
  const details=screen.getByText('agentStudio.workerToolSearch',{selector:'summary'}).closest('details')!;
  details.open=true; fireEvent(details,new Event('toggle'));
  const selector=await screen.findByRole('combobox',{name:'agentStudio.workerToolDatabase'},{timeout:15000});
  await screen.findByRole('option',{name:'Customers'},{timeout:15000});
  fireEvent.change(selector,{target:{value:database}});
  fireEvent.click(screen.getByRole('button',{name:'agentStudio.workerToolAddSource'}));
  expect((save as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('workspace','agent',expect.objectContaining({
    tools:expect.arrayContaining([name]),sources:[database],workspaceAccess:false,workerBindings:{[name]:{customers:database}},
  }),undefined),{timeout:15000});
  fireEvent.click(tool);
  expect(screen.queryByText('Search customers')).toBeNull();
},60000);
