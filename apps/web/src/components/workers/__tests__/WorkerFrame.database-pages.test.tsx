import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';
import { WorkerFrame } from '../WorkerFrame';

jest.mock('@/components/app/agents/api',()=>({AgentError:class extends Error {},agentApi:jest.fn()}));
jest.mock('@/components/app/contexts/AppOperationsContext',()=>({AppOperationsContext:require('react').createContext(undefined)}));
jest.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key,i18n:{language:'fa'}})}));

it('allows row document reads in read-only previews and rejects writes',async()=>{
  const originalChannel=global.MessageChannel, originalFetch=global.fetch;
  let port:{onmessage?: (event:{data:unknown})=>void;postMessage:jest.Mock;start:jest.Mock;close:jest.Mock};
  global.MessageChannel=class {
    port1=port={postMessage:jest.fn(),start:jest.fn(),close:jest.fn()};
    port2={};
  } as unknown as typeof MessageChannel;
  global.fetch=jest.fn().mockResolvedValue({ok:false});
  jest.mocked(agentApi).mockImplementation(async (_workspace,path,_method,body)=>{
    if (path.endsWith('/grants')) return {approved:true,targetId:'page',placement:'page',version:1};
    if (path.endsWith('/call')) return (body as {method:string}).method==='database.pageContent' ?
      {blocks:[],revision:'rev',truncated:false} : {};
    return {bundle:'',name:'Page',context:{placement:'page',target:{type:'page',id:'page'},viewer:{id:'viewer'}}};
  });
  try {
    render(<WorkerFrame workspaceId='workspace' instanceId='instance' kind='customPage' targetId='page' placement='page' readOnly />);
    const frame=await screen.findByTitle('Page');
    jest.spyOn((frame as HTMLIFrameElement).contentWindow!,'postMessage').mockImplementation(()=>{});
    fireEvent.load(frame);
    jest.mocked(agentApi).mockClear();
    act(()=>port.onmessage?.({data:{type:'call',id:1,method:'database.pageContent',args:{binding:'tasks',rowId:'row'}}}));
    await waitFor(()=>expect(port.postMessage).toHaveBeenCalledWith({id:1,result:{blocks:[],revision:'rev',truncated:false}}));
    act(()=>port.onmessage?.({data:{type:'call',id:2,method:'database.pageAppend',args:{binding:'tasks',rowId:'row'}}}));
    expect(port.postMessage).toHaveBeenCalledWith({id:2,error:true});
    expect(jest.mocked(agentApi)).toHaveBeenCalledTimes(1);
  } finally {global.MessageChannel=originalChannel;global.fetch=originalFetch;jest.restoreAllMocks();}
});
