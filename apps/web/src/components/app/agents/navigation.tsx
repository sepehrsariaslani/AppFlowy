import Add from '@mui/icons-material/Add';
import ChatBubbleOutline from '@mui/icons-material/ChatBubbleOutline';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import MailOutline from '@mui/icons-material/MailOutline';
import SmartToyOutlined from '@mui/icons-material/SmartToyOutlined';
import Tune from '@mui/icons-material/Tune';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { useCurrentUserOptional } from '@/components/main/app.hooks';

import { agentApi, type Agent, type Named } from './api';
import { ChatHistorySearch } from './ChatLibrary';
import { ChatFolderList } from './ChatFolders';
import { ChatInbox } from './ChatInbox';
import { useAgentTranslation as useTranslation } from './i18n';

export type Area = 'chats' | 'agents' | 'skills' | 'connections' | 'triggers' | 'mail';
export function useAgentNav() {
  const workspace = useCurrentWorkspaceId() ?? '';
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const requested = params.get('agents');
  const area = requested === 'usage' ? 'connections'
    : requested && ['chats','agents','skills','connections','triggers','mail'].includes(requested) ? requested as Area : null;
  const item = params.get('item');
  const go = useCallback((next?: Area, id?: string) => {
    const q = new URLSearchParams(location.search);

    for (const key of ['agents','item','connectionError','library','calendar','files','file']) q.delete(key);
    if (next) q.set('agents', next);
    if (id) q.set('item', id);
    const query = q.toString();
    const root = '/app/' + workspace;
    const path = location.pathname.startsWith(root + '/') ? location.pathname : root;

    if (workspace) navigate(path + (query ? '?' + query : ''));
  }, [navigate, workspace, location.pathname, location.search]);

  return { workspace, area, item, go };
}

export function AgentSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { workspace, area, item, go } = useAgentNav();
  const user = useCurrentUserOptional();
  const [chats, setChats] = useState<Named[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;

    setChats([]); setAgents([]); setError(false); setQuery('');
    const load = () => {
      if (!workspace) return;
      Promise.all([agentApi<Named[]>(workspace, 'objects/chat'), agentApi<Agent[]>(workspace, 'objects/agent')])
        .then(([c,a]) => { if (live) { setChats(c); setAgents(a); setError(false); } })
        .catch(() => { if (live) setError(true); });
    };

    if (area && area !== 'mail') load();
    const timer = area === 'chats' ? window.setInterval(() => {
      if (!document.hidden) load();
    }, 30000) : undefined;
    const listener = (e: Event) => { if ((e as CustomEvent<string>).detail === workspace) load(); };

    window.addEventListener('hambaft-agents-changed', listener);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('hambaft-agents-changed', listener); };
  }, [workspace, area, user?.uuid, user?.uid]);
  const open = (next?: Area, id?: string) => { go(next, id); onNavigate?.(); };

  return <section className='flex w-full flex-col gap-1 px-2 py-2'>
    <div className='flex items-center gap-1' aria-label={t('agentStudio.navigation')}>
      {([
        [undefined, HomeOutlined, 'home'], ['chats', ChatBubbleOutline, 'chats'], ['agents', SmartToyOutlined, 'agents'],
      ] as const).map(([target, Icon, key]) => <button key={key} type='button' aria-label={t('agentStudio.' + key)}
        aria-current={(!area && !target) || area === target ? 'page' : undefined}
        onClick={() => open(target)} className={`flex min-h-9 items-center gap-2 rounded-md px-2 text-sm text-text-primary hover:bg-fill-content-hover ${(!area && !target) || area === target ? 'bg-fill-content-hover' : ''}`}>
        <Icon fontSize='small' />{target && area === target ? t('agentStudio.' + key) : null}
      </button>)}
    </div>
    <button type='button' onClick={() => open('mail')} aria-current={area === 'mail' ? 'page' : undefined}
      className={`flex min-h-10 items-center gap-2 rounded-md px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover ${area === 'mail' ? 'bg-fill-content-hover' : ''}`}>
      <MailOutline fontSize='small' />{t('mail.title')}
    </button>
    {area && <>
      {area === 'mail' ? <button onClick={() => open('connections')} className='mt-3 flex min-h-9 items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-fill-content-hover'><Tune fontSize='small' />{t('agentStudio.settings')}</button> : <>
      {area === 'chats' && <button className='flex min-h-10 items-center gap-2 rounded-md px-2 text-start hover:bg-fill-content-hover' onClick={() => open('chats','new')}><Add fontSize='small' />{t('agentStudio.newChat')}</button>}
      <ChatInbox workspace={workspace} onOpenChat={id => open('chats',id)} />
      {area === 'agents' && <button className='flex min-h-10 items-center gap-2 rounded-md px-2 text-start hover:bg-fill-content-hover' onClick={() => open('agents','new')}><Add fontSize='small' />{t('agentStudio.newAgent')}</button>}
      <input aria-label={t('agentStudio.search')} placeholder={t('agentStudio.search')} value={query} onChange={e => setQuery(e.target.value)}
        className='my-1 min-h-9 rounded-md border border-border-primary bg-background-primary px-2 text-sm text-text-primary' />
      {([['chats',chats],['agents',agents]] as const).map(([group,items]: readonly ['chats' | 'agents', Named[]]) =>
        <div key={group} className='flex flex-col gap-0.5'>
          <div className='flex items-center justify-between px-2 pt-2'>
            <h2 className='text-xs font-medium text-text-secondary'>{t('agentStudio.' + group)}</h2>
            {area !== group && <button aria-label={t(group === 'chats' ? 'agentStudio.newChat' : 'agentStudio.newAgent')}
              className='rounded-md p-1 text-text-secondary hover:bg-fill-content-hover'
              onClick={() => open(group,'new')}><Add fontSize='small' /></button>}
          </div>
          {group === 'chats' && query.trim() && <ChatHistorySearch workspace={workspace} query={query}
            onSelect={id => open('chats',id)}>{null}</ChatHistorySearch>}
          {group === 'chats' && !query.trim() && <ChatFolderList workspace={workspace} chats={chats}
            selected={area==='chats' ? item ?? undefined : undefined} onSelect={id => open('chats',id)} />}
          {(group === 'chats' ? [] : items.filter(x => x.data.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))).map(x =>
            <button key={x.id} aria-current={area === group && item === x.id ? 'page' : undefined} onClick={() => open(group, x.id)}
              className={`flex min-h-9 items-center gap-2 rounded-md px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover ${area === group && item === x.id ? 'bg-fill-content-hover' : ''}`}>
              {group === 'agents' ? <SmartToyOutlined fontSize='small' /> : <ChatBubbleOutline fontSize='small' />}<span dir='auto' className='truncate'>{x.data.name}</span>
            </button>)}
        </div>)}
      {error && <p role='alert' className='px-2 text-xs text-text-error'>{t('agentStudio.unavailable')}</p>}
      <button onClick={() => open('connections')} className='mt-3 flex min-h-9 items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-fill-content-hover'><Tune fontSize='small' />{t('agentStudio.settings')}</button>
      {(['skills','triggers'] as const).map(x => <button key={x} onClick={() => open(x)} className='min-h-9 rounded-md px-8 text-start text-sm text-text-secondary hover:bg-fill-content-hover'>{t('agentStudio.' + x)}</button>)}
      </>}
    </>}
  </section>;
}
