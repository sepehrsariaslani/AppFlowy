import { Bookmark, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { agentApi } from './api';
import { useAgentTranslation } from './i18n';
import { MessageMarkdown } from './MessageMarkdown';

type SearchPage = { chats:{id:string;name:string;excerpt:string}[]; nextOffset:number|null };
type Pin = { id:string; prompt:string; response:string };

export function ChatHistorySearch({ workspace, onSelect, children, query:externalQuery }: {
  workspace:string; onSelect:(id:string) => void; children:ReactNode; query?:string;
}) {
  const { t } = useAgentTranslation();
  const [localQuery,setQuery] = useState('');
  const query=externalQuery ?? localQuery;
  const [page,setPage] = useState<SearchPage>();
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    setPage(undefined); setError(false); setLoading(false);
    const q=query.trim();
    if (q.length < 2) return () => request.abort();
    setLoading(true);
    const timer=setTimeout(() => {
      void agentApi<SearchPage>(workspace,'chat-library/search','POST',{query:q},request.signal).then(result => {
        if (!request.signal.aborted) setPage(result);
      }).catch(() => { if (!request.signal.aborted) setError(true); })
        .finally(() => { if (!request.signal.aborted) setLoading(false); });
    },250);
    return () => { clearTimeout(timer); request.abort(); };
  }, [workspace,query,retry]);
  const more = async () => {
    const request=controller.current;
    if (!request || !page || page.nextOffset===null || loading) return;
    setLoading(true); setError(false);
    try {
      const next=await agentApi<SearchPage>(workspace,'chat-library/search','POST',
        {query:query.trim(),offset:page.nextOffset},request.signal);
      if (!request.signal.aborted) setPage({chats:[...page.chats,...next.chats],nextOffset:next.nextOffset});
    } catch { if (!request.signal.aborted) setError(true); }
    finally { if (!request.signal.aborted) setLoading(false); }
  };
  return <>
    {externalQuery===undefined && <div className='relative my-2'>
      <Search size={16} aria-hidden='true' className='pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-icon-secondary' />
      <Input value={query} maxLength={120} onChange={e => setQuery(e.target.value)}
        aria-label={t('agentHistory.search')} placeholder={t('agentHistory.search')} className='ps-9' />
    </div>}
    {!query.trim() ? children : query.trim().length < 2
      ? <p className='px-2 py-2 text-sm text-text-secondary'>{t('agentHistory.minimum')}</p>
      : <>
        {loading && <p role='status' className='px-2 py-2 text-sm text-text-secondary'>{t('agentStudio.loading')}</p>}
        {error && <div role='alert' className='px-2 py-2 text-sm text-text-error'>{t('agentStudio.chatHistoryFailed')}
          <Button size='sm' variant='ghost' onClick={() => setRetry(n => n+1)}>{t('agentStudio.retry')}</Button></div>}
        {!loading && !error && page && !page.chats.length && <p className='px-2 py-2 text-sm text-text-secondary'>{t('agentHistory.empty')}</p>}
        {page?.chats.map(chat => <button key={chat.id} type='button' onClick={() => onSelect(chat.id)}
          className='flex min-h-11 w-full flex-col items-start rounded-lg px-2 py-2 text-start hover:bg-fill-content-hover'>
          <span dir='auto' className='max-w-full truncate text-sm font-medium text-text-primary'>{chat.name}</span>
          {chat.excerpt && <span dir='auto' className='line-clamp-2 text-xs text-text-secondary'>{chat.excerpt}</span>}
        </button>)}
        {page && page.nextOffset!==null && <Button variant='ghost' size='sm' disabled={loading} onClick={() => void more()}>
          {t('agentHistory.more')}</Button>}
      </>}
  </>;
}

export function ChatPins({ workspace, chatId, revision, onUnpin }: {
  workspace:string; chatId:string; revision:number; onUnpin:(id:string) => void;
}) {
  const { t } = useAgentTranslation();
  const [pins,setPins] = useState<Pin[]>([]);
  const [error,setError] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    const request=new AbortController();
    setError(false);
    void agentApi<Pin[]>(workspace,'chats/' + chatId + '/pins','GET',undefined,request.signal)
      .then(rows => { if (!Array.isArray(rows)) throw new Error(); if (!request.signal.aborted) setPins(rows); })
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  },[workspace,chatId,revision,retry]);
  if (error) return <div role='alert' className='px-4 text-sm text-text-error'>{t('agentHistory.pinsFailed')}
    <Button size='sm' variant='ghost' onClick={() => setRetry(n => n+1)}>{t('agentStudio.retry')}</Button></div>;
  if (!pins.length) return null;
  return <details className='mx-4 mt-2 rounded-lg border border-border-primary px-3 py-2 md:mx-6'>
    <summary className='flex min-h-9 cursor-pointer items-center gap-2 text-sm text-text-primary'>
      <Bookmark size={16} aria-hidden='true' />{t('agentHistory.pins')} ({pins.length})</summary>
    <div className='flex max-h-80 flex-col gap-3 overflow-y-auto py-2'>
      {pins.map(pin => <section key={pin.id} className='border-t border-border-primary pt-2'>
        <p dir='auto' className='mb-2 text-sm font-medium text-text-secondary'>{pin.prompt}</p>
        <MessageMarkdown text={pin.response || ''} />
        <Button size='sm' variant='ghost' onClick={() => onUnpin(pin.id)}>{t('agentHistory.unpin')}</Button>
      </section>)}
    </div>
  </details>;
}
