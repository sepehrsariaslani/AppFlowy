import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

export type ComponentSnapshot = {
  source: string; bindings: Record<string,string>; pages: Record<string,string>;
  properties: Record<string,Record<string,string>>; prompt?: string; model?: string;
};
type Version = { revision: number; created_at: string };
type Saved = Version & { data: ComponentSnapshot };

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a],[b]) => a.localeCompare(b))) : item);
}

export function WorkerFiles({ files, entry, onChange, disabled = false }: {
  files: Record<string,string>; entry: string; onChange: (files:Record<string,string>)=>void; disabled?: boolean;
}) {
  const { t }=useTranslation();
  const [selected,setSelected]=useState(entry), [name,setName]=useState('');
  const file=Object.hasOwn(files,selected) ? selected : entry;
  const valid=/^(?:[\w-]+\/)*[\w-]+\.(?:tsx?|jsx?|mjs|css)$/.test(name) && !Object.hasOwn(files,name);
  return <div className='flex flex-col gap-2'>
    <p className='text-sm font-medium'>{t('workerRecovery.files')}</p>
    <select aria-label={t('workerRecovery.files')} value={file} dir='ltr' disabled={disabled} onChange={e=>setSelected(e.target.value)}
      className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
      {Object.keys(files).map(key=><option key={key} value={key}>{key}</option>)}
    </select>
    <textarea aria-label={t('workerRecovery.fileContent')} dir='ltr' spellCheck={false} disabled={disabled} rows={10} value={files[file] ?? ''}
      onChange={e=>onChange({...files,[file]:e.target.value})}
      className='rounded-md border border-border-primary bg-background-primary p-2 font-mono text-xs text-text-primary' />
    <div className='flex flex-wrap gap-2'>
      <input aria-label={t('workerRecovery.fileName')} dir='ltr' disabled={disabled} value={name} onChange={e=>setName(e.target.value)}
        className='min-h-10 min-w-0 flex-1 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary' />
      <Button type='button' variant='outline' disabled={disabled || !valid} onClick={()=>{onChange({...files,[name]:''});setSelected(name);setName('');}}>
        {t('workerRecovery.addFile')}
      </Button>
      {file!==entry && <Button type='button' variant='ghost' disabled={disabled} onClick={()=>{
        if (!window.confirm(t('workerRecovery.deleteConfirm'))) return;
        const next={...files};delete next[file];onChange(next);setSelected(entry);
      }}>{t('workerRecovery.deleteFile')}</Button>}
    </div>
  </div>;
}

export function ComponentDraftSettings({ workspace, pageId, targetKey, snapshot, onRestore, onFilesChange, files, entry, disabled }: {
  workspace:string; pageId:string; targetKey:string; snapshot?:ComponentSnapshot;
  onRestore:(value:ComponentSnapshot)=>void; onFilesChange:(files:Record<string,string>)=>void;
  files?:Record<string,string>; entry?:string; disabled?:boolean;
}) {
  const { t,i18n }=useTranslation();
  const path='workers/component-drafts/'+pageId+'/'+encodeURIComponent(targetKey);
  const [loaded,setLoaded]=useState(false), [error,setError]=useState(false), [tick,setTick]=useState(0);
  const [savedTick,setSavedTick]=useState(0);
  const [versions,setVersions]=useState<Version[]>([]), [historyOpen,setHistoryOpen]=useState(false);
  const [filesOpen,setFilesOpen]=useState(false);
  const revision=useRef(0), last=useRef(''), saving=useRef(false), blocked=useRef(false);
  const loadedRef=useRef(false), inFlight=useRef<Promise<unknown>>();
  const restore=useRef(onRestore);restore.current=onRestore;
  const serialized=snapshot ? canonical(snapshot) : '';
  const current=useRef(serialized);current.current=serialized;
  useEffect(()=>{
    let active=true;const initial=current.current;
    setLoaded(false);loadedRef.current=false;setError(false);blocked.current=false;revision.current=0;last.current='';
    void agentApi<Saved|null>(workspace,path).then(saved=>{
      if (!active) return;
      if (saved) {
        revision.current=saved.revision;last.current=canonical(saved.data);
        if (current.current===initial) restore.current(saved.data);
        else {blocked.current=true;setError(true);}
      }
      loadedRef.current=true;setLoaded(true);
    },()=>{if (active) {blocked.current=true;setError(true);setLoaded(true);}});
    return ()=>{active=false;};
  },[workspace,path,tick]);
  useEffect(()=>{
    if (!loaded || !serialized || serialized===last.current || blocked.current) return;
    const timer=window.setTimeout(()=>{
      if (saving.current) return;
      saving.current=true;
      inFlight.current=agentApi<Saved>(workspace,path,'PUT',{expectedRevision:revision.current,data:JSON.parse(serialized)}).then(saved=>{
        revision.current=saved.revision;last.current=serialized;
        if (historyOpen) setVersions(old=>[saved,...old.filter(v=>v.revision!==saved.revision)]);
      },()=>{blocked.current=true;setError(true);}).finally(()=>{saving.current=false;setSavedTick(n=>n+1);});
    },800);
    return ()=>window.clearTimeout(timer);
  },[loaded,serialized,workspace,path,historyOpen,savedTick]);
  useEffect(()=>()=>{
    // Flush a pending edit when the panel closes, after any earlier save completes.
    void (inFlight.current ?? Promise.resolve()).then(async()=>{
      if (!loadedRef.current || blocked.current || !current.current || current.current===last.current) return;
      await agentApi(workspace,path,'PUT',{expectedRevision:revision.current,data:JSON.parse(current.current)});
    }).catch(()=>{});
  },[workspace,path]);
  const loadHistory=async()=>{
    try {setVersions(await agentApi<Version[]>(workspace,path+'/versions'));}
    catch {setError(true);}
  };
  const restoreVersion=async(value:number)=>{
    if (!window.confirm(t('workerPlatform.restoreDraftNotice'))) return;
    try {
      const saved=await agentApi<Saved>(workspace,path+'/versions/'+value);
      restore.current(saved.data);
    } catch {setError(true);}
  };
  const date=(value:string)=>new Intl.DateTimeFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US',
    {dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  return <details className='border-t border-border-primary p-3'>
    <summary className='cursor-pointer text-sm text-text-secondary'>{t('workerRecovery.settings')}</summary>
    <div className='mt-3 flex flex-col gap-3'>
      {files && entry && <details onToggle={event=>setFilesOpen(event.currentTarget.open)}>
        <summary className='cursor-pointer text-sm'>{t('workerRecovery.files')}</summary>
        {filesOpen && <WorkerFiles files={files} entry={entry} onChange={onFilesChange} disabled={disabled} />}</details>}
      <details onToggle={e=>{setHistoryOpen(e.currentTarget.open);if (e.currentTarget.open) void loadHistory();}}>
        <summary className='cursor-pointer text-sm'>{t('workerPlatform.draftVersions')}</summary>
        {!versions.length && <p className='text-sm text-text-secondary'>{t('workerRecovery.noVersions')}</p>}
        {versions.map(v=><div key={v.revision} className='flex items-center justify-between gap-2 py-1 text-sm'>
          <span>{t('workerRecovery.version',{revision:v.revision})} · {date(v.created_at)}</span>
          <Button type='button' variant='ghost' size='sm' disabled={disabled} onClick={()=>void restoreVersion(v.revision)}>{t('workerRecovery.restore')}</Button>
        </div>)}
      </details>
      {error && <div role='alert' className='flex items-center gap-2 text-sm text-text-error'>
        {t('workerPlatform.draftConflict')}
        <Button type='button' variant='ghost' size='sm' onClick={()=>{
          if (window.confirm(t('workerPlatform.restoreDraftNotice'))) setTick(n=>n+1);
        }}>{t('workerPlatform.retry')}</Button>
      </div>}
    </div>
  </details>;
}
