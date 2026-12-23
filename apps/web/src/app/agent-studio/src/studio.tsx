import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Heading } from '@astryxdesign/core/Heading';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useCallback, useEffect, useRef, useState } from 'react';
import { labels, type Labels } from './labels';
import { rpc } from './rpc';
import type { Agent, AgentData, BrowserProfile, BrowserSession, Init, Named, Run, Status, Team, TeamRun } from './types';
import { AgentCard } from './upstream/agent-card';
import { BotPickerList } from './upstream/bot-picker';
import { ActionCard, ApprovalFields } from './upstream/action-card';
import { BrowserScreen } from './upstream/browser-screen';
import { Workflows } from './workflow';

const blank: AgentData = { name:'', description:'', instructions:'', model:'', skills:[], connections:[], tools:[],
  sources:[], workspaceAccess:false, approvalMode:'ask', autoSkills:false, memory:'', memoryEnabled:false };
const statusLabel = (l: Labels, s: string) => ({
  queued:l.queued, planning:l.queued, working:l.running, summarizing:l.running, running:l.running,
  completed:l.completed, failed:l.failed, cancelled:l.cancelled, uncertain:l.uncertain, approval:l.approvalStatus,
}[s] ?? l.unknown);
const asBots = (agents: Agent[]) => agents.map(a => ({id:a.id,name:a.data.name}));

export function Studio({ init }: { init: Init }) {
  const l = init.labels ?? labels(init.language);
  const [tab, setTab] = useState<'agents'|'teams'|'workflows'|'activity'|'browser'>('agents');
  const [agents, setAgents] = useState<Agent[]>();
  const [status, setStatus] = useState<Status>();
  const [skills, setSkills] = useState<Named[]>([]);
  const [models, setModels] = useState<{ id:string; name:string }[]>([]);
  const [selected, setSelected] = useState(init.item && init.item !== 'new' ? init.item : init.item === 'new' ? 'new' : '');
  const [query, setQuery] = useState('');
  const [metrics,setMetrics] = useState<{requests:number;tokens:number}>();
  useEffect(() => {
    let live=true;
    void rpc<{day:string;requests:number;tokens:number|string}[]>('usage').then(rows => {
      const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
      const parts=Object.fromEntries(now.map(p=>[p.type,p.value]));
      const day=parts.year+'-'+parts.month+'-'+parts.day;
      const requests=rows.filter(r=>String(r.day).slice(0,10)===day).reduce((n,r)=>n+Number(r.requests),0);
      const tokens=rows.filter(r=>String(r.day).slice(0,7)===day.slice(0,7)).reduce((n,r)=>n+Number(r.tokens),0);
      if (live) setMetrics({requests,tokens});
    }).catch(()=>{});
    return () => { live=false; };
  }, []);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const navigate = (id?: string) => {
    setSelected(id ?? ''); setTab('agents');
    void rpc('navigate', { area:'agents', id }).catch(() => setError(true));
  };
  useEffect(() => {
    let live = true;
    setError(false);
    void Promise.all([rpc<Agent[]>('agentList'), rpc<Status>('status'), rpc<Named[]>('skills')])
      .then(([a,s,k]) => { if (live) { setAgents(a); setStatus(s); setSkills(k); } })
      .catch(() => { if (live) setError(true); });
    void rpc<{id:string;name:string}[]>('models').then(m => { if (live) setModels(m); }).catch(() => {});
    return () => { live = false; };
  }, [revision]);
  useEffect(() => {
    setSelected(init.item ?? ''); setTab('agents');
  }, [init.item]);
  const current = agents?.find(a => a.id === selected);
  const changeTab = (next: typeof tab) => { setTab(next); setError(false); };
  return <main className="studio studio-stack" dir={init.language === 'fa' ? 'rtl' : 'ltr'}>
    <nav className="studio-nav" aria-label={l.title}>
      {(['agents','teams','workflows','activity','browser'] as const).map(x =>
        <Button key={x} label={l[x]} variant={tab === x ? 'secondary' : 'ghost'} onClick={() => changeTab(x)} />)}
    </nav>
    {error && <Banner title={l.error} status="error" />}
    {!agents && !error && <p role="status">{l.loading}</p>}
    {tab === 'agents' && agents && (selected === 'new' || current
      ? <AgentEditor key={selected} agent={current} l={l} status={status} skills={skills} models={models}
          onBack={() => navigate()} onSaved={id => { refresh(); navigate(id); }}
          onDeleted={() => { refresh(); navigate(); }} onError={() => setError(true)} />
      : <>
          <div className="studio-row">
            <Card><strong>{l.agentCount} · {agents.length.toLocaleString(init.language)}</strong></Card>
            {metrics && <><Card>{l.requestsToday} · {metrics.requests.toLocaleString(init.language)}</Card>
              <Card>{l.tokensMonth} · {metrics.tokens.toLocaleString(init.language)}</Card></>}
          </div>
          {status && !status.activeChatgptId && models.length === 0 && <Banner title={l.connectAI} status="info">
            <Button label={l.connections} variant="secondary" onClick={() => void rpc('navigate',{area:'connections'})} />
          </Banner>}
          <div className="studio-row">
            <TextInput label={l.search} value={query} onChange={setQuery} />
            <Button label={l.newAgent} variant="primary" onClick={() => navigate('new')} />
          </div>
          <div className="agent-grid">
            {agents.filter(a => a.data.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(a =>
              <AgentCard key={a.id} agent={{id:a.id,name:a.data.name,description:a.data.description}}
                details={l.details} onSelect={() => navigate(a.id)} />)}
          </div>
          {!agents.filter(a => a.data.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).length && <p className="empty">{l.empty}</p>}
        </>)}
    {tab === 'teams' && agents && <Teams agents={agents} l={l} />}
    {tab === 'workflows' && agents && <Workflows agents={agents} l={l} />}
    {tab === 'activity' && agents && <Activity agents={agents} l={l} />}
    {tab === 'browser' && agents && <Browser agents={agents} l={l} />}
  </main>;
}

function AgentEditor({ agent, l, status, skills, models, onBack, onSaved, onDeleted, onError }: {
  agent?: Agent; l: Labels; status?: Status; skills: Named[]; models: {id:string;name:string}[];
  onBack: () => void; onSaved: (id:string) => void; onDeleted: () => void; onError: () => void;
}) {
  const [draft,setDraft] = useState<AgentData>(() => ({...blank,...agent?.data}));
  const [busy,setBusy] = useState(false);
  const [sources,setSources] = useState((agent?.data.sources ?? []).join('\n'));
  const set = <K extends keyof AgentData>(key: K, value: AgentData[K]) => setDraft(d => ({...d,[key]:value}));
  async function act(operation: string, value: unknown, success: (r: {id:string}) => void) {
    setBusy(true);
    try { success(await rpc(operation,value)); } catch { onError(); } finally { setBusy(false); }
  }
  const toggle = (key: 'tools'|'skills'|'connections', id: string, checked: boolean) => {
    const next = checked ? [...new Set([...draft[key],id])] : draft[key].filter(x => x !== id);
    if (key === 'tools' && !checked && draft.workerBindings) {
      const {[id]:_, ...rest} = draft.workerBindings;
      setDraft(d => ({...d,tools:next,workerBindings:rest}));
    } else set(key,next);
  };
  return <Card><div className="studio-stack">
    <div className="studio-row">
      <Button label={l.back} variant="ghost" onClick={onBack} />
      {agent && <Button label={l.chat} variant="secondary" isDisabled={busy} onClick={() => void act('openChat',{id:agent.id},() => {})} />}
      {agent && <Button label={l.advanced} variant="ghost" onClick={() => void act('advanced',{id:agent.id},() => {})} />}
    </div>
    <Heading level={2}>{agent ? agent.data.name : l.newAgent}</Heading>
    <TextInput label={l.name} value={draft.name} onChange={v => set('name',v)} />
    <TextInput label={l.description} value={draft.description} onChange={v => set('description',v)} />
    <TextArea label={l.instructions} value={draft.instructions} onChange={v => set('instructions',v)} />
    <Selector label={l.model} value={draft.model} placeholder={l.defaultModel} emptyText={l.noModels}
      emptySearchText={l.noModels} onChange={v => set('model',v ?? '')}
      options={[{value:'',label:l.defaultModel},...(draft.model && !models.some(m => m.id === draft.model)
        ? [{value:draft.model,label:draft.model}] : []),...models.map(m => ({value:m.id,label:m.name}))]} />
    <CheckboxInput label={l.workspace} value={draft.workspaceAccess} onChange={v => set('workspaceAccess',v)} />
    {!draft.workspaceAccess && <TextArea label={l.sources} value={sources} onChange={setSources} />}
    <Selector label={l.approval} value={draft.approvalMode} onChange={v => {
      if (v === 'ask' || v === 'run' || v === 'always') set('approvalMode',v);
    }} options={[{value:'ask',label:l.ask},{value:'run',label:l.perRun},{value:'always',label:l.always}]} />
    {draft.approvalMode === 'always' && <Banner title={l.approvalWarning} status="warning" />}
    <details><summary>{l.tools}</summary><div className="studio-stack">
      {(status?.tools ?? []).map(t => <CheckboxInput key={t.name} label={t.name === 'browser_use' ? l.browser : t.title || t.name} value={draft.tools.includes(t.name)}
        onChange={v => toggle('tools',t.name,v)} />)}
    </div></details>
    <details><summary>{l.skills}</summary><div className="studio-stack">
      {skills.map(s => <CheckboxInput key={s.id} label={s.data.name} value={draft.skills.includes(s.id)}
        onChange={v => toggle('skills',s.id,v)} />)}
      <CheckboxInput label={l.autoSkills} value={draft.autoSkills} onChange={v => set('autoSkills',v)} />
    </div></details>
    <details><summary>{l.connections}</summary><div className="studio-stack">
      {(status?.connections ?? []).map(c => <CheckboxInput key={c.id} label={c.data.name} value={draft.connections.includes(c.id)}
        onChange={v => toggle('connections',c.id,v)} />)}
    </div></details>
    <details><summary>{l.memory}</summary><div className="studio-stack">
      <p className="muted">{l.memoryHelp}</p>
      <CheckboxInput label={l.memoryEnabled} value={draft.memoryEnabled} onChange={v => set('memoryEnabled',v)} />
      <TextArea label={l.memory} value={draft.memory} onChange={v => set('memory',v)} />
    </div></details>
    <div className="studio-row">
      <Button label={l.save} variant="primary" isDisabled={busy || !draft.name.trim() || !draft.instructions.trim()}
        onClick={() => void act('agentSave',{data:{...draft,sources:sources.split('\n').map(s => s.trim()).filter(Boolean)},id:agent?.id,version:agent?.version},r => onSaved(r.id))} />
      {agent && <Button label={l.remove} variant="destructive" isDisabled={busy} onClick={() => {
        if (window.confirm(l.confirmRemove)) void act('agentDelete',{id:agent.id},onDeleted);
      }} />}
    </div>
  </div></Card>;
}

function Teams({ agents, l }: {agents:Agent[];l:Labels}) {
  const [teams,setTeams] = useState<Team[]>([]);
  const [editing,setEditing] = useState<Team | null>(null);
  const [name,setName] = useState('');
  const [supervisor,setSupervisor] = useState('');
  const [members,setMembers] = useState<Set<string>>(new Set());
  const [team,setTeam] = useState('');
  const requestId=useRef<string | undefined>(undefined);
  const [prompt,setPrompt] = useState('');
  const [error,setError] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => { let live=true; void rpc<Team[]>('teamList').then(t => { if (live) setTeams(t); }).catch(() => { if (live) setError(true); });
    return () => { live=false; }; }, [revision]);
  const reset = () => { setEditing(null); setName(''); setSupervisor(''); setMembers(new Set()); };
  const submit = async () => {
    try {
      await rpc('teamSave',{id:editing?.id,version:editing?.version,data:{name,supervisorId:supervisor,memberIds:[...members]}});
      reset(); setRevision(n => n+1); setError(false);
    } catch { setError(true); }
  };
  return <div className="studio-stack">
    {error && <Banner title={l.error} status="error" />}
    <Card><div className="studio-stack">
      <Heading level={2}>{editing ? l.edit : l.newTeam}</Heading>
      <TextInput label={l.name} value={name} onChange={setName} />
      <Selector label={l.supervisor} value={supervisor} placeholder={l.selectAgent} emptyText={l.empty} emptySearchText={l.empty}
        options={agents.map(a => ({value:a.id,label:a.data.name}))} onChange={v => { setSupervisor(v ?? ''); setMembers(m => new Set([...m].filter(x => x !== v))); }} />
      <p>{l.members} · {l.memberHelp}</p>
      <BotPickerList bots={asBots(agents.filter(a => a.id !== supervisor))} picked={members} emptyHint={l.empty}
        onToggle={id => setMembers(old => { const next=new Set(old); if (next.has(id)) next.delete(id); else if (next.size < 3) next.add(id); return next; })} />
      <div className="studio-row">
        <Button label={l.save} variant="primary" isDisabled={!name.trim() || !supervisor || !members.size}
          onClick={() => void submit()} />
        {editing && <Button label={l.cancel} variant="ghost" onClick={reset} />}
      </div>
    </div></Card>
    {teams.map(t => <Card key={t.id}><div className="studio-row"><strong>{t.name}</strong>
      <Button label={l.edit} variant="ghost" onClick={() => { setEditing(t); setName(t.name); setSupervisor(t.supervisorId); setMembers(new Set(t.memberIds)); }} />
      <Button label={l.remove} variant="ghost" onClick={() => { if (window.confirm(l.confirmRemove))
        void rpc('teamDelete',{id:t.id}).then(() => setRevision(n => n+1)).catch(() => setError(true)); }} />
    </div></Card>)}
    <Card><div className="studio-stack">
      <Selector label={l.chooseTeam} value={team} placeholder={l.chooseTeam} emptyText={l.empty} emptySearchText={l.empty}
        options={teams.map(t => ({value:t.id,label:t.name}))} onChange={v => { setTeam(v ?? ''); requestId.current=undefined; }} />
      <TextArea label={l.teamTask} value={prompt} onChange={v => { setPrompt(v); requestId.current=undefined; }} />
      <Button label={l.start} variant="primary" isDisabled={!team || !prompt.trim()} onClick={() => {
        requestId.current ??= crypto.randomUUID();
        void rpc('teamStart',{teamId:team,prompt,requestId:requestId.current}).then(() => { requestId.current=undefined; setPrompt(''); setError(false); })
          .catch(() => setError(true));
      }} />
    </div></Card>
  </div>;
}

function RunCard({ run, l, onChange }: {run:Run;l:Labels;onChange:() => void}) {
  const [events,setEvents] = useState('');
  const [tools,setTools] = useState<string[]>([]);
  const [error,setError] = useState(false);
  const [expanded,setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let live=true, busy=false, after='0', output='', actions:string[]=[];
    const load=async()=>{
      if (busy) return;
      busy=true;
      try {
        for (let page=0;page<20;page++) {
          const result=await rpc<{events:{seq:string;data:{type:string;text?:string;name?:string}}[]}>('runEvents',{id:run.id,after});
          if (!live || !result.events.length) break;
          for (const event of result.events) {
            if (event.data.type==='delta') output=(output+(event.data.text ?? '')).slice(-200000);
            if (event.data.type==='tool' && event.data.name) actions=[...actions,event.data.name].slice(-100);
            after=String(event.seq);
          }
          if (result.events.length<500) break;
        }
        if (live) { setEvents(output); setTools(actions); setError(false); }
      } catch { if (live) setError(true); }
      finally { busy=false; }
    };
    void load(); const timer=setInterval(()=>void load(),3000);
    return () => { live=false; clearInterval(timer); };
  }, [expanded,run.id]);
  const decide=(approved:boolean) => {
    if (!run.pending) return;
    void rpc('runApproval',{id:run.id,digest:run.pending.digest,approved}).then(onChange).catch(() => setError(true));
  };
  return <ActionCard label={l.detailsRun} title={run.prompt || l.detailsRun} settled={['completed','failed','cancelled'].includes(run.status)}>
    <div className="studio-stack">
      <p role="status">{statusLabel(l,run.status)}</p>
      <Button label={expanded ? l.close : l.detailsRun} variant="ghost" onClick={() => setExpanded(!expanded)} />
      {run.pending && run.status === 'approval' && <div className="studio-stack">
        <strong>{l.action} · {run.pending.name}</strong>
        <ApprovalFields fields={Object.entries(run.pending.args).map(([label,value]) => ({label,value:JSON.stringify(value)}))} />
        <div className="studio-row"><Button label={l.approve} variant="primary" onClick={() => decide(true)} />
          <Button label={l.reject} variant="secondary" onClick={() => decide(false)} /></div>
      </div>}
      {expanded && <><strong>{l.output}</strong><pre dir="auto">{run.result || events}</pre>
        {tools.length > 0 && <><strong>{l.toolActivity}</strong><pre dir="auto">{tools.join(' · ')}</pre></>}</>}
      {!['completed','failed','cancelled','uncertain'].includes(run.status) &&
        <Button label={l.stop} variant="secondary" onClick={() => void rpc('runCancel',{id:run.id}).then(onChange).catch(() => setError(true))} />}
      {error && <p role="alert">{l.error}</p>}
    </div>
  </ActionCard>;
}

function Activity({ agents, l }: {agents:Agent[];l:Labels}) {
  const [runs,setRuns] = useState<Run[]>([]);
  const [teams,setTeams] = useState<TeamRun[]>([]);
  const [teamRun,setTeamRun] = useState<TeamRun>();
  const [agent,setAgent] = useState('');
  const requestId=useRef<string | undefined>(undefined);
  const [prompt,setPrompt] = useState('');
  const [error,setError] = useState(false);
  const [revision,setRevision] = useState(0);
  const reload = useCallback(() => setRevision(n => n+1), []);
  useEffect(() => {
    let live=true;
    const load=()=>void Promise.all([rpc<Run[]>('runList'),rpc<TeamRun[]>('teamRunList')]).then(([r,t]) => {
      if (live) { setRuns(r); setTeams(t); setError(false); }
    }).catch(() => { if (live) setError(true); });
    load(); const timer=setInterval(() => { if (!document.hidden) load(); },3000);
    return () => { live=false; clearInterval(timer); };
  }, [revision]);
  useEffect(() => {
    if (!teamRun?.id) return;
    let live=true;
    const load=()=>void rpc<TeamRun>('teamRunGet',{id:teamRun.id}).then(r => { if (live) setTeamRun(r); }).catch(() => { if (live) setError(true); });
    load(); const timer=setInterval(load,3000);
    return () => { live=false; clearInterval(timer); };
  }, [teamRun?.id,revision]);
  return <div className="studio-stack">
    {error && <Banner title={l.error} status="error" />}
    <Card><div className="studio-stack">
      <Selector label={l.selectAgent} value={agent} placeholder={l.selectAgent} emptyText={l.empty} emptySearchText={l.empty}
        options={agents.map(a => ({value:a.id,label:a.data.name}))} onChange={v => { setAgent(v ?? ''); requestId.current=undefined; }} />
      <TextArea label={l.prompt} value={prompt} onChange={v => { setPrompt(v); requestId.current=undefined; }} />
      <Button label={l.run} variant="primary" isDisabled={!agent || !prompt.trim()} onClick={() => {
        requestId.current ??= crypto.randomUUID();
        void rpc('runStart',{agentId:agent,prompt,requestId:requestId.current}).then(() => { requestId.current=undefined; setPrompt(''); reload(); })
          .catch(() => setError(true));
      }} />
    </div></Card>
    <Heading level={2}>{l.teamRuns}</Heading>
    {teams.map(t => <Card key={t.id}><div className="studio-row">
      <span>{t.prompt} · {statusLabel(l,t.status)}</span>
      <Button label={l.detailsRun} variant="ghost" onClick={() => setTeamRun(t)} />
    </div></Card>)}
    {teamRun && <Card><div className="studio-stack">
      <div className="studio-row"><strong>{statusLabel(l,teamRun.status)}</strong>
        <Button label={l.close} variant="ghost" onClick={() => setTeamRun(undefined)} /></div>
      {teamRun.result && <pre dir="auto">{teamRun.result}</pre>}
      {teamRun.runs?.map(r => <RunCard key={r.id} run={r} l={l} onChange={reload} />)}
      {!['completed','failed','cancelled','uncertain'].includes(teamRun.status) &&
        <Button label={l.stop} variant="secondary" onClick={() => void rpc('teamRunCancel',{id:teamRun.id}).then(reload).catch(() => setError(true))} />}
    </div></Card>}
    <Heading level={2}>{l.agentRuns}</Heading>
    {!runs.length && <p className="empty">{l.noRuns}</p>}
    {runs.map(r => <RunCard key={r.id} run={r} l={l} onChange={reload} />)}
  </div>;
}

function Browser({ agents, l }: {agents:Agent[];l:Labels}) {
  const [available,setAvailable] = useState<boolean>();
  const [profiles,setProfiles] = useState<BrowserProfile[]>([]);
  const [agent,setAgent] = useState('');
  const [site,setSite] = useState('');
  const [origins,setOrigins] = useState('');
  const [session,setSession] = useState<BrowserSession>();
  const [error,setError] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => { let live=true; void rpc<{available:boolean;profiles:BrowserProfile[]}>('browserProfiles').then(r => {
    if (live) { setAvailable(r.available); setProfiles(r.profiles); }
  }).catch(() => { if (live) setError(true); }); return () => { live=false; }; }, [revision]);
  const refresh=()=>{ setSession(undefined); setRevision(n => n+1); };
  return <div className="studio-stack">
    {error && <Banner title={l.error} status="error" />}
    {available === false && <Banner title={l.browserUnavailable} status="info" />}
    {available && !session && <Card><div className="studio-stack">
      <Selector label={l.selectAgent} value={agent} placeholder={l.selectAgent} emptyText={l.empty} emptySearchText={l.empty}
        options={agents.map(a => ({value:a.id,label:a.data.name}))} onChange={v => setAgent(v ?? '')} />
      <TextInput label={l.site} value={site} onChange={setSite} />
      <TextArea label={l.origins} value={origins} onChange={setOrigins} />
      <p className="muted">{l.browserGrant}</p>
      <Button label={l.login} variant="primary" isDisabled={!agent || !site.trim()} onClick={() => {
        void rpc<BrowserSession>('browserLogin',{agentId:agent,site,origins:origins.split('\n').map(x => x.trim()).filter(Boolean)})
          .then(s => { setSession(s); setError(false); }).catch(() => setError(true));
      }} />
    </div></Card>}
    {session && <BrowserScreen session={session} labels={l} onStopped={refresh} onSaved={refresh} />}
    <Heading level={2}>{l.profiles}</Heading>
    {!profiles.length && <p className="empty">{l.empty}</p>}
    {profiles.map(p => <Card key={p.id}><div className="studio-row">
      <span dir="auto">{p.site} · {agents.find(a => a.id === p.agentId)?.data.name}</span>
      <Button label={l.revoke} variant="secondary" onClick={() => {
        if (window.confirm(l.confirmRemove)) void rpc('browserRevoke',{id:p.id}).then(refresh).catch(() => setError(true));
      }} />
    </div></Card>)}
  </div>;
}
