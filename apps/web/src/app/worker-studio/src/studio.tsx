import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ChatGPTModelSelector, type ChatGPTSelectorStatus } from '../../../components/app/agents/ChatGPTModelSelector';

export type StudioInit = {
  type: 'worker-studio-init'; language: 'fa' | 'en'; mode: 'light' | 'dark'; labels: Record<string,string>;
  workerId?: string;
  workspaceAdmin?: boolean; workspaceSettings?: boolean; workspaceVisible?: boolean; adminLabels?: Record<string,string>;
  creationLabels?: Record<string,string>;
};
type Definition = { id: string; name: string; kind: string; current_version: number; shared: boolean;
  source_shared: boolean; can_manage: boolean };
type Request = (operation: string, value?: unknown) => Promise<unknown>;

export function request(operation: string, value?: unknown): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { removeEventListener('message',receive); reject(new Error('timeout')); },65000);
    function receive(event: MessageEvent) {
      if (event.source !== parent || event.origin !== location.origin ||
          event.data?.type !== 'worker-studio-response' || event.data.id !== id) return;
      clearTimeout(timer); removeEventListener('message',receive);
      event.data.error ? reject(new Error(typeof event.data.error === 'string' ? event.data.error : 'unavailable'))
        : resolve(event.data.result);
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
  pages?: Record<string,string>; properties?: Record<string,Record<string,Property>> };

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
    manifest:{ name:'',kind,entry:'index.ts',databases:browser ? { source:'read' } : {},secrets:[],origins:[],oauth:[] },
    files:{ 'index.ts':browser
      ? "import { databases } from '@hambaft/workers';\nexport default function mount(root: HTMLElement) {\n  const stop = databases.subscribe('source', {}, result => {\n    root.textContent = JSON.stringify(result.rows, null, 2);\n  });\n  return stop;\n}\n"
      : "export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n" },
  };
}
const pretty = (value: unknown) => JSON.stringify(value,null,2);
export function Studio({ init }: { init: StudioInit }) {
  const l = (key: string) => init.labels[key] || key;
  const [section,setSection] = useState<'editor'|'execution'|'connections'>('editor');
  const showEditor = !init.workspaceSettings || section === 'editor';
  const showExecution = !init.workspaceSettings || section === 'execution';
  const showConnections = !init.workspaceSettings || section === 'connections';
  const [definitions,setDefinitions] = useState<Definition[]>([]);
  const [selected,setSelected] = useState('');
  const [kind,setKind] = useState('tool');
  const [version,setVersion] = useState(0);
  const [source,setSource] = useState(pretty(starter()));
  const [bindings,setBindings] = useState('{}');
  const [input,setInput] = useState('{}');
  const [output,setOutput] = useState('');
  const [error,setError] = useState(false);
  const [creationDenied,setCreationDenied] = useState(false);
  const [busy,setBusy] = useState(false);
  const [secretName,setSecretName] = useState('');
  const [secretValue,setSecretValue] = useState('');
  const [provider,setProvider] = useState('');
  const [authUrl,setAuthUrl] = useState('');
  const [interval,setIntervalValue] = useState('3600');
  const [rollback,setRollback] = useState('');
  const [jobId,setJobId] = useState('');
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
  const dirty = sourceDirty || prompt !== baseline.prompt;
  useEffect(() => {
    if (init.workspaceSettings) parent.postMessage({ type:'worker-studio-dirty', dirty }, location.origin);
  }, [dirty, init.workspaceSettings]);
  const [placement,setPlacement] = useState('');
  const [target,setTarget] = useState('');
  const [rowId,setRowId] = useState('');
  const [previewBindings,setPreviewBindings] = useState<Record<string,string>>({});
  const [previewPages,setPreviewPages] = useState<Record<string,string>>({});
  const [previewProperties,setPreviewProperties] = useState<Record<string,Record<string,string>>>({});
  const manifest = useMemo((): BrowserManifest | undefined => {
    try {
      const parsed = JSON.parse(source) as { manifest?: BrowserManifest } | null;
      const value = parsed?.manifest;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
    } catch { return undefined; }
  },[source]);
  const changeName = (name: string) => {
    if (!manifest) return;
    try {
      const pkg = JSON.parse(source) as { manifest: BrowserManifest };
      setSource(pretty({ ...pkg, manifest:{ ...pkg.manifest, name } }));
    } catch { setError(true); }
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
    setBusy(true); setError(false); setCreationDenied(false);
    try { await action(); } catch (error) {
      if (current === owner.current) {
        setError(true);
        setCreationDenied(error instanceof Error && error.message === 'worker_creation_denied');
      }
    }
    finally { if (current === owner.current) setBusy(false); }
  };
  const refresh = async () => {
    const list = (await rpc('list') as Definition[]).filter(d => d.can_manage || d.source_shared);
    setDefinitions(list);
    return list;
  };
  const loadDefinition = async (id: string) => {
    setOutput(''); setAuthUrl('');
    if (!id) {
      const next = pretty(starter(kind));
      setSelected(''); setVersion(0); setSource(next); setBaseline({ source:next, prompt });
      return;
    }
    const result = await rpc('get',{ id }) as { version:number; manifest: { kind:string }; files: unknown; canManage:boolean };
    if (!result.canManage) { setSelected(''); setVersion(0); }
    else { setSelected(id); setVersion(result.version); }
    setKind(result.manifest.kind);
    const next = pretty({ manifest:result.manifest,files:result.files });
    setSource(next); setBaseline({ source:next, prompt });
  };
  const load = (id: string) => {
    if (sourceDirty && !window.confirm(l('discardDraftNotice'))) return;
    void run(() => loadDefinition(id));
  };
  useEffect(() => {
    let active = true;
    void run(async () => {
      const list = await refresh();
      if (!active || !init.workerId) return;
      if (!list.some(d => d.id === init.workerId && d.can_manage)) { setError(true); return; }
      await loadDefinition(init.workerId);
    });
    return () => { active = false; owner.current++; };
  }, [init.workerId]);
  const publish = () => run(async () => {
    const pkg: unknown = JSON.parse(source);
    const result = await rpc('deploy',{ package:pkg,...(selected ? { id:selected,expectedVersion:version } : {}) }) as {id:string;version:number};
    setSelected(result.id); setVersion(result.version); setBaseline({ source, prompt });
    setOutput(pretty(result)); await refresh();
  });
  const show = (operation: string, value?: unknown) => run(async () => { setOutput(pretty(await rpc(operation,value))); });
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
  return <main className={init.workspaceSettings ? 'worker-studio worker-studio-settings' : 'worker-studio'}>
    <Layout height='auto' contentWidth={init.workspaceSettings ? 1440 : 960} header={<LayoutHeader hasDivider>
      <VStack gap={1}><Heading level={1}>{l('studio')}</Heading><Text>{l('studioNotice')}</Text></VStack>
    </LayoutHeader>} content={<LayoutContent isScrollable={false} padding={2}>
    <VStack gap={4}>
      {init.workspaceSettings && <TabList role='tablist' aria-label={l('studio')} value={section}
        onChange={value => { if (value === 'editor' || value === 'execution' || value === 'connections') setSection(value); }}>
        <Tab value='editor' label={l('editorTab')} panelId='worker-editor-panel' />
        <Tab value='execution' label={l('executionTab')} panelId='worker-execution-panel' />
        <Tab value='connections' label={l('connections')} panelId='worker-connections-panel' />
      </TabList>}
      {showEditor && <div id='worker-editor-panel' role={init.workspaceSettings ? 'tabpanel' : undefined}
        aria-label={init.workspaceSettings ? l('editorTab') : undefined}>
      <VStack gap={4}>
      <div className={init.workspaceSettings ? 'worker-studio-editor-grid' : undefined}>
      <div className='worker-studio-source-card'>
      <Card><VStack gap={3}>
        {init.workspaceSettings && <TextInput label={l('workerName')}
          value={typeof manifest?.name === 'string' ? manifest.name : ''} onChange={changeName} isDisabled={!manifest || busy} />}
        <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('component')} options={[{ value:'',label:l('newWorker') },...definitions.map(d => ({ value:d.id,label:d.name }))]}
          value={selected} onChange={v => void load(v ?? '')} isDisabled={busy} />
        {!selected && <Selector placeholder={l('select')} emptyText={l('noResources')} emptySearchText={l('noResources')} label={l('kind')} options={kinds.map(k => ({ value:k,label:l(k) }))}
          value={kind} onChange={v => {
          if (v && v !== kind && (!sourceDirty || window.confirm(l('discardDraftNotice')))) {
            setKind(v); setSource(pretty(starter(v)));
          }
        }} />}
        <div className='worker-source'><TextArea label={l('package')} value={source} onChange={setSource} rows={16} /></div>
        <HStack gap={2}>
          <Button label={l('publish')} variant='primary' isLoading={busy} onClick={() => void publish()} />
          {selected && <Button label={l('share')} onClick={() => {
            if (window.confirm(l('shareComponentNotice'))) void run(async () => {
              await rpc('share',{ id:selected,shared:!definitions.find(d => d.id===selected)?.shared }); await refresh();
            });
          }} />}
          {selected && definitions.find(d => d.id === selected)?.shared && <Button label={l('shareSource')} onClick={() => {
            if (window.confirm(l('shareSourceNotice'))) void run(async () => {
              await rpc('shareSource',{id:selected,shared:!definitions.find(d => d.id === selected)?.source_shared}); await refresh();
            });
          }} />}
          {selected && <Button label={l('reload')} onClick={() => void load(selected)} />}
        </HStack>
        {selected && <HStack gap={2}>
          <TextInput label={l('version')} value={rollback} onChange={setRollback} />
          <Button label={l('rollback')} onClick={() => void run(async () => {
            await rpc('rollback',{ id:selected,version:Number(rollback),expectedVersion:version }); await refresh();
            const r = await rpc('get',{id:selected}) as {version:number;manifest:unknown;files:unknown};
            setVersion(r.version); setSource(pretty({manifest:r.manifest,files:r.files}));
          })} />
        </HStack>}
      </VStack></Card>
      </div>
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
            setSelected(''); setVersion(0); setKind(draft.manifest.kind); setSource(pretty(draft)); setOutput('');
          });
        }} />
      </VStack></Card>
      </VStack>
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
            await rpc('preview',{package:JSON.parse(source),placement:activePlacement,targetType,targetId:target,
              rowId,bindings:previewBindings,configuration:{pages:previewPages,
                properties:Object.fromEntries(Object.keys(manifest?.properties ?? {}).map(name => [name,previewProperties[name] ?? {}]))}});
          })} />
        {error && <Banner title={creationDenied ? init.creationLabels?.denied ?? l('unavailable') : l('unavailable')} status='error' />}
      </VStack></Card>}
      </VStack>
      </div>}
      {showExecution && <div id='worker-execution-panel' role={init.workspaceSettings ? 'tabpanel' : undefined}
        aria-label={init.workspaceSettings ? l('executionTab') : undefined}>
      <VStack gap={4}>
      {selected && !['customBlock','customView','customPage'].includes(kind) && <Card><VStack gap={3}>
        <Heading level={2}>{l('run')}</Heading>
        <TextArea label={l('bindings')} value={bindings} onChange={setBindings} />
        <TextArea label={l('input')} value={input} onChange={setInput} />
        <Button label={l('run')} onClick={() => void run(async () => {
          setOutput(pretty(await rpc('run',{ id:selected,version,bindings:JSON.parse(bindings),input:JSON.parse(input) })));
        })} />
        {kind === 'sync' && <HStack gap={2}>
          <TextInput label={l('interval')} value={interval} onChange={setIntervalValue} />
          <Button label={l('schedule')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => {
              setOutput(pretty(await rpc('jobCreate',{ workerId:selected,version,kind:'schedule',
                intervalSeconds:Number(interval),bindings:JSON.parse(bindings),input:JSON.parse(input),consent:true })));
            });
          }} />
        </HStack>}
        {kind === 'webhook' && <Button label={l('webhookJob')} onClick={() => {
          if (window.confirm(l('jobConsent'))) void run(async () => {
            setOutput(pretty(await rpc('jobCreate',{ workerId:selected,version,kind:'webhook',
              bindings:JSON.parse(bindings),consent:true })));
          });
        }} />}
      </VStack></Card>}
      {selected && ['database','sync'].includes(kind) && <Card><VStack gap={3}>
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
        {kind === 'sync' && <HStack gap={2}>
          <Button label={l('syncStatus')} onClick={() => void show('syncStatus',{id:selected})} />
          <Button label={l('syncRecover')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void run(async () => setOutput(pretty(await rpc('syncRecover',{
              id:selected,data:{...JSON.parse(maintenance),confirm:true}
            }))));
          }} />
        </HStack>}
      </VStack></Card>}
      <Card><VStack gap={3}>
        <HStack gap={2}>
          <Button label={l('runs')} onClick={() => void show('runs')} />
          <Button label={l('jobs')} onClick={() => void show('jobs')} />
        </HStack>
        <TextInput label={l('jobId')} value={jobId} onChange={setJobId} />
        <HStack gap={2}>
          <Button label={l('pause')} onClick={() => void show('jobToggle',{ id:jobId,enabled:false })} />
          <Button label={l('resume')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void show('jobToggle',{ id:jobId,enabled:true,consent:true });
          }} />
        </HStack>
      </VStack></Card>
      </VStack>
      </div>}
      {showConnections && <div id='worker-connections-panel' role={init.workspaceSettings ? 'tabpanel' : undefined}
        aria-label={init.workspaceSettings ? l('connections') : undefined}>
      <Card><VStack gap={3}>
        <Heading level={2}>{l('connections')}</Heading>
        <TextInput label={l('secretName')} value={secretName} onChange={setSecretName} />
        <TextInput label={l('secretValue')} value={secretValue} onChange={setSecretValue} type='password' />
        <Button label={l('saveSecret')} onClick={() => void run(async () => {
          await rpc('secretSet',{ name:secretName,value:secretValue }); setSecretValue(''); setOutput(l('saved'));
        })} />
        <HStack gap={2}>
          <Button label={l('secrets')} onClick={() => void show('secretList')} />
          <Button label={l('deleteSecret')} onClick={() => {
            if (window.confirm(l('jobConsent'))) void show('secretDelete',{name:secretName});
          }} />
        </HStack>
        <TextInput label={l('provider')} value={provider} onChange={setProvider} />
        <Button label={l('connect')} onClick={() => void run(async () => {
          const result = await rpc('oauthConnect',{ provider }) as { url:string };
          if (new URL(result.url).protocol !== 'https:') throw new Error();
          setAuthUrl(result.url);
        })} />
        {authUrl && <a href={authUrl} target='_blank' rel='noopener noreferrer'>{l('continue')}</a>}
        <HStack gap={2}>
          <Button label={l('connections')} onClick={() => void show('oauthList')} />
          <Button label={l('disconnect')} onClick={() => void show('oauthDisconnect',{provider})} />
        </HStack>
      </VStack></Card>
      </div>}
      {(error || output) && <Card><VStack gap={3}>
        {error && <Banner title={creationDenied ? init.creationLabels?.denied ?? l('unavailable') : l('unavailable')} status='error' />}
        {output && <pre className='worker-result' dir='ltr' aria-live='polite'>{output}</pre>}
      </VStack></Card>}
    </VStack>
    </LayoutContent>} />
  </main>;
}
