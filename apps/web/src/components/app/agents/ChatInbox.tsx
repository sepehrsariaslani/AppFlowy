import { Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

import { agentApi, notifyAgentsChanged } from './api';
import { useAgentTranslation } from './i18n';

type InboxItem = {id:string;chat_id:string;status:'approval'|'completed'|'failed'|'uncertain';name:string;prompt:string};

export function ChatInbox({ workspace, onOpenChat }: { workspace:string; onOpenChat:(id:string) => void }) {
  const { t,i18n } = useAgentTranslation();
  const [items,setItems] = useState<InboxItem[]>([]);
  const [open,setOpen] = useState(false);
  const [error,setError] = useState(false);
  const load=useCallback(async () => {
    try {
      const rows=await agentApi<InboxItem[]>(workspace,'chat-library/inbox');
      if (!Array.isArray(rows) || rows.some(row => !row?.chat_id || !row.status)) throw new Error();
      setItems(rows); setError(false);
    } catch { setError(true); }
  },[workspace]);
  useEffect(() => {
    if (!workspace) return;
    void load();
    const timer=setInterval(() => { if (!document.hidden) void load(); },30000);
    const changed=(e:Event) => { if ((e as CustomEvent<string>).detail===workspace) void load(); };
    window.addEventListener('hambaft-agents-changed',changed);
    return () => { clearInterval(timer); window.removeEventListener('hambaft-agents-changed',changed); };
  },[workspace,load]);
  const read=async (item:InboxItem) => {
    try {
      await agentApi(workspace,'chat-library/inbox/' + item.id,'POST',{});
      await load(); notifyAgentsChanged(workspace); return true;
    } catch { setError(true); return false; }
  };
  const visit=async (item:InboxItem) => {
    if (item.status!=='approval' && !await read(item)) return;
    setOpen(false); onOpenChat(item.chat_id);
  };
  return <Dialog open={open} onOpenChange={v => { setOpen(v); if (v) void load(); }}>
    <DialogTrigger asChild><Button variant='ghost' size='sm' className='justify-start text-text-primary'>
      <Inbox size={16} aria-hidden='true' />{t('agentHistory.inbox')}{items.length>0 && <span className='rounded-full bg-fill-content px-2 text-xs'>{items.length}</span>}
    </Button></DialogTrigger>
    <DialogContent dir={i18n.dir()}>
      <DialogHeader><DialogTitle>{t('agentHistory.inbox')}</DialogTitle>
        <DialogDescription>{t('agentHistory.inboxHelp')}</DialogDescription></DialogHeader>
      {error && <div role='alert' className='text-sm text-text-error'>{t('agentHistory.inboxFailed')}
        <Button size='sm' variant='ghost' onClick={() => void load()}>{t('agentStudio.retry')}</Button></div>}
      {!error && !items.length && <p className='text-sm text-text-secondary'>{t('agentHistory.inboxEmpty')}</p>}
      <div className='flex max-h-96 flex-col gap-2 overflow-y-auto'>
        {items.map(item => <section key={item.id} className='rounded-lg border border-border-primary p-3'>
          <p dir='auto' className='truncate text-sm font-medium text-text-primary'>{item.name}</p>
          <p dir='auto' className='line-clamp-2 text-sm text-text-secondary'>{item.prompt}</p>
          <p className='mt-1 text-xs text-text-secondary'>{t('agentHistory.inbox_' + item.status)}</p>
          <div className='mt-2 flex gap-2'>
            <Button size='sm' variant='outline' onClick={() => void visit(item)}>{t('agentHistory.openChat')}</Button>
            {item.status!=='approval' && <Button size='sm' variant='ghost' onClick={() => void read(item)}>{t('agentHistory.markRead')}</Button>}
          </div>
        </section>)}
      </div>
    </DialogContent>
  </Dialog>;
}
