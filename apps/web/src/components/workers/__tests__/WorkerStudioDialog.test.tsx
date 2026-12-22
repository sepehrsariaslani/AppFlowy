import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { agentApi } from '@/components/app/agents/api';

import { WorkerStudioDialog, WorkerStudioSurface } from '../WorkerStudioDialog';

jest.mock('@/components/app/agents/api', () => ({
  AgentError: class AgentError extends Error {
    constructor(public code: string) { super(code); }
  },
  agentApi: jest.fn(),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa' } }) }));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: () => null }));

const mockedAgentApi = jest.mocked(agentApi);

afterEach(() => jest.useRealTimers());

function sendStudioRequest(frame: HTMLIFrameElement, id: string) {
  window.dispatchEvent(new MessageEvent('message', {
    source: frame.contentWindow,
    origin: window.location.origin,
    data: { type:'worker-studio-request',id,operation:'models' },
  }));
}

it('opens the studio when launched from the custom component picker', async () => {
  render(<MemoryRouter initialEntries={['/app/workspace?agents=agents&workerStudio=1']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);

  expect(await screen.findByTitle('workerPlatform.studio')).toBeTruthy();
  expect(screen.getByText('workerPlatform.studioNotice')).toBeTruthy();
});

it('keeps the studio closed when the launch query is absent', () => {
  render(<MemoryRouter initialEntries={['/app/workspace?agents=agents']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);

  expect(screen.queryByTitle('workerPlatform.studio')).toBeNull();
});

it('passes a requested worker to the studio after the frame is ready', async () => {
  const workerId = '12345678-1234-4234-8234-123456789abc';

  render(<MemoryRouter initialEntries={[`/app/workspace?workerStudio=1&workerId=${workerId}`]}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);
  const frame = await screen.findByTitle('workerPlatform.studio') as HTMLIFrameElement;
  const postMessage = jest.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

  act(() => window.dispatchEvent(new MessageEvent('message', {
    source: frame.contentWindow, origin: window.location.origin, data: { type:'worker-studio-ready' },
  })));
  expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type:'worker-studio-init', workerId }), window.location.origin);
  postMessage.mockRestore();
});

it('opens workspace administration and forwards only validated job actions', async () => {
  const jobId = '12345678-1234-4234-8234-123456789abc';

  mockedAgentApi.mockResolvedValue({ ok:true } as never);
  render(<MemoryRouter initialEntries={['/app/workspace?workerStudio=1&workerAdmin=1']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);
  const frame = await screen.findByTitle('workerPlatform.studio');
  const postMessage = jest.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
  const send = (action: string) => window.dispatchEvent(new MessageEvent('message', {
    source: frame.contentWindow, origin: window.location.origin,
    data: { type:'worker-studio-request', id:'admin-request', operation:'adminChange', value:{ id:jobId, action } },
  }));

  act(() => window.dispatchEvent(new MessageEvent('message', {
    source: frame.contentWindow, origin: window.location.origin, data: { type:'worker-studio-ready' },
  })));
  expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ workspaceAdmin:true }), window.location.origin);
  act(() => { send('pause'); });
  await waitFor(() => expect(mockedAgentApi).toHaveBeenCalledWith('workspace',
    `workers/workspace-admin/jobs/${jobId}/pause`, 'POST', { confirm:true }));
  mockedAgentApi.mockClear();
  act(() => { send('delete'); });
  await waitFor(() => expect(postMessage).toHaveBeenCalledWith({
    type:'worker-studio-response', id:'admin-request', error:'unavailable',
  }, window.location.origin));
  expect(mockedAgentApi).not.toHaveBeenCalled();
});

it('forwards only boolean workspace policy changes with confirmation', async () => {
  mockedAgentApi.mockResolvedValue({ enabled:false } as never);
  render(<MemoryRouter initialEntries={['/app/workspace?workerStudio=1&workerAdmin=1']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);
  const frame = await screen.findByTitle('workerPlatform.studio');
  const send = (enabled: unknown) => window.dispatchEvent(new MessageEvent('message', {
    source:frame.contentWindow,origin:window.location.origin,
    data:{ type:'worker-studio-request',id:'policy-request',operation:'adminPolicy',value:{ enabled } },
  }));

  mockedAgentApi.mockClear();
  act(() => { send(false); });
  await waitFor(() => expect(mockedAgentApi).toHaveBeenCalledWith('workspace',
    'workers/workspace-admin/policy','POST',{ enabled:false,confirm:true }));
  mockedAgentApi.mockClear();
  act(() => { send('false'); });
  expect(mockedAgentApi).not.toHaveBeenCalled();
});

it('returns models after the parent rerenders while the account request is in flight', async () => {
  let resolveModels!: (models: { id: string; name: string }[]) => void;

  mockedAgentApi.mockImplementation((_workspace, path) => {
    if (path === 'models') return new Promise(resolve => { resolveModels = resolve; }) as never;
    if (path === 'status') return Promise.resolve({
      activeChatgptId:'connection',connections:[{id:'connection',data:{name:'Connected account'}}],
    }) as never;
    return Promise.resolve([]) as never;
  });

  function Parent() {
    const [revision,setRevision] = useState(0);

    return <>
      <button type='button' onClick={() => setRevision(value => value + 1)}>rerender parent</button>
      <output>{revision}</output>
      <WorkerStudioDialog workspaceId='workspace' onManageAI={() => setRevision(value => value + 1)} />
    </>;
  }

  render(<MemoryRouter initialEntries={['/app/workspace?workerStudio=1']}><Parent /></MemoryRouter>);
  const frame = await screen.findByTitle('workerPlatform.studio');
  const postMessage = jest.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => undefined);

  act(() => sendStudioRequest(frame,'models-request'));
  await waitFor(() => expect(mockedAgentApi).toHaveBeenCalledWith(
    'workspace','models','GET',undefined,expect.any(AbortSignal)
  ));
  fireEvent.click(screen.getByText('rerender parent'));

  await act(async () => resolveModels([{id:'model-1',name:'Model 1'}]));

  await waitFor(() => expect(postMessage).toHaveBeenCalledWith({
    type:'worker-studio-response',id:'models-request',
    result:{models:[{id:'model-1',name:'Model 1'}],accountName:'Connected account'},
  },window.location.origin));
});

it('returns models when the optional account status request does not finish', async () => {
  jest.useFakeTimers();
  mockedAgentApi.mockImplementation((_workspace, path) => {
    if (path === 'models') return Promise.resolve([{id:'model-1',name:'Model 1'}]) as never;
    if (path === 'status') return new Promise<never>(() => undefined) as never;
    return Promise.resolve([]) as never;
  });

  render(<MemoryRouter initialEntries={['/app/workspace?workerStudio=1']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);
  const frame = screen.getByTitle('workerPlatform.studio');
  const postMessage = jest.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => undefined);

  act(() => sendStudioRequest(frame,'models-request'));
  await act(async () => { await jest.advanceTimersByTimeAsync(1500); });

  expect(postMessage).toHaveBeenCalledWith({
    type:'worker-studio-response',id:'models-request',
    result:{models:[{id:'model-1',name:'Model 1'}],accountName:undefined},
  },window.location.origin);
});

it('embeds the studio in settings and accepts draft state only from its own frame', () => {
  const changed = jest.fn();

  render(<WorkerStudioSurface workspaceId='workspace' workerId='12345678-1234-4234-8234-123456789abc'
    onManageAI={jest.fn()} onDirtyChange={changed} embedded />);
  const frame = screen.getByTitle('workerPlatform.studio') as HTMLIFrameElement;
  const postMessage = jest.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

  act(() => window.dispatchEvent(new MessageEvent('message', {
    source: frame.contentWindow, origin:window.location.origin, data:{ type:'worker-studio-ready' },
  })));
  expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
    type:'worker-studio-init', workspaceSettings:true, workspaceAdmin:false,
    workerId:'12345678-1234-4234-8234-123456789abc',
  }), window.location.origin);
  act(() => {
    window.dispatchEvent(new MessageEvent('message', {
      source:frame.contentWindow, origin:'https://other.example', data:{ type:'worker-studio-dirty', dirty:true },
    }));
    window.dispatchEvent(new MessageEvent('message', {
      source:window, origin:window.location.origin, data:{ type:'worker-studio-dirty', dirty:true },
    }));
  });
  expect(changed).not.toHaveBeenCalled();
  act(() => window.dispatchEvent(new MessageEvent('message', {
    source:frame.contentWindow, origin:window.location.origin, data:{ type:'worker-studio-dirty', dirty:true },
  })));
  expect(changed).toHaveBeenCalledWith(true);
  postMessage.mockRestore();
});
