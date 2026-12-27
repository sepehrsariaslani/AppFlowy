import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { WorkerFrame } from '../WorkerFrame';

jest.mock('@/components/app/agents/api',()=>({AgentError:class extends Error {
  constructor(public code:string) {super(code);}
},agentApi:jest.fn()}));
jest.mock('@/components/app/contexts/AppOperationsContext',()=>({AppOperationsContext:require('react').createContext(undefined)}));
jest.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string,options?:{url:string})=>key + (options?.url ?? ''),
  i18n:{language:'fa'}})}));

type Port = {onmessage?: (event:{data:unknown})=>void; postMessage:jest.Mock; start:jest.Mock; close:jest.Mock};
let port:Port;
const originalChannel=global.MessageChannel, originalFetch=global.fetch;

beforeEach(()=>{
  global.MessageChannel=class {
    port1=port={postMessage:jest.fn(),start:jest.fn(),close:jest.fn()};
    port2={};
  } as unknown as typeof MessageChannel;
  global.fetch=jest.fn().mockResolvedValue({ok:false});
  jest.mocked(agentApi).mockImplementation(async (_workspace,path,method,args)=>{
    if (path.endsWith('/grants')) return {approved:true,targetId:'page',placement:'page',version:1};
    if (path.endsWith('/call')) return {type:'external',url:'https://example.com/a'};
    return {bundle:'',name:'Page',context:{placement:'page',target:{type:'page',id:'page'},viewer:{id:'viewer'}}};
  });
});
afterEach(()=>{global.MessageChannel=originalChannel;global.fetch=originalFetch;jest.restoreAllMocks();});

it('stops an expired preview and lets the builder create a fresh one',async()=>{
  const refresh=jest.fn();
  jest.mocked(agentApi).mockImplementation(async (_workspace,path)=>{
    if (path.endsWith('/call')) throw new AgentError('worker_missing');
    return {bundle:'',name:'Page',kind:'customPage',context:{placement:'page',target:{type:'page',id:'page'},viewer:{id:'viewer'}}};
  });
  render(<WorkerFrame workspaceId='workspace' instanceId='instance' kind='customPage' targetId='page' placement='page'
    preview readOnly onPreviewExpired={refresh} />);
  const frame=await screen.findByTitle('Page');
  jest.spyOn((frame as HTMLIFrameElement).contentWindow!,'postMessage').mockImplementation(()=>{});
  fireEvent.load(frame);
  act(()=>port.onmessage?.({data:{type:'call',id:1,method:'page.get',args:{binding:'guide'}}}));
  expect(await screen.findByText('workerPlatform.previewExpired')).toBeTruthy();
  expect(port.close).toHaveBeenCalled();
  expect(screen.queryByTitle('Page')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.retry'}));
  expect(refresh).toHaveBeenCalledTimes(1);
});

async function mountFrame(readOnly=false) {
  render(<WorkerFrame workspaceId='workspace' instanceId='instance' kind='customPage' targetId='page' placement='page' readOnly={readOnly} />);
  const frame=await screen.findByTitle('Page');
  jest.spyOn((frame as HTMLIFrameElement).contentWindow!,'postMessage').mockImplementation(()=>{});
  fireEvent.load(frame);
}
async function navigate(id:number) {
  act(()=>port.onmessage?.({data:{type:'call',id,method:'navigation.open',args:{resource:'external',url:'https://example.com/a'}}}));
  await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({id,result:expect.anything()})));
}

it('opens only after confirmation and suppresses repeated declined prompts',async()=>{
  const confirm=jest.spyOn(window,'confirm').mockReturnValue(false);
  const click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  await mountFrame();
  await navigate(1); await navigate(2); await navigate(3); await navigate(4);
  expect(confirm).toHaveBeenCalledTimes(3);
  expect(click).not.toHaveBeenCalled();
  expect(port.postMessage).toHaveBeenCalledWith({id:4,result:{status:'error',error:{code:'navigation_unavailable'}}});
});

it('opens a confirmed HTTPS destination in a separate tab',async()=>{
  jest.spyOn(window,'confirm').mockReturnValue(true);
  const click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement) {
    expect(this.href).toBe('https://example.com/a');expect(this.target).toBe('_blank');expect(this.rel).toBe('noopener noreferrer');
  });
  await mountFrame();await navigate(1);
  expect(click).toHaveBeenCalledTimes(1);
  expect(port.postMessage).toHaveBeenCalledWith({id:1,result:{status:'success'}});
});

it('previews page changes and sends confirmation only after the user accepts',async()=>{
  const confirm=jest.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await mountFrame();
  jest.mocked(agentApi).mockImplementation(async (_workspace,_path,_method,body)=>{
    const request=body as {method:string};
    return request.method==='page.archivePreview' ? {name:'Guide',revision:'rev'} : {id:'page',archived:true};
  });
  const archive=(id:number)=>act(()=>port.onmessage?.({data:{type:'call',id,method:'page.archive',args:{binding:'guide',confirmed:true}}}));
  archive(1);
  await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith({id:1,error:true,code:'worker_cancelled',stage:'host'}));
  expect(jest.mocked(agentApi).mock.calls.filter(call=>(call[3] as {method?:string})?.method==='page.archive')).toHaveLength(0);
  archive(2);
  await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith({id:2,result:{id:'page',archived:true}}));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(jest.mocked(agentApi).mock.calls.at(-1)?.[3]).toMatchObject({method:'page.archive',args:{binding:'guide',revision:'rev'},confirmed:true});
});

it('rejects page actions in read-only placements before contacting the service',async()=>{
  await mountFrame(true);
  jest.mocked(agentApi).mockClear();
  act(()=>port.onmessage?.({data:{type:'call',id:1,method:'page.restore',args:{binding:'guide'}}}));
  expect(port.postMessage).toHaveBeenCalledWith({id:1,error:true,code:'worker_denied',stage:'host'});
  expect(agentApi).not.toHaveBeenCalled();
  act(()=>port.onmessage?.({data:{type:'call',id:2,method:'page.metadata',args:{binding:'guide',changes:{icon:null}}}}));
  expect(port.postMessage).toHaveBeenCalledWith({id:2,error:true,code:'worker_denied',stage:'host'});
  expect(agentApi).not.toHaveBeenCalled();
});

it('rejects unsupported calls without leaving the component waiting',async()=>{
  await mountFrame();
  jest.mocked(agentApi).mockClear();
  act(()=>port.onmessage?.({data:{type:'call',id:7,method:'database.unknown',args:{binding:'tasks'}}}));
  expect(port.postMessage).toHaveBeenCalledWith({id:7,error:true,code:'worker_invalid_request',stage:'host'});
  expect(agentApi).not.toHaveBeenCalled();
});

it('distinguishes invalid input from permission failures without forwarding server details',async()=>{
  await mountFrame();
  jest.mocked(agentApi).mockRejectedValueOnce(new AgentError('VALIDATION_ERROR'));
  act(()=>port.onmessage?.({data:{type:'call',id:8,method:'database.query',args:{binding:'tasks'}}}));
  await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith({id:8,error:true,code:'worker_invalid_request'}));
});

it('preserves the referenced page when previewing and confirming restoration',async()=>{
  jest.spyOn(window,'confirm').mockReturnValue(true);
  await mountFrame();
  jest.mocked(agentApi).mockImplementation(async (_workspace,_path,_method,body)=>{
    const request=body as {method:string};
    return request.method==='page.restorePreview' ? {name:'Child',revision:'rev'} : {id:'child',archived:false};
  });
  act(()=>port.onmessage?.({data:{type:'call',id:1,method:'page.restore',args:{binding:'guide',pageId:'child'}}}));
  await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith({id:1,result:{id:'child',archived:false}}));
  const calls=jest.mocked(agentApi).mock.calls.map(call=>call[3] as {method?:string});
  expect(calls).toContainEqual({method:'page.restorePreview',args:{binding:'guide',pageId:'child'},rowId:undefined});
  expect(calls).toContainEqual({method:'page.restore',args:{binding:'guide',pageId:'child',revision:'rev'},
    rowId:undefined,confirmed:true});
});
