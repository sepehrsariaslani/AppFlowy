import { useEffect, useMemo, useRef, useState } from 'react';

import { useAppOutline } from '@/components/app/app.hooks';

import { agentApi, loadSkillOptions, notifyAgentsChanged, saveItem, type Agent, type AgentData, type Status } from './api';
import { useAgentTranslation } from './i18n';
import { useAgentNav } from './navigation';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function id(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error();
  return value;
}

export function AgentStudioSurface({ workspace, item }: { workspace: string; item?: string | null }) {
  const { t, i18n } = useAgentTranslation();
  const { go } = useAgentNav();
  const outline = useAppOutline();
  const sources = useMemo(() => {
    const result: { id: string; name: string }[] = [];
    const visit = (views: typeof outline) => {
      for (const view of views ?? []) {
        result.push({ id: view.view_id, name: view.name || view.view_id });
        if (view.children?.length) visit(view.children);
      }
    };
    visit(outline);
    return result;
  }, [outline]);
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef({ t, language:i18n.language, item, go, sources });
  latest.current = { t, language:i18n.language, item, go, sources };
  const [height,setHeight] = useState(700);

  useEffect(() => {
    let live = true;
    const target = () => frame.current?.contentWindow;
    const init = () => target()?.postMessage({
      type:'agent-studio-init', language:latest.current.language.startsWith('fa') ? 'fa' : 'en',
      mode:document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light',
      item:latest.current.item ?? undefined,
      labels:i18n.getResource(latest.current.language.startsWith('fa') ? 'fa' : 'en','translation','agentStudioSurface'),
    },location.origin);
    const call = (path: string, method='GET', value?: unknown) => agentApi(workspace,path,method,value);
    async function request(operation: string, input: unknown): Promise<unknown> {
      const v = record(input) ? input : {};
      const studio = (path: string, method='GET', value?: unknown) => call('studio/' + path,method,value);
      switch (operation) {
        case 'agentList': return call('objects/agent');
        case 'skills': return loadSkillOptions(workspace);
        case 'models': return call('models');
        case 'sourceList': return latest.current.sources;
        case 'databaseCatalog':
          if (typeof v.query !== 'string' || v.query.length > 200) throw new Error();
          return call('workers/catalog','POST',{type:'database',query:v.query});
        case 'usage': return call('usage');
        case 'settings': return call('objects/settings');
        case 'status': {
          const status = await agentApi<Status>(workspace,'status');
          return {...status,tools:status.tools.map(tool => ({...tool,title:tool.title || (latest.current.t('agentStudio.tool.' + tool.name).startsWith('agentStudio.') ? tool.name : latest.current.t('agentStudio.tool.' + tool.name))}))};
        }
        case 'agentSave': {
          if (!record(v.data)) throw new Error();
          const existing = v.id ? {id:id(v.id),version:Number(v.version)} as Agent : undefined;
          return saveItem<AgentData>(workspace,'agent',v.data,existing);
        }
        case 'memorySources': {
          const offset=Number(v.offset ?? 0);
          if (!Number.isSafeInteger(offset) || offset<0 || offset>10000) throw new Error();
          return call('agent-memory/' + id(v.agentId) + '/sources?offset=' + offset);
        }
        case 'memoryList': return call('agent-memory/' + id(v.agentId));
        case 'memorySave': return call('agent-memory/' + id(v.agentId) + (v.id ? '/' + id(v.id) : ''),
          v.id ? 'PUT' : 'POST',{sourceRunId:v.sourceRunId,text:v.text,approved:v.approved,version:v.version});
        case 'memoryDelete': return call('agent-memory/' + id(v.agentId) + '/' + id(v.id),'DELETE',{version:v.version});
        case 'memoryOpen': if (live) latest.current.go('chats',id(v.chatId)); return true;
        case 'agentDelete': {
          const result = await call('objects/agent/' + id(v.id),'DELETE');
          notifyAgentsChanged(workspace); return result;
        }
        case 'openChat': {
          const agent = await agentApi<Agent>(workspace,'objects/agent/' + id(v.id));
          const chat = await saveItem(workspace,'chat',{name:agent.data.name,agentId:agent.id});
          if (live) latest.current.go('chats',chat.id);
          return true;
        }
        case 'navigate':
          if (v.area === 'connections') { latest.current.go('connections'); return true; }
          if (v.area !== 'agents') throw new Error();
          latest.current.go('agents',v.id === undefined || v.id === 'new' ? v.id as string | undefined : id(v.id));
          return true;
        case 'advanced': latest.current.go('agents','advanced:' + id(v.id)); return true;
        case 'teamList': return studio('teams');
        case 'teamSave': return studio('teams' + (v.id ? '/' + id(v.id) : ''),v.id ? 'PUT' : 'POST',
          {data:v.data,version:v.version});
        case 'teamDelete': return studio('teams/' + id(v.id),'DELETE');
        case 'teamStart': return studio('team-runs','POST',v);
        case 'teamRunList': return studio('team-runs');
        case 'teamRunGet': return studio('team-runs/' + id(v.id));
        case 'teamRunCancel': return studio('team-runs/' + id(v.id) + '/cancel','POST');
        case 'workflowList': return studio('workflows');
        case 'workflowSave': return studio('workflows' + (v.id ? '/' + id(v.id) : ''),v.id ? 'PUT' : 'POST',
          {data:v.data,version:v.version});
        case 'workflowDelete': return studio('workflows/' + id(v.id),'DELETE');
        case 'workflowHookRotate': return studio('workflows/' + id(v.id) + '/hook','POST');
        case 'workflowHookRevoke': return studio('workflows/' + id(v.id) + '/hook','DELETE');
        case 'workflowRunList': return studio('workflow-runs');
        case 'workflowRunGet': return studio('workflow-runs/' + id(v.id));
        case 'workflowRunStart': return studio('workflow-runs','POST',
          {workflowId:id(v.workflowId),requestId:id(v.requestId),input:v.input});
        case 'workflowRunCancel': return studio('workflow-runs/' + id(v.id) + '/cancel','POST');
        case 'runList': return studio('runs');
        case 'runGet': return studio('runs/' + id(v.id));
        case 'runStart': return studio('runs','POST',v);
        case 'runEvents': {
          const after = typeof v.after === 'string' && /^\d{1,18}$/.test(v.after) ? v.after : '0';
          return studio('runs/' + id(v.id) + '/events?after=' + after);
        }
        case 'runCancel': return studio('runs/' + id(v.id) + '/cancel','POST');
        case 'runApproval': return studio('runs/' + id(v.id) + '/approval','POST',{digest:v.digest,approved:v.approved});
        case 'browserProfiles': return studio('browser/profiles');
        case 'browserRevoke': return studio('browser/profiles/' + id(v.id),'DELETE');
        case 'browserLogin': return studio('browser/logins','POST',v);
        case 'browserFrame': return studio('browser/logins/' + id(v.id) + '/frame');
        case 'browserInput': return studio('browser/logins/' + id(v.id) + '/input','POST',
          {type:v.type,x:v.x,y:v.y,text:v.text});
        case 'browserSave': return studio('browser/logins/' + id(v.id) + '/save','POST');
        case 'browserClose': return studio('browser/logins/' + id(v.id),'DELETE');
        default: throw new Error();
      }
    }
    const receive = (event: MessageEvent) => {
      if (event.source !== target() || event.origin !== location.origin || !record(event.data)) return;
      const data = event.data;
      if (data.type === 'agent-studio-ready') { init(); return; }
      if (data.type === 'agent-studio-height' && typeof data.height === 'number' && Number.isFinite(data.height)) {
        setHeight(Math.max(320,Math.min(12000,Math.ceil(data.height)))); return;
      }
      if (data.type !== 'agent-studio-request' || typeof data.operation !== 'string') return;
      let requestId: string;
      try { requestId = id(data.id); } catch { return; }
      void request(data.operation,data.value).then(result => {
        if (live) target()?.postMessage({type:'agent-studio-response',id:requestId,result},location.origin);
      }).catch(() => {
        if (live) target()?.postMessage({type:'agent-studio-response',id:requestId,error:'unavailable'},location.origin);
      });
    };
    addEventListener('message',receive);
    const observer = new MutationObserver(init);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-dark-mode']});
    init();
    return () => { live=false; observer.disconnect(); removeEventListener('message',receive); };
  }, [workspace]);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({type:'agent-studio-init',
      language:i18n.language.startsWith('fa') ? 'fa' : 'en',
      mode:document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light',
      item:item ?? undefined, labels:i18n.getResource(i18n.language.startsWith('fa') ? 'fa' : 'en','translation','agentStudioSurface')},location.origin);
  }, [i18n.language,item]);
  return <iframe ref={frame} title={t('agentStudio.agents')} src="/agent-studio/index.html"
    style={{width:'100%',height,border:0,display:'block'}} />;
}
