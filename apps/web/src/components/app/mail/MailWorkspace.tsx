import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Mail, MailOpen, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { agentApi, type Connection } from '../agents/api';
import { useAgentTranslation } from '../agents/i18n';

type Summary = { id: string; threadId: string; labels: string[]; date: number; from: string; to: string; cc?: string; bcc?: string; subject: string; snippet: string; draftId?: string };
type Attachment = { name: string; id: string | null; size: number; data: string | null };
type Message = Summary & { body: string; html: string; editable: boolean; replyTo: string; attachments: Attachment[] };
type Entry = Summary & { account: string };
type Page = { messages: Summary[]; nextPage: string };
type Label = { id: string; name: string; type: string };
type Compose = { account: string; to: string; subject: string; body: string; cc?: string; bcc?: string; files?: {name:string;data:string}[]; replyId?: string; draftId?: string; forwardId?: string };
const field = 'w-full rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary';
const filters = ['inbox','unread','sent','drafts','trash','spam','all'] as const;
const queries = { inbox:'in:inbox', unread:'is:unread', sent:'in:sent', drafts:'in:drafts', trash:'in:trash', spam:'in:spam', all:'in:anywhere' };
function address(value: string) {
  const match=value.match(/<([^<>\s]+@[^<>\s]+)>/);
  return match?.[1] || (/^[^\s@<>]+@[^\s@<>]+$/.test(value.trim()) ? value.trim() : '');
}
function addressList(value='') {
  return (value.match(/[^\s<>,;]+@[^\s<>,;]+/g) ?? []).join(', ');
}
function readFile(file: File): Promise<{name:string;data:string}> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(',')[1] ?? ''});
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
function htmlText(html: string) {
  // Template contents remain inert and are never inserted into the page.
  const template=document.createElement('template');
  template.innerHTML=html;
  template.content.querySelectorAll('script,style,noscript,iframe').forEach(n=>n.remove());
  template.content.querySelectorAll('br').forEach(n=>n.replaceWith('\n'));
  template.content.querySelectorAll('p,div,li,tr').forEach(n=>n.append('\n'));
  return template.content.textContent ?? '';
}
function download(name: string, data: string) {
  const raw=atob(data.replace(/-/g,'+').replace(/_/g,'/'));
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes]));
  const link=document.createElement('a'); link.href=url; link.download=name; link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function MailWorkspace() {
  const workspace=useCurrentWorkspaceId() ?? '';
  const user=useCurrentUserOptional();
  return <ScopedMail key={workspace+':'+(user?.id ?? '')} workspace={workspace} />;
}
function ScopedMail({ workspace }: { workspace: string }) {
  const { t, i18n }=useAgentTranslation();
  const [accounts,setAccounts]=useState<Connection[]>([]);
  const [available,setAvailable]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [account,setAccount]=useState('all');
  const [filter,setFilter]=useState<typeof filters[number]>('inbox');
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [entries,setEntries]=useState<Entry[]>([]);
  const [pages,setPages]=useState<Record<string,string>>({});
  const [selected,setSelected]=useState<Entry>();
  const [messages,setMessages]=useState<Message[]>([]);
  const [labels,setLabels]=useState<Label[]>([]);
  const [compose,setCompose]=useState<Compose>();
  const [error,setError]=useState(false);
  const [oauthError]=useState(()=>new URLSearchParams(window.location.search).has('connectionError'));
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const [revision,setRevision]=useState(0);
  const [threadRevision,setThreadRevision]=useState(0);
  const generation=useRef(0);
  const paged=useRef(false);
  const call=useCallback(<T,>(id:string,action:string,input:unknown={})=>agentApi<T>(workspace,'mail/'+id+'/'+action,'POST',input),[workspace]);
  useEffect(()=>{
    let live=true;
    if (!workspace) return;
    agentApi<{available:boolean;accounts:Connection[]}>(workspace,'mail/accounts').then(r=>{
      if (live) { setAccounts(r.accounts); setAvailable(r.available); setLoaded(true); }
    }).catch(()=>{ if (live) { setError(true); setLoaded(true); } });
    return ()=>{live=false;};
  },[workspace,revision]);
  const accountKey=accounts.map(a=>a.id).join(',');
  useEffect(()=>{
    const token=++generation.current;
    const ids=accountKey.split(',').filter(id=>id && (account==='all' || id===account));
    paged.current=false;
    setEntries([]); setPages({});
    if (!ids.length) { setLoading(false); return; }
    setLoading(true); setError(false);
    const load=async()=>{
      const results=await Promise.allSettled(ids.map(async id=>({id,page:await call<Page>(id,filter==='drafts' ? 'draft-list' : 'list',{query:[queries[filter],query].filter(Boolean).join(' ')})})));
      if (token!==generation.current) return;
      const next:Entry[]=[], cursors:Record<string,string>={};
      for (const result of results) if (result.status==='fulfilled') {
        next.push(...result.value.page.messages.map(m=>({...m,account:result.value.id})));
        if (result.value.page.nextPage) cursors[result.value.id]=result.value.page.nextPage;
      }
      setEntries(next.sort((a,b)=>b.date-a.date)); setPages(cursors);
      setError(results.some(r=>r.status==='rejected')); setLoading(false);
    };
    void load();
    const timer=window.setInterval(()=>{ if (!document.hidden && !paged.current && !compose) void load(); },60000);
    return ()=>{ ++generation.current; window.clearInterval(timer); };
  // Compose changes must not clear the current selection or list.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[accountKey,account,filter,query,revision,call]);
  useEffect(()=>{
    let live=true;
    setMessages([]); setLabels([]);
    if (selected) {
      call<{messages:Message[]}>(selected.account,'thread',{id:selected.threadId}).then(r=>{if(live) setMessages(r.messages);}).catch(()=>{if(live) setError(true);});
      call<{labels:Label[]}>(selected.account,'labels').then(r=>{if(live) setLabels(r.labels);}).catch(()=>{if(live) setError(true);});
    }
    return ()=>{live=false;};
  },[selected,threadRevision,call]);
  const refresh=()=>{ setError(false); setRevision(r=>r+1); };
  const connect=async()=>{
    setBusy(true); setError(false);
    try { const r=await agentApi<{url:string}>(workspace,'oauth/google-mail','POST',{}); window.location.assign(r.url); }
    catch { setError(true); setBusy(false); }
  };
  const disconnect=async(id:string)=>{
    if (!window.confirm(t('mail.disconnectConfirm'))) return;
    setBusy(true);
    try { const result=await agentApi<{revoked:boolean}>(workspace,'objects/connection/'+id,'DELETE'); setSelected(undefined); setAccount('all'); refresh();
      if (!result.revoked) window.alert(t('mail.revokeWarning')); }
    catch { setError(true); } finally {setBusy(false);}
  };
  const open=async(entry:Entry)=>{
    setSelected(entry);
    if (entry.labels.includes('UNREAD')) {
      try { await call(entry.account,'modify',{id:entry.id,operation:'read'});
        setEntries(old=>old.map(e=>e.id===entry.id && e.account===entry.account ? {...e,labels:e.labels.filter(l=>l!=='UNREAD')} : e));
      } catch {setError(true);}
    }
  };
  const modify=async(operation:string,id=selected?.id,label?:string)=>{
    if (!selected || !id) return;
    if (operation==='trash' && !window.confirm(t('mail.trashConfirm'))) return;
    setBusy(true);
    try { await call(selected.account,'modify',{id,operation,label});
      if (['trash','archive','restore','inbox','unread','spam','not-spam'].includes(operation)) {setSelected(undefined); refresh();}
      else {setThreadRevision(r=>r+1); refresh();}
    } catch {setError(true);} finally {setBusy(false);}
  };
  const more=async()=>{
    const token=generation.current; paged.current=true; setLoading(true);
    try {
      const results=await Promise.allSettled(Object.entries(pages).map(async ([id,page])=>({id,result:await call<Page>(id,filter==='drafts' ? 'draft-list' : 'list',{query:[queries[filter],query].filter(Boolean).join(' '),page})})));
      if (token!==generation.current) return;
      const added:Entry[]=[]; const cursors={...pages};
      for (const r of results) if (r.status==='fulfilled') {
        added.push(...r.value.result.messages.map(m=>({...m,account:r.value.id})));
        if (r.value.result.nextPage) cursors[r.value.id]=r.value.result.nextPage; else delete cursors[r.value.id];
      }
      setEntries(old=>[...new Map([...old,...added].map(m=>[m.account+':'+m.id,m])).values()].sort((a,b)=>b.date-a.date));
      setPages(cursors); setError(results.some(r=>r.status==='rejected'));
    } finally {if(token===generation.current) setLoading(false);}
  };
  const send=async(mode:'send'|'draft')=>{
    if (!compose) return;
    setBusy(true); setError(false);
    try {
      await call(compose.account,compose.replyId && mode==='send' ? 'reply' : mode,{...compose,id:compose.replyId});
      setCompose(undefined); setThreadRevision(r=>r+1); refresh();
    } catch {setError(true);} finally {setBusy(false);}
  };
  const accountName=(id:string)=>accounts.find(a=>a.id===id)?.data.name ?? '';
  const newMail=()=>setCompose({account:account==='all' ? accounts[0]?.id ?? '' : account,to:'',subject:'',body:''});
  const editDraft=async()=>{
    if (!selected?.draftId) return;
    setBusy(true);
    try { const draft=await call<Message>(selected.account,'draft-read',{id:selected.draftId});
      if (!draft.editable) {setError(true); return;}
      setCompose({account:selected.account,draftId:selected.draftId,to:addressList(draft.to),cc:addressList(draft.cc),bcc:addressList(draft.bcc),subject:draft.subject,body:draft.body});
    } catch {setError(true);} finally {setBusy(false);}
  };
  const addFiles=async(files: FileList | null)=>{
    if (!files || !compose) return;
    const chosen=Array.from(files);
    if (chosen.length+(compose.files?.length ?? 0)>10 || chosen.reduce((n,f)=>n+f.size,0)+
      (compose.files ?? []).reduce((n,f)=>n+atob(f.data).length,0)>10*1024*1024) {setError(true); return;}
    setBusy(true);
    try {const added=await Promise.all(chosen.map(readFile)); setCompose(c=>c ? {...c,files:[...(c.files ?? []),...added]} : c);}
    catch {setError(true);} finally {setBusy(false);}
  };
  const sendDraft=async()=>{
    if (!selected?.draftId) return;
    setBusy(true);
    try {await call(selected.account,'send-draft',{id:selected.draftId}); setSelected(undefined); refresh();}
    catch {setError(true);} finally {setBusy(false);}
  };
  const createLabel=async()=>{
    if (!selected) return;
    const name=window.prompt(t('mail.labelName'))?.trim();
    if (!name) return;
    setBusy(true);
    try {const label=await call<Label>(selected.account,'create-label',{name});
      await call(selected.account,'modify',{id:selected.id,operation:'label',label:label.id});
      setThreadRevision(r=>r+1); refresh();} catch {setError(true);} finally {setBusy(false);}
  };
  const date=(n:number)=>n ? new Intl.DateTimeFormat(i18n.language,{dateStyle:'medium',timeStyle:'short'}).format(new Date(n)) : '';
  const attach=async(m:Message,a:Attachment)=>{
    if (!selected) return;
    try { const data=a.data ?? (a.id ? (await call<{data:string}>(selected.account,'attachment',{id:m.id,attachment:a.id})).data : '');
      if (!data) throw new Error(); download(a.name,data); } catch {setError(true);}
  };
  return <section className='flex h-full min-h-[70vh] flex-col gap-4 p-4 text-text-primary md:p-6'>
    <header className='flex flex-wrap items-center justify-between gap-2'>
      <h1 className='text-2xl font-semibold'>{t('mail.title')}</h1>
      <div className='flex flex-wrap gap-2'>
        <Button variant='outline' onClick={refresh} aria-label={t('mail.refresh')}><RefreshCw size={16}/></Button>
        <Button variant='outline' disabled={busy || !available} onClick={()=>void connect()}><Plus size={16}/>{t('mail.connect')}</Button>
        <Button disabled={!accounts.length || busy} onClick={newMail}><Mail size={16}/>{t('mail.compose')}</Button>
      </div>
    </header>
    {error && <p role='alert' className='text-sm text-text-error'>{t('mail.error')}</p>}
    {oauthError && <p role='alert' className='text-sm text-text-error'>{t('mail.oauthError')}</p>}
    {loaded && !available && <p className='text-sm text-text-secondary'>{t('mail.setup')}</p>}
    <details className='rounded-md border border-border-primary p-3'>
      <summary className='cursor-pointer text-sm font-medium'>{t('mail.accounts')} ({accounts.length})</summary>
      {accounts.map(a=><div key={a.id} className='flex items-center justify-between gap-2 py-2 text-sm'><span dir='auto'>{a.data.name}</span>
        <Button size='sm' variant='ghost' disabled={busy} onClick={()=>void disconnect(a.id)}>{t('mail.disconnect')}</Button></div>)}
    </details>
    <div className='flex flex-wrap gap-2'>
      <select aria-label={t('mail.accounts')} className={field+' w-auto'} value={account} onChange={e=>{setAccount(e.target.value);setSelected(undefined);}}>
        <option value='all'>{t('mail.allAccounts')}</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.data.name}</option>)}
      </select>
      <select aria-label={t('mail.folder')} className={field+' w-auto'} value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setSelected(undefined);}}>
        {filters.map(f=><option key={f} value={f}>{t('mail.'+f)}</option>)}
      </select>
      <form className='flex flex-1 gap-2' onSubmit={e=>{e.preventDefault();setQuery(search.trim());setSelected(undefined);}}>
        <Input size='md' aria-label={t('mail.search')} placeholder={t('mail.search')} value={search} onChange={e=>setSearch(e.target.value)} />
        <Button variant='outline' type='submit'>{t('mail.search')}</Button>
      </form>
    </div>
    <div className='grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]'>
      <div className='overflow-auto rounded-md border border-border-primary'>
        {loading && <p role='status' className='p-3 text-sm'>{t('mail.loading')}</p>}
        {!loading && !entries.length && <p className='p-4 text-sm text-text-secondary'>{t('mail.empty')}</p>}
        {entries.filter((e,i,all)=>e.draftId || all.findIndex(x=>x.account===e.account && x.threadId===e.threadId)===i).map(e=><button type='button' key={e.account+':'+e.id} onClick={()=>void open(e)}
          className={'flex w-full flex-col gap-1 border-b border-border-primary p-3 text-start hover:bg-fill-content-hover '+(selected?.id===e.id && selected.account===e.account ? 'bg-fill-content-hover' : '')}>
          <span dir='auto' className='w-full truncate text-xs text-text-secondary'>{accountName(e.account)}</span>
          <span dir='auto' className={'w-full truncate '+(e.labels.includes('UNREAD') ? 'font-semibold' : '')}>{e.from}</span>
          <span dir='auto' className='w-full truncate text-sm'>{e.subject || t('mail.noSubject')}</span>
          <span dir='auto' className='w-full truncate text-xs text-text-secondary'>{e.snippet}</span>
          <span className='text-xs text-text-secondary'>{date(e.date)}</span>
        </button>)}
        {Object.keys(pages).length>0 && <Button variant='ghost' disabled={loading} onClick={()=>void more()}>{t('mail.more')}</Button>}
      </div>
      <div className='min-w-0 overflow-auto rounded-md border border-border-primary p-4'>
        {!selected && <p className='text-sm text-text-secondary'>{t('mail.selectMessage')}</p>}
        {selected && <>
          <div className='mb-4 flex flex-wrap gap-2'>
            {selected.draftId && <Button size='sm' variant='outline' disabled={busy} onClick={()=>void editDraft()}>{t('mail.editDraft')}</Button>}
            {selected.draftId && <Button size='sm' disabled={busy} onClick={()=>void sendDraft()}>{t('mail.send')}</Button>}
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void modify('archive')}><Archive size={16}/>{t('mail.archive')}</Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void modify('unread')}><MailOpen size={16}/>{t('mail.markUnread')}</Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void modify('trash')}><Trash2 size={16}/>{t('mail.trash')}</Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void modify('inbox')}>{t('mail.moveInbox')}</Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void createLabel()}>{t('mail.createLabel')}</Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={()=>void modify(filter==='spam' ? 'not-spam' : 'spam')}>{t(filter==='spam' ? 'mail.notSpam' : 'mail.markSpam')}</Button>
          </div>
          {messages.map(m=><article key={m.id} className='mb-4 border-b border-border-primary pb-4'>
            <h2 dir='auto' className='text-lg font-semibold'>{m.subject || t('mail.noSubject')}</h2>
            <p dir='auto' className='text-sm'>{m.from}</p><p className='text-xs text-text-secondary'>{date(m.date)}</p>
            <p dir='auto' className='my-4 whitespace-pre-wrap break-words text-sm'>{m.body || (m.html ? htmlText(m.html) : m.snippet)}</p>
            {m.attachments.map((a,i)=><Button key={i} size='sm' variant='ghost' onClick={()=>void attach(m,a)}>{a.name}</Button>)}
            <div className='mt-3 flex flex-wrap gap-2'>
              <Button size='sm' variant='outline' onClick={()=>setCompose({account:selected.account,to:address(m.replyTo) || address(m.labels.includes('SENT') ? m.to : m.from),subject:m.subject,body:'',replyId:m.id})}>{t('mail.reply')}</Button>
              <Button size='sm' variant='outline' onClick={()=>setCompose({account:selected.account,to:'',subject:'Fwd: '+m.subject,body:'\n\n'+(m.body || htmlText(m.html || '')),forwardId:m.id})}>{t('mail.forward')}</Button>
              <Button size='sm' variant='ghost' disabled={busy} onClick={()=>void modify('read',m.id)}>{t('mail.markRead')}</Button>
              <Button size='sm' variant='ghost' disabled={busy} onClick={()=>void modify('restore',m.id)}>{t('mail.restore')}</Button>
              <select aria-label={t('mail.addLabel')} className={field+' w-auto'} value='' onChange={e=>void modify('label',m.id,e.target.value)}>
                <option value=''>{t('mail.addLabel')}</option>{labels.filter(l=>l.type==='user').map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <select aria-label={t('mail.removeLabel')} className={field+' w-auto'} value='' onChange={e=>void modify('unlabel',m.id,e.target.value)}>
                <option value=''>{t('mail.removeLabel')}</option>{labels.filter(l=>l.type==='user' && m.labels.includes(l.id)).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
          </article>)}
        </>}
      </div>
    </div>
    <Dialog open={!!compose} onOpenChange={v=>{if(!v && !busy) setCompose(undefined);}}><DialogContent>
      <DialogHeader><DialogTitle>{t(compose?.replyId ? 'mail.reply' : 'mail.compose')}</DialogTitle></DialogHeader>
      {compose && <div className='flex flex-col gap-3'>
        <label className='text-sm'>{t('mail.from')}<select className={field} disabled={!!compose.replyId || !!compose.draftId || !!compose.forwardId} value={compose.account} onChange={e=>setCompose({...compose,account:e.target.value})}>
          {accounts.map(a=><option key={a.id} value={a.id}>{a.data.name}</option>)}</select></label>
        <label className='text-sm'>{t('mail.to')}<Input size='md' value={compose.to} onChange={e=>setCompose({...compose,to:e.target.value})}/></label>
        {!compose.replyId && <label className='text-sm'>{t('mail.subject')}<Input size='md' value={compose.subject} onChange={e=>setCompose({...compose,subject:e.target.value})}/></label>}
        {compose.forwardId && <p className='text-xs text-text-secondary'>{t('mail.forwardAttachments')}</p>}
        <>
          <label className='text-sm'>{t('mail.cc')}<Input size='md' value={compose.cc ?? ''} onChange={e=>setCompose({...compose,cc:e.target.value})}/></label>
          <label className='text-sm'>{t('mail.bcc')}<Input size='md' value={compose.bcc ?? ''} onChange={e=>setCompose({...compose,bcc:e.target.value})}/></label>
          <label className='text-sm'>{t('mail.attach')}<input type='file' multiple className='block w-full text-sm' onChange={e=>void addFiles(e.target.files)}/></label>
          {compose.files?.map((f,i)=><div key={i} className='flex items-center justify-between text-sm'><span dir='auto'>{f.name}</span>
            <Button size='sm' variant='ghost' onClick={()=>setCompose({...compose,files:compose.files?.filter((_,j)=>i!==j)})}>{t('mail.remove')}</Button></div>)}
        </>
        <label className='text-sm'>{t('mail.body')}<textarea dir='auto' className={field} rows={8} value={compose.body} onChange={e=>setCompose({...compose,body:e.target.value})}/></label>
        {error && <p role='alert' className='text-text-error'>{t('mail.error')}</p>}
        <div className='flex justify-end gap-2'>
          {!compose.replyId && <Button variant='outline' disabled={busy} onClick={()=>void send('draft')}>{t('mail.saveDraft')}</Button>}
          <Button disabled={busy || !compose.account || !compose.to || !compose.body} onClick={()=>void send('send')}><Send size={16}/>{t('mail.send')}</Button>
        </div>
      </div>}
    </DialogContent></Dialog>
  </section>;
}
