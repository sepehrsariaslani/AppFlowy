import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ChatGPTModelSelector, type ChatGPTSelectorStatus } from '../../../components/app/agents/ChatGPTModelSelector';
import { browserKind, capabilitySource, editProject, projectCapabilityPackage, projectFiles, projectManifest, projectStarter,
  validCapabilityKey, validProjectFile, validToolDraft, validManagedDraft, type ProjectCapability, type ProjectPublication, type ProjectResult, type PublishedCapability } from './project-editor';
import { ProjectCapabilitySettings } from './project-capability-settings';
import { ManagedOperations } from './managed-operations';
import { MemberAccess } from './member-access';
import { SecretAccess } from './secret-access';
import { PublishCredentials } from './publish-credentials';
import { WorkerPublicationHistory } from './publication-history';
import { SyncProgressList, type SyncProgress } from './sync-settings';
import { WebhookDeliveries } from './webhook-deliveries';
import { ScopedSecrets, type SecretScope } from './scoped-secrets';

export type StudioInit = {
  type: 'worker-studio-init'; language: 'fa' | 'en'; mode: 'light' | 'dark'; labels: Record<string,string>;
  workerId?: string;
  workspaceAdmin?: boolean; workspaceSettings?: boolean; workspaceVisible?: boolean; adminLabels?: Record<string,string>;
  creationLabels?: Record<string,string>;
  projectLabels?: Record<string,string>;
};
type Definition = { id: string; name: string; kind: string; current_version: number; shared: boolean;
  source_shared: boolean; can_manage: boolean; is_owner?:boolean; can_read_source?:boolean;
  manifest?:BrowserManifest; project_id?:string | null;has_controlled_databases?:boolean };
type ProjectSummary = { id:string; name:string; current_version:number; is_owner?:boolean; can_manage?:boolean; can_read_source?:boolean };
type Request = (operation: string, value?: unknown) => Promise<unknown>;
type StudioSection = 'editor' | 'execution' | 'connections';

export function request(operation: string, value?: unknown): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { removeEventListener('message',receive); reject(new Error('timeout')); },
      ['projectDeploy','projectRestore','managedAction'].includes(operation) ? 300000 : 65000);
    function receive(event: MessageEvent) {
      if (event.source !== parent || event.origin !== location.origin ||
          event.data?.type !== 'worker-studio-response' || event.data.id !== id) return;
      clearTimeout(timer); removeEventListener('message',receive);
      if (event.data.error) {
        const error=new Error(typeof event.data.error === 'string' ? event.data.error : 'unavailable');
        if (Number.isSafeInteger(event.data.retryAfterSeconds) && event.data.retryAfterSeconds>0 && event.data.retryAfterSeconds<=86401)
          Object.assign(error,{retryAfterSeconds:event.data.retryAfterSeconds});
        reject(error);
      } else resolve(event.data.result);
    }
    addEventListener('message',receive);
    parent.postMessage({ type:'worker-studio-request',id,operation,value },location.origin);
  });
}
const rpc: Request = request;
const kinds = ['database','sync','tool','webhook','oauth','pacer','customBlock','customView','customPage'];
const placementKinds: Record<string,string> = { customBlock:'block',customView:'view',customPage:'page' };
type Resource = { id: string; name: string };
type Property = { name: string; type: string };
type BrowserManifest = { name?: string; kind: string; placements?: string[]; databases?: Record<string,string>;
  pages?: Record<string,string>; properties?: Record<string,Record<string,Property>>;
  managedDatabases?:ProjectCapability['managedDatabases'] };

function CatalogSelect({ type, databaseId, value, onChange, label, l }: {
  type: 'database' | 'page' | 'row'; databaseId?: string; value: string; onChange: (value: string) => void;
  label: string; l: (key: string) => string;
}) {
  const [query,setQuery] = useState('');
  const [items,setItems] = useState<Resource[]>([]);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    if (type === 'row' && !databaseId) { setItems([]); return () => { active = false; }; }
    const timer = setTimeout(() => {
      void rpc(type === 'row' ? 'catalogRows' : 'catalog',{type,databaseId,query}).then(
        result => { if (active) setItems(result as Resource[]); },
        () => { if (active) setFailed(true); }
      );
    },250);
    return () => { active = false; clearTimeout(timer); };
  }, [type,databaseId,query]);
  return <VStack gap={1}>
    <TextInput label={l('searchResource')} value={query} onChange={setQuery} />
    <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={label} value={value} onChange={v => onChange(v ?? '')}
      options={[{value:'',label:l('select')},...(value && !items.some(i => i.id === value) ? [{value,label:value}] : []),
        ...items.map(i => ({value:i.id,label:i.name}))]} />
    {failed && <Banner title={l('unavailable')} status='error' />}
  </VStack>;
}

function PropertySelect({ databaseId, properties, value, onChange, l }: {
  databaseId: string; properties: Record<string,Property>; value: Record<string,string>;
  onChange: (value: Record<string,string>) => void; l: (key: string) => string;
}) {
  const [fields,setFields] = useState<Array<Resource & { field_type: string }>>([]);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFields([]); setFailed(false);
    void rpc('fields',{id:databaseId}).then(result => { if (active) setFields(result as Array<Resource & { field_type: string }>); },
      () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [databaseId]);
  return <VStack gap={1}>
    {Object.entries(properties).map(([key,property]) => <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} key={key} label={property.name + ' · ' + key}
      value={value[key] ?? ''} onChange={v => onChange({...value,[key]:v ?? ''})}
      options={[{value:'',label:l('select')},...fields.filter(f => f.field_type.toLowerCase() === property.type.toLowerCase())
        .map(f => ({value:f.id,label:f.name}))]} />)}
    {failed && <Banner title={l('unavailable')} status='error' />}
  </VStack>;
}
function starter(kind='tool') {
  const browser = ['customBlock','customView','customPage'].includes(kind);
  return {
    manifest:{ name:'',kind,entry:'index.ts',databases:browser ? { source:'read' } : kind==='sync' ? { source:'write' } : {},
      ...(kind==='sync' ? { sync:{binding:'source',mode:'incremental' as const} } : {}),
      ...(kind==='webhook' ? {webhook:{ratePerMinute:60,retrySafe:false}} : {}),secrets:[],origins:[],oauth:[] },
    files:{ 'index.ts':browser
      ? "import { databases } from '@hambaft/workers';\nexport default function mount(root: HTMLElement) {\n  const stop = databases.subscribe('source', {}, result => {\n    root.textContent = JSON.stringify(result.rows, null, 2);\n  });\n  return stop;\n}\n"
      : ['sync','webhook'].includes(kind) ? capabilitySource(kind) : "export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n" },
  };
}
const pretty = (value: unknown) => JSON.stringify(value,null,2);
function matchesStarter(source:string,kind:string) {
  try {
    const parsed=JSON.parse(source) as ReturnType<typeof starter>;
    return pretty({...parsed,manifest:{...parsed.manifest,name:''}})===pretty(starter(kind));
  } catch { return false; }
}
export function Studio({ init }: { init: StudioInit }) {
  const l = (key: string) => init.labels[key] || key;
  const pl = (key: string) => init.projectLabels?.[key] || key;
  const [section,setSection] = useState<StudioSection>('editor');
  const lastSection = useRef<StudioSection>('editor');
  const wasVisible = useRef(init.workspaceVisible !== false);
  const sectionNav = useRef<HTMLElement>(null);
  const [connectionOnly,setConnectionOnly]=useState(false);
  const [shareDirty,setShareDirty]=useState(false);
  const [secretAccessDirty,setSecretAccessDirty]=useState(false);
  const showEditor = !connectionOnly;

  function goToSection(next:StudioSection) {
    lastSection.current = next;
    setSection(next);
    const target = document.getElementById('worker-' + next + '-panel');

    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start'});
  }
  useEffect(()=>{
    if (connectionOnly) {
      setSection('execution');
      document.getElementById('worker-execution-panel')?.scrollIntoView({block:'start'});
    }
  },[connectionOnly]);
  const [definitions,setDefinitions] = useState<Definition[]>([]);
  const [projects,setProjects] = useState<ProjectSummary[]>([]);
  const [projectListError,setProjectListError] = useState(false);
  const [projectMode,setProjectMode] = useState(false);
  const [projectId,setProjectId] = useState('');
  const [projectVersion,setProjectVersion] = useState(0);
  const [projectCaps,setProjectCaps] = useState<Record<string,PublishedCapability>>({});
  const [retiredPublished,setRetiredPublished] = useState<Record<string,PublishedCapability>>({});
  const [capabilityRenames,setCapabilityRenames] = useState<Record<string,string>>({});
  const [retireCapabilities,setRetireCapabilities] = useState<string[]>([]);
  const [reactivateCapabilities,setReactivateCapabilities] = useState<string[]>([]);
  const retiredDrafts=useRef<Record<string,{key:string;capability:ProjectCapability}>>({});
  const [capability,setCapability] = useState('');
  const [newCapability,setNewCapability] = useState('');
  const [renamingCapability,setRenamingCapability] = useState(false);
  const [renameKey,setRenameKey] = useState('');
  const [newKind,setNewKind] = useState('tool');
  const [file,setFile] = useState('');
  const [newFile,setNewFile] = useState('');
  const [addingCapability,setAddingCapability] = useState(false);
  const [addingFile,setAddingFile] = useState(false);
  const [advanced,setAdvanced] = useState(false);
  const [invalidProjectEdit,setInvalidProjectEdit] = useState(false);
  const [capabilitySettings,setCapabilitySettings] = useState(true);
  const [showCode,setShowCode] = useState(false);
  const projectOperation = useRef<{ signature:string; key:string } | undefined>(undefined);
  const workerRestoreOperation = useRef<{ signature:string; key:string } | undefined>(undefined);
  const [selected,setSelected] = useState('');
  const [kind,setKind] = useState('tool');
  const [version,setVersion] = useState(0);
  const [source,setSource] = useState(pretty(starter()));
  const [bindings,setBindings] = useState('{}');
  const [input,setInput] = useState('{}');
  const [output,setOutput] = useState('');
  const [syncProgress,setSyncProgress] = useState<SyncProgress[] | null>(null);
  const [error,setError] = useState(false);
  const [rateWait,setRateWait] = useState<number | null>(null);
  useEffect(() => { setSyncProgress(null); },[selected]);
  const [creationDenied,setCreationDenied] = useState(false);
  const [projectConflict,setProjectConflict] = useState(false);
  const [buildError,setBuildError] = useState<'runner'|'build'|undefined>();
  const [webhookSecretMissing,setWebhookSecretMissing] = useState(false);
  const [secretMigrationRequired,setSecretMigrationRequired] = useState(false);
  const [toolError,setToolError] = useState<'input'|'output'|undefined>();
  const [busy,setBusy] = useState(false);
  const [initialState,setInitialState] = useState<'loading'|'ready'|'error'>(init.workerId ? 'loading' : 'ready');

  useEffect(()=>{
    if (!init.workspaceSettings) return;
    const visible = init.workspaceVisible !== false;
    const resume = visible && !wasVisible.current;

    wasVisible.current = visible;
    if (!visible || initialState !== 'ready') return;
    if (resume) document.getElementById('worker-' + lastSection.current + '-panel')?.scrollIntoView({block:'start'});
    let frame=0;

    const update=()=>{
      frame=0;
      const names = connectionOnly ? ['execution','connections'] as const : ['editor','execution','connections'] as const;
      const threshold=(sectionNav.current?.getBoundingClientRect().bottom ?? 0)+12;
      let current:typeof names[number]=names[0];

      for (const name of names) {
        const panel=document.getElementById('worker-' + name + '-panel');

        if (panel) {
          const margin=Number.parseFloat(getComputedStyle(panel).scrollMarginBlockStart) || 0;

          if (panel.getBoundingClientRect().top<=Math.max(threshold,margin+2)) current=name;
        }
      }

      const scroll=document.scrollingElement;

      if (scroll && scroll.scrollHeight>scroll.clientHeight+2 && scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-2)
        current='connections';

      lastSection.current = current;
      setSection(current);
    };

    const onScroll=()=>{if (!frame) frame=requestAnimationFrame(update);};

    update();
    window.addEventListener('scroll',onScroll,{passive:true});
    window.addEventListener('resize',onScroll);
    return ()=>{window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);cancelAnimationFrame(frame);};
  },[init.workspaceSettings,init.workspaceVisible,initialState,connectionOnly]);
  const [initialRevision,setInitialRevision] = useState(0);
  const [provider,setProvider] = useState('');
  const [authUrl,setAuthUrl] = useState('');
  const [connectedProviders,setConnectedProviders]=useState<string[]>([]);
  const [oauthError,setOauthError]=useState(false);
  const [interval,setIntervalValue] = useState('1800');
  const [rollback,setRollback] = useState('');
  const [jobId,setJobId] = useState('');
  const [hookUrl,setHookUrl] = useState('');
  const [webhookSecretValues,setWebhookSecretValues] = useState<Record<string,string>>({});
  const [webhookSecretsSaved,setWebhookSecretsSaved] = useState<string[]>([]);
  const [maintenance,setMaintenance] = useState('{}');
  const [models,setModels] = useState<Resource[]>([]);
  const [modelAccount,setModelAccount] = useState('');
  const [modelStatus,setModelStatus] = useState<'loading'|'ready'|'disconnected'|'reconnect'|'empty'|'budget'|'unavailable'>('loading');
  const [modelRevision,setModelRevision] = useState(0);
  const [examples,setExamples] = useState<string[]>([]);
  const [example,setExample] = useState('');
  const [model,setModel] = useState('');
  const [prompt,setPrompt] = useState('');
  const [baseline,setBaseline] = useState(() => ({ source:pretty(starter()), prompt:'' }));
  const sourceDirty = source !== baseline.source;
  const dirty = sourceDirty || shareDirty || secretAccessDirty || prompt !== baseline.prompt;
  const editorSnapshot=useRef({projectId,selected,source,prompt});
  editorSnapshot.current={projectId,selected,source,prompt};
  useEffect(() => {
    if (init.workspaceSettings) parent.postMessage({ type:'worker-studio-dirty', dirty }, location.origin);
  }, [dirty, init.workspaceSettings]);
  const [placement,setPlacement] = useState('');
  const [target,setTarget] = useState('');
  const [rowId,setRowId] = useState('');
  const [previewBindings,setPreviewBindings] = useState<Record<string,string>>({});
  const [previewPages,setPreviewPages] = useState<Record<string,string>>({});
  const [previewProperties,setPreviewProperties] = useState<Record<string,Record<string,string>>>({});
  const project = useMemo(() => projectMode ? projectManifest(source) : undefined,[source,projectMode]);
  const activeKey = project && Object.hasOwn(project.capabilities,capability) ? capability
    : Object.keys(project?.capabilities ?? {})[0] ?? '';
  const publishedKey=Object.entries(capabilityRenames).find(([,key])=>key===activeKey)?.[0] ??
    (Object.hasOwn(projectCaps,activeKey) ? activeKey : undefined);
  const files = useMemo(() => projectMode ? projectFiles(source) : {},[source,projectMode]);
  const activeFile = Object.hasOwn(files,file) ? file
    : project?.capabilities[activeKey]?.entry ?? Object.keys(files)[0] ?? '';
  const manifest = useMemo((): BrowserManifest | undefined => {
    if (projectMode) return project?.capabilities[activeKey];
    try {
      const parsed = JSON.parse(source) as { manifest?: BrowserManifest } | null;
      const value = parsed?.manifest;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
    } catch { return undefined; }
  },[source,projectMode,project,activeKey]);
  const standalone=useMemo(()=>{
    if (projectMode) return undefined;
    try {
      const pkg=JSON.parse(source) as {manifest:ProjectCapability;files:Record<string,string>};
      return pkg?.manifest && typeof pkg.manifest.kind==='string' && typeof pkg.manifest.entry==='string' &&
        pkg.files && typeof pkg.files==='object' && !Array.isArray(pkg.files) ? pkg : undefined;
    } catch { return undefined; }
  },[source,projectMode]);
  const syncManifest = useMemo((): ProjectCapability | undefined => {
    if (connectionOnly) {
      const value=definitions.find(d=>d.id===selected)?.manifest as ProjectCapability | undefined;
      return value?.kind==='sync' ? value : undefined;
    }
    if (projectMode) return project?.capabilities[activeKey]?.kind==='sync' ? project.capabilities[activeKey] : undefined;
    try {
      const value=(JSON.parse(source) as {manifest?:ProjectCapability}).manifest;
      return value?.kind==='sync' && typeof value.entry==='string' ? value : undefined;
    } catch { return undefined; }
  },[source,projectMode,project,activeKey,connectionOnly,definitions,selected]);
  const webhookManifest=useMemo(():ProjectCapability|undefined=>{
    if (projectMode || connectionOnly) return undefined;
    try {
      const value=(JSON.parse(source) as {manifest?:ProjectCapability}).manifest;
      return value?.kind==='webhook' && typeof value.entry==='string' ? value : undefined;
    } catch { return undefined; }
  },[source,projectMode,connectionOnly]);
  const toolManifest=useMemo(():ProjectCapability|undefined=>{
    if (projectMode || connectionOnly) return undefined;
    try {
      const value=(JSON.parse(source) as {manifest?:ProjectCapability}).manifest;
      return value?.kind==='tool' && typeof value.entry==='string' ? value : undefined;
    } catch { return undefined; }
  },[source,projectMode,connectionOnly]);
  const toolDraftsValid=projectMode ? Boolean(project) && Object.values(project?.capabilities ?? {}).every(cap=>validToolDraft(cap.tool) && validManagedDraft(cap))
    : validToolDraft(toolManifest?.tool) && (!standalone || validManagedDraft(standalone.manifest));
  const webhookConfig=(projectMode ? project?.capabilities[activeKey] : webhookManifest)?.webhook;
  const webhookSecrets=webhookConfig?.signature ? [webhookConfig.signature.secret] : webhookConfig?.verify?.secrets ?? [];
  const webhookSecretKey=JSON.stringify(webhookSecrets);
  useEffect(()=>{
    setWebhookSecretValues({}); setWebhookSecretsSaved([]);
  },[webhookSecretKey]);
  useEffect(()=>{setHookUrl('');},[selected]);
  const executionManifest=connectionOnly ? definitions.find(d=>d.id===selected)?.manifest : manifest;
  const selectedDefinition=definitions.find(d=>d.id===selected);
  const hasManaged=Boolean(selectedDefinition?.has_controlled_databases ||
    Object.keys(selectedDefinition?.manifest?.managedDatabases ?? {}).length);
  const boundDatabases = useMemo((): Record<string,string> => {
    try {
      const value=JSON.parse(bindings) as Record<string,string>;
      return value && typeof value==='object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  },[bindings]);
  useEffect(() => {
    if (!projectMode) return;
    const published = publishedKey ? projectCaps[publishedKey] : undefined;
    setSelected(published?.id ?? '');
    setVersion(published?.version ?? 0);
    setKind(published?.kind ?? project?.capabilities[activeKey]?.kind ?? 'tool');
  }, [projectMode,projectCaps,publishedKey,activeKey,project]);
  const changeName = (name: string) => {
    if (!manifest) return;
    try {
      const pkg = JSON.parse(source) as { manifest: BrowserManifest };
      setSource(pretty({ ...pkg, manifest:{ ...pkg.manifest, name } }));
    } catch { setError(true); }
  };
  const changeProject = (change:Parameters<typeof editProject>[1]) => {
    try { setSource(editProject(source,change)); setInvalidProjectEdit(false); return true; }
    catch { setInvalidProjectEdit(true); return false; }
  };
  const changeCapability=(value:ProjectCapability)=>{
    const previous=project?.capabilities[activeKey];
    const changes=Object.entries(value.oauthProviders ?? {}).filter(([name,config])=>
      JSON.stringify(previous?.oauthProviders?.[name])!==JSON.stringify(config));
    const shared=changes.some(([name,config])=>Object.entries(project?.capabilities ?? {}).some(([key,cap])=>
      key!==activeKey && cap.oauthProviders?.[name] && JSON.stringify(cap.oauthProviders[name])!==JSON.stringify(config)));
    if (shared && !window.confirm(pl('oauthSharedNotice'))) return;
    changeProject(p=>{
      p.manifest.capabilities[activeKey]=value;
      for (const [key,cap] of Object.entries(p.manifest.capabilities)) if (key!==activeKey) {
        for (const [name,config] of changes) if (cap.oauthProviders?.[name])
          cap.oauthProviders[name]=config;
      }
    });
  };
  const addCapability = () => {
    if (secretAccessDirty && !window.confirm(pl('memberDiscard'))) return;
    const key = newCapability.trim(), entry = key + '.ts';
    if (!validCapabilityKey(key) || !project || Object.hasOwn(project.capabilities,key) ||
        Object.hasOwn(projectCaps,key) || Object.hasOwn(retiredPublished,key) || Object.hasOwn(files,entry)) {
      setInvalidProjectEdit(true); return;
    }
    if (changeProject(p => {
      p.manifest.capabilities[key] = { kind:newKind,entry,...(newKind==='sync'
        ? {databases:{source:'write'},sync:{binding:'source',mode:'incremental'}} : {}),
        ...(newKind==='webhook' ? {webhook:{ratePerMinute:60,retrySafe:false}} : {}) };
      p.files[entry] = capabilitySource(newKind);
    })) { setCapability(key); setFile(''); setNewCapability(''); setAddingCapability(false); }
  };
  const renameCapability = () => {
    const key=renameKey.trim();
    if (!publishedKey || !project || !validCapabilityKey(key) || Object.hasOwn(project.capabilities,key) ||
        Object.hasOwn(projectCaps,key) && key!==publishedKey) {
      setInvalidProjectEdit(true); return;
    }
    if (!changeProject(p=>{
      p.manifest.capabilities[key]=p.manifest.capabilities[activeKey];
      delete p.manifest.capabilities[activeKey];
    })) return;
    setCapabilityRenames(previous=>{
      const next={...previous};
      if (key===publishedKey) delete next[publishedKey]; else next[publishedKey]=key;
      return next;
    });
    setCapability(key);setFile('');setRenameKey('');setRenamingCapability(false);
  };
  const retireCapability=()=>{
    if (!publishedKey || !project || secretAccessDirty && !window.confirm(pl('memberDiscard')) ||
        !window.confirm(pl('retireCapabilityNotice'))) return;
    if (!changeProject(p=>{delete p.manifest.capabilities[activeKey];})) return;
    retiredDrafts.current[publishedKey]={key:activeKey,capability:project.capabilities[activeKey]};
    setRetireCapabilities(previous=>[...previous,publishedKey]);
    setCapabilityRenames(previous=>{const next={...previous};delete next[publishedKey];return next;});
    setCapability('');setFile('');setRenamingCapability(false);setRenameKey('');
  };
  const undoRetirement=(key:string)=>{
    const draft=retiredDrafts.current[key] ?? {key,capability:projectManifest(baseline.source)?.capabilities[key]};
    if (!draft.capability || !project || Object.hasOwn(project.capabilities,draft.key)) {
      setInvalidProjectEdit(true);return;
    }
    const capability=draft.capability;
    if (!changeProject(p=>{p.manifest.capabilities[draft.key]=capability;})) return;
    if (draft.key!==key) setCapabilityRenames(previous=>({...previous,[key]:draft.key}));
    delete retiredDrafts.current[key];
    setRetireCapabilities(previous=>previous.filter(value=>value!==key));setCapability(draft.key);
  };
  const reactivateCapability=(key:string)=>run(async()=>{
    if (secretAccessDirty && !window.confirm(pl('memberDiscard'))) return;
    const retired=retiredPublished[key];
    if (!retired || !project || Object.hasOwn(project.capabilities,key)) throw new Error();
    const saved=await rpc('get',{id:retired.id}) as {manifest:ProjectCapability & {name:string};files:Record<string,string>};
    if (editorSnapshot.current.projectId!==projectId || editorSnapshot.current.source!==source ||
        saved.manifest.kind!==retired.kind || !Object.hasOwn(saved.files,saved.manifest.entry)) throw new Error();
    const {name:_name,...capability}=saved.manifest;
    if (!changeProject(p=>{
      p.manifest.capabilities[key]=capability;
      for (const [file,content] of Object.entries(saved.files)) if (!Object.hasOwn(p.files,file)) p.files[file]=content;
    })) return;
    setReactivateCapabilities(previous=>[...previous,key]);setCapability(key);setFile('');
  });
  const addFile = () => {
    const name = newFile.trim();
    if (!validProjectFile(name) || Object.hasOwn(files,name)) { setInvalidProjectEdit(true); return; }
    if (changeProject(p => { p.files[name] = ''; })) { setFile(name); setNewFile(''); setAddingFile(false); }
  };
  const placements = manifest && placementKinds[manifest.kind]
    ? manifest.placements ?? [placementKinds[manifest.kind]] : [];
  const activePlacement = placements.includes(placement) ? placement : placements[0];
  const targetType = ['view','row'].includes(activePlacement) ? 'database' : 'page';
  const bindingNames = Object.keys(manifest?.databases ?? {}).sort().join('|');
  const pageNames = Object.keys(manifest?.pages ?? {}).sort().join('|');
  useEffect(() => {
    setPreviewBindings(previous => Object.fromEntries((bindingNames ? bindingNames.split('|') : []).map(k => [k,previous[k] ?? ''])));
    setPreviewPages(previous => Object.fromEntries((pageNames ? pageNames.split('|') : []).map(k => [k,previous[k] ?? ''])));
  },[bindingNames,pageNames]);
  useEffect(() => { setTarget(''); setRowId(''); },[activePlacement]);
  useEffect(() => {
    let active = true;

    void rpc('examples').then(result => { if (active) setExamples(result as string[]); },() => undefined);
    return () => { active = false; };
  },[]);
  useEffect(() => {
    if (init.workspaceSettings && init.workspaceVisible === false) return;
    let active = true;

    setModelStatus('loading');
    setModels([]);
    setModelAccount('');
    void rpc('models').then(result => {
      if (active) {
        const response = result as {models:Resource[];accountName?:string};
        const list = response.models;

        setModels(list); setModelAccount(response.accountName ?? ''); setModel(list[0]?.id ?? '');
        setModelStatus(list.length ? 'ready' : 'empty');
      }
    },error => {
      if (!active) return;
      const code = error instanceof Error ? error.message : '';

      setModelStatus(code === 'chatgpt_disconnected' ? 'disconnected' : code === 'provider_reconnect' ? 'reconnect'
        : code === 'budget_exhausted' ? 'budget' : 'unavailable');
    });
    return () => { active = false; };
  },[modelRevision, init.workspaceSettings, init.workspaceVisible]);
  const owner = useRef(0);
  const run = async (action: () => Promise<void>) => {
    const current = ++owner.current;
    setBusy(true); setError(false); setRateWait(null); setCreationDenied(false); setProjectConflict(false); setWebhookSecretMissing(false); setSecretMigrationRequired(false); setToolError(undefined); setBuildError(undefined);
    try { await action(); } catch (error) {
      if (current === owner.current) {
        setError(true);
        if (error instanceof Error && error.message==='worker_rate_limited') {
          const seconds=(error as Error & {retryAfterSeconds?:number}).retryAfterSeconds;
          setRateWait(seconds ?? 0);
        }
        setCreationDenied(error instanceof Error && error.message === 'worker_creation_denied');
        setProjectConflict(projectMode && error instanceof Error && error.message === 'worker_conflict');
        setBuildError(error instanceof Error && error.message==='worker_runner_unavailable' ? 'runner'
          : error instanceof Error && error.message==='worker_build_failed' ? 'build' : undefined);
        setWebhookSecretMissing(error instanceof Error && error.message === 'webhook_secret_missing');
        setSecretMigrationRequired(error instanceof Error && error.message === 'worker_secret_migration_required');
        setToolError(error instanceof Error && error.message === 'worker_tool_input_invalid' ? 'input'
          : error instanceof Error && error.message === 'worker_tool_output_invalid' ? 'output' : undefined);
      }
    }
    finally { if (current === owner.current) setBusy(false); }
  };
  const refresh = async () => {
    const list = await rpc('list') as Definition[];
    setDefinitions(list);
    try {
      setProjects(await rpc('projectList') as ProjectSummary[]);
      setProjectListError(false);
    } catch { setProjectListError(true); }
    return list;
  };
  const applyProject = (id:string,result:ProjectResult,preferredWorker?:string) => {
    const key = Object.keys(result.capabilities).find(k => result.capabilities[k].id === preferredWorker)
      ?? Object.keys(result.manifest.capabilities)[0] ?? '';
    const next = pretty({ manifest:result.manifest,files:result.files });
    setProjectMode(true); setProjectId(id); setProjectVersion(result.version); setProjectCaps(result.capabilities);
    setRetiredPublished(result.retiredCapabilities ?? {});
    setCapabilityRenames({});setRetireCapabilities([]);setReactivateCapabilities([]);retiredDrafts.current={};setRenamingCapability(false);setRenameKey('');
    setCapability(key); setSource(next); setBaseline({ source:next,prompt });
    setFile(''); setInvalidProjectEdit(false);
    setOutput(''); setAuthUrl(''); projectOperation.current = undefined;
  };
  const loadProject = async (id:string, preferredWorker?:string) => {
    const result = await rpc('projectGet',{id}) as ProjectResult;

    applyProject(id,result,preferredWorker);
  };
  const newProject = () => {
    const next = pretty(projectStarter());
    setProjectMode(true); setProjectId(''); setProjectVersion(0); setProjectCaps({}); setCapability('tool');
    setRetiredPublished({});setCapabilityRenames({});setRetireCapabilities([]);setReactivateCapabilities([]);retiredDrafts.current={};setRenamingCapability(false);setRenameKey('');
    setSelected(''); setVersion(0); setSource(next); setBaseline({ source:next,prompt });
    setFile(''); setInvalidProjectEdit(false); setAdvanced(false);
    setOutput(''); projectOperation.current = undefined;
  };
  const loadDefinition = async (id: string) => {
    setOutput(''); setAuthUrl(''); setAdvanced(false); setShowCode(false); setCapabilitySettings(true);
    if (id === 'newProject') { newProject(); return; }
    if (id.startsWith('project:')) { await loadProject(id.slice(8)); return; }
    if (!id) {
      setProjectMode(false); setProjectId(''); setProjectCaps({}); setProjectVersion(0);
      const next = pretty(starter(kind));
      setSelected(''); setVersion(0); setSource(next); setBaseline({ source:next, prompt });
      return;
    }
    const result = await rpc('get',{ id }) as { version:number; manifest: { kind:string }; files: unknown; canManage:boolean; projectId?:string };
    if (result.projectId && result.canManage) { await loadProject(result.projectId,id); return; }
    setProjectMode(false); setProjectId(''); setProjectCaps({}); setProjectVersion(0);
    if (!result.canManage) { setSelected(''); setVersion(0); }
    else { setSelected(id); setVersion(result.version); }
    setKind(result.manifest.kind);
    const next = pretty({ manifest:result.manifest,files:result.files });
    setSource(next); setBaseline({ source:next, prompt });
  };
  const load = (id: string) => {
    if ((sourceDirty || shareDirty || secretAccessDirty) && !window.confirm(l('discardDraftNotice'))) return;
    void run(() => loadDefinition(id));
  };
  const initialActions=useRef({run,refresh,loadDefinition,invalidate:()=>{owner.current++;}});
  initialActions.current={run,refresh,loadDefinition,invalidate:()=>{owner.current++;}};
  useEffect(() => {
    const actions=initialActions.current;
    let active = true;
    setInitialState(init.workerId ? 'loading' : 'ready');
    void actions.run(async () => {
      const list = await actions.refresh();
      if (!active || !init.workerId) return;
      const item=list.find(d=>d.id===init.workerId);
      if (!item) throw new Error('unavailable');
      if (!item.can_manage || item.can_read_source===false) {
        setConnectionOnly(true); setSection('execution'); setSelected(item.id); setVersion(item.current_version); setKind(item.kind);
      } else await actions.loadDefinition(init.workerId);
      if (active) setInitialState('ready');
    }).finally(() => {
      if (active) setInitialState(state => state === 'loading' ? 'error' : state);
    });
    return () => { active = false; actions.invalidate(); };
  }, [init.workerId, initialRevision]);
  const publish = () => run(async () => {
    if (secretAccessDirty && !window.confirm(pl('memberDiscard'))) return;
    const pkg: unknown = JSON.parse(source);
    if (projectMode) {
      const signature = JSON.stringify({ source,projectId,projectVersion,capabilityRenames,retireCapabilities,reactivateCapabilities });
      if (projectOperation.current?.signature !== signature)
        projectOperation.current = { signature,key:crypto.randomUUID() };
      const result = await rpc('projectDeploy',{ package:pkg,...(projectId ? { id:projectId,expectedVersion:projectVersion } : {}),
        ...(Object.keys(capabilityRenames).length ? {capabilityRenames} : {}),
        ...(retireCapabilities.length ? {retireCapabilities,confirmRetirement:true} : {}),
        ...(reactivateCapabilities.length ? {reactivateCapabilities,confirmReactivation:true} : {}),
        idempotencyKey:projectOperation.current.key }) as ProjectPublication;
      setProjectId(result.id); setProjectVersion(result.version); setProjectCaps(result.capabilities);
      setRetiredPublished(previous=>{
        const next={...previous};
        for (const key of retireCapabilities) if (projectCaps[key]) next[key]=projectCaps[key];
        for (const key of reactivateCapabilities) delete next[key];
        return next;
      });
      setCapabilityRenames({});setRetireCapabilities([]);setReactivateCapabilities([]);retiredDrafts.current={};setRenamingCapability(false);setRenameKey('');
      setBaseline({ source,prompt }); setOutput(pretty(result)); projectOperation.current = undefined;
      await refresh(); return;
    }
    const result = await rpc('deploy',{ package:pkg,...(selected ? { id:selected,expectedVersion:version } : {}) }) as {id:string;version:number};
    setSelected(result.id); setVersion(result.version); setBaseline({ source, prompt });
    setOutput(pretty(result)); await refresh();
  });
  const restoreProjectVersion=async(target:number)=>{
    if (secretAccessDirty && !window.confirm(pl('memberDiscard'))) return false;
    let restored=false;
    const preserveDraft=sourceDirty || prompt!==baseline.prompt;

    await run(async()=>{
      if (!projectId || !Number.isSafeInteger(target) || target<1) throw new Error();
      const signature=JSON.stringify({projectId,projectVersion,restore:String(target)});

      if (projectOperation.current?.signature!==signature)
        projectOperation.current={signature,key:crypto.randomUUID()};
      const result=await rpc('projectRestore',{id:projectId,version:target,expectedVersion:projectVersion,
        idempotencyKey:projectOperation.current.key}) as ProjectPublication;

      restored=true;
      if (projectOperation.current?.signature===signature) projectOperation.current=undefined;
      if (editorSnapshot.current.projectId===projectId) {
        setProjectVersion(result.version);setProjectCaps(result.capabilities);
        setCapabilityRenames(previous=>Object.fromEntries(Object.entries(result.capabilities).flatMap(([key,child])=>{
          const old=Object.entries(projectCaps).find(([,value])=>value.id===child.id)?.[0];
          const draft=old && Object.hasOwn(previous,old) ? previous[old] : old;
          return draft && draft!==key ? [[key,draft]] : [];
        })));
        setRetireCapabilities(previous=>Object.entries(result.capabilities).flatMap(([key,child])=>{
          const old=Object.entries(projectCaps).find(([,value])=>value.id===child.id)?.[0];
          return old && previous.includes(old) ? [key] : [];
        }));
        retiredDrafts.current=Object.fromEntries(Object.entries(result.capabilities).flatMap(([key,child])=>{
          const old=Object.entries(projectCaps).find(([,value])=>value.id===child.id)?.[0];
          return old && retiredDrafts.current[old] ? [[key,retiredDrafts.current[old]]] : [];
        }));
        const saved=await rpc('projectGet',{id:projectId}) as ProjectResult;

        if (editorSnapshot.current.projectId===projectId) {
          setRetiredPublished(saved.retiredCapabilities ?? {});
          setReactivateCapabilities(previous=>previous.filter(key=>
            !Object.values(result.capabilities).some(child=>child.id===retiredPublished[key]?.id)));
          if (!preserveDraft && editorSnapshot.current.source===source && editorSnapshot.current.prompt===prompt)
            applyProject(projectId,saved,selected);
          else setBaseline({source:pretty({manifest:saved.manifest,files:saved.files}),prompt:baseline.prompt});
        }
      }
      await refresh();
    });
    return restored;
  };
  const restoreWorkerVersion=async(target:number)=>{
    let restored=false;
    const preserveDraft=sourceDirty || prompt!==baseline.prompt;

    await run(async()=>{
      if (!selected || !Number.isSafeInteger(target) || target<1) throw new Error();
      const signature=JSON.stringify({selected,version,restore:target});

      if (workerRestoreOperation.current?.signature!==signature)
        workerRestoreOperation.current={signature,key:crypto.randomUUID()};
      await rpc('rollback',{id:selected,version:target,expectedVersion:version,
        idempotencyKey:workerRestoreOperation.current.key});
      restored=true;
      if (workerRestoreOperation.current?.signature===signature) workerRestoreOperation.current=undefined;
      if (editorSnapshot.current.selected===selected) {
        setVersion(target);
        const saved=await rpc('get',{id:selected}) as {version:number;manifest:unknown;files:unknown};
        const next=pretty({manifest:saved.manifest,files:saved.files});

        if (editorSnapshot.current.selected===selected) {
          setVersion(saved.version);
          if (!preserveDraft && editorSnapshot.current.source===source && editorSnapshot.current.prompt===prompt) {
            setSource(next);setBaseline({source:next,prompt});
          } else setBaseline({source:next,prompt:baseline.prompt});
        }
      }
      await refresh();
    });
    return restored;
  };
  const show = (operation: string, value?: unknown) => run(async () => { setOutput(pretty(await rpc(operation,value))); });
  const secretScopes:SecretScope[]=[
    ...projects.filter(item=>item.is_owner).map(item=>({kind:'project' as const,id:item.id,name:item.name+' · '+pl('project')})),
    ...definitions.filter(item=>item.is_owner && !item.project_id).map(item=>({
      kind:'worker' as const,id:item.id,name:item.name+' · '+l('workerName'),
    })),
  ];
  const preferredSecretScope=projectMode && projectId ? 'project:'+projectId
    : selected ? 'worker:'+selected : '';
  const selectedProjectId=projectMode ? projectId : definitions.find(item=>item.id===selected)?.project_id;
  const connectionWorker=projectMode ? publishedKey ? projectCaps[publishedKey]?.id : undefined : selected || undefined;
  const connectionCapability=connectionOnly ? definitions.find(item=>item.id===selected)?.manifest as ProjectCapability | undefined
    : projectMode ? project?.capabilities[activeKey] : standalone?.manifest;
  useEffect(()=>{
    let active=true;
    setConnectedProviders([]); setOauthError(false); setAuthUrl(''); setProvider('');
    const refreshConnections=()=>{
      void rpc('oauthList',{workerId:connectionWorker}).then(result=>{
        if (active) setConnectedProviders(Array.isArray(result) ? result.filter((v):v is string=>typeof v==='string') : []);
      },()=>{if (active) setOauthError(true);});
    };
    refreshConnections();
    const channel=typeof BroadcastChannel==='function' ? new BroadcastChannel('hambaft-worker-oauth') : undefined;
    if (channel) channel.onmessage=event=>{
      if (event.data?.type!=='worker-oauth-complete') return;
      setAuthUrl(''); setOauthError(!event.data.ok);
      if (event.data.ok) refreshConnections();
    };
    return ()=>{active=false; channel?.close();};
  },[connectionWorker,version]);
  const selectedSecretScope=selectedProjectId ? {kind:'project' as const,id:selectedProjectId}
    : {kind:'worker' as const,id:selected};
  const canEditSelectedSecrets=selectedProjectId ? projects.some(item=>item.id===selectedProjectId && item.is_owner)
    : definitions.some(item=>item.id===selected && item.is_owner);
  const modelPickerStatus: ChatGPTSelectorStatus = modelStatus === 'loading' ? 'loading'
    : modelStatus === 'ready' ? 'ready' : modelStatus === 'empty' ? 'empty' : 'error';
  const modelPickerLabels = {
    model: l('model'), effort: l('model'), dialog: l('model'),
    speed: l('model'), speedUnavailable: l('aiModelsUnavailable'),
    advanced: l('model'), faster: l('model'), smarter: l('model'), usageWarning: l('generationNotice'),
    modelIntelligence: l('model'), sliderDescription: l('generationNotice'), backToSettings: l('model'),
    search: l('searchResource'), loading: l('aiModelsLoading'), loadError: l('aiModelsUnavailable'),
    empty: l('aiModelsEmpty'), noMatch: l('noResources'), retry: l('retry'),
  };
  const buildMessage=buildError ? pl(buildError==='runner' ? 'workerRunnerUnavailable' : 'workerBuildFailed') : undefined;
  const rateMessage=rateWait===null ? undefined : rateWait>0
    ? l('rateLimited')+' · '+l('retryAfter')+' '+new Intl.NumberFormat(init.language).format(rateWait)
    : l('rateLimited');
  if (init.workerId && initialState !== 'ready') return <main className='worker-studio'>
    <Layout height='auto' content={<LayoutContent isScrollable={false} padding={2}>
      {initialState === 'loading' ? <Text>{l('loadingDefinitions')}</Text> : <VStack gap={2}>
        <Banner title={l('unavailable')} status='error' />
        <Button label={l('retry')} onClick={() => setInitialRevision(n => n + 1)} />
      </VStack>}
    </LayoutContent>} />
  </main>;
  return <main className={init.workspaceSettings ? 'worker-studio worker-studio-settings' : 'worker-studio'}>
    <Layout height='auto' contentWidth={init.workspaceSettings ? 1440 : 960} header={init.workspaceSettings ? undefined : <LayoutHeader hasDivider>
      <VStack gap={1}><Heading level={1}>{l('studio')}</Heading><Text>{l('studioNotice')}</Text></VStack>
    </LayoutHeader>} content={<LayoutContent isScrollable={false} padding={init.workspaceSettings ? 0 : 2}>
    <VStack gap={4}>
      {init.workspaceSettings && <nav ref={sectionNav} className='worker-section-nav' aria-label={l('studio')}>
        {(!connectionOnly ? ['editor','execution','connections'] as const : ['execution','connections'] as const).map(item=>
          <a key={item} href={'#worker-' + item + '-panel'} aria-current={section===item ? 'location' : undefined}
            onClick={event=>{event.preventDefault(); goToSection(item);}}>
            {l(item==='editor' ? 'editorTab' : item==='execution' ? 'executionTab' : 'connections')}
          </a>)}
        {showEditor && <div className='worker-section-action'>
          <Button label={l('publish')} variant='primary' isLoading={busy} isDisabled={!toolDraftsValid} onClick={() => void publish()} />
        </div>}
      </nav>}
      {showEditor && <section id='worker-editor-panel' tabIndex={-1} aria-label={l('editorTab')}>
      <VStack gap={4}>
      {init.workspaceSettings && <VStack gap={1}>
        <Heading level={2}>{l('editorTab')}</Heading>
        <Text type='supporting' color='secondary'>{l('settingsSectionDescription')}</Text>
      </VStack>}
      <div className={init.workspaceSettings ? 'worker-studio-editor-grid' : undefined}>
      <div className='worker-studio-source-card'>
      <Card><VStack gap={3}>
        {init.workspaceSettings && <TextInput label={l('workerName')}
          value={projectMode ? project?.name ?? '' : typeof manifest?.name === 'string' ? manifest.name : ''}
          onChange={changeName} isDisabled={!manifest || busy} />}
        {(!init.workspaceSettings || !selected && !projectId) && <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('component')}
          options={[{ value:'',label:l('newWorker') },{ value:'newProject',label:pl('newProject') },
            ...projects.filter(p=>p.can_manage!==false && p.can_read_source!==false).map(p => ({ value:'project:' + p.id,label:p.name })),
            ...definitions.filter(d => !d.project_id && d.can_manage && d.can_read_source!==false).map(d => ({ value:d.id,label:d.name }))]}
          value={projectMode ? projectId ? 'project:' + projectId : 'newProject' : selected}
          onChange={v => void load(v ?? '')} isDisabled={busy} />}
        {projectListError && <Banner title={pl('projectListError')} status='error' />}
        {projectMode && <>
          <Text>{pl('projectNotice')}</Text>
          {projectId && <Text>{l('version')} · {new Intl.NumberFormat(init.language).format(projectVersion)}</Text>}
          <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
            label={pl('capability')} value={activeKey} onChange={v => {
              if (secretAccessDirty && !window.confirm(pl('memberDiscard'))) return;
              setCapability(v ?? ''); setFile(''); setCapabilitySettings(true);setRenamingCapability(false);setRenameKey('');
            }}
            options={Object.keys(project?.capabilities ?? {}).map(key => ({ value:key,label:key }))} />
          {project?.capabilities[activeKey] && <>
            <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
              label={l('kind')} value={project.capabilities[activeKey].kind} isDisabled={Boolean(publishedKey) || reactivateCapabilities.includes(activeKey)}
              options={kinds.map(k => ({value:k,label:l(k)}))} onChange={v => {
                if (v && !publishedKey && !reactivateCapabilities.includes(activeKey) && v !== project.capabilities[activeKey].kind) {
                  const cap = project.capabilities[activeKey];
                  if (!window.confirm(pl('kindNotice'))) return;
                  changeProject(p => {
                    const {sync,allowReplace,webhook,tool,...rest}=cap;
                    p.manifest.capabilities[activeKey] = browserKind(cap.kind) === browserKind(v)
                      ? {...rest,kind:v,...(v === 'sync' && cap.kind==='sync' ? {sync,allowReplace} : {}),
                        ...(v==='webhook' ? {webhook:webhook ?? {ratePerMinute:60,retrySafe:false}} : {})}
                      : {kind:v,entry:cap.entry,databases:cap.databases};
                  });
                  setCapabilitySettings(false);
                }
              }} />
            <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
              label={pl('entryFile')} value={project.capabilities[activeKey].entry}
              options={Object.keys(files).filter(f => !f.endsWith('.css')).map(f => ({value:f,label:f}))}
              onChange={v => {
                if (v && changeProject(p => { p.manifest.capabilities[activeKey].entry = v; })) setFile(v);
              }} />
            <Button variant='secondary' label={capabilitySettings ? pl('hideSettings') : pl('showSettings')}
              onClick={() => setCapabilitySettings(value => !value)} />
            {capabilitySettings && <ProjectCapabilitySettings key={activeKey} project value={project.capabilities[activeKey]}
              l={pl} platform={l} onChange={changeCapability} />}
            {publishedKey && (renamingCapability ? <VStack gap={2}>
              <Text>{pl('renameCapabilityNotice')}</Text>
              <TextInput label={pl('capabilityKey')} value={renameKey} onChange={setRenameKey} />
              <HStack gap={2}><Button label={pl('renameCapability')} isDisabled={!renameKey.trim() || renameKey.trim()===activeKey} onClick={renameCapability} />
                <Button label={l('cancel')} variant='secondary' onClick={()=>{
                  setRenamingCapability(false);setRenameKey('');setInvalidProjectEdit(false);
                }} /></HStack>
            </VStack> : <Button variant='secondary' label={pl('renameCapability')} onClick={()=>{
              setRenameKey(activeKey);setRenamingCapability(true);
            }} />)}
            {publishedKey && Object.keys(project.capabilities).length>1 &&
              <Button variant='secondary' label={pl('retireCapability')} onClick={retireCapability} />}
            {!publishedKey && Object.keys(project.capabilities).length > 1 &&
              <Button variant='secondary' label={pl('removeCapability')} onClick={() => {
                if (window.confirm(pl('removeNotice')) && changeProject(p => { delete p.manifest.capabilities[activeKey]; })) {
                  setReactivateCapabilities(previous=>previous.filter(key=>key!==activeKey));
                  setCapability(''); setFile('');
                }
              }} />}
          </>}
          {retireCapabilities.map(key=><HStack key={key} gap={2}>
            <Text><bdi dir='auto'>{key}</bdi></Text>
            <Button variant='secondary' label={pl('undoRetirement')} onClick={()=>undoRetirement(key)} />
          </HStack>)}
          {Object.keys(retiredPublished).filter(key=>!reactivateCapabilities.includes(key)).map(key=><HStack key={key} gap={2}>
            <Text><bdi dir='auto'>{key}</bdi></Text>
            <Button variant='secondary' label={pl('reactivateCapability')} isDisabled={busy || Boolean(project && Object.hasOwn(project.capabilities,key))}
              onClick={()=>void reactivateCapability(key)} />
          </HStack>)}
          {!!Object.keys(retiredPublished).length && <Text>{pl('reactivateCapabilityNotice')}</Text>}
          {addingCapability ? <VStack gap={2}>
            <TextInput label={pl('capabilityKey')} value={newCapability} onChange={setNewCapability} />
            <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
              label={pl('newCapabilityKind')} value={newKind} options={kinds.map(k => ({value:k,label:l(k)}))}
              onChange={v => { if (v) setNewKind(v); }} />
            <HStack gap={2}><Button label={pl('addCapability')} isDisabled={!newCapability.trim() || !project}
              onClick={addCapability} /><Button label={l('cancel')} variant='secondary'
              onClick={() => { setAddingCapability(false); setInvalidProjectEdit(false); }} /></HStack>
          </VStack> : <Button label={pl('addCapability')} variant='secondary' onClick={() => setAddingCapability(true)} />}
          {invalidProjectEdit && <Banner title={pl('invalidEdit')} status='error' />}
        </>}
        {!projectMode && !selected && <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('kind')} options={kinds.map(k => ({ value:k,label:l(k) }))}
          value={kind} onChange={v => {
          if (v && v !== kind && (matchesStarter(source,kind) || window.confirm(l('discardDraftNotice')))) {
            const next=starter(v);
            setKind(v); setSource(pretty({...next,manifest:{...next.manifest,name:manifest?.name ?? ''}}));
          }
        }} />}
        {!projectMode && standalone && !advanced && <ProjectCapabilitySettings value={standalone.manifest}
          l={pl} platform={l} onChange={value=>{
            setSource(pretty({...standalone,manifest:value}));
          }} />}
        {advanced || (projectMode ? !project : !standalone) ? <div className='worker-source'>
          <TextArea label={l('package')} value={source} onChange={setSource} rows={16} />
        </div> : <>
          {showCode && (projectMode && project ? <>
            <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
              label={pl('sourceFile')} value={activeFile} onChange={v => setFile(v ?? '')}
              options={Object.keys(files).map(f => ({value:f,label:f}))} />
            <div className='worker-source'><TextArea label={pl('sourceCode')} value={files[activeFile] ?? ''} rows={16}
              onChange={value => changeProject(p => { p.files[activeFile] = value; })} /></div>
            {addingFile ? <VStack gap={2}>
              <TextInput label={pl('newFile')} value={newFile} onChange={setNewFile} />
              <HStack gap={2}><Button label={pl('addFile')} isDisabled={!newFile.trim()} onClick={addFile} />
                <Button label={l('cancel')} variant='secondary' onClick={() => { setAddingFile(false); setInvalidProjectEdit(false); }} />
              </HStack>
            </VStack> : <Button label={pl('addFile')} variant='secondary' onClick={() => setAddingFile(true)} />}
          </> : standalone && <>
            <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
              label={pl('sourceFile')} value={Object.hasOwn(standalone.files,file) ? file : standalone.manifest.entry}
              onChange={v=>setFile(v ?? '')} options={Object.keys(standalone.files).map(f=>({value:f,label:f}))} />
            <div className='worker-source'><TextArea label={pl('sourceCode')} rows={16}
              value={standalone.files[Object.hasOwn(standalone.files,file) ? file : standalone.manifest.entry] ?? ''}
              onChange={value=>{
                const key=Object.hasOwn(standalone.files,file) ? file : standalone.manifest.entry;
                setSource(pretty({...standalone,files:{...standalone.files,[key]:value}}));
              }} /></div>
          </>)}
        </>}
        {(project || standalone) && !advanced && <Button variant='secondary'
          label={showCode ? pl('hideSource') : pl('sourceCode')} onClick={()=>setShowCode(value=>!value)} />}
        <Button variant='secondary' label={advanced ? pl('visualEditor') : pl('advancedEditor')}
          onClick={() => {setAdvanced(value => !value); setShowCode(false);}} />
        <HStack gap={2}>
          {!init.workspaceSettings && <Button label={l('publish')} variant='primary' isLoading={busy}
            isDisabled={!toolDraftsValid} onClick={() => void publish()} />}
          {!projectMode && selected && definitions.find(d=>d.id===selected)?.is_owner!==false && <Button label={l('share')} onClick={() => {
            if (window.confirm(l('shareComponentNotice'))) void run(async () => {
              await rpc('share',{ id:selected,shared:!definitions.find(d => d.id===selected)?.shared }); await refresh();
            });
          }} />}
          {!projectMode && selected && definitions.find(d=>d.id===selected)?.is_owner!==false && definitions.find(d => d.id === selected)?.shared && <Button label={l('shareSource')} onClick={() => {
            if (window.confirm(l('shareSourceNotice'))) void run(async () => {
              await rpc('shareSource',{id:selected,shared:!definitions.find(d => d.id === selected)?.source_shared}); await refresh();
            });
          }} />}
          {projectId ? <Button label={l('reload')} onClick={() => void load('project:' + projectId)} />
            : selected && <Button label={l('reload')} onClick={() => void load(selected)} />}
        </HStack>
        {projectMode && projectId && projects.find(p=>p.id===projectId)?.is_owner===true &&
          <MemberAccess key={'project:'+projectId} type='project' id={projectId} l={pl} onDirty={setShareDirty} />}
        {!projectMode && selected && definitions.find(d=>d.id===selected)?.is_owner===true &&
          <MemberAccess key={'worker:'+selected} type='worker' id={selected} l={pl} onDirty={setShareDirty} />}
        {(selected || projectId) && <HStack gap={2}>
          <TextInput label={l('version')} value={rollback} onChange={setRollback} />
          <Button label={l('rollback')} onClick={() => {
            if (projectMode) {
              void restoreProjectVersion(Number(rollback)); return;
            }
            if (window.confirm(pl('workerRestoreNotice'))) void restoreWorkerVersion(Number(rollback));
          }} />
        </HStack>}
      </VStack></Card>
      </div>
      <details className='worker-draft-tools'><summary>{pl('draftTools')}</summary>
      <VStack gap={3}>
      <Card><VStack gap={2}>
        <Heading level={2}>{l('examples')}</Heading>
        <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('examples')} value={example} onChange={v => setExample(v ?? '')}
          options={[{value:'',label:l('select')},...examples.map(name => ({
            value:name,label:l(({ 'movie-carousel':'movieCarousel','diary-book':'diaryBook','image-map':'imageMap' } as Record<string,string>)[name] ?? name),
          }))]} />
        <Button label={l('loadExample')} isDisabled={busy || !example} onClick={() => {
          if (window.confirm(l('replaceDraftNotice'))) void run(async () => {
            const draft = await rpc('example',{name:example}) as { manifest: BrowserManifest };
            setProjectMode(false); setProjectId(''); setProjectCaps({}); setProjectVersion(0);
            setSelected(''); setVersion(0); setKind(draft.manifest.kind); setSource(pretty(draft)); setOutput('');
          });
        }} />
      </VStack></Card>
      <Card><VStack gap={2}>
        <Heading level={2}>{l('generate')}</Heading>
        <Text>{l('generationNotice')}</Text>
        {modelStatus === 'ready' && modelAccount && <Text>{l('usingAIAccount')} · <bdi dir='auto'>{modelAccount}</bdi></Text>}
        <ChatGPTModelSelector modelName={models.find(item => item.id === model)?.name ?? (model || l('select'))}
          modelOptions={models.map(item => ({value:item.id,label:item.name}))} effortOptions={[]}
          selectedModel={model} selectedEffort='' labels={modelPickerLabels} disabled={busy}
          dir={init.language === 'fa' ? 'rtl' : 'ltr'} modelOnly modelStatus={modelPickerStatus}
          onRetryModels={() => setModelRevision(revision => revision + 1)}
          onModelChange={setModel} onEffortChange={() => undefined} className='w-full max-w-[320px] align-middle' />
        {modelStatus !== 'ready' && <Banner title={l(modelStatus === 'loading' ? 'aiModelsLoading'
          : modelStatus === 'disconnected' ? 'aiConnectionRequired' : modelStatus === 'reconnect' ? 'aiReconnectRequired'
            : modelStatus === 'empty' ? 'aiModelsEmpty' : modelStatus === 'budget' ? 'aiBudgetExhausted' : 'aiModelsUnavailable')}
          status={modelStatus === 'loading' ? 'info' : 'error'}
          role={['loading','empty'].includes(modelStatus) ? 'status' : 'alert'} />}
        {['disconnected','reconnect','empty','unavailable'].includes(modelStatus) && <Button label={l('manageAIAccount')}
          variant='secondary' onClick={() => void rpc('manageAI').catch(() => undefined)} />}
        <TextArea label={l('generationPrompt')} value={prompt} onChange={setPrompt} rows={3} />
        <Button label={l('generate')} isDisabled={busy || !model || !prompt.trim()} onClick={() => {
          if (sourceDirty && !window.confirm(l('discardDraftNotice'))) return;
          void run(async () => {
            const draft = await rpc('generate',{model,prompt}) as { manifest: BrowserManifest };
            setProjectMode(false); setProjectId(''); setProjectCaps({}); setProjectVersion(0);
            setSelected(''); setVersion(0); setKind(draft.manifest.kind); setSource(pretty(draft)); setOutput('');
          });
        }} />
      </VStack></Card>
      </VStack>
      </details>
      </div>
      {placements.length > 0 && <Card><VStack gap={2}>
        <Heading level={2}>{l('preview')}</Heading>
        <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('placement')} value={activePlacement} onChange={v => setPlacement(v ?? '')}
          options={placements.map(p => ({value:p,label:l(p)}))} />
        <CatalogSelect type={targetType} value={target} onChange={v => { setTarget(v); setRowId(''); }}
          label={l('previewTarget')} l={l} />
        {activePlacement === 'row' && <CatalogSelect type='row' databaseId={target} value={rowId} onChange={setRowId}
          label={l('row')} l={l} />}
        {Object.keys(manifest?.databases ?? {}).map(name => <CatalogSelect key={name} type='database'
          value={previewBindings[name] ?? ''} onChange={v => {
            setPreviewBindings(previous => ({...previous,[name]:v}));
            setPreviewProperties(previous => ({...previous,[name]:{}}));
          }} label={name} l={l} />)}
        {Object.entries(manifest?.pages ?? {}).map(([name]) => <CatalogSelect key={name} type='page'
          value={previewPages[name] ?? ''} onChange={v => setPreviewPages(previous => ({...previous,[name]:v}))} label={name} l={l} />)}
        {Object.entries(manifest?.properties ?? {}).map(([name,properties]) => previewBindings[name] && <PropertySelect
          key={name + previewBindings[name]} databaseId={previewBindings[name]} properties={properties}
          value={previewProperties[name] ?? {}} onChange={value => setPreviewProperties(previous => ({...previous,[name]:value}))} l={l} />)}
        <Button label={l('preview')} isDisabled={busy || !target || activePlacement === 'row' && !rowId}
          onClick={() => void run(async () => {
            await rpc('preview',{package:projectMode ? projectCapabilityPackage(source,activeKey) : JSON.parse(source),
              placement:activePlacement,targetType,targetId:target,
              rowId,bindings:previewBindings,configuration:{pages:previewPages,
                properties:Object.fromEntries(Object.keys(manifest?.properties ?? {}).map(name => [name,previewProperties[name] ?? {}]))}});
          })} />
        {error && <Banner title={rateMessage ?? buildMessage ?? (toolError ? pl(toolError==='input' ? 'toolInputInvalid' : 'toolOutputInvalid') : creationDenied ? init.creationLabels?.denied ?? l('unavailable') : projectConflict ? pl('projectConflict') : l('unavailable'))} status='error' />}
      </VStack></Card>}
      </VStack>
      </section>}
      <section id='worker-execution-panel' tabIndex={-1} aria-label={l('executionTab')}>
      <VStack gap={4}>
      {init.workspaceSettings && <VStack gap={1}>
        <Heading level={2}>{l('executionTab')}</Heading>
        <Text type='supporting' color='secondary'>{l('executionSectionDescription')}</Text>
      </VStack>}
      {selected && selectedDefinition?.can_manage && !selectedDefinition.project_id &&
        <WorkerPublicationHistory key={selected} id={selected} version={version} language={init.language} request={rpc}
          onRestore={restoreWorkerVersion}
          l={key=>init.projectLabels?.[key] || init.labels[key] || key} />}
      {connectionOnly && <Card><VStack gap={3}>
        <Text>{pl('connectionNotice')}</Text>
        <Selector label={l('component')} value={selected} options={definitions.map(d=>({value:d.id,label:d.name}))}
          onChange={value=>{ const item=definitions.find(d=>d.id===value); if (item) {
            setSelected(item.id); setVersion(item.current_version); setKind(item.kind); setBindings('{}'); setInput('{}'); setOutput('');
          } }} />
        {definitions.find(d=>d.id===selected)?.can_read_source && <Button variant='secondary' label={pl('sourceView')}
          onClick={()=>void show('get',{id:selected})} />}
      </VStack></Card>}
      {selected && !['customBlock','customView','customPage'].includes(kind) && <Card><VStack gap={3}>
        <Heading level={2}>{l('run')}</Heading>
        {Object.keys(executionManifest?.databases ?? {}).map(name => <CatalogSelect key={name}
          type='database' value={boundDatabases[name] ?? ''} label={name} l={l} onChange={value =>
            setBindings(pretty({...boundDatabases,[name]:value}))} />)}
        <TextArea label={l('bindings')} value={bindings} onChange={setBindings} />
        <TextArea label={l('input')} value={input} onChange={setInput} />
        <Button label={l('run')} onClick={() => void run(async () => {
          setOutput(pretty(await rpc('run',{ id:selected,version,bindings:JSON.parse(bindings),input:JSON.parse(input) })));
        })} />
        {syncManifest?.sync && <Button variant='secondary' label={pl('syncPreview')} onClick={() => void run(async () => {
          setOutput(pretty(await rpc('syncPreview',{ id:selected,version,bindings:JSON.parse(bindings),input:JSON.parse(input) })));
        })} />}
        {kind === 'sync' && <HStack gap={2}>
          <TextInput label={l('interval')} value={interval} onChange={setIntervalValue} />
          <Button label={l('schedule')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => {
              setOutput(pretty(await rpc('jobCreate',{ workerId:selected,version,kind:'schedule',
                intervalSeconds:Number(interval),bindings:JSON.parse(bindings),input:JSON.parse(input),consent:true })));
            });
          }} />
        </HStack>}
        {kind==='webhook' && canEditSelectedSecrets && webhookSecrets.length>0 && <VStack gap={2}>
          <Text>{pl('webhookSecretNotice')}</Text>
          {webhookSecrets.map(name=><VStack gap={2} key={name}>
            <Text><bdi dir='auto'>{name}</bdi></Text>
            <TextInput label={l('secretValue')} value={webhookSecretValues[name] ?? ''} onChange={v=>{
              setWebhookSecretValues(old=>({...old,[name]:v}));
              setWebhookSecretsSaved(old=>old.filter(item=>item!==name));
            }} type='password' />
            <Button variant='secondary' label={l('saveSecret')} isDisabled={!webhookSecretValues[name] || busy}
              onClick={()=>void run(async()=>{
                await rpc('scopeSecretSet',{...selectedSecretScope,name,value:webhookSecretValues[name]});
                setWebhookSecretValues(old=>({...old,[name]:''}));
                setWebhookSecretsSaved(old=>[...old,name]);
              })} />
            {webhookSecretsSaved.includes(name) && <Text>{l('saved')}</Text>}
          </VStack>)}
        </VStack>}
        {kind === 'webhook' && <Button label={l('webhookJob')} onClick={() => {
          if (window.confirm(l('jobConsent'))) void run(async () => {
            const job=await rpc('jobCreate',{ workerId:selected,version,kind:'webhook',
              bindings:JSON.parse(bindings),consent:true }) as {id:string;hookUrl?:string};
            setJobId(job.id); setHookUrl(job.hookUrl ?? ''); setOutput(job.hookUrl ? '' : pretty(job));
          });
        }} />}
      </VStack></Card>}
      {selected && !connectionOnly && hasManaged && ['database','sync'].includes(kind) &&
        <ManagedOperations key={selected} workerId={selected} declarations={selectedDefinition?.manifest?.managedDatabases}
          request={rpc} l={pl} onBound={(binding,id)=>{
            const next={...boundDatabases};
            if (id) next[binding]=id; else delete next[binding];
            setBindings(pretty(next));
          }} />}
      {selected && ['database','sync'].includes(kind) && <Card><VStack gap={3}>
        {!hasManaged && <>
        <Heading level={2}>{l('managed')}</Heading>
        <TextArea label={l('maintenance')} value={maintenance} onChange={setMaintenance} />
        <HStack gap={2}>
          <Button label={l('managed')} onClick={() => void show('managedStatus',{id:selected})} />
          <Button label={l('provision')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => setOutput(pretty(await rpc('provision',{
              id:selected,data:{...JSON.parse(maintenance),confirm:true}
            }))));
          }} />
          <Button label={l('attach')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => setOutput(pretty(await rpc('attach',{
              id:selected,data:{...JSON.parse(maintenance),confirm:true}
            }))));
          }} />
        </HStack>
        </>}
        {kind === 'sync' && <HStack gap={2}>
          <Button label={l('syncStatus')} onClick={() => void show('syncStatus',{id:selected})} />
          {syncManifest?.sync && <>
            <Button label={pl('syncCycles')} onClick={() => void run(async () => {
              setSyncProgress(await rpc('syncCycles',{id:selected}) as SyncProgress[]);
            })} />
            <Button label={pl('syncReset')} isDisabled={!boundDatabases[syncManifest.sync.binding]} onClick={() => {
              const binding=syncManifest.sync!.binding;
              if (window.confirm(pl('syncResetNotice'))) void run(async () => setOutput(pretty(await rpc('syncReset',{
                id:selected,data:{binding,databaseId:boundDatabases[binding],confirm:true}
              }))));
            }} />
          </>}
          <Button label={l('syncRecover')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => setOutput(pretty(await rpc('syncRecover',{
              id:selected,data:{...JSON.parse(maintenance),confirm:true}
            }))));
          }} />
        </HStack>}
        {kind==='sync' && syncProgress && <SyncProgressList rows={syncProgress} l={pl} language={init.language} />}
      </VStack></Card>}
      <Card><VStack gap={3}>
        {hookUrl && <>
          <Heading level={3}>{pl('webhookUrl')}</Heading>
          <Text>{pl('webhookUrlNotice')}</Text>
          <TextInput label={pl('webhookUrl')} value={hookUrl} onChange={()=>{}} isReadOnly />
          <Button variant='secondary' label={l('cancel')} onClick={()=>setHookUrl('')} />
        </>}
        <HStack gap={2}>
          <Button label={l('runs')} onClick={() => void show('runs')} />
          <Button label={l('jobs')} onClick={() => void show('jobs')} />
        </HStack>
        <TextInput label={l('jobId')} value={jobId} onChange={setJobId} />
        <WebhookDeliveries key={jobId} jobId={jobId} l={pl} language={init.language} />
        <HStack gap={2}>
          <Button label={l('pause')} onClick={() => void show('jobToggle',{ id:jobId,enabled:false })} />
          <Button label={l('resume')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void show('jobToggle',{ id:jobId,enabled:true,consent:true });
          }} />
        </HStack>
      </VStack></Card>
      </VStack>
      </section>
      <section id='worker-connections-panel' tabIndex={-1} aria-label={l('connections')}>
      <VStack gap={3}>
      {init.workspaceSettings && <VStack gap={1}>
        <Heading level={2}>{l('connections')}</Heading>
        <Text type='supporting' color='secondary'>{l('connectionsSectionDescription')}</Text>
      </VStack>}
      <ScopedSecrets key={preferredSecretScope} scopes={secretScopes} preferred={preferredSecretScope} request={rpc}
        l={key=>init.projectLabels?.[key] || init.labels[key] || key} />
      {connectionWorker && (projectMode ? projects.find(p=>p.id===projectId)?.is_owner
        : definitions.find(d=>d.id===selected)?.is_owner) &&
        <SecretAccess key={connectionWorker+':'+(projectMode && publishedKey ? projectCaps[publishedKey].version : version)}
          id={connectionWorker} version={projectMode && publishedKey ? projectCaps[publishedKey].version : version}
          l={pl} onDirty={setSecretAccessDirty} />}
      {projectMode && projectId && projects.find(item=>item.id===projectId)?.can_manage &&
        <PublishCredentials key={projectId} id={projectId} version={projectVersion} language={init.language} request={rpc}
          onRestore={restoreProjectVersion}
          l={key=>key.startsWith('publish') || key.startsWith('publication') || key==='confirm' ? pl(key) : l(key)} />}
      <Card><VStack gap={3}>
        <Heading level={2}>{pl('oauthConnections')}</Heading>
        {connectionCapability?.oauth?.length ? <Selector label={l('provider')} value={provider}
          placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')}
          options={connectionCapability.oauth.map(name=>({value:name,label:name}))}
          onChange={name=>{setProvider(name ?? '');setAuthUrl('');}} />
          :
        <TextInput label={l('provider')} value={provider} onChange={setProvider} />
        }
        <Button label={l('connect')} isDisabled={!validCapabilityKey(provider) ||
          Boolean(connectionCapability?.oauthProviders?.[provider] && (!connectionWorker || sourceDirty))}
          onClick={() => void run(async () => {
          const result = await rpc('oauthConnect',{ provider,
            ...(connectionCapability?.oauthProviders?.[provider] ? {workerId:connectionWorker} : {}) }) as { url:string };
          if (new URL(result.url).protocol !== 'https:') throw new Error();
          setAuthUrl(result.url);
        })} />
        {authUrl && <a href={authUrl} target='_blank' rel='noopener noreferrer'>{l('continue')}</a>}
        {oauthError && <Banner title={pl('oauthConnectionError')} status='error' />}
        {connectedProviders.length ? connectedProviders.map(name=><HStack key={name} gap={2}>
          <Text><bdi dir='auto'>{name}</bdi></Text>
          <Button variant='secondary' label={l('disconnect')} onClick={()=>{
            if (window.confirm(pl('oauthDisconnectNotice'))) void run(async()=>{
              await rpc('oauthDisconnect',{provider:name,workerId:connectionWorker});
              setConnectedProviders(current=>current.filter(item=>item!==name));
            });
          }} />
        </HStack>) : <Text>{pl('oauthNoConnections')}</Text>}
      </VStack></Card>
      </VStack>
      </section>
      {(error || output) && <Card><VStack gap={3}>
        {error && <Banner title={rateMessage ?? buildMessage ?? (secretMigrationRequired ? pl('scopedSecretLegacy') : toolError ? pl(toolError==='input' ? 'toolInputInvalid' : 'toolOutputInvalid') : webhookSecretMissing ? pl('webhookSecretMissing') : creationDenied ? init.creationLabels?.denied ?? l('unavailable') : projectConflict ? pl('projectConflict') : l('unavailable'))} status='error' />}
        {secretMigrationRequired && init.workspaceSettings && <Button label={l('connections')} onClick={()=>{
          goToSection('connections'); setError(false); setSecretMigrationRequired(false);
        }} />}
        {output && <pre className='worker-result' dir='ltr' aria-live='polite'>{output}</pre>}
      </VStack></Card>}
    </VStack>
    </LayoutContent>} />
  </main>;
}
