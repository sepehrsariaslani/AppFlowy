import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useEffect, useState } from 'react';

import type { Labels } from './labels';
import { rpc } from './rpc';

type Source = { id:string; chat_id:string; chat_name:string; prompt:string; result:string };
type SourcePage = { sources:Source[]; nextOffset:number|null };
type Memory = { id:string; version:number; text?:string; source?:Source; unavailable?:boolean };

export function AgentMemory({ agentId, l, onDirty }: { agentId:string; l:Labels; onDirty:(dirty:boolean)=>void }) {
  const [sources,setSources]=useState<Source[]>([]);
  const [notes,setNotes]=useState<Memory[]>([]);
  const [nextOffset,setNextOffset]=useState<number|null>(null);
  const [sourceId,setSourceId]=useState('');
  const [editing,setEditing]=useState<Memory>();
  const [text,setText]=useState('');
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  useEffect(() => {
    let live=true;
    setLoading(true); setError(false);
    void Promise.all([rpc<SourcePage>('memorySources',{agentId}),rpc<Memory[]>('memoryList',{agentId})])
      .then(([s,m]) => { if (live) { setSources(s.sources); setNextOffset(s.nextOffset); setNotes(m); } })
      .catch(() => { if (live) setError(true); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live=false; };
  },[agentId,revision]);
  useEffect(()=>{
    onDirty(Boolean(sourceId || editing));
    return ()=>onDirty(false);
  },[sourceId,editing,onDirty]);
  const source=sources.find(s=>s.id===sourceId);
  const reset=() => { setEditing(undefined); setSourceId(''); setText(''); };
  const save=async () => {
    if (!text.trim() || (!editing && !source)) return;
    setBusy(true); setError(false);
    try {
      await rpc('memorySave',{agentId,sourceRunId:sourceId,id:editing?.id,version:editing?.version,text,approved:true});
      reset(); setRevision(n=>n+1);
    } catch { setError(true); } finally { setBusy(false); }
  };
  const remove=async (note:Memory) => {
    if (!window.confirm(l.memoryDeleteConfirm)) return;
    setBusy(true); setError(false);
    try {
      await rpc('memoryDelete',{agentId,id:note.id,version:note.version});
      if (editing?.id===note.id) reset();
      setRevision(n=>n+1);
    } catch { setError(true); } finally { setBusy(false); }
  };
  const more=async () => {
    if (nextOffset===null) return;
    setBusy(true); setError(false);
    try {
      const page=await rpc<SourcePage>('memorySources',{agentId,offset:nextOffset});
      setSources(current=>[...current,...page.sources]); setNextOffset(page.nextOffset);
    } catch { setError(true); } finally { setBusy(false); }
  };
  const open=async (chatId:string) => {
    if ((sourceId || editing) && !window.confirm(l.discardChanges)) return;
    try { await rpc('memoryOpen',{chatId}); } catch { setError(true); }
  };
  return <section className="studio-stack">
    <Heading level={3}>{l.memorySources}</Heading>
    <p className="muted">{l.memorySourceHelp}</p>
    {error && <><Banner title={l.memoryError} status="error" />
      <Button label={l.retry} variant="ghost" onClick={()=>setRevision(n=>n+1)} /></>}
    {loading && <p role="status" className="muted">{l.loading}</p>}
    {!loading && !editing && <Selector label={l.memoryChooseSource} value={sourceId}
      placeholder={l.memoryChooseSource} emptyText={l.memoryEmpty} emptySearchText={l.memoryEmpty}
      options={sources.filter(s=>!notes.some(n=>n.source?.id===s.id)).map(s=>({value:s.id,label:s.chat_name+' · '+s.prompt.slice(0,100)}))}
      onChange={v=>{ const next=sources.find(s=>s.id===v); setSourceId(v ?? ''); setText((next?.result || next?.prompt || '').slice(0,2000)); }} />}
    {!loading && !editing && nextOffset!==null && <Button label={l.memoryMore} variant="ghost"
      isDisabled={busy} onClick={()=>void more()} />}
    {!loading && (source || editing) && <div className="studio-stack">
      <p dir="auto" className="muted">{(editing?.source ?? source)?.prompt}</p>
      <TextArea label={l.memoryNote} dir="auto" rows={4} value={text} onChange={v=>setText(v.slice(0,2000))} />
      <Button label={l.memoryApprove} variant="primary" isDisabled={busy || !text.trim()} onClick={()=>void save()} />
      <Button label={l.memoryCancel} variant="ghost" onClick={reset} />
    </div>}
    {!loading && notes.map(note=><Card key={note.id}><div className="studio-stack compact-stack">
      {note.unavailable ? <p className="muted">{l.memoryUnavailable}</p> : <>
        <p dir="auto">{note.text}</p>
        <Button label={l.memorySourceOpen} variant="ghost" onClick={()=>void open(note.source!.chat_id)} />
        <Button label={l.memoryEdit} variant="secondary" isDisabled={busy || Boolean(sourceId || editing)} onClick={()=>{
          setEditing(note); setSourceId(''); setText(note.text ?? '');
        }} />
      </>}
      <Button label={l.memoryDelete} variant="ghost" isDisabled={busy} onClick={()=>void remove(note)} />
    </div></Card>)}
  </section>;
}
