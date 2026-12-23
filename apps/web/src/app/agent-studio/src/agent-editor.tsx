import { Avatar } from '@astryxdesign/core/Avatar';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Heading } from '@astryxdesign/core/Heading';
import { Selector } from '@astryxdesign/core/Selector';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { ArrowLeft, BookOpen, Copy, Download, FlaskConical, MessageSquare, Settings, SlidersHorizontal, Wrench, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Labels } from './labels';
import { rpc } from './rpc';
import type { Agent, AgentData, Named, Run, Status, Tool } from './types';
import { downloadAgentTemplate } from './agent-template';
import { AgentMemory } from './agent-memory';

type Source = { id: string; name: string };
const blank: AgentData = {
  name: '', description: '', instructions: '', model: '', skills: [], connections: [], tools: [],
  sources: [], workspaceAccess: true, allTools: true, approvalMode: 'ask', autoSkills: false,
  memory: '', memoryEnabled: false,
};
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const initialData = (agent?: Agent): AgentData => ({
  ...blank, ...agent?.data, allTools: agent ? agent.data.allTools === true : true,
});
const toggle = (items: string[], id: string, checked: boolean) =>
  checked ? [...new Set([...items, id])] : items.filter(item => item !== id);
const active = (run: Run) => ['queued', 'planning', 'working', 'summarizing', 'running', 'approval'].includes(run.status);

function DatabaseBinding({ l, name, access, value, allowed, onChange, onAddSource }: {
  l: Labels; name: string; access: 'read' | 'write'; value: string; allowed?: string[];
  onChange: (id: string) => void; onAddSource: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Source[]>([]);
  const [pending, setPending] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(() => {
      void rpc<Source[]>('databaseCatalog', { query }).then(rows => {
        if (live) { setItems(rows); setError(false); }
      }).catch(() => { if (live) { setItems([]); setError(true); } });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [open, query]);
  return <div className="studio-stack compact-stack">
    <TextInput label={l.database + ' · ' + name + ' · ' + (access === 'read' ? l.readOnly : l.writeAccess)}
      value={value} onChange={v => onChange(v.trim())} />
    <details onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{l.databaseSearch}</summary>
      {open && <div className="studio-stack compact-stack">
        <TextInput label={l.databaseSearch} value={query} onChange={v => { setQuery(v); setPending(''); }} />
        <Selector label={l.database} value={pending || (items.some(i => i.id === value) ? value : '')}
          placeholder={l.select} emptyText={l.noResults} emptySearchText={l.noResults}
          options={items.map(i => ({ value: i.id, label: i.name }))}
          onChange={id => {
            if (!id) { setPending(''); return; }
            if (allowed && !allowed.includes(id)) setPending(id);
            else { setPending(''); onChange(id); }
          }} />
        {pending && allowed && !allowed.includes(pending) && <Button label={l.addSource} variant="secondary" onClick={() => {
          onAddSource(pending); onChange(pending); setPending('');
        }} />}
        {error && <p role="alert">{l.databaseSearchError}</p>}
      </div>}
    </details>
  </div>;
}

function Sources({ l, values, onChange }: { l: Labels; values: string[]; onChange: (ids: string[]) => void }) {
  const [items, setItems] = useState<Source[]>();
  const [query, setQuery] = useState('');
  const [id, setId] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    void rpc<Source[]>('sourceList').then(rows => { if (live) setItems(rows); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);
  const matches = (items ?? []).filter(i => i.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <div className="studio-stack compact-stack">
    <p className="muted">{l.sourceHelp}</p>
    <TextInput label={l.sources} value={query} onChange={setQuery} />
    {error ? <p role="alert">{l.error}</p> : !items ? <p role="status">{l.loading}</p> :
      <div className="settings-options">
        {matches.map(i => <CheckboxInput key={i.id} label={i.name} value={values.includes(i.id)}
          onChange={checked => onChange(toggle(values, i.id, checked))} />)}
        {!matches.length && <p className="muted">{l.noResults}</p>}
      </div>}
    {values.filter(value => !items?.some(i => i.id === value)).map(value =>
      <CheckboxInput key={value} label={value} value onChange={checked => onChange(toggle(values, value, checked))} />)}
    <div className="studio-row">
      <TextInput label={l.sourceId} value={id} onChange={setId} />
      <Button label={l.addSource} variant="secondary" isDisabled={!validId(id.trim())}
        onClick={() => { onChange(toggle(values, id.trim(), true)); setId(''); }} />
    </div>
  </div>;
}

export function AgentEditor({ agent, seed, l, status, skills, models, onBack, onSaved, onDeleted, onDuplicate, renderRun }: {
  agent?: Agent; seed?: Partial<AgentData>; l: Labels; status?: Status; skills: Named[]; models: { id: string; name: string }[];
  onBack: () => void; onSaved: (agent: Agent) => void; onDeleted: () => void;
  onDuplicate: (data: AgentData) => void;
  renderRun: (run: Run, onChange: () => void) => ReactNode;
}) {
  const [baseline,setBaseline] = useState(() => agent ? initialData(agent) : { ...blank, ...seed });
  const [draft, setDraft] = useState<AgentData>(baseline);
  const [tab, setTab] = useState('parameters');
  const [memoryDirty,setMemoryDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [toolQuery, setToolQuery] = useState('');
  const [testing, setTesting] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [run, setRun] = useState<Run>();
  const [revision, setRevision] = useState(0);
  const requestId = useRef<string | undefined>(undefined);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const set = <K extends keyof AgentData>(key: K, value: AgentData[K]) =>
    setDraft(d => ({ ...d, [key]: value }));
  const tools = status?.tools ?? [];
  const workerName = (name: string) => /^worker_[0-9a-f]{32}$/.test(name);
  const selectedWorkers = draft.tools.filter(workerName);
  const bindingsReady = selectedWorkers.every(name => {
    const tool = tools.find(t => t.name === name);
    return tool && Object.keys(tool.databases ?? {}).every(key => {
      const id = draft.workerBindings?.[name]?.[key] ?? '';
      return validId(id) && (draft.workspaceAccess || draft.sources.includes(id));
    });
  });
  const changeTool = (name: string, checked: boolean) => setDraft(d => {
    const { [name]: removed, ...rest } = d.workerBindings ?? {};
    return { ...d, tools: toggle(d.tools, name, checked),
      ...(d.workerBindings ? { workerBindings: checked ? d.workerBindings : rest } : {}) };
  });
  const save = async () => {
    setBusy(true); setError(false);
    try {
      const result = await rpc<Agent>('agentSave', { data: draft, id: agent?.id, version: agent?.version });
      const next = initialData(result);
      setBaseline(next); setDraft(next); onSaved(result);
    }
    catch { setError(true); } finally { setBusy(false); }
  };
  const leave = (action: () => void) => { if (!(dirty || memoryDirty) || window.confirm(l.discardChanges)) action(); };
  const act = async (operation: string, success?: () => void) => {
    if (!agent) return;
    setBusy(true); setError(false);
    try { await rpc(operation, { id: agent.id }); success?.(); }
    catch { setError(true); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (!run?.id) return;
    let live = true, pending = false;
    const load = () => {
      if (pending) return;
      pending = true;
      void rpc<Run>('runGet', { id: run.id }).then(r => {
        if (live) { setRun(r); setError(false); }
      }).catch(() => { if (live) setError(true); }).finally(() => { pending = false; });
    };
    load();
    const timer = active(run) ? setInterval(() => { if (!document.hidden) load(); }, 3000) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [run?.id, run?.status, revision]);
  const test = async () => {
    if (!agent || dirty || !draft.model || !prompt.trim()) return;
    setBusy(true); setError(false); requestId.current ??= crypto.randomUUID();
    try {
      const result = await rpc<{ id: string }>('runStart', { agentId: agent.id, prompt, requestId: requestId.current });
      setRun({ id: result.id, status: 'queued', prompt }); requestId.current = undefined; setPrompt('');
    } catch { setError(true); } finally { setBusy(false); }
  };
  const sections = [
    { id: 'parameters', label: l.parameters, icon: <SlidersHorizontal size={16}/> },
    { id: 'accessTools', label: l.accessTools, icon: <Wrench size={16}/> },
    { id: 'knowledge', label: l.knowledge, icon: <BookOpen size={16}/> },
    { id: 'settings', label: l.settings, icon: <Settings size={16}/> },
  ];
  const shownTools = tools.filter(t => (!t.name.startsWith('mcp_') || draft.workspaceAccess) &&
    (!draft.allTools || t.workerId || t.name === 'browser_use') &&
    (t.title || t.name).toLocaleLowerCase().includes(toolQuery.toLocaleLowerCase()));
  const bindingTools: Tool[] = tools.filter(t => t.workerId && selectedWorkers.includes(t.name));
  return <div className="studio-stack">
    <div className="editor-breadcrumb">
      <Button label={l.back} icon={<ArrowLeft size={16} className="directional-icon"/>} variant="ghost" onClick={() => leave(onBack)} />
      <span className="muted">{l.agentLibrary}</span>
    </div>
    <header className="editor-heading">
      <div className="editor-identity">
        <Avatar name={draft.name || l.newAgent} size={60} />
        <div><Heading level={2}>{draft.name || l.newAgent}</Heading>
          <span className="muted" role="status">{dirty ? l.unsaved : agent ? l.saved : l.draft}</span></div>
      </div>
      <div className="editor-actions">
        {agent && <Button label={l.duplicateAgent} icon={<Copy size={16}/>} variant="ghost" isDisabled={busy}
          onClick={() => leave(() => onDuplicate({ ...agent.data, name:(agent.data.name.slice(0, 150) + ' · ' + l.copySuffix).slice(0, 160) }))} />}
        <Button label={l.exportAgent} icon={<Download size={16}/>} variant="ghost" isDisabled={!draft.name.trim() || !draft.instructions.trim()}
          onClick={() => downloadAgentTemplate(draft)} />
        {agent && <Button label={l.chat} icon={<MessageSquare size={16}/>} variant="ghost" isDisabled={busy}
          onClick={() => leave(() => void act('openChat'))} />}
        <Button label={testing ? l.closeTest : l.testAgent} icon={testing ? <X size={16}/> : <FlaskConical size={16}/>}
          variant="secondary" onClick={() => setTesting(!testing)} />
        <Button label={l.save} variant="primary" isDisabled={busy || !draft.name.trim() || !draft.instructions.trim() || !bindingsReady}
          onClick={() => void save()} />
      </div>
    </header>
    {error && <Banner title={l.error} status="error" />}
    {!bindingsReady && <Banner title={l.requiredBinding} status="warning" />}
    <div className={'editor-workspace' + (testing ? ' with-test' : '')}>
      <section className="editor-panel">
        <TabList role="tablist" value={tab} onChange={value=>{
          if (value===tab) return;
          if (tab==='knowledge' && memoryDirty && !window.confirm(l.discardChanges)) return;
          setMemoryDirty(false); setTab(value);
        }} hasDivider>
          {sections.map(s => <Tab key={s.id} value={s.id} label={s.label} icon={s.icon} panelId={'panel-' + s.id} />)}
        </TabList>
        <div className="editor-fields studio-stack" role="tabpanel" id={'panel-' + tab} aria-label={sections.find(s => s.id === tab)?.label}>
          {tab === 'parameters' && <>
            <TextInput label={l.name} dir="auto" value={draft.name} onChange={v => set('name', v)} />
            <TextInput label={l.description} dir="auto" value={draft.description} onChange={v => set('description', v)} />
            <Selector label={l.model} value={draft.model} placeholder={l.defaultModel} emptyText={l.noModels}
              emptySearchText={l.noModels} onChange={v => set('model', v ?? '')}
              options={[{ value: '', label: l.defaultModel }, ...(draft.model && !models.some(m => m.id === draft.model)
                ? [{ value: draft.model, label: draft.model }] : []), ...models.map(m => ({ value: m.id, label: m.name }))]} />
            <p className="muted field-help">{l.modelHelp}</p>
            <TextArea label={l.instructions} dir="auto" rows={10} value={draft.instructions} onChange={v => set('instructions', v)} />
            <p className="muted field-help">{l.instructionsHelp}</p>
          </>}
          {tab === 'accessTools' && <>
            <Heading level={3}>{l.accessTools}</Heading><p className="muted">{l.toolsHelp}</p>
            <CheckboxInput label={l.workspace} value={draft.workspaceAccess} onChange={v =>
              setDraft(d => ({ ...d, workspaceAccess: v, allTools: v ? d.allTools : false }))} />
            {!draft.workspaceAccess && <Sources l={l} values={draft.sources} onChange={v => set('sources', v)} />}
            {draft.workspaceAccess && <>
              <CheckboxInput label={l.allTools} value={draft.allTools === true} onChange={v => set('allTools', v)} />
              {draft.allTools && <p className="muted field-help">{l.allToolsHelp}</p>}
            </>}
            <TextInput label={l.toolSearch} value={toolQuery} onChange={setToolQuery} />
            <div className="settings-options">
              {shownTools.map(t => <div className="setting-option" key={t.name}>
                <CheckboxInput label={t.name === 'browser_use' ? l.browser : t.title || t.name}
                  value={draft.tools.includes(t.name) || Boolean(draft.allTools && t.workerId && !Object.keys(t.databases ?? {}).length)}
                  isDisabled={Boolean(draft.allTools && t.workerId && !Object.keys(t.databases ?? {}).length)}
                  onChange={v => changeTool(t.name, v)} />
                <span className="muted">{t.write ? l.writeAccess : l.readOnly}</span>
              </div>)}
              {!shownTools.length && <p className="muted">{l.noResults}</p>}
              {selectedWorkers.filter(name => !tools.some(t => t.name === name)).map(name =>
                <CheckboxInput key={name} label={l.unavailableTool + ' · ' + name} value
                  onChange={v => changeTool(name, v)} />)}
            </div>
            {bindingTools.map(t => <Card key={t.name}><div className="studio-stack compact-stack">
              <strong>{t.title || t.name}</strong>
              {Object.entries(t.databases ?? {}).map(([key, access]) => <DatabaseBinding key={key} l={l} name={key}
                access={access} value={draft.workerBindings?.[t.name]?.[key] ?? ''}
                allowed={draft.workspaceAccess ? undefined : draft.sources}
                onAddSource={id => set('sources', toggle(draft.sources, id, true))}
                onChange={id => set('workerBindings', { ...draft.workerBindings,
                  [t.name]: { ...draft.workerBindings?.[t.name], [key]: id } })} />)}
            </div></Card>)}
            {!draft.allTools && <>
              <Heading level={3}>{l.connections}</Heading>
              {(status?.connections ?? []).filter(c => c.data.provider !== 'chatgpt').map(c =>
                <CheckboxInput key={c.id} label={c.data.name} value={draft.connections.includes(c.id)}
                  onChange={v => set('connections', toggle(draft.connections, c.id, v))} />)}
            </>}
          </>}
          {tab === 'knowledge' && <>
            <Heading level={3}>{l.knowledge}</Heading><p className="muted">{l.knowledgeHelp}</p>
            <Heading level={3}>{l.skills}</Heading>
            <div className="settings-options">{skills.map(s => <CheckboxInput key={s.id} label={s.data.name}
              value={draft.skills.includes(s.id)} onChange={v => set('skills', toggle(draft.skills, s.id, v))} />)}
              {!skills.length && <p className="muted">{l.empty}</p>}</div>
            <CheckboxInput label={l.autoSkills} value={draft.autoSkills} onChange={v => set('autoSkills', v)} />
            <Heading level={3}>{l.memory}</Heading>
            <CheckboxInput label={l.memoryEnabled} value={draft.memoryEnabled} onChange={v => {
              if (!v && memoryDirty && !window.confirm(l.discardChanges)) return;
              setMemoryDirty(false); set('memoryEnabled', v);
            }} />
            <p className="muted field-help">{l.memoryHelp}</p>
            {draft.memoryEnabled && <TextArea label={l.memory} dir="auto" rows={5} value={draft.memory} onChange={v => set('memory', v)} />}
            {draft.memoryEnabled && (agent && baseline.memoryEnabled
              ? <AgentMemory agentId={agent.id} l={l} onDirty={setMemoryDirty} />
              : <p className="muted">{l.memorySaveFirst}</p>)}
          </>}
          {tab === 'settings' && <>
            <Heading level={3}>{l.settings}</Heading><p className="muted">{l.settingsHelp}</p>
            <Selector label={l.approval} value={draft.approvalMode} onChange={v => {
              if (v === 'ask' || v === 'run' || v === 'always') set('approvalMode', v);
            }} options={[{ value: 'ask', label: l.ask }, { value: 'run', label: l.perRun }, { value: 'always', label: l.always }]} />
            {draft.approvalMode === 'always' && <Banner title={l.approvalWarning} status="warning" />}
            {agent && <Button label={l.remove} variant="destructive" isDisabled={busy} onClick={() => {
              if (window.confirm(l.confirmRemove)) void act('agentDelete', onDeleted);
            }} />}
          </>}
        </div>
      </section>
      {testing && <aside className="editor-test studio-stack" aria-label={l.testAgent}>
        <Heading level={3}>{l.testAgent}</Heading><p className="muted">{l.testHelp}</p>
        {(!agent || dirty) && <Banner title={l.saveFirst} status="info" />}
        {agent && !draft.model && <Banner title={l.modelRequired} status="info" />}
        <TextArea label={l.testPlaceholder} dir="auto" rows={4} value={prompt} onChange={v => { setPrompt(v); requestId.current = undefined; }} />
        <Button label={l.runTest} variant="primary" isDisabled={!agent || dirty || !draft.model || busy || !prompt.trim() || Boolean(run && active(run))}
          onClick={() => void test()} />
        {run && renderRun(run, () => setRevision(n => n + 1))}
      </aside>}
    </div>
  </div>;
}
