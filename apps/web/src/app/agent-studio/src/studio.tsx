import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, Globe as BrowserIcon, GitBranch, List, LayoutGrid, Network, Plus, Upload, Activity as ActivityIcon } from 'lucide-react';
import { AgentEditor } from './agent-editor';
import { labels, type Labels } from './labels';
import { rpc } from './rpc';
import type { Agent, AgentData, BrowserProfile, BrowserSession, Init, Named, Run, Status, Team, TeamRun } from './types';
import { importAgentTemplate } from './agent-template';
import { agentPresets } from './agent-presets';
import { AgentCard } from './upstream/agent-card';
import { BotPickerList } from './upstream/bot-picker';
import { ActionCard, ApprovalFields } from './upstream/action-card';
import { BrowserScreen } from './upstream/browser-screen';
import { Workflows } from './workflow';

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
  const [seed, setSeed] = useState<Partial<AgentData>>();
  const [importError, setImportError] = useState(false);
  const [showPresets,setShowPresets] = useState(false);
  const importFile = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [view,setView] = useState<'grid'|'list'>('grid');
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
    setSeed(undefined); setShowPresets(false); setSelected(id ?? ''); setTab('agents');
    void rpc('navigate', { area:'agents', id }).catch(() => setError(true));
  };
  const openDraft = (data: Partial<AgentData>) => {
    setSeed(data); setSelected('new'); setTab('agents'); setShowPresets(false);
  };
  const readTemplate = async (file?: File) => {
    if (!file) return;
    setImportError(false);
    try {
      if (file.size > 100000) throw new Error();
      const data = importAgentTemplate(await file.text());
      openDraft({ ...data, workspaceAccess:false, allTools:false, approvalMode:'ask' });
    } catch { setImportError(true); }
    finally { if (importFile.current) importFile.current.value = ''; }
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
    {!(tab === 'agents' && selected) && <nav className="studio-nav" aria-label={l.title}>
      {(['agents','teams','workflows','activity','browser'] as const).map(x =>
        <Button key={x} label={l[x]} icon={{agents:<Bot size={16}/>,teams:<Network size={16}/>,workflows:<GitBranch size={16}/>,activity:<ActivityIcon size={16}/>,browser:<BrowserIcon size={16}/>}[x]} variant={tab === x ? 'secondary' : 'ghost'} onClick={() => changeTab(x)} />)}
    </nav>}
    {error && <Banner title={l.error} status="error" />}
    {!agents && !error && <p role="status">{l.loading}</p>}
    {tab === 'agents' && agents && (selected === 'new' || current
      ? <AgentEditor key={selected} agent={current} seed={seed} l={l} status={status} skills={skills} models={models}
          onDuplicate={openDraft}
          onBack={() => navigate()} onSaved={saved => {
            setAgents(old => [...(old ?? []).filter(a => a.id !== saved.id), saved]);
            refresh(); if (selected === 'new') navigate(saved.id);
          }}
          onDeleted={() => { refresh(); navigate(); }}
          renderRun={(run,onChange) => <RunCard run={run} l={l} onChange={onChange} initialExpanded />} />
      : <>
          <header className="library-heading">
            <div><Heading level={2}>{l.agentLibrary}</Heading><p className="muted">{l.agentIntro}</p></div>
            <div className="library-views">
              <input ref={importFile} type="file" accept=".json,application/json" hidden
                onChange={e => void readTemplate(e.target.files?.[0])} />
              <Button label={l.importAgent} icon={<Upload size={16}/>} variant="secondary" onClick={() => importFile.current?.click()} />
              <Button label={l.agentPresets} icon={<BookOpen size={16}/>} variant="secondary"
                onClick={() => setShowPresets(!showPresets)} />
              <Button label={l.newAgent} icon={<Plus size={16}/>} variant="primary" onClick={() => navigate('new')} />
            </div>
          </header>
          {importError && <Banner title={l.agentImportError} status="error" />}
          {showPresets && <section className="studio-stack" aria-label={l.agentPresets}>
            <Heading level={3}>{l.agentPresets}</Heading>
            <p className="muted">{l.presetHelp}</p>
            <div className="agent-grid">
              {agentPresets(l).map(preset => <Card key={preset.name}>
                <strong>{preset.name}</strong><p className="muted">{preset.instructions}</p>
                <Button label={l.usePreset} variant="secondary" onClick={() => openDraft(preset)} />
              </Card>)}
            </div>
          </section>}
          {status && !status.activeChatgptId && models.length === 0 && <Banner title={l.connectAI} status="info">
            <Button label={l.connections} variant="secondary" onClick={() => void rpc('navigate',{area:'connections'})} />
          </Banner>}
          <div className="library-toolbar">
            <TextInput label={l.search} value={query} onChange={setQuery} />
            <div className="library-views">
              <Button label={l.gridView} icon={<LayoutGrid size={16}/>} variant={view === 'grid' ? 'secondary' : 'ghost'} onClick={() => setView('grid')} />
              <Button label={l.listView} icon={<List size={16}/>} variant={view === 'list' ? 'secondary' : 'ghost'} onClick={() => setView('list')} />
            </div>
          </div>
          <div className={view === 'grid' ? 'agent-grid' : 'agent-list'}>
            {agents.filter(a => a.data.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(a =>
              <AgentCard key={a.id} agent={{id:a.id,name:a.data.name,description:a.data.description,model:a.data.model}}
                appearance={view === 'list' ? 'row' : 'compact'} details={l.details} onSelect={() => navigate(a.id)} />)}
          </div>
          {!agents.filter(a => a.data.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).length && <p className="empty">{query ? l.noResults : l.empty}</p>}
          <div className="studio-row">
            <Card><strong>{l.agentCount} · {agents.length.toLocaleString(init.language)}</strong></Card>
            {metrics && <><Card>{l.requestsToday} · {metrics.requests.toLocaleString(init.language)}</Card>
              <Card>{l.tokensMonth} · {metrics.tokens.toLocaleString(init.language)}</Card></>}
          </div>
        </>)}
    {tab === 'teams' && agents && <Teams agents={agents} l={l} />}
    {tab === 'workflows' && agents && <Workflows agents={agents} l={l} />}
    {tab === 'activity' && agents && <Activity agents={agents} l={l} />}
    {tab === 'browser' && agents && <Browser agents={agents} l={l} />}
  </main>;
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

function RunCard({ run, l, onChange, initialExpanded = false }: {run:Run;l:Labels;onChange:() => void;initialExpanded?:boolean}) {
  const [events,setEvents] = useState('');
  const [tools,setTools] = useState<string[]>([]);
  const [error,setError] = useState(false);
  const [expanded,setExpanded] = useState(initialExpanded);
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
