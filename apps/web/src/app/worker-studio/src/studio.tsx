import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useRef, useState } from 'react';

export type StudioInit = {
  type: 'worker-studio-init'; language: 'fa' | 'en'; mode: 'light' | 'dark'; labels: Record<string,string>;
};
type Definition = { id: string; name: string; kind: string; current_version: number; shared: boolean };
type Request = (operation: string, value?: unknown) => Promise<unknown>;

function request(operation: string, value?: unknown): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { removeEventListener('message',receive); reject(new Error('timeout')); },65000);
    function receive(event: MessageEvent) {
      if (event.source !== parent || event.origin !== location.origin ||
          event.data?.type !== 'worker-studio-response' || event.data.id !== id) return;
      clearTimeout(timer); removeEventListener('message',receive);
      event.data.error ? reject(new Error('unavailable')) : resolve(event.data.result);
    }
    addEventListener('message',receive);
    parent.postMessage({ type:'worker-studio-request',id,operation,value },location.origin);
  });
}
const rpc: Request = request;
const kinds = ['database','sync','tool','webhook','oauth','pacer','customBlock','customView','customPage'];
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
  const [definitions,setDefinitions] = useState<Definition[]>([]);
  const [selected,setSelected] = useState('');
  const [kind,setKind] = useState('tool');
  const [version,setVersion] = useState(0);
  const [source,setSource] = useState(pretty(starter()));
  const [bindings,setBindings] = useState('{}');
  const [input,setInput] = useState('{}');
  const [output,setOutput] = useState('');
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const [secretName,setSecretName] = useState('');
  const [secretValue,setSecretValue] = useState('');
  const [provider,setProvider] = useState('');
  const [authUrl,setAuthUrl] = useState('');
  const [interval,setIntervalValue] = useState('3600');
  const [rollback,setRollback] = useState('');
  const [jobId,setJobId] = useState('');
  const [maintenance,setMaintenance] = useState('{}');
  const owner = useRef(0);
  const run = async (action: () => Promise<void>) => {
    const current = ++owner.current;
    setBusy(true); setError(false);
    try { await action(); } catch { if (current === owner.current) setError(true); }
    finally { if (current === owner.current) setBusy(false); }
  };
  const refresh = async () => setDefinitions(await rpc('list') as Definition[]);
  useEffect(() => { void run(refresh); return () => { owner.current++; }; }, []);
  const load = (id: string) => run(async () => {
    setSelected(id); setOutput(''); setAuthUrl('');
    if (!id) { setVersion(0); setSource(pretty(starter(kind))); return; }
    const result = await rpc('get',{ id }) as { version:number; manifest: { kind:string }; files: unknown };
    setVersion(result.version); setKind(result.manifest.kind);
    setSource(pretty({ manifest:result.manifest,files:result.files }));
  });
  const publish = () => run(async () => {
    const pkg: unknown = JSON.parse(source);
    const result = await rpc('deploy',{ package:pkg,...(selected ? { id:selected,expectedVersion:version } : {}) }) as {id:string;version:number};
    setSelected(result.id); setVersion(result.version); setOutput(pretty(result)); await refresh();
  });
  const show = (operation: string, value?: unknown) => run(async () => { setOutput(pretty(await rpc(operation,value))); });
  return <main className='worker-studio'>
    <VStack gap={4}>
      <Heading level={1}>{l('studio')}</Heading>
      <Text>{l('studioNotice')}</Text>
      <Card><VStack gap={3}>
        <Selector label={l('component')} options={[{ value:'',label:l('newWorker') },...definitions.map(d => ({ value:d.id,label:d.name }))]}
          value={selected} onChange={v => void load(v ?? '')} isDisabled={busy} />
        {!selected && <Selector label={l('kind')} options={kinds.map(k => ({ value:k,label:l(k) }))}
          value={kind} onChange={v => { if (v) { setKind(v); setSource(pretty(starter(v))); } }} />}
        <div className='worker-source'><TextArea label={l('package')} value={source} onChange={setSource} rows={16} /></div>
        <HStack gap={2}>
          <Button label={l('publish')} variant='primary' isLoading={busy} onClick={() => void publish()} />
          {selected && <Button label={l('share')} onClick={() => {
            if (window.confirm(l('studioNotice'))) void run(async () => {
              await rpc('share',{ id:selected,shared:!definitions.find(d => d.id===selected)?.shared }); await refresh();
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
        {error && <Banner title={l('unavailable')} status='error' />}
        <pre className='worker-result' dir='ltr' aria-live='polite'>{output}</pre>
      </VStack></Card>
    </VStack>
  </main>;
}
