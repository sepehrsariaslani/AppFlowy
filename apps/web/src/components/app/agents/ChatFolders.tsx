import { Folder, FolderInput, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { AgentError, agentApi, notifyAgentsChanged, type Named } from './api';
import { useAgentTranslation } from './i18n';

type FolderItem = { id:string; name:string; version:number; chats:{id:string;name:string}[] };
function useFolders(workspace:string) {
  const [folders,setFolders] = useState<FolderItem[]>([]);
  const [error,setError] = useState(false);
  const [loading,setLoading] = useState(true);
  const load=useCallback(() => {
    if (!workspace) return Promise.resolve(undefined);
    setLoading(true);
    return agentApi<FolderItem[]>(workspace,'chat-folders').then(rows => {
      if (!Array.isArray(rows) || rows.some(row => !row || !Array.isArray(row.chats))) throw new Error();
      setFolders(rows); setError(false); return rows;
    }).catch(() => { setError(true); return undefined; }).finally(() => setLoading(false));
  },[workspace]);
  useEffect(() => {
    void load();
    const changed=(event:Event) => { if ((event as CustomEvent<string>).detail===workspace) void load(); };
    window.addEventListener('hambaft-agents-changed',changed);
    return () => window.removeEventListener('hambaft-agents-changed',changed);
  },[workspace,load]);
  return {folders,error,loading,load};
}

export function ChatFolderList({ workspace, chats, selected, onSelect }: {
  workspace:string; chats:Named[]; selected?:string; onSelect:(id:string) => void;
}) {
  const { t } = useAgentTranslation();
  const { folders,error,load } = useFolders(workspace);
  const filed=new Set(folders.flatMap(f => f.chats.map(c => c.id)));
  const row=(chat:{id:string;data:{name:string}}) => <button key={chat.id} aria-current={selected===chat.id ? 'page' : undefined}
    onClick={() => onSelect(chat.id)} className={`flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover ${selected===chat.id ? 'bg-fill-content-hover' : ''}`}>
    <span dir='auto' className='truncate'>{chat.data.name}</span>
  </button>;
  return <div className='flex flex-col gap-1'>
    <FolderManager workspace={workspace} folders={folders} onReload={() => void load()} />
    {error && <div role='alert' className='px-2 text-xs text-text-error'>{t('agentHistory.foldersFailed')}
      <Button variant='ghost' size='sm' onClick={() => void load()}>{t('agentStudio.retry')}</Button></div>}
    {folders.map(folder => <details key={folder.id} open>
      <summary className='flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-text-secondary hover:bg-fill-content-hover'>
        <Folder size={16} aria-hidden='true' /><span dir='auto' className='truncate'>{folder.name}</span>
      </summary>
      <div className='ps-4'>{folder.chats.map(chat => row({id:chat.id,data:chat}))}</div>
    </details>)}
    {chats.some(chat => !filed.has(chat.id)) && <details open>
      <summary className='flex min-h-9 cursor-pointer items-center px-2 text-xs text-text-secondary'>{t('agentHistory.noFolder')}</summary>
      <div className='ps-2'>{chats.filter(chat => !filed.has(chat.id)).map(row)}</div>
    </details>}
  </div>;
}

function FolderManager({ workspace, folders, onReload }: { workspace:string; folders:FolderItem[]; onReload:()=>void }) {
  const { t,i18n } = useAgentTranslation();
  const [open,setOpen] = useState(false);
  const [name,setName] = useState('');
  const [editing,setEditing] = useState<FolderItem>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const update=() => { onReload(); notifyAgentsChanged(workspace); };
  const save=async () => {
    if (!name.trim() || busy) return;
    setBusy(true); setError('');
    try {
      await agentApi(workspace,editing ? 'chat-folders/' + editing.id : 'chat-folders',editing ? 'PUT' : 'POST',
        {name:name.trim(),...(editing ? {version:editing.version} : {})});
      setName(''); setEditing(undefined); update();
    } catch (e) { setError(e instanceof AgentError && e.code==='folder_exists' ? 'agentHistory.folderExists' : 'agentHistory.foldersFailed'); }
    finally { setBusy(false); }
  };
  const remove=async (folder:FolderItem) => {
    if (busy || !window.confirm(t('agentHistory.confirmFolderDelete'))) return;
    setBusy(true); setError('');
    try {
      await agentApi(workspace,'chat-folders/' + folder.id,'DELETE',{version:folder.version});
      if (editing?.id===folder.id) { setEditing(undefined); setName(''); }
      update();
    } catch { setError('agentHistory.foldersFailed'); } finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) { setName(''); setEditing(undefined); setError(''); } }}>
    <DialogTrigger asChild><Button variant='ghost' size='sm' className='justify-start text-text-secondary'>
      <Settings2 size={15} aria-hidden='true' />{t('agentHistory.manageFolders')}</Button></DialogTrigger>
    <DialogContent dir={i18n.dir()}>
      <DialogHeader><DialogTitle>{t('agentHistory.manageFolders')}</DialogTitle>
        <DialogDescription>{t('agentHistory.folderHelp')}</DialogDescription></DialogHeader>
      <div className='flex max-h-56 flex-col gap-1 overflow-y-auto'>
        {folders.map(folder => <div key={folder.id} className='flex items-center justify-between gap-2 rounded-md border border-border-primary px-2 py-1'>
          <span dir='auto' className='min-w-0 flex-1 truncate text-sm'>{folder.name}</span>
          <Button size='sm' variant='ghost' disabled={busy} onClick={() => { setEditing(folder); setName(folder.name); setError(''); }}>{t('agentStudio.rename')}</Button>
          <Button size='sm' variant='ghost' disabled={busy} onClick={() => void remove(folder)}>{t('agentStudio.delete')}</Button>
        </div>)}
      </div>
      <form className='flex flex-col gap-2' onSubmit={e => { e.preventDefault(); void save(); }}>
        <label className='text-sm text-text-secondary' htmlFor='chat-folder-name'>{t(editing ? 'agentHistory.renameFolder' : 'agentHistory.newFolder')}</label>
        <Input id='chat-folder-name' maxLength={80} value={name} onChange={e => setName(e.target.value)} />
        <div className='flex gap-2'><Button type='submit' disabled={busy || !name.trim()}>{t('agentStudio.save')}</Button>
          {editing && <Button type='button' variant='ghost' onClick={() => { setEditing(undefined); setName(''); }}>{t('agentStudio.cancel')}</Button>}</div>
      </form>
      {error && <p role='alert' className='text-sm text-text-error'>{t(error)}</p>}
    </DialogContent>
  </Dialog>;
}

export function ChatMoveFolder({ workspace, chatId }: { workspace:string; chatId:string }) {
  const { t,i18n } = useAgentTranslation();
  const { folders,error:loadError,loading,load } = useFolders(workspace);
  const [open,setOpen] = useState(false);
  const [choice,setChoice] = useState('');
  const [name,setName] = useState('');
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const toggle=(v:boolean) => {
    setOpen(v);
    if (v) {
      setChoice(folders.find(f => f.chats.some(c => c.id===chatId))?.id ?? ''); setName(''); setError(false);
      void load().then(rows => { if (rows) setChoice(rows.find(f => f.chats.some(c => c.id===chatId))?.id ?? ''); });
    }
  };
  const move=async () => {
    if (busy || (choice==='new' && !name.trim())) return;
    setBusy(true); setError(false);
    try {
      let folderId=choice || null;
      if (choice==='new') {
        const folder=await agentApi<FolderItem>(workspace,'chat-folders','POST',{name:name.trim()});
        folderId=folder.id; notifyAgentsChanged(workspace);
      }
      await agentApi(workspace,'chats/' + chatId + '/folder','POST',{folderId});
      notifyAgentsChanged(workspace); setOpen(false);
    } catch { setError(true); } finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger asChild><Button variant='ghost' size='sm' aria-label={t('agentHistory.moveFolder')} title={t('agentHistory.moveFolder')}>
      <FolderInput size={17} aria-hidden='true' /><span className='hidden sm:inline'>{t('agentHistory.moveFolder')}</span>
    </Button></DialogTrigger>
    <DialogContent dir={i18n.dir()}>
      <DialogHeader><DialogTitle>{t('agentHistory.moveFolder')}</DialogTitle>
        <DialogDescription>{t('agentHistory.folderHelp')}</DialogDescription></DialogHeader>
      <label className='flex flex-col gap-1 text-sm'>{t('agentHistory.folder')}
        <select value={choice} disabled={loading} onChange={e => setChoice(e.target.value)}
          className='min-h-10 rounded-md border border-border-primary bg-background-primary px-2 text-text-primary'>
          <option value=''>{t('agentHistory.noFolder')}</option>
          {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          <option value='new'>{t('agentHistory.newFolder')}</option>
        </select>
      </label>
      {choice==='new' && <Input aria-label={t('agentHistory.newFolder')} placeholder={t('agentHistory.newFolder')} value={name} maxLength={80} onChange={e => setName(e.target.value)} />}
      {(error || loadError) && <p role='alert' className='text-sm text-text-error'>{t('agentHistory.foldersFailed')}</p>}
      <Button disabled={busy || loading || loadError || (choice==='new' && !name.trim())} onClick={() => void move()}>{t('agentStudio.save')}</Button>
    </DialogContent>
  </Dialog>;
}
