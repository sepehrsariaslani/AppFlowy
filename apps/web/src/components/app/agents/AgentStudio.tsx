import { ActionBarMorePrimitive, ActionBarPrimitive, AssistantRuntimeProvider, ComposerPrimitive, ThreadPrimitive, useExternalStoreRuntime, type AssistantRuntime, type ThreadMessageLike } from '@assistant-ui/react';
import { ArrowDown, ArrowUp, BookOpen, Bookmark, Check as CheckIcon, ChevronDown, Copy, Download, ExternalLink, Link2, Loader2, MoreHorizontal, Paperclip, Pencil, Plus, RotateCcw, Share2, Sparkles, Square, ThumbsDown, ThumbsUp, Volume2, X } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';

import { ReactComponent as AIChatMark } from '@/assets/icons/ai_chat.svg';
import { useAppOutline } from '@/components/app/app.hooks';
import { AppNavigationContext } from '@/components/app/contexts/AppNavigationContext';
import { createAssistantSpeechAdapters } from '@/components/chat/assistant-ui-adapters';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { transcriptInsertion } from '@/components/shared/local-dictation-utils';
import { LocalModelDictation } from '@/components/shared/LocalModelDictation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { WorkerStudioDialog } from '@/components/workers/WorkerStudioDialog';
import { WorkerPreviewContent } from '@/components/workers/WorkerPreviewPage';
import { BuilderNotificationPermission, useBuilderPresence } from '@/components/workers/BuilderNotifications';

import { AgentStudioSurface } from './AgentStudioSurface';
import { BuilderQuestions, type BuilderQuestion } from './BuilderQuestions';
import { AgentError, agentApi, type Agent, type AgentData, type AttachmentInfo, type ChatAttachment, type Connection, type Item, type Named, type Run, type RunEvent, type Status, type Trigger, loadSkillOptions, notifyAgentsChanged, saveItem, streamRun } from './api';
import { readChatAttachment } from './attachments';
import { ChatHistorySearch, ChatPins } from './ChatLibrary';
import { ChatIdentity } from './ChatIdentity';
import { ChatSkillControls } from './ChatSkillControls';
import { SkillImportDialog } from './SkillImportDialog';
import { SkillLibrary } from './SkillLibrary';
import { SteeringInput } from './SteeringInput';
import { ChatMoveFolder } from './ChatFolders';
import { ChatReactions, type ReactToMessage } from './ChatReactions';
import { ChatComposerSurface, ChatPanelHeader, ChatPanelMark, ChatSidePanel } from './ChatPanelShell';
import {
  ChatGPTModelSelector,
  getChatGPTModelSelectorLabels,
  type ChatGPTModelSelectorHandle,
  type ChatGPTSelectorOption,
  type ChatGPTSelectorStatus,
} from './ChatGPTModelSelector';
import { useAgentTranslation as useTranslation } from './i18n';
import { imeComposing } from './ime-composing';
import { MessageMarkdown } from './MessageMarkdown';
import { useAgentNav, type Area } from './navigation';
import { appendRunEvents } from './utils/run-events';

type Model = { id: string; name: string; hidden?: boolean; supportedEfforts?: string[]; defaultEffort?: string };
type AgentSettings = { name: string; defaultModel?: string; workspaceContext?: string };
const blank: AgentData = { name: '', description: '', instructions: '', model: '', skills: [], connections: [], tools: [], sources: [], workspaceAccess: true, allTools: true, approvalMode: 'ask', autoSkills: false, memory: '', memoryEnabled: false };
const fieldClass = 'min-h-10 w-full rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick';

function useLoad<T>(workspace: string, path: string, revision = 0) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState(false);
  const previous = useRef('');

  useEffect(() => {
    let live = true;

    const key = workspace + ':' + path;

    if (previous.current !== key || !path) setValue(undefined);
    previous.current = key;
    setError(false);
    if (path) {
      const request = path === 'objects/skill' ? loadSkillOptions(workspace) as Promise<T> : agentApi<T>(workspace, path);
      request.then(v => { if (live) setValue(v); }).catch(() => { if (live) setError(true); });
    }
    return () => { live = false; };
  }, [workspace, path, revision]);
  return { value, error };
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className='flex flex-col gap-1 text-sm text-text-primary'><span className='font-medium'>{label}</span>{children}</label>;
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <label className='flex min-h-9 items-center gap-2 text-sm text-text-primary'><input type='checkbox' checked={checked} onChange={onChange} />{label}</label>;
}

function ToggleList({ title, items, selected, onChange }: { title: string; items: { id: string; name: string }[]; selected: string[]; onChange: (v: string[]) => void }) {
  const { t } = useTranslation();

  return <fieldset className='rounded-md border border-border-primary p-3'><legend className='px-1 text-sm font-medium'>{title}</legend>
    {items.length ? items.map(item => <Check key={item.id} label={item.name} checked={selected.includes(item.id)}
      onChange={() => onChange(selected.includes(item.id) ? selected.filter(x => x !== item.id) : [...selected, item.id])} />)
      : <p className='text-sm text-text-secondary'>{t('agentStudio.empty')}</p>}
  </fieldset>;
}

function WorkerDatabaseField({ workspace, label, value, allowed, onChange, onAddSource }: {
  workspace: string; label: string; value: string; allowed?: string[]; onChange: (id: string) => void;
  onAddSource: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState('');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setFailed(false);
      void agentApi<{ id: string; name: string }[]>(workspace, 'workers/catalog', 'POST',
        { type: 'database', query }, controller.signal).then(result => {
        if (!controller.signal.aborted) setItems(result);
      }).catch(() => { if (!controller.signal.aborted) { setItems([]); setFailed(true); } });
    }, 250);

    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query, workspace]);

  return <div className='flex flex-col gap-2'>
    <Field label={label}><Input size='md' dir='ltr' value={value} onChange={event => onChange(event.target.value.trim())} /></Field>
    <details onToggle={event => setOpen(event.currentTarget.open)} className='text-sm text-text-secondary'>
      <summary className='cursor-pointer'>{t('agentStudio.workerToolSearch')}</summary>
      <div className='mt-2 flex flex-col gap-2'>
        <Field label={t('agentStudio.workerToolSearch')}><Input size='md' value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label={t('agentStudio.workerToolDatabase')}>
          <select className={fieldClass} value={items.some(item => item.id === (pending || value)) ? pending || value : ''} onChange={event => {
            const id = event.target.value;

            if (id && allowed && !allowed.includes(id)) setPending(id);
            else { setPending(''); onChange(id); }
          }}>
            <option value=''>{t('agentStudio.workerToolSelect')}</option>
            {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
        {pending && allowed && !allowed.includes(pending) && <Button size='sm' variant='outline' onClick={() => {
          onAddSource(pending); onChange(pending); setPending('');
        }}>{t('agentStudio.workerToolAddSource')}</Button>}
        {failed && <p role='alert'>{t('agentStudio.workerToolSearchFailed')}</p>}
      </div>
    </details>
  </div>;
}

function useOutlineSources() {
  const outline = useAppOutline();

  return useMemo(() => {
    const result: { id: string; name: string }[] = [];
    const visit = (views: typeof outline) => {
      for (const v of views ?? []) {
        result.push({ id: v.view_id, name: v.name || v.view_id });
        if (v.children?.length) visit(v.children);
      }
    };

    visit(outline);
    return result;
  }, [outline]);
}

export function AgentStudio() {
  const { workspace } = useAgentNav();
  const user = useCurrentUserOptional();
  const userId = user?.uuid ?? user?.uid ?? '';

  return <ScopedAgentStudio key={workspace + ':' + userId} userId={userId} />;
}

export function AgentChatDrawer({ chatId, onChatIdChange, onClose }: {
  chatId?: string;
  onChatIdChange: (id?: string) => void;
  onClose: () => void;
}) {
  const { workspace, go } = useAgentNav();
  const user = useCurrentUserOptional();
  const userId = user?.uuid ?? user?.uid ?? '';
  const { t, i18n } = useTranslation();
  const [chats, setChats] = useState<Named[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);

  const loadChats = useCallback(async () => {
    if (!workspace) return;
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      setChats(await agentApi<Named[]>(workspace, 'objects/chat'));
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  }, [workspace]);

  useEffect(() => {
    void loadChats();
    const handleChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail === workspace) void loadChats();
    };

    window.addEventListener('hambaft-agents-changed', handleChanged);
    return () => window.removeEventListener('hambaft-agents-changed', handleChanged);
  }, [loadChats, workspace]);

  const selectedChat = chats.find((chat) => chat.id === chatId);
  const title = selectedChat?.data.name || (chatId ? t('agentStudio.loadingChat') : t('agentStudio.assistantPanelNewChat'));
  const handleNavigate = useCallback((area?: Area, id?: string) => {
    if (area === 'chats') {
      onChatIdChange(id && id !== 'new' ? id : undefined);
      setHistoryOpen(false);
      void loadChats();
      return;
    }

    go(area, id);
    onClose();
  }, [go, loadChats, onChatIdChange, onClose]);

  return <ChatSidePanel testId='agent-chat-side-panel' label={t('agentStudio.assistantPanelTitle')} direction={i18n.dir()}>
      <ChatPanelHeader>
        <div className='flex min-w-0 items-center gap-2'>
          <ChatPanelMark />
          <button type='button' aria-expanded={historyOpen} aria-label={t('agentStudio.chatHistory')}
            onClick={() => { setHistoryOpen((open) => !open); if (!historyOpen) void loadChats(); }}
            className='flex min-w-0 min-h-10 items-center gap-2 rounded-lg px-2 text-start text-base font-medium text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
            <span dir='auto' className='truncate'>{title}</span><ChevronDown size={18} className='shrink-0 text-text-secondary' aria-hidden='true' />
          </button>
        </div>
        <div className='flex shrink-0 items-center gap-1'>
          <button type='button' aria-label={t('agentStudio.newChat')} title={t('agentStudio.newChat')}
            onClick={() => { onChatIdChange(undefined); setHistoryOpen(false); }}
            className='flex h-10 w-10 items-center justify-center rounded-full text-icon-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
            <Plus size={21} aria-hidden='true' />
          </button>
          <button type='button' aria-label={t('agentStudio.openFullChatWorkspace')} title={t('agentStudio.openFullChatWorkspace')}
            onClick={() => handleNavigate('chats', chatId || 'new')}
            className='flex h-10 w-10 items-center justify-center rounded-full text-icon-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
            <ExternalLink size={18} aria-hidden='true' />
          </button>
          <button type='button' aria-label={t('agentStudio.closeAssistantPanel')} title={t('agentStudio.closeAssistantPanel')}
            onClick={onClose}
            className='flex h-10 w-10 items-center justify-center rounded-full text-icon-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
            <X size={20} aria-hidden='true' />
          </button>
        </div>
        {historyOpen && <div role='region' aria-label={t('agentStudio.chatHistory')} className='absolute start-3 top-[calc(100%-2px)] z-30 max-h-[60vh] w-[calc(100%-24px)] overflow-y-auto rounded-xl border border-border-primary bg-background-primary p-2 shadow-lg'>
          <div className='flex min-h-9 items-center justify-between gap-2 px-2'>
            <h2 className='text-xs font-medium text-text-secondary'>{t('agentStudio.chatHistory')}</h2>
            {historyLoading && <span role='status' className='text-xs text-text-tertiary'>{t('agentStudio.loading')}</span>}
          </div>
          <ChatHistorySearch workspace={workspace} onSelect={id => { onChatIdChange(id); setHistoryOpen(false); }}>
          {historyError && <p role='alert' className='px-2 py-2 text-sm text-text-error'>{t('agentStudio.chatHistoryFailed')}</p>}
          {!historyLoading && !historyError && chats.length === 0 && <p className='px-2 py-3 text-sm text-text-secondary'>{t('agentStudio.noRecentChats')}</p>}
          {chats.map((chat) => <button key={chat.id} type='button' dir='auto'
            onClick={() => { onChatIdChange(chat.id); setHistoryOpen(false); }}
            className={`flex min-h-10 w-full items-center rounded-lg px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover ${chat.id === chatId ? 'bg-fill-content-hover' : ''}`}>
            <span className='truncate'>{chat.data.name || t('agentStudio.newChat')}</span>
          </button>)}
          </ChatHistorySearch>
        </div>}
      </ChatPanelHeader>
      <div className='min-h-0 flex-1'>
        <ChatPanel key={workspace + ':' + (chatId || 'new')} workspace={workspace} userId={userId} id={chatId} compact onNavigate={handleNavigate} />
      </div>
  </ChatSidePanel>;
}

function ScopedAgentStudio({ userId }: { userId: string }) {
  const { workspace, area, item, go } = useAgentNav();
  const { t } = useTranslation();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(x => x + 1), []);

  return <section className={area === 'chats' ? 'flex min-h-0 w-full flex-1 flex-col' : area === 'agents'
    ? 'mx-auto w-full max-w-[1600px] px-4 py-6 md:px-6' : area === 'skills' ? 'mx-auto w-full max-w-[1600px] px-4 py-6 md:px-6' : 'mx-auto w-full max-w-4xl px-4 py-8 md:px-10'}>
    {area !== 'chats' && <div className='mb-6 flex flex-wrap items-center justify-between gap-2'>
      <h1 className='text-2xl font-semibold text-text-primary'>{t('agentStudio.' + (area || 'agents'))}</h1>
      <div className='flex flex-wrap gap-1'>
        {area === 'agents' && <WorkerStudioDialog workspaceId={workspace} onManageAI={() => go('connections')} />}
        {(['chats','agents','skills','connections','triggers'] as const).map(x =>
          <Button key={x} size='sm' variant={area === x ? 'outline' : 'ghost'} onClick={() => go(x)}>{t('agentStudio.' + x)}</Button>)}
      </div>
    </div>}
    <div className={area === 'chats' ? 'flex min-h-0 flex-1 flex-col' : undefined} key={workspace + ':' + area + ':' + (item || '')}>
      {area === 'agents' && (item?.startsWith('advanced:')
        ? <><Button variant='ghost' onClick={() => go('agents',item.slice(9))}>{t('agentStudioSurface.back')}</Button>
          <AgentEditor workspace={workspace} id={item.slice(9)} /></>
        : <AgentStudioSurface workspace={workspace} item={item} />)}
      {area === 'chats' && <ChatPanel workspace={workspace} userId={userId} id={item && item !== 'new' ? item : undefined} />}
      {area === 'skills' && <SkillLibrary workspace={workspace} onChanged={refresh} />}
      {area === 'triggers' && <TriggerEditor workspace={workspace} revision={revision} refresh={refresh} />}
      {area === 'connections' && <Connections workspace={workspace} revision={revision} refresh={refresh} />}
    </div>
  </section>;
}

type UsageRow = { day: string; requests: number; tokens: string | number };
const RUN_STATUS_KEYS = ['queued', 'running', 'approval', 'completed', 'failed', 'cancelled', 'uncertain'] as const;

type RunStatusKey = typeof RUN_STATUS_KEYS[number] | 'unknown';

function getRunStatusKey(status: string): RunStatusKey {
  return RUN_STATUS_KEYS.includes(status as typeof RUN_STATUS_KEYS[number]) ? status as typeof RUN_STATUS_KEYS[number] : 'unknown';
}

function AgentDashboard({ workspace, revision }: { workspace: string; revision: number }) {
  const { t, i18n } = useTranslation();
  const { go } = useAgentNav();
  const agents = useLoad<Agent[]>(workspace, 'objects/agent', revision);
  const runs = useLoad<Run[]>(workspace, 'runs', revision);
  const status = useLoad<Status>(workspace, 'status', revision);
  const skills = useLoad<Named[]>(workspace, 'objects/skill', revision);
  const usage = useLoad<UsageRow[]>(workspace, 'usage', revision);
  const [runError, setRunError] = useState(false);
  const [startingAgentId, setStartingAgentId] = useState<string>();
  const connected = Boolean(status.value?.activeChatgptId);
  const models = useLoad<Model[]>(workspace, connected ? 'models' : '', revision);
  const [query, setQuery] = useState('');

  const dateParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).reduce<Record<string, string>>((result, part) => {
      if (part.type !== 'literal') result[part.type] = part.value;
      return result;
    }, {});
  const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const month = today.slice(0, 7);
  const todayUsage = usage.value?.find(row => String(row.day).slice(0, 10) === today);
  const monthUsage = usage.value?.filter(row => String(row.day).slice(0, 7) === month) ?? [];
  const monthlyTokens = monthUsage.reduce((total, row) => total + Number(row.tokens || 0), 0);
  const normalize = (value: string) => value.toLocaleLowerCase(i18n.language).trim();
  const filteredAgents = (agents.value ?? []).filter(agent => normalize(agent.data.name + ' ' + agent.data.description).includes(normalize(query)));
  const recentRuns = (runs.value ?? []).filter(run => Boolean(run.agent_id)).slice(0, 5);
  const formatDate = (value: string) => new Intl.DateTimeFormat(i18n.language.startsWith('fa') ? 'fa-IR-u-ca-persian' : 'en-US', {
    dateStyle: 'medium', timeZone: 'Asia/Tehran',
  }).format(new Date(value));

  const openAgentChat = async (agent: Agent) => {
    if (startingAgentId) return;
    setRunError(false);
    setStartingAgentId(agent.id);
    try {
      const chat = await saveItem(workspace, 'chat', { name: agent.data.name, agentId: agent.id });

      go('chats', chat.id);
    } catch {
      setRunError(true);
    } finally {
      setStartingAgentId(undefined);
    }
  };

  return <div className='flex flex-col gap-6'>
    <header className='flex flex-wrap items-end justify-between gap-3'>
      <div>
        <h2 className='text-xl font-semibold text-text-primary'>{t('agentStudio.dashboard.title')}</h2>
        <p className='mt-1 max-w-2xl text-sm text-text-secondary'>{t('agentStudio.dashboard.description')}</p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button variant='outline' onClick={() => go('chats', 'new')}>{t('agentStudio.newChat')}</Button>
        <Button onClick={() => go('agents', 'new')}>{t('agentStudio.newAgent')}</Button>
      </div>
    </header>

    <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
      <DashboardMetric label={t('agentStudio.dashboard.agents')} value={agents.value?.length ?? '—'} />
      <DashboardMetric label={t('agentStudio.dashboard.connections')} value={status.value?.connections?.length ?? '—'} />
      <DashboardMetric label={t('agentStudio.dashboard.requestsToday')} value={usage.value ? (todayUsage?.requests ?? 0).toLocaleString(i18n.language) : '—'} />
      <DashboardMetric label={t('agentStudio.dashboard.tokensThisMonth')} value={usage.value ? monthlyTokens.toLocaleString(i18n.language) : '—'} />
    </div>

    {status.value && !connected && <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-primary bg-background-primary p-4'>
      <p className='text-sm text-text-secondary'>{t('agentStudio.dashboard.connectionRequired')}</p>
      <Button variant='outline' size='sm' onClick={() => go('connections')}>{t('agentStudio.connections')}</Button>
    </div>}

    <div className='flex flex-wrap items-center justify-between gap-3'>
      <h3 className='text-base font-semibold text-text-primary'>{t('agentStudio.dashboard.agents')}</h3>
      <Input size='md' className='w-full sm:max-w-xs' aria-label={t('agentStudio.dashboard.search')}
        placeholder={t('agentStudio.dashboard.search')} value={query} onChange={event => setQuery(event.target.value)} />
    </div>

    {(agents.error || runs.error || status.error || skills.error || usage.error || models.error || runError) && <ErrorMessage />}
    {agents.value === undefined && !agents.error && <p role='status' className='flex items-center gap-2 text-sm text-text-secondary'>
      <Loader2 className='animate-spin motion-reduce:animate-none' size={16} aria-hidden='true' />{t('agentStudio.dashboard.loading')}
    </p>}
    <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
      {filteredAgents.map(agent => {
        const canRun = connected && (agent.data.model
          ? Boolean(models.value?.some(model => model.id === agent.data.model))
          : Boolean(models.value?.length));
        const agentSkills = agent.data.skills.map(id => skills.value?.find(skill => skill.id === id)?.data.name).filter(Boolean);
        const state = canRun ? 'ready' : !connected ? 'connectionRequired' : 'modelRequired';

        return <article key={agent.id} className='flex min-w-0 flex-col gap-4 rounded-xl border border-border-primary bg-background-primary p-4'>
          <div className='flex flex-wrap items-start justify-between gap-3'>
            <div className='min-w-0'>
              <h4 dir='auto' className='truncate text-base font-semibold text-text-primary'>{agent.data.name}</h4>
              <p dir='auto' className='mt-1 line-clamp-2 min-h-10 text-sm leading-5 text-text-secondary'>{agent.data.description || t('agentStudio.dashboard.noDescription')}</p>
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs ${canRun ? 'border-border-primary text-text-secondary' : 'border-border-primary text-text-tertiary'}`}>
              {t('agentStudio.dashboard.' + state)}
            </span>
          </div>
          <div className='flex flex-wrap gap-2 text-xs text-text-secondary'>
            <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.model')}: {agent.data.model || t('agentStudio.agentDefaultModel')}</span>
            <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.skills')}: {agent.data.skills.length}</span>
            <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.tools')}: {agent.data.tools.length}</span>
            <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.integrations')}: {agent.data.connections.length}</span>
            <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.sources')}: {agent.data.sources.length}</span>
            {agent.data.memoryEnabled && <span className='rounded-md bg-fill-content px-2 py-1'>{t('agentStudio.dashboard.memoryEnabled')}</span>}
          </div>
          {agentSkills.length > 0 && <p className='truncate text-xs text-text-tertiary' title={agentSkills.join(' · ')}>{agentSkills.join(' · ')}</p>}
          <div className='mt-auto flex flex-wrap gap-2 border-t border-border-primary pt-3'>
            <Button size='sm' disabled={!canRun || Boolean(startingAgentId)} onClick={() => void openAgentChat(agent)}>
              {startingAgentId === agent.id ? t('agentStudio.dashboard.openingChat') : t('agentStudio.dashboard.openChat')}
            </Button>
            <Button size='sm' variant='ghost' onClick={() => go('agents', agent.id)}>{t('agentStudio.dashboard.configure')}</Button>
          </div>
        </article>;
      })}
    </div>
    {agents.value?.length === 0 && <div className='rounded-xl border border-dashed border-border-primary p-6 text-center'>
      <p className='text-sm text-text-secondary'>{t('agentStudio.dashboard.empty')}</p>
      <Button className='mt-3' onClick={() => go('agents', 'new')}>{t('agentStudio.newAgent')}</Button>
    </div>}
    {filteredAgents.length === 0 && agents.value && agents.value.length > 0 && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.dashboard.noMatches')}</p>}

    <section className='rounded-xl border border-border-primary bg-background-primary p-4'>
      <div className='mb-3 flex items-center justify-between gap-3'>
        <h3 className='font-semibold text-text-primary'>{t('agentStudio.dashboard.recentRuns')}</h3>
        <Button variant='ghost' size='sm' onClick={() => go('chats')}>{t('agentStudio.chats')}</Button>
      </div>
      {runs.value === undefined && !runs.error ? <p role='status' className='flex items-center gap-2 text-sm text-text-secondary'>
        <Loader2 className='animate-spin motion-reduce:animate-none' size={16} aria-hidden='true' />{t('agentStudio.dashboard.loading')}
      </p> : recentRuns.length ? <ul className='divide-y divide-border-primary'>
        {recentRuns.map(run => {
          const agentName = agents.value?.find(agent => agent.id === run.agent_id)?.data.name ?? t('agentStudio.dashboard.unknownAgent');
          const statusKey = getRunStatusKey(run.status);

          return <li key={run.id}>
          <button type='button' className='flex min-h-14 w-full items-center justify-between gap-3 py-2 text-start hover:bg-fill-content-hover'
            onClick={() => go('chats', run.chat_id)}>
            <span className='min-w-0'>
              <span className='block truncate text-sm text-text-primary'>{run.prompt || t('agentStudio.dashboard.untitledRun')}</span>
              <span className='mt-0.5 block truncate text-xs text-text-tertiary'>{agentName} · {t('agentStudio.dashboard.status.' + statusKey)}</span>
            </span>
            {run.created_at && <span className='shrink-0 text-xs text-text-tertiary'>{formatDate(run.created_at)}</span>}
          </button>
        </li>;
        })}
      </ul> : <p className='text-sm text-text-secondary'>{t('agentStudio.dashboard.noRuns')}</p>}
    </section>
  </div>;
}

function DashboardMetric({ label, value }: { label: string; value: ReactNode }) {
  return <div className='min-w-0 rounded-xl border border-border-primary bg-background-primary p-3'>
    <p className='text-xs text-text-secondary'>{label}</p>
    <p className='mt-1 truncate text-lg font-semibold tabular-nums text-text-primary' title={String(value)}>{value}</p>
  </div>;
}

function ErrorMessage({ code }: { code?: string }) {
  const { t } = useTranslation();

  return <p role='alert' className='text-sm text-text-error'>{code ? t('agentStudio.error.' + code,{defaultValue:t('agentStudio.unavailable')}) : t('agentStudio.unavailable')}</p>;
}

function CopyMessage({ text }: { text: string }) {
  const { t } = useTranslation();
  const [state,setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('copied'); }
    catch { setState('failed'); }
  };

  return <span className='inline-flex items-center gap-1'>
    <Button variant='ghost' size='icon-lg' aria-label={t('agentStudio.copyMessage')} title={t('agentStudio.copyMessage')} onClick={() => void copy()}>
      {state === 'copied' ? <CheckIcon size={16} aria-hidden='true' /> : <Copy size={16} aria-hidden='true' />}
    </Button>
    {state !== 'idle' && <span role='status' className='text-xs text-text-secondary'>{t(state === 'copied' ? 'agentStudio.messageCopied' : 'agentStudio.copyFailed')}</span>}
  </span>;
}

function UserMessage({ text, attachments, canFork, onFork, reactions, onReact }: { text: string; attachments?: AttachmentInfo[]; canFork: boolean; onFork: (text: string) => Promise<boolean>; reactions?:string[]; onReact?:(reaction:string,active:boolean)=>Promise<boolean> }) {
  const { t } = useTranslation();
  const [editing,setEditing] = useState(false);
  const [draft,setDraft] = useState(text);

  return <div className='group flex max-w-[85%] flex-col items-end gap-1 self-end sm:max-w-[70%]'>
    {editing ? <div className='w-full rounded-xl border border-border-primary p-3'>
      <textarea aria-label={t('agentStudio.editMessage')} dir='auto' rows={4} value={draft} onChange={e => setDraft(e.target.value)} className={fieldClass} />
      <div className='flex flex-wrap gap-2'>
        <Button size='sm' disabled={!canFork || !draft.trim()} onClick={() => void onFork(draft).then(ok => { if (ok) setEditing(false); })}>{t('agentStudio.saveAsBranch')}</Button>
        <Button size='sm' variant='ghost' onClick={() => { setDraft(text); setEditing(false); }}>{t('agentStudio.cancelEdit')}</Button>
      </div>
    </div> : <>
      <p dir='auto' className='rounded-[22px] bg-fill-theme-thick px-4 py-2.5 leading-6 text-text-on-fill whitespace-pre-wrap'>{text}</p>
      {attachments?.map((file,i) => <span key={i} dir='auto' className='flex min-h-9 items-center gap-1 rounded-xl border border-border-primary bg-background-primary px-2 py-1 text-xs text-text-secondary'><Paperclip size={12} aria-hidden='true' /> {file.name}</span>)}
      <div className='flex flex-wrap items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100'>
        <CopyMessage text={text} />
        {onReact && <ChatReactions selected={reactions} onReact={onReact} />}
        {canFork && <Button size='icon-lg' variant='ghost' aria-label={t('agentStudio.editMessage')} title={t('agentStudio.editMessage')}
          onClick={() => { setDraft(text); setEditing(true); }}><Pencil size={16} aria-hidden='true' /></Button>}
      </div>
    </>}
  </div>;
}

function AgentEditor({ workspace, id }: { workspace: string; id: string }) {
  const { t } = useTranslation();
  const { go } = useAgentNav();
  const existing = useLoad<Agent>(workspace, id === 'new' ? '' : 'objects/agent/' + id);
  const status = useLoad<Status>(workspace,'status');
  const skills = useLoad<Named[]>(workspace,'objects/skill');
  const [modelsRevision, setModelsRevision] = useState(0);
  const hasChatGPTConnection = Boolean(status.value?.connections.some(c => c.data.provider === 'chatgpt'));
  const models = useLoad<Model[]>(workspace,hasChatGPTConnection ? 'models' : '',modelsRevision);
  const sources = useOutlineSources();
  const [sourceId, setSourceId] = useState('');
  const [draft, setDraft] = useState<AgentData>({ ...blank });
  const [saved, setSaved] = useState<Agent>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const defaultToolsInitialized = useRef(false);

  useEffect(() => {
    if (existing.value) {
      const data=existing.value.data;

      setDraft({...data,approvalMode:data.approvalMode ?? 'ask'});
      setSaved(existing.value);
    }
  }, [existing.value]);
  const change = <K extends keyof AgentData>(key: K, value: AgentData[K]) => setDraft(d => ({ ...d, [key]: value }));

  useEffect(() => {
    if (id !== 'new' || !status.value || defaultToolsInitialized.current) return;
    defaultToolsInitialized.current = true;
    if (draft.workspaceAccess) setDraft(current => ({ ...current, tools: status.value?.tools?.filter(tool => !tool.workerId && !tool.name.startsWith('mcp_')).map(tool => tool.name) ?? [] }));
  }, [id,status.value,draft.workspaceAccess]);
  const workerTools = (status.value?.tools ?? []).filter(tool => tool.workerId);
  const selectedWorkerTools = workerTools.filter(tool => draft.tools.includes(tool.name));
  const workerName = (name: string) => /^worker_[0-9a-f]{32}$/.test(name);
  const changeTools = (tools: string[]) => setDraft(current => ({
    ...current, tools,
    ...(current.workerBindings || tools.some(workerName) ? {
      workerBindings: Object.fromEntries(Object.entries(current.workerBindings ?? {}).filter(([name]) => tools.includes(name))),
    } : {}),
  }));
  const validDatabaseId = (id?: string) => Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));
  const bindingsReady = draft.tools.filter(workerName).every(name => {
    const tool = workerTools.find(item => item.name === name);

    return tool && Object.keys(tool.databases ?? {}).every(key => {
      const id = draft.workerBindings?.[name]?.[key];

      return validDatabaseId(id) && (draft.workspaceAccess || draft.sources.includes(id ?? ''));
    });
  });
  const save = async () => {
    setBusy(true); setError(false);
    try {
      const result = await saveItem<AgentData>(workspace,'agent',draft,saved);

      setSaved(result);
      if (id === 'new') go('agents',result.id);
    } catch { setError(true); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!saved || !window.confirm(t('agentStudio.confirmDelete'))) return;
    try { await agentApi(workspace,'objects/agent/' + saved.id,'DELETE'); notifyAgentsChanged(workspace); go('agents'); }
    catch { setError(true); }
  };

  const run = async () => {
    if (!saved) return;
    try { const chat = await saveItem(workspace,'chat',{name:saved.data.name,agentId:saved.id});

 go('chats',chat.id); }
    catch { setError(true); }
  };

  const modelOptions: ChatGPTSelectorOption[] = [
    { value: '', label: t('agentStudio.selectModel') },
    ...(draft.model && !models.value?.some(model => model.id === draft.model)
      ? [{ value: draft.model, label: draft.model }]
      : []),
    ...(models.value ?? []).map(model => ({
      value: model.id,
      label: model.name + (model.hidden ? ' · ' + t('agentStudio.additionalModel') : ''),
    })),
  ];
  const modelStatus: ChatGPTSelectorStatus = !status.value && !status.error ? 'loading'
    : models.error ? 'error'
      : !hasChatGPTConnection ? 'ready'
        : models.value === undefined ? 'loading'
          : models.value.length ? 'ready' : 'empty';

  if (id !== 'new' && !existing.value) return existing.error ? <ErrorMessage /> : null;
  return <div className='flex flex-col gap-4'>
    <Field label={t('agentStudio.name')}><Input size='md' value={draft.name} onChange={e => change('name',e.target.value)} /></Field>
    <Field label={t('agentStudio.description')}><Input size='md' value={draft.description} onChange={e => change('description',e.target.value)} /></Field>
    <Field label={t('agentStudio.instructions')}><textarea className={fieldClass} rows={6} dir='auto' value={draft.instructions} onChange={e => change('instructions',e.target.value)} /></Field>
    <Field label={t('agentStudio.model')}>
      <ChatGPTModelSelector modelName={models.value?.find(model => model.id === draft.model)?.name ?? draft.model ?? t('agentStudio.selectModel')}
        modelOptions={modelOptions} effortOptions={[]} selectedModel={draft.model} selectedEffort=''
        labels={{ ...getChatGPTModelSelectorLabels(t), model: t('agentStudio.model'), dialog: t('agentStudio.model') }}
        disabled={busy} dir='auto' modelOnly modelStatus={modelStatus}
        onRetryModels={() => setModelsRevision(value => value + 1)}
        onModelChange={value => change('model', value)} onEffortChange={() => undefined}
        className='w-full max-w-[320px] align-middle' />
    </Field>
    <Check label={t('agentStudio.workspaceAccess')} checked={draft.workspaceAccess} onChange={() => {
      const enabled = !draft.workspaceAccess;

      if (enabled) change('tools',[...new Set([...draft.tools,...(status.value?.tools ?? []).filter(tool => !tool.workerId && !tool.name.startsWith('mcp_')).map(tool => tool.name)])]);
      if (!enabled) change('allTools',false);
      change('workspaceAccess',enabled);
    }} />
    {draft.workspaceAccess && <Check label={t('agentWorkspace.allTools')} checked={draft.allTools === true}
      onChange={() => change('allTools',draft.allTools !== true)} />}
    {draft.workspaceAccess && draft.allTools && <p className='text-sm text-text-secondary'>{t('agentWorkspace.allToolsHelp')}</p>}
    <Field label={t('agentStudio.approvalMode')}><select className={fieldClass} value={draft.approvalMode} onChange={e => change('approvalMode',e.target.value as AgentData['approvalMode'])}>
      {(['ask','run','always'] as const).map(mode => <option key={mode} value={mode}>{t('agentStudio.permission.' + mode)}</option>)}
    </select></Field>
    <p className='text-sm text-text-secondary'>{t('agentStudio.approvalModeHelp')}</p>
    <p className='text-sm text-text-secondary'>{t(draft.workspaceAccess ? 'agentStudio.workspaceAccessHelp' : 'agentStudio.sourceAccessHelp')}</p>
    {!draft.workspaceAccess && <ToggleList title={t('agentStudio.sources')} items={sources} selected={draft.sources} onChange={v => change('sources',v)} />}
    {!draft.workspaceAccess && <div className='flex flex-wrap items-end gap-2'>
      <Field label={t('agentStudio.objectId')}><Input size='md' value={sourceId} onChange={e => setSourceId(e.target.value)} /></Field>
      <Button disabled={!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId.trim())} onClick={() => {
        change('sources',[...new Set([...draft.sources,sourceId.trim()])]); setSourceId('');
      }}>{t('agentStudio.addSource')}</Button>
      {draft.sources.filter(id => !sources.some(s => s.id === id)).map(id => <Button key={id} variant='ghost' onClick={() => change('sources',draft.sources.filter(x => x !== id))}>{id} ×</Button>)}
    </div>}
    <ToggleList title={t('agentStudio.tools')} items={(status.value?.tools ?? []).filter(x =>
      (!x.name.startsWith('mcp_') || draft.workspaceAccess) && (!draft.allTools || x.workerId || x.name === 'browser_use')).map(x => ({ id:x.name, name:x.workerId ? (x.title || x.name) : t('agentWorkspace.tools.' + x.name,{defaultValue:t('agentStudio.tool.' + x.name)}) }))}
      selected={draft.tools} onChange={changeTools} />
    {selectedWorkerTools.map(tool => <fieldset key={tool.name} className='flex flex-col gap-3 rounded-md border border-border-primary p-3'>
      <legend className='px-1 text-sm font-medium' dir='auto'>{tool.title || tool.name}</legend>
      {tool.description && <p dir='auto' className='text-sm text-text-secondary'>{tool.description}</p>}
      <p className='text-sm text-text-secondary'>{t(tool.write ? 'agentStudio.workerToolWrite' : 'agentStudio.workerToolReadOnly')}</p>
      {Object.entries(tool.databases ?? {}).map(([key,access]) => <WorkerDatabaseField key={key} workspace={workspace}
        label={t('agentStudio.workerToolDatabase') + ' · ' + key + ' · ' + t('agentStudio.workerToolAccess_' + access)}
        value={draft.workerBindings?.[tool.name]?.[key] ?? ''} allowed={draft.workspaceAccess ? undefined : draft.sources}
        onAddSource={id => setDraft(current => ({ ...current, sources:[...new Set([...current.sources,id])] }))}
        onChange={id => {
          setDraft(current => ({ ...current, workerBindings: { ...current.workerBindings,
            [tool.name]: { ...current.workerBindings?.[tool.name], [key]: id } } }));
        }} />)}
      {Object.keys(tool.databases ?? {}).length > 0 && <p className='text-sm text-text-secondary'>{t('agentStudio.workerToolBindingHelp')}</p>}
    </fieldset>)}
    {draft.tools.filter(name => workerName(name) && !workerTools.some(tool => tool.name === name)).map(name =>
      <div key={name} className='flex flex-wrap items-center gap-2 text-sm text-text-secondary'>
        <span>{t('agentStudio.workerToolUnavailable')}</span>
        <Button variant='outline' size='sm' onClick={() => changeTools(draft.tools.filter(tool => tool !== name))}>{t('agentStudio.delete')}</Button>
      </div>)}
    <ToggleList title={t('agentStudio.skills')} items={(skills.value ?? []).map(x => ({id:x.id,name:x.data.name}))} selected={draft.skills} onChange={v => change('skills',v)} />
    <Check label={t('agentStudio.autoSkills')} checked={draft.autoSkills === true} onChange={() => change('autoSkills',!draft.autoSkills)} />
    {!draft.allTools && <ToggleList title={t('agentStudio.connections')} items={(status.value?.connections ?? []).filter(x => x.data.provider !== 'chatgpt').map(x => ({id:x.id,name:x.data.name + ' · ' + x.data.provider}))}
      selected={draft.connections} onChange={v => change('connections',v)} />}
    <Check label={t('agentStudio.memoryEnabled')} checked={draft.memoryEnabled} onChange={() => change('memoryEnabled',!draft.memoryEnabled)} />
    {draft.memoryEnabled && <Field label={t('agentStudio.memory')}><textarea className={fieldClass} rows={3} value={draft.memory} onChange={e => change('memory',e.target.value)} /></Field>}
    {(error || status.error || skills.error) && <ErrorMessage />}
    <div className='flex flex-wrap gap-2'>
      <Button disabled={busy || !draft.name.trim() || !draft.instructions.trim() || !bindingsReady} onClick={() => void save()}>{t('agentStudio.save')}</Button>
      {saved && <><Button variant='outline' onClick={() => void run()}>{t('agentStudio.run')}</Button>
        <Button variant='destructive-outline' onClick={() => void remove()}>{t('agentStudio.delete')}</Button></>}
    </div>
  </div>;
}

export function ChatGptControls({ workspace, connected, onChanged }: { workspace: string; connected: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const [revision,setRevision] = useState(0);
  const refresh = () => { setRevision(x => x+1); onChanged(); };

  return <div className='flex flex-wrap items-center gap-2'>
    <Dialog>
      <DialogTrigger asChild>
        <Button variant='outline' size='sm'><Link2 size={16} aria-hidden='true' />
          {t(connected ? 'agentStudio.chatgptAccount' : 'agentStudio.connectChatgpt')}</Button>
      </DialogTrigger>
      <DialogContent size='md' className='max-h-[85dvh] overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>{t('agentStudio.connectChatgpt')}</DialogTitle>
          <DialogDescription className='text-text-secondary'>{t('agentStudio.chatgptDialogHelp')}</DialogDescription>
        </DialogHeader>
        <Connections workspace={workspace} revision={revision} refresh={refresh} chatgptOnly />
        <div className='mt-3'>
          <Button asChild variant='ghost' size='sm'>
            <a href='https://chatgpt.com/' target='_blank' rel='noopener noreferrer'>
              {t('agentStudio.openChatgptWebsite')} <ExternalLink size={15} aria-hidden='true' />
            </a>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    <Button asChild variant='ghost' size='sm'>
      <a href='https://chatgpt.com/' target='_blank' rel='noopener noreferrer'>
        {t('agentStudio.openChatgpt')} <ExternalLink size={15} aria-hidden='true' />
      </a>
    </Button>
  </div>;
}

type ChatComposerProps = {
  builderMode?: boolean;
  workspace: string;
  onSkillImported: (skill: Named) => void;
  fileInput: RefObject<HTMLInputElement>;
  attachments: ChatAttachment[];
  fileError: boolean;
  readingFiles: boolean;
  busy: boolean;
  active: boolean;
  stopping: boolean;
  connected: boolean;
  agentChat: boolean;
  models?: Model[];
  modelStatus: ChatGPTSelectorStatus;
  selectedModel?: Model;
  effectiveModel: string;
  selectedEffort: string;
  mode: ChatMode;
  skills: Named[];
  selectedSkills: Named[];
  onAddFiles: (files: File[]) => void;
  onRemoveAttachment: (index: number) => void;
  onModelChange: (value: string) => void;
  onRetryModels: () => void;
  onEffortChange: (value: string) => void;
  onModeChange: (value: ChatMode) => void;
  onSkillsChange: (value: Named[]) => void;
  onReplaceText: (value: string, cursor: number) => void;
  onDictationText: (text: string) => void;
  onStop: () => void;
  onSteer?: (text: string, messageId: string) => Promise<boolean>;
};

type ChatMode = 'default' | 'plan' | 'goal';

type ComposerMenu = { kind: 'command' | 'mention'; query: string; start: number; end: number };
type ComposerOption = { id: string; label: string; description: string; skill?: Named };

function ChatComposer({ builderMode = false, workspace, onSkillImported, fileInput, attachments, fileError, readingFiles, busy, active, stopping, connected,
  agentChat, models, modelStatus, selectedModel, effectiveModel, selectedEffort, mode, skills, selectedSkills,
  onAddFiles, onRemoveAttachment, onModelChange, onRetryModels, onEffortChange, onModeChange, onSkillsChange, onReplaceText,
  onDictationText, onStop, onSteer }: ChatComposerProps) {
  const { t, i18n } = useTranslation();
  const [dragging,setDragging] = useState(false);
  const [draft,setDraft] = useState('');
  const [menu,setMenu] = useState<ComposerMenu | null>(null);
  const [activeOption,setActiveOption] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const modelPickerRef = useRef<ChatGPTModelSelectorHandle>(null);
  const acceptDrop = (event: DragEvent<HTMLDivElement>) => Array.from(event.dataTransfer.types).includes('Files');
  const pasteFiles = (event: ClipboardEvent<HTMLDivElement>) => {
    const files=Array.from(event.clipboardData.files);

    if (files.length) { event.preventDefault(); onAddFiles(files); }
  };

  const options = useMemo<ComposerOption[]>(() => {
    if (!menu) return [];
    if (menu.kind === 'command') {
      const commands: { id: ChatMode | 'model' | 'effort'; label: string; description: string }[] = [
        { id:'plan',label:t('agentStudio.commandPlan'),description:t('agentStudio.commandPlanHelp') },
        { id:'goal',label:t('agentStudio.commandGoal'),description:t('agentStudio.commandGoalHelp') },
        { id:'model',label:t('agentStudio.commandModel'),description:t('agentStudio.commandModelHelp') },
        { id:'effort',label:t('agentStudio.commandEffort'),description:t('agentStudio.commandEffortHelp') },
        { id:'default',label:t('agentStudio.commandDefault'),description:t('agentStudio.commandDefaultHelp') },
      ];

      return commands.filter(item => ('/' + item.id).startsWith('/' + menu.query.toLocaleLowerCase()))
        .map(item => ({id:item.id,label:item.label,description:item.description}));
    }

    if (builderMode) return [];
    const query = menu.query.toLocaleLowerCase();
    const files: ComposerOption[] = [{ id:'file', label:t('agentStudio.mentionFile'), description:t('agentStudio.mentionFileHelp') }];

    const skillOptions=skills.filter(skill => !selectedSkills.some(selected => selected.id === skill.id) &&
      (skill.data.name + ' ' + (skill.data.description ?? '')).toLocaleLowerCase().includes(query))
      .map(skill => ({id:skill.id,label:skill.data.name,description:skill.data.description ?? t('agentStudio.mentionSkillHelp'),skill}));

    return [...files,...skillOptions];
  },[menu,skills,selectedSkills,t,builderMode]);

  const modelOptions = useMemo<ChatGPTSelectorOption[]>(() => [
    ...(agentChat ? [{ value:'', label:t('agentStudio.agentDefaultModel') }] : []),
    ...(models ?? []).map(model => ({
      value:model.id,
      label:model.name + (model.hidden ? ' · ' + t('agentStudio.additionalModel') : ''),
    })),
  ],[agentChat,models,t]);
  const effortOptions = useMemo<ChatGPTSelectorOption[]>(() => [
    { value:'', label:t('agentStudio.defaultEffort') },
    ...(selectedModel?.supportedEfforts ?? []).map(value => ({
      value,
      label:t('agentStudio.effortLevels.' + value,{defaultValue:value}),
    })),
  ],[selectedModel,t]);

  const updateMenu = (value: string, cursor: number) => {
    if (builderMode) { setMenu(null); return; }
    const prefix = value.slice(0,cursor);
    const match = /(?:^|\s)([@/])([^\s]*)$/.exec(prefix);

    if (!match) { setMenu(null); return; }

    const token = match[1] + match[2];
    const start = cursor - token.length;

    setMenu({kind:match[1] === '/' ? 'command' : 'mention',query:match[2],start,end:cursor});
    setActiveOption(0);
  };

  const chooseOption = (index: number) => {
    if (!menu || !options[index]) return;

    const option = options[index];
    const value = inputRef.current?.value ?? draft;
    const next = value.slice(0,menu.start) + value.slice(menu.end);
    const cursor = menu.start;

    setDraft(next); onReplaceText(next,cursor); setMenu(null);
    if (menu.kind === 'command') {
      if (option.id==='model') requestAnimationFrame(()=>modelPickerRef.current?.openModelPicker());
      else if (option.id==='effort') requestAnimationFrame(()=>modelPickerRef.current?.openEffortPicker());
      else onModeChange(option.id as ChatMode);
    }
    else if (option.id === 'file') fileInput.current?.click();
    else if (option.skill) onSkillsChange([...selectedSkills,option.skill]);
  };

  const onComposerKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (imeComposing(event.nativeEvent)) return;
    if (!menu || !options.length) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveOption(value => (value + 1) % options.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveOption(value => (value + options.length - 1) % options.length); }
    else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); chooseOption(activeOption); }
    else if (event.key === 'Escape') { event.preventDefault(); setMenu(null); }
  };

  return <ComposerPrimitive.Root aria-busy={readingFiles || busy} onPaste={builderMode ? undefined : pasteFiles}
    onDragEnter={event => { if (!builderMode && acceptDrop(event)) { event.preventDefault(); setDragging(true); } }}
    onDragOver={event => { if (acceptDrop(event)) event.preventDefault(); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={event => {
      const files=Array.from(event.dataTransfer.files);

      if (builderMode) { if (files.length) event.preventDefault(); return; }
      if (files.length) { event.preventDefault(); onAddFiles(files); }

      setDragging(false);
    }}
    >
    <ChatComposerSurface>
    {active && onSteer ? <SteeringInput onSteer={onSteer} /> : <ComposerPrimitive.Input ref={inputRef} disabled={active} aria-label={t('agentStudio.message')} aria-haspopup='listbox'
      aria-expanded={Boolean(menu && options.length)} aria-controls={menu && options.length ? 'agent-composer-suggestions' : undefined}
      placeholder={t(agentChat ? 'agentChatExperience.agentPlaceholder' : 'agentStudio.chatPlaceholder')}
      onChange={event => { setDraft(event.currentTarget.value); updateMenu(event.currentTarget.value,event.currentTarget.selectionStart); }}
      onKeyDown={onComposerKeyDown} minRows={1} maxRows={8} dir='auto'
      className='min-h-12 w-full resize-none bg-transparent px-4 pt-3 text-base text-text-primary outline-none placeholder:text-text-tertiary' />}
    {menu && options.length > 0 && <div id='agent-composer-suggestions' role='listbox' aria-label={t(menu.kind === 'command' ? 'agentStudio.commandMenu' : 'agentStudio.mentionMenu')}
      className='absolute inset-x-3 top-14 z-20 max-h-56 overflow-y-auto rounded-xl border border-border-primary bg-background-primary p-1 shadow-lg'>
      {options.map((option,index) => <button key={option.id} type='button' role='option' aria-selected={activeOption === index}
        className={`flex min-h-12 w-full flex-col items-start justify-center rounded-lg px-3 py-2 text-start ${activeOption === index ? 'bg-fill-content-hover' : ''}`}
        onMouseDown={event => event.preventDefault()} onClick={() => chooseOption(index)}>
        <span className='text-sm font-medium text-text-primary'>{menu.kind === 'command' ? '/' + option.id + ' · ' + option.label : option.label}</span>
        <span className='text-xs text-text-secondary'>{option.description}</span>
      </button>)}
    </div>}
    {(mode !== 'default' || selectedSkills.length > 0) && <div className='flex flex-wrap gap-2 px-4 pb-2'>
      {mode !== 'default' && <span className='flex min-h-9 items-center gap-2 rounded-full bg-fill-content px-3 text-xs text-text-secondary'>
        {t(mode === 'plan' ? 'agentStudio.modePlan' : 'agentStudio.modeGoal')}
        <button type='button' className='rounded-full p-1 text-text-secondary hover:bg-fill-content-hover' aria-label={t('agentStudio.clearMode')}
          onClick={() => onModeChange('default')}><X size={12} aria-hidden='true' /></button>
      </span>}
      {selectedSkills.map(skill => <span key={skill.id} className='flex min-h-9 items-center gap-2 rounded-full bg-fill-content px-3 text-xs text-text-secondary'>
        <span>{skill.data.name}</span><button type='button' className='rounded-full p-1 hover:bg-fill-content-hover'
          aria-label={t('agentStudio.removeSkill')} onClick={() => onSkillsChange(selectedSkills.filter(item => item.id !== skill.id))}>
          <X size={12} aria-hidden='true' /></button>
      </span>)}
    </div>}
    {attachments.length > 0 && <div className='flex flex-wrap gap-2 px-4 pb-2'>
      {attachments.map((file,index) => <span key={index} dir='auto' className='flex min-h-11 items-center gap-2 rounded-xl border border-border-primary bg-fill-content px-2 text-xs text-text-secondary'>
        {file.data && <img alt='' src={'data:' + file.mediaType + ';base64,' + file.data} className='my-1 h-9 w-9 rounded-lg object-cover' />}
        <span className='max-w-40 truncate'>{file.name}</span>
        <Button type='button' variant='ghost' size='icon' aria-label={t('agentStudio.removeAttachment')}
          onClick={() => onRemoveAttachment(index)}><X size={14} aria-hidden='true' /></Button>
      </span>)}
    </div>}
    {fileError && <p role='alert' className='px-5 pb-2 text-sm text-text-error'>{t('agentStudio.invalidAttachment')}</p>}
    <input ref={fileInput} type='file' multiple hidden accept='image/png,image/jpeg,image/webp,.txt,.md,.markdown,.csv,.json,.log'
      onChange={event => {
        const files=Array.from(event.target.files ?? []);

        event.target.value=''; onAddFiles(files);
      }} />
    <div data-testid='chat-composer-toolbar' className='flex w-full min-w-0 flex-nowrap items-center gap-1 px-2 pb-2'>
      {!builderMode && <Button type='button' variant='ghost' size='icon' className='h-10 min-h-10 w-10 min-w-10 shrink-0 rounded-full'
        disabled={readingFiles || busy} aria-label={t('agentStudio.addAttachment')} title={t('agentStudio.attachmentHelp')}
        onClick={() => fileInput.current?.click()}><Paperclip size={16} aria-hidden='true' /></Button>}
      {!builderMode && <ChatSkillControls workspace={workspace} skills={skills} selected={selectedSkills}
        disabled={busy || active} onChange={onSkillsChange} onImported={onSkillImported} />}
      {connected && <ChatGPTModelSelector ref={modelPickerRef}
        modelName={selectedModel?.name ?? (agentChat ? t('agentStudio.agentDefaultModel') : t('agentStudio.loadingModels'))}
        modelOptions={modelOptions} effortOptions={effortOptions} selectedModel={effectiveModel} selectedEffort={selectedEffort} modelOnly={builderMode}
        labels={getChatGPTModelSelectorLabels(t)}
        disabled={busy || active} dir={i18n.dir()} modelStatus={modelStatus} onRetryModels={onRetryModels}
        onModelChange={onModelChange} onEffortChange={onEffortChange} />}
      <div className='flex shrink-0 items-center gap-0.5'>
        <LocalModelDictation workspaceId={workspace} onTranscript={onDictationText} disabled={busy || active || readingFiles}
          size='icon' className='h-10 min-h-10 w-10 min-w-10 rounded-full' />
        {active ? <Button type='button' size='icon' className='h-10 min-h-10 w-10 min-w-10 rounded-full'
          disabled={stopping} aria-label={t('agentStudio.stop')} title={t('agentStudio.stop')} onClick={onStop}>
          <Square size={15} aria-hidden='true' />
        </Button> : <ComposerPrimitive.Send asChild><Button type='button' size='icon' className='h-10 min-h-10 w-10 min-w-10 rounded-full'
          disabled={!connected || !selectedModel || busy || readingFiles} aria-label={t('agentStudio.send')} title={t('agentStudio.send')}>
          <ArrowUp size={17} aria-hidden='true' />
        </Button></ComposerPrimitive.Send>}
      </div>
    </div>
    {dragging && <div aria-live='polite' className='pointer-events-none absolute inset-1 z-10 flex items-center justify-center rounded-[24px] border-2 border-dashed border-border-theme-thick bg-background-primary/90 text-sm font-medium text-text-primary'>
      {t('agentStudio.dropFiles')}
    </div>}
    </ChatComposerSurface>
  </ComposerPrimitive.Root>;
}

function AssistantActions({ workspace, run, text, onFeedback, onShare, onFork, onRetry, onPin, onReact }: {
  workspace: string;
  run: Run;
  text: string;
  onFeedback: (id: string, value: 'positive' | 'negative' | null) => Promise<boolean>;
  onShare: () => Promise<boolean>;
  onFork?: () => void;
  onRetry?: () => void;
  onPin?: (id:string, pinned:boolean) => Promise<boolean>;
  onReact?: ReactToMessage;
}) {
  const { t } = useTranslation();
  const [status,setStatus] = useState('');
  const [importOpen,setImportOpen] = useState(false);
  const vote = async (value: 'positive' | 'negative') => {
    const saved=await onFeedback(run.id,run.feedback===value ? null : value);

    setStatus(saved ? 'agentStudio.feedbackSaved' : 'agentStudio.feedbackFailed');
  };

  const share = async () => {
    setStatus(await onShare() ? 'agentStudio.chatLinkCopied' : 'agentStudio.feedbackFailed');
  };

  const actionClass='min-h-11 min-w-11 rounded-xl p-2 text-icon-primary';

  return <div className='flex flex-wrap items-center gap-1'>
    <SkillImportDialog workspace={workspace} open={importOpen} onOpenChange={setImportOpen}
      initialText={text} onImported={() => setStatus('agentChatExperience.skillSaved')} />
    <ActionBarPrimitive.Root hideWhenRunning className='flex flex-wrap items-center gap-0.5'>
      <CopyMessage text={text} />
      {onReact && <ChatReactions selected={run.reactions?.assistant} onReact={(reaction,active) => onReact(run.id,'assistant',reaction,active)} />}
      <Button type='button' variant='ghost' size='icon-lg' className={`${actionClass} ${run.feedback==='positive' ? 'bg-fill-content-hover text-text-action' : ''}`}
        aria-label={t('agentStudio.feedbackPositive')} aria-pressed={run.feedback==='positive'} title={t('agentStudio.feedbackPositive')}
        onClick={() => void vote('positive')}><ThumbsUp size={18} aria-hidden='true' /></Button>
      <Button type='button' variant='ghost' size='icon-lg' className={`${actionClass} ${run.feedback==='negative' ? 'bg-fill-content-hover text-text-action' : ''}`}
        aria-label={t('agentStudio.feedbackNegative')} aria-pressed={run.feedback==='negative'} title={t('agentStudio.feedbackNegative')}
        onClick={() => void vote('negative')}><ThumbsDown size={18} aria-hidden='true' /></Button>
      <ActionBarPrimitive.Speak asChild>
        <Button type='button' variant='ghost' size='icon-lg' className={actionClass} aria-label={t('agentStudio.readAloud')} title={t('agentStudio.readAloud')}>
          <Volume2 size={18} aria-hidden='true' />
        </Button>
      </ActionBarPrimitive.Speak>
      <ActionBarPrimitive.StopSpeaking asChild>
        <Button type='button' variant='ghost' size='icon-lg' className={actionClass} aria-label={t('agentStudio.stopReading')} title={t('agentStudio.stopReading')}>
          <Square size={15} aria-hidden='true' />
        </Button>
      </ActionBarPrimitive.StopSpeaking>
      <Button type='button' variant='ghost' size='icon-lg' className={actionClass} aria-label={t('agentStudio.copyChatLink')}
        title={t('agentStudio.copyChatLink')} onClick={() => void share()}><Share2 size={18} aria-hidden='true' /></Button>
      {onPin && <Button type='button' variant='ghost' size='icon-lg'
        className={`${actionClass} ${run.pinned ? 'bg-fill-content-hover text-text-action' : ''}`}
        aria-label={t(run.pinned ? 'agentHistory.unpin' : 'agentHistory.pin')} aria-pressed={Boolean(run.pinned)}
        title={t(run.pinned ? 'agentHistory.unpin' : 'agentHistory.pin')}
        onClick={() => void onPin(run.id,!run.pinned)}><Bookmark size={18} aria-hidden='true' /></Button>}
      {onFork && <Button type='button' variant='ghost' size='icon-lg' className={actionClass} aria-label={t('agentStudio.regenerate')}
        title={t('agentStudio.regenerate')} onClick={onFork}><RotateCcw size={17} aria-hidden='true' /></Button>}
      {onRetry && <Button type='button' variant='ghost' size='icon-lg' className={actionClass} aria-label={t('agentStudio.retryRun')}
        title={t('agentStudio.retryRun')} onClick={onRetry}><RotateCcw size={17} aria-hidden='true' /></Button>}
      <ActionBarMorePrimitive.Root>
        <ActionBarMorePrimitive.Trigger asChild>
          <button type='button' className='flex min-h-11 min-w-11 items-center justify-center rounded-xl text-icon-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
            aria-label={t('agentStudio.moreActions')} title={t('agentStudio.moreActions')}><MoreHorizontal size={19} aria-hidden='true' /></button>
        </ActionBarMorePrimitive.Trigger>
        <ActionBarMorePrimitive.Content side='bottom' align='end' sideOffset={6}
          className='z-50 min-w-48 rounded-xl border border-border-primary bg-background-primary p-1 shadow-lg'>
          {text.length <= 20000 && <ActionBarMorePrimitive.Item
            className='flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-start text-sm text-text-primary outline-none hover:bg-fill-content-hover'
            onSelect={() => setImportOpen(true)}>
            <BookOpen size={17} aria-hidden='true' />{t('agentChatExperience.saveAsSkill')}
          </ActionBarMorePrimitive.Item>}
          <ActionBarPrimitive.ExportMarkdown asChild>
            <ActionBarMorePrimitive.Item className='flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-start text-sm text-text-primary outline-none hover:bg-fill-content-hover'>
              <Download size={17} aria-hidden='true' />{t('agentStudio.exportMarkdown')}
            </ActionBarMorePrimitive.Item>
          </ActionBarPrimitive.ExportMarkdown>
        </ActionBarMorePrimitive.Content>
      </ActionBarMorePrimitive.Root>
    </ActionBarPrimitive.Root>
    {status && <span role='status' className='text-xs text-text-secondary'>{t(status)}</span>}
  </div>;
}

const componentToolLabels:Record<string,string> = {
  generate_worker_component:'workerPlatform.generate',get_worker_draft:'workerPlatform.preview',
  preview_worker_component:'workerPlatform.preview',get_worker_preview:'workerPlatform.preview',
  publish_worker_component:'workerPlatform.publish',install_worker_component:'workerPlatform.publishAndAdd',
  get_worker_component_location:'workerPlatform.preview',remove_worker_component:'button.remove',
  get_worker_instance:'workerPlatform.preview',read_worker_instance:'workerPlatform.preview',
  call_worker_instance:'button.edit',call_worker_preview:'workerPlatform.preview',
};

function componentOperation(event:RunEvent) {
  const name=event.args?.name;
  return ['mcp_read','mcp_write','mcp_prepare'].includes(event.name ?? '') && typeof name==='string' && Object.hasOwn(componentToolLabels,name)
    ? name : undefined;
}

function toolLabel(event:RunEvent,t:ReturnType<typeof useTranslation>['t']) {
  if (event.title) return event.title;
  const name=event.name ?? '', component=componentOperation(event);
  if (component) return t(componentToolLabels[component]);
  if (/^ext_(?:\d+|[a-f0-9]{32})_gmail_reply$/.test(name)) return t('agentStudio.tool.gmail_reply');
  if (['mcp_search','mcp_describe','mcp_read','mcp_write','mcp_prepare','connected_search','connected_describe','connected_read','connected_write'].includes(name))
    return t('agentWorkspace.tools.'+name);
  if (name.startsWith('ext_')) return event.description || name;
  return t('agentStudio.tool.'+name,{defaultValue:name || t('agentStudio.toolCall')});
}

export function ToolActivity({ workspace, event, result, completed, compact = false }: {
  workspace: string; event: RunEvent; result?: RunEvent; completed: boolean; compact?: boolean;
}) {
  const { t } = useTranslation();
  const name=toolLabel(event,t);
  let resultText=result?.result ?? '';
  let failed=false;
  const componentTool=componentOperation(event);
  let preview: {id:string;rowId?:string} | undefined;
  if (['mcp_write','mcp_prepare'].includes(event.name ?? '') && event.args?.name==='preview_worker_component' && resultText) {
    try {
      const value=JSON.parse(resultText) as {id?:unknown;preview_url?:unknown};
      if (typeof value.id==='string' && typeof value.preview_url==='string') {
        const url=new URL(value.preview_url);
        if (url.origin===window.location.origin && url.pathname==='/app/' + workspace && url.searchParams.get('workerPreview')===value.id)
          preview={id:value.id,rowId:url.searchParams.get('rowId') ?? undefined};
      }
    } catch {}
  }

  if (resultText) {
    try {
      const parsed=JSON.parse(resultText) as { error?: unknown };

      failed=Boolean(parsed && typeof parsed === 'object' && parsed.error);
      resultText=JSON.stringify(parsed,null,2);
    } catch {}
  }

  if (componentTool || compact) return <div className='flex min-w-0 flex-col gap-2'>
    <p className='text-sm text-text-secondary' role='status'>
      {name} · {t(failed ? 'agentStudio.toolFailed' : completed ? 'agentStudio.toolCompleted' : 'agentStudio.toolRunning')}
    </p>
    {preview && <WorkerPreviewContent workspaceId={workspace} previewId={preview.id} rowId={preview.rowId} />}
  </div>;

  return <details className='overflow-hidden rounded-xl border border-border-primary bg-fill-content'>
    <summary className='flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-sm text-text-primary'>
      <span className='flex min-w-0 items-center gap-2'><Sparkles size={16} className='shrink-0 text-icon-primary' aria-hidden='true' />
        <span className='truncate'>{name}</span></span>
      <span className='shrink-0 text-xs text-text-secondary'>{t(failed ? 'agentStudio.toolFailed' : completed ? 'agentStudio.toolCompleted' : 'agentStudio.toolRunning')}</span>
    </summary>
    <div className='border-t border-border-primary px-3 py-2'>
      {event.args && <><p className='mb-1 text-xs font-medium text-text-secondary'>{t('agentStudio.toolArguments')}</p>
        <pre dir='ltr' className='max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs text-text-primary'>{JSON.stringify(event.args,null,2)}</pre></>}
      {resultText && <><p className='mb-1 mt-3 text-xs font-medium text-text-secondary'>{t('agentStudio.toolResult')}</p>
        <pre dir='ltr' className='max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-text-primary'>{resultText}</pre>
        {result?.truncated && <p className='mt-2 text-xs text-text-secondary'>{t('agentStudio.toolResultTruncated')}</p>}</>}
    </div>
  </details>;
}

type BuilderChat = {
  pageId: string; kind: 'customBlock' | 'customView' | 'customPage'; placement: 'block' | 'view' | 'row' | 'page';
  databaseId?: string; targetKey?: string; result?: ReactNode;
  package?: unknown; onPackage?: (value: unknown) => void; onModelChange?: (model:string)=>void; intro: string;
  onSend?: (text: string, model: string) => Promise<boolean>; disabled?: boolean; refreshKey?: string; pending?: boolean; restoreLatest?: boolean;
};

export function ComponentBuilderChat({ workspace, builder, chatId, initialChatId, conversationKey, reset = false }: {
  workspace: string; builder: BuilderChat; chatId?: string; initialChatId?: string; conversationKey?: string; reset?: boolean;
}) {
  const user = useCurrentUserOptional();
  const userId = user?.uuid ?? user?.uid ?? '';
  const storageKey = conversationKey && userId ? 'hambaft-component-chat:v1:' + workspace + ':' + userId + ':' + conversationKey : '';
  const [savedId,setSavedId] = useState(() => {
    try {
      if (reset && storageKey) window.localStorage.removeItem(storageKey);
      if (!reset && initialChatId) {
        if (storageKey) window.localStorage.setItem(storageKey,initialChatId);
        return initialChatId;
      }
      return storageKey ? window.localStorage.getItem(storageKey) ?? undefined : undefined;
    } catch { return undefined; }
  });
  const remember = (id: string) => {
    setSavedId(id);
    try { if (storageKey) window.localStorage.setItem(storageKey,id); } catch { /* The chat remains open for this session. */ }
  };

  return <ChatPanel workspace={workspace} userId={userId} compact id={chatId || savedId} builder={builder} onChatCreated={remember} />;
}

function ChatPanel({ workspace, userId, id, compact = false, onNavigate, builder, onChatCreated }: {
  workspace: string;
  userId: string;
  id?: string;
  compact?: boolean;
  onNavigate?: (area?: Area, id?: string) => void;
  builder?: BuilderChat;
  onChatCreated?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const navigation = useContext(AppNavigationContext);
  const currentPageId = navigation?.openPageModalViewId ?? navigation?.viewId;
  const pageContext = currentPageId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(currentPageId)
    ? {pageId:currentPageId} : undefined;
  const { go } = useAgentNav();
  const navigate = onNavigate ?? go;
  const [revision,setRevision] = useState(0);
  const [createdId,setCreatedId] = useState<string>();
  const builderRuns = useRef(new Set<string>());
  const dismissedQuestions = useRef('');
  const [questions,setQuestions] = useState<{runId:string; items:BuilderQuestion[]}>();
  const restoredChat = useRef<string>();
  const builderRef = useRef(builder);
  builderRef.current = builder;
  const chatId = id || createdId;
  useBuilderPresence(workspace,chatId);
  const [connectionRevision,setConnectionRevision] = useState(0);
  const chat = useLoad<Named>(workspace,!builder && id ? 'objects/chat/' + id : '',revision);
  const agentId = chat.value?.data.agentId;
  const agent = useLoad<Agent>(workspace,agentId ? 'objects/agent/' + agentId : '',revision);
  const runChatId = builder ? chatId : id;
  const runs = useLoad<Run[]>(workspace,runChatId ? 'runs?chatId=' + encodeURIComponent(runChatId) : '',revision);
  const status = useLoad<Status>(workspace,'status',connectionRevision);
  const connected = Boolean(status.value?.activeChatgptId);
  const models = useLoad<Model[]>(workspace,connected ? 'models' : '',connectionRevision);
  const preferences = useLoad<Item<AgentSettings>[]>(workspace,'objects/settings',revision);
  const skills = useLoad<Named[]>(workspace,'objects/skill',revision);
  const modelPreferenceKey = 'hambaft-agent-model:v1:' + workspace + ':' + userId;
  const modelSessionKey = modelPreferenceKey + ':session';
  const modeStorageKey = 'hambaft-agent-chat-mode:v1:' + workspace + ':' + userId + ':' + (id || 'new');
  const skillStorageKey = 'hambaft-agent-chat-skills:v1:' + workspace + ':' + userId + ':' + (id || 'new');
  const [model,setModel] = useState(() => {
    try { return window.sessionStorage.getItem(modelSessionKey) ?? window.localStorage.getItem(modelPreferenceKey) ?? ''; } catch { return ''; }
  });
  const [modelTouched,setModelTouched] = useState(() => {
    try { return window.sessionStorage.getItem(modelSessionKey) !== null; } catch { return false; }
  });
  const [effort,setEffort] = useState('');
  const [chatMode,setChatMode] = useState<ChatMode>(() => {
    try {
      const saved=window.localStorage.getItem(modeStorageKey);

      return saved==='plan' || saved==='goal' ? saved : 'default';
    } catch { return 'default'; }
  });
  const [selectedSkillIds,setSelectedSkillIds] = useState<string[]>(() => {
    try {
      const saved=JSON.parse(window.localStorage.getItem(skillStorageKey) ?? '[]');

      return Array.isArray(saved) ? saved.filter((value): value is string => typeof value==='string').slice(0,5) : [];
    } catch { return []; }
  });
  const [answers,setAnswers] = useState<Record<string,string>>({});
  const pendingAnswers = useRef(new Map<string,string>());
  const answerFrame = useRef<number | undefined>(undefined);
  const [attachments,setAttachments] = useState<ChatAttachment[]>([]);
  const [readingFiles,setReadingFiles] = useState(false);
  const [fileError,setFileError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [stopping,setStopping] = useState(false);
  const [accessOpen,setAccessOpen] = useState(false);
  const [workspaceAccessDraft,setWorkspaceAccessDraft] = useState(false);
  const [approvalModeDraft,setApprovalModeDraft] = useState<AgentData['approvalMode']>('ask');
  const [accessBusy,setAccessBusy] = useState(false);
  const composerRoot = useRef<HTMLDivElement>(null);
  const speechLanguage = i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US';
  const speechAdapters = useMemo(() => createAssistantSpeechAdapters(speechLanguage), [speechLanguage]);
  const activeRun = runs.value?.find(r => ['queued','running','approval'].includes(r.status));
  const active = Boolean(activeRun);
  const agentChat = Boolean(chat.value?.data.agentId);
  const chosenModel = modelTouched && models.value?.some(m => m.id === model) ? model : '';
  const cachedModel = !modelTouched && models.value?.some(m => m.id === model) ? model : '';
  const personalDefault = models.value?.some(m => m.id === preferences.value?.[0]?.data.defaultModel)
    ? preferences.value?.[0]?.data.defaultModel ?? '' : '';
  const agentDefault = agentChat && models.value?.some(m => m.id === agent.value?.data.model)
    ? agent.value?.data.model ?? '' : '';
  const effectiveModel = chosenModel || agentDefault || personalDefault || cachedModel || (agentChat ? '' : models.value?.[0]?.id ?? '');
  useEffect(() => { if (effectiveModel) builderRef.current?.onModelChange?.(effectiveModel); }, [effectiveModel]);
  const selectedModel = models.value?.find(m => m.id === effectiveModel);
  const availableSkills = Array.isArray(skills.value) ? skills.value : [];
  const selectedSkills = availableSkills.filter(skill => selectedSkillIds.includes(skill.id));
  const selectedEffort = selectedModel?.supportedEfforts?.includes(effort) ? effort : '';
  const canSend = Boolean(connected && selectedModel && (builder || !id || chat.value) && !builder?.disabled && (!agentId || agent.value) && !active && !busy && !readingFiles);

  useEffect(() => {
    try {
      if (model) window.localStorage.setItem(modelPreferenceKey,model);
      else window.localStorage.removeItem(modelPreferenceKey);
      if (modelTouched) window.sessionStorage.setItem(modelSessionKey,model);
    } catch { /* Model choice remains available for this mounted chat. */ }
  }, [model,modelTouched,modelPreferenceKey,modelSessionKey]);
  useEffect(() => {
    try {
      if (chatMode==='default') window.localStorage.removeItem(modeStorageKey);
      else window.localStorage.setItem(modeStorageKey,chatMode);
      window.localStorage.setItem(skillStorageKey,JSON.stringify(selectedSkillIds.slice(0,5)));
    } catch { /* Composer mode and mentions remain available for this mounted chat. */ }
  },[chatMode,selectedSkillIds,modeStorageKey,skillStorageKey]);
  const changeChatMode = (value: ChatMode) => {
    if (busy || active) return;
    setChatMode(value);
  };

  const changeSelectedSkills = (value: Named[]) => {
    if (busy || active) return;
    setSelectedSkillIds([...new Set(value.map(skill => skill.id))].slice(0,5));
  };

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    setReadingFiles(true); setFileError(false);
    try {
      if (attachments.length + files.length > 4) throw new Error('invalid_attachment');
      const added = await Promise.all(files.map(readChatAttachment));
      const all = [...attachments,...added];

      if (all.filter(f => f.data).length > 3 || all.reduce((n,f) => n + (f.text?.trim().length ?? 0),0) > 40000) throw new Error('invalid_attachment');
      setAttachments(all);
    } catch { setFileError(true); }
    finally { setReadingFiles(false); }
  };

  const send = async (prompt: string) => {
    if (!prompt.trim() || !canSend) return false;
    setBusy(true); setError('');
    try {
      if (builder?.onSend) {
        const sent = await builder.onSend(prompt,effectiveModel);
        if (sent) { dismissedQuestions.current=questions?.runId ?? '';setQuestions(undefined);setRevision(x => x+1); }
        return sent;
      }
      let currentChatId = chatId;

      if (!currentChatId) {
        const created = builder
          ? await saveItem(workspace,'chat',{name:Array.from(prompt.trim()).slice(0,60).join(''),
              workspaceAccess:false,pageBuilderId:builder.pageId} as Named['data'])
          : await saveItem(workspace,'chat',{name:Array.from(prompt.trim()).slice(0,60).join('')});

        currentChatId = created.id; setCreatedId(currentChatId);
        if (builder) onChatCreated?.(currentChatId);
      }

      if (builder) {
        const result = await agentApi<{id:string}>(workspace,'chats/' + currentChatId + '/component-draft','POST',{
          pageId:builder.pageId,kind:builder.kind,placement:builder.placement,requestId:uuid(),
          prompt,model:effectiveModel,package:builder.package,databaseId:builder.databaseId,targetKey:builder.targetKey,
        });
        builderRuns.current.add(result.id);
        dismissedQuestions.current=questions?.runId ?? '';setQuestions(undefined);
      } else {
        await agentApi(workspace,'chats/' + currentChatId + '/run','POST',{prompt,model:effectiveModel,effort:selectedEffort,
          ...(pageContext ? {pageContext} : {}),
          ...(chatMode!=='default' ? {mode:chatMode} : {}),...(selectedSkillIds.length ? {skillIds:selectedSkillIds} : {}),
          ...(attachments.length ? {attachments} : {})});
      }
      if (!builder && !id && currentChatId) {
        try {
          if (chatMode!=='default') window.localStorage.setItem('hambaft-agent-chat-mode:v1:' + workspace + ':' + userId + ':' + currentChatId,chatMode);
          if (selectedSkillIds.length) window.localStorage.setItem('hambaft-agent-chat-skills:v1:' + workspace + ':' + userId + ':' + currentChatId,JSON.stringify(selectedSkillIds));
        } catch { /* The submitted run already contains its mode and skill references. */ }
      }

      setAttachments([]); setFileError(false);
      notifyAgentsChanged(workspace);
      if (!id && !builder) navigate('chats',currentChatId);
      else setRevision(x => x+1);
      return true;
    } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); return false; } finally { setBusy(false); }
  };

  const fork = async (runId: string, prompt: string) => {
    if (!id || !connected || !selectedModel || busy || !prompt.trim()) return false;
    if (agentChat && !window.confirm(t('agentStudio.confirmAgentBranch'))) return false;
    setBusy(true); setError('');
    try {
      const suffix = ' · ' + t('agentStudio.branchSuffix');
      const title = Array.from(chat.value?.data.name || t('agentStudio.newChat')).slice(0,160 - suffix.length).join('') + suffix;
      const result = await agentApi<{id:string}>(workspace,'chats/' + id + '/fork','POST',
        { runId, prompt, name:title, model:effectiveModel, effort:selectedEffort,
          ...(pageContext ? {pageContext} : {}),
          ...(chatMode!=='default' ? {mode:chatMode} : {}),...(selectedSkillIds.length ? {skillIds:selectedSkillIds} : {}) });

      try {
        if (chatMode!=='default') window.localStorage.setItem('hambaft-agent-chat-mode:v1:' + workspace + ':' + userId + ':' + result.id,chatMode);
        if (selectedSkillIds.length) window.localStorage.setItem('hambaft-agent-chat-skills:v1:' + workspace + ':' + userId + ':' + result.id,JSON.stringify(selectedSkillIds));
      } catch { /* The fork run already contains its mode and skill references. */ }

      notifyAgentsChanged(workspace); navigate('chats',result.id);
      return true;
    } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); return false; }
    finally { setBusy(false); }
  };

  useEffect(() => () => {
    if (answerFrame.current !== undefined) cancelAnimationFrame(answerFrame.current);
    answerFrame.current = undefined;
    pendingAnswers.current.clear();
  }, []);

  const recordAnswer = useCallback((runId: string, text: string) => {
    pendingAnswers.current.set(runId,text);
    if (answerFrame.current !== undefined) return;
    answerFrame.current = requestAnimationFrame(() => {
      answerFrame.current = undefined;
      const batch = new Map(pendingAnswers.current);

      pendingAnswers.current.clear();
      setAnswers(old => {
        let next = old;

        for (const [id,value] of batch) {
          if (next[id] === value) continue;
          if (next === old) next = { ...old };
          next[id] = value;
        }

        return next;
      });
    });
  }, []);
  useEffect(() => {
    if (!builder || builder.onSend) return;
    if (builder.restoreLatest && chatId && runs.value && restoredChat.current !== chatId) {
      restoredChat.current = chatId;
      const latest=runs.value.find(run=>run.builder_page_id===builder.pageId && run.builder_kind===builder.kind &&
        (!run.builder_target_key || run.builder_target_key===builder.targetKey));
      if (latest) builderRuns.current.add(latest.id);
    }
    for (const run of runs.value ?? []) {
      if (!builderRuns.current.has(run.id) || !['completed','failed','cancelled','uncertain'].includes(run.status)) continue;
      builderRuns.current.delete(run.id);
      if (run.status !== 'completed') continue;
      void agentApi<{package?: unknown}>(workspace,'runs/' + run.id + '/page-draft?pageId=' + encodeURIComponent(builder.pageId))
        .then(reply => { if (reply.package) builderRef.current?.onPackage?.(reply.package); })
        .catch(() => setError('unavailable'));
    }
  }, [builder, chatId, runs.value, workspace]);
  const questionRun = builder && runs.value?.find(run => run.builder_page_id===builder.pageId &&
    (run.builder_kind ?? 'customPage')===builder.kind && (!builder.targetKey || run.builder_target_key===builder.targetKey));
  const questionRunId=questionRun?.status==='completed' ? questionRun.id : '';
  const questionPage=builder?.pageId;
  useEffect(() => {
    let live=true;
    setQuestions(undefined);
    if (questionRunId && questionPage && dismissedQuestions.current!==questionRunId) {
      void agentApi<{questions?:BuilderQuestion[]}>(workspace,'runs/' + questionRunId + '/page-draft?pageId=' + encodeURIComponent(questionPage))
        .then(reply=>{if (live && dismissedQuestions.current!==questionRunId && reply.questions?.length)
          setQuestions({runId:questionRunId,items:reply.questions});}).catch(()=>{});
    }
    return ()=>{live=false;};
  },[workspace,questionRunId,questionPage]);
  const builderRefresh = builder?.refreshKey;
  const builderPending = builder?.pending;
  useEffect(() => {
    if (builderRefresh !== undefined) setRevision(value => value+1);
  }, [builderRefresh]);
  useEffect(() => {
    if (!builderPending) return;
    const timer = window.setInterval(() => setRevision(value => value+1),1500);
    return () => window.clearInterval(timer);
  }, [builderPending]);
  const orderedRuns = useMemo(() => runs.value?.slice().reverse() ?? [], [runs.value]);
  const runById = useMemo(() => new Map(orderedRuns.map(run => [run.id,run])), [orderedRuns]);
  const messages = useMemo<ThreadMessageLike[]>(() => orderedRuns.flatMap(run => [
    ...(run.prompt ? [{ id:'user:' + run.id, role:'user' as const, content:run.prompt }] : []),
    { id:run.id, role:'assistant' as const, content:answers[run.id] ?? '' },
  ]), [orderedRuns, answers]);
  const runtime: AssistantRuntime = useExternalStoreRuntime({
    messages, convertMessage:message => message, isRunning:Boolean(active), isSendDisabled:!canSend,
    adapters:speechAdapters,
    onNew:async message => {
      const text = message.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n');

      if (!(await send(text)) && !runtime.thread.composer.getState().text) runtime.thread.composer.setText(text);
    },
  });

  const insertDictation = (transcript: string) => {
    const composer = runtime.thread.composer;
    const textarea = composerRoot.current?.querySelector('textarea');
    const current = composer.getState().text;
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? start;
    const insertion = transcriptInsertion(current, start, end, transcript);

    composer.setText(insertion.text);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(insertion.caret, insertion.caret);
    });
  };

  const suggest = (key: string) => {
    const composer = runtime.thread.composer;
    const current = composer.getState().text;

    composer.setText(current ? current + '\n' + t(key) : t(key));
    composerRoot.current?.querySelector('textarea')?.focus();
  };

  const replaceComposerText = (text: string,cursor: number) => {
    runtime.thread.composer.setText(text);
    requestAnimationFrame(() => {
      const textarea=composerRoot.current?.querySelector('textarea');

      textarea?.focus(); textarea?.setSelectionRange(cursor,cursor);
    });
  };

  const stop = async () => {
    if (!activeRun || stopping) return;
    setStopping(true); setError('');
    try { await agentApi(workspace,'runs/' + activeRun.id + '/cancel','POST',{}); setRevision(x => x+1); }
    catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); }
    finally { setStopping(false); }
  };

  const submitFeedback = async (runId: string, feedback: 'positive' | 'negative' | null) => {
    try { await agentApi(workspace,'runs/' + runId + '/feedback','POST',{feedback}); setRevision(x => x+1); return true; }
    catch (e) { setError(e instanceof AgentError ? e.code : 'feedback_failed'); return false; }
  };
  const pin = async (runId:string, pinned:boolean) => {
    if (!id || builder) return false;
    try {
      await agentApi(workspace,'chats/' + id + '/pins','POST',{runId,pinned});
      setRevision(n => n+1); return true;
    } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); return false; }
  };
  const react:ReactToMessage = async (runId,role,reaction,active) => {
    if (!id || builder) return false;
    try {
      await agentApi(workspace,'chats/' + id + '/reactions','POST',{runId,role,reaction,active});
      setRevision(n => n+1); return true;
    } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); return false; }
  };

  const copyChatLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); return true; }
    catch { return false; }
  };

  const openAccessSettings = () => {
    setWorkspaceAccessDraft(chat.value?.data.workspaceAccess !== false);
    setApprovalModeDraft(chat.value?.data.approvalMode ?? 'ask');
    setAccessOpen(true);
  };

  const saveAccessSettings = async () => {
    if (accessBusy || (id && !chat.value)) return;
    setAccessBusy(true); setError('');
    try {
      const current=chat.value;
      const result=await saveItem(workspace,'chat',{
        ...(current?.data ?? {}),
        name:current?.data.name || t('agentStudio.newChat'),
        agentId:current?.data.agentId ?? null,
        workspaceAccess:workspaceAccessDraft,
        approvalMode:approvalModeDraft,
      },current);

      setAccessOpen(false);
      if (!id) { setCreatedId(result.id); navigate('chats',result.id); }
      else setRevision(value => value+1);
    } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); }
    finally { setAccessBusy(false); }
  };

  const retryRun = async (run: Run) => {
    if (!connected || !selectedModel || busy) return;
    setBusy(true); setError('');
    try { await agentApi(workspace,'runs/' + run.id + '/retry','POST',{model:effectiveModel,effort:selectedEffort,
      ...(chatMode!=='default' ? {mode:chatMode} : {}),...(selectedSkillIds.length ? {skillIds:selectedSkillIds} : {})}); setRevision(x => x+1); }
    catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); }
    finally { setBusy(false); }
  };

  const rename = async () => {
    if (!chat.value || !id) return;
    const name = window.prompt(t('agentStudio.name'),chat.value.data.name);

    if (!name?.trim()) return;
    try { await saveItem(workspace,'chat',{...chat.value.data,name},chat.value); setRevision(x => x+1); }
    catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); }
  };

  const remove = async () => {
    if (!id || !window.confirm(t('agentStudio.confirmDelete'))) return;
    try { await agentApi(workspace,'objects/chat/' + id,'DELETE'); notifyAgentsChanged(workspace); navigate('chats'); }
    catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); }
  };

  const hasMessages=Boolean(runs.value?.length);
  const loadingHistory=Boolean(runChatId && !runs.value && !runs.error);
  const composerProps: ChatComposerProps = {
    workspace,onSkillImported:skill => {
      setRevision(value => value + 1);
      if (!selectedSkillIds.includes(skill.id) && selectedSkills.length < 5) changeSelectedSkills([...selectedSkills,skill]);
    },
    fileInput,attachments,fileError,readingFiles,busy,active,stopping,connected,agentChat,builderMode:Boolean(builder),
    mode:chatMode,skills:availableSkills,selectedSkills,
    models:models.value,modelStatus:models.error ? 'error' : models.value === undefined ? 'loading' : models.value.length ? 'ready' : 'empty',
    selectedModel,effectiveModel,selectedEffort,
    onAddFiles:files => void addFiles(files),
    onRemoveAttachment:index => setAttachments(old => old.filter((_,current) => current!==index)),
    onModelChange:value => { setModel(value); setModelTouched(true); setEffort(''); },
    onRetryModels:() => { setError(''); setConnectionRevision(value => value + 1); },
    onEffortChange:setEffort,
    onModeChange:changeChatMode,
    onSkillsChange:changeSelectedSkills,
    onReplaceText:replaceComposerText,
    onDictationText:insertDictation,
    onStop:() => void stop(),
    onSteer:!builder && activeRun && ['queued','running'].includes(activeRun.status) ? async (text,messageId) => {
      setError('');
      try {
        await agentApi(workspace,'runs/' + activeRun.id + '/steer','POST',{text,messageId});
        setRevision(x => x+1); return true;
      } catch (e) { setError(e instanceof AgentError ? e.code : 'unavailable'); return false; }
    } : undefined,
  };

  return <AssistantRuntimeProvider runtime={runtime}><ThreadPrimitive.Root dir={i18n.dir()} className={`flex ${compact ? 'h-full' : 'h-[calc(100dvh-7rem)]'} min-h-[20rem] flex-col bg-background-primary text-text-primary`}>
    <header className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border-primary ${compact ? 'px-3 py-2' : 'px-4 py-3 md:px-6'}`}>
      {!compact && <h1 className='min-w-0 flex-1 truncate text-base font-semibold text-text-primary' dir='auto'>{chat.value?.data.name || t('agentStudio.newChat')}</h1>}
      {id && !builder && <ChatMoveFolder workspace={workspace} chatId={id} />}
      {!compact && !agentChat && <Dialog open={accessOpen} onOpenChange={setAccessOpen}>
        <Button variant='outline' size='sm' disabled={Boolean(id && !chat.value)} onClick={openAccessSettings}>{t('agentStudio.chatAccess')}</Button>
        <DialogContent dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('agentStudio.chatAccessTitle')}</DialogTitle>
            <DialogDescription>{t('agentStudio.chatAccessDescription')}</DialogDescription>
          </DialogHeader>
          <div className='flex flex-col gap-3'>
            <Check label={t('agentStudio.workspaceAccess')} checked={workspaceAccessDraft} onChange={() => setWorkspaceAccessDraft(value => !value)} />
            {workspaceAccessDraft && <>
              <p className='text-sm text-text-secondary'>{t('agentStudio.workspaceAccessHelp')}</p>
              <Field label={t('agentStudio.approvalMode')}><select className={fieldClass} value={approvalModeDraft} onChange={e => setApprovalModeDraft(e.target.value as AgentData['approvalMode'])}>
                {(['ask','run','always'] as const).map(mode => <option key={mode} value={mode}>{t('agentStudio.permission.' + mode)}</option>)}
              </select></Field>
              <p className='text-sm text-text-secondary'>{t('agentStudio.approvalModeHelp')}</p>
            </>}
            {error && <ErrorMessage />}
            <Button disabled={accessBusy} onClick={() => void saveAccessSettings()}>{t(accessBusy ? 'agentStudio.saving' : 'agentStudio.save')}</Button>
          </div>
        </DialogContent>
      </Dialog>}
      <BuilderNotificationPermission />
      <ChatGptControls workspace={workspace} connected={connected} onChanged={() => { setModel(''); setEffort(''); setError(''); setConnectionRevision(x => x+1); }} />
    </header>
    {id && !compact && <div className='flex shrink-0 flex-wrap justify-end gap-1 px-4 pt-2 md:px-6'>
      <Button variant='ghost' size='sm' onClick={() => void rename()}>{t('agentStudio.rename')}</Button>
      <Button variant='ghost' size='sm' onClick={() => void remove()}>{t('agentStudio.delete')}</Button>
    </div>}
    {!builder && chat.value && (!agentId || agent.value) && <ChatIdentity agent={agentId ? agent.value : undefined}
      onEdit={agentId ? () => navigate('agents',agentId) : undefined} />}
    {id && !builder && <ChatPins workspace={workspace} chatId={id} revision={revision} onUnpin={runId => void pin(runId,false)} />}
    {hasMessages ? <>
      <div className='relative flex min-h-0 flex-1 flex-col'>
        <ThreadPrimitive.Viewport autoScroll className='flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain'>
          <div className='mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-8'>
            <ThreadPrimitive.Messages>{({ message }) => {
              const run = runById.get(message.role === 'user' ? message.id.slice(5) : message.id);

              if (!run) return null;
              if (message.role === 'user') return <UserMessage key={run.id} text={run.prompt ?? ''} attachments={run.attachments}
                reactions={run.reactions?.user} onReact={id && !builder && run.status==='completed' ? (reaction,active) => react(run.id,'user',reaction,active) : undefined}
                canFork={!builder && run.status === 'completed' && connected && Boolean(selectedModel) && !busy}
                onFork={text => fork(run.id,text)} />;
              return <RunView key={run.id} workspace={workspace} run={run} onAnswer={recordAnswer} builderMode={Boolean(builder)}
                onChange={() => { setRevision(x => x+1); notifyAgentsChanged(workspace); }} onFeedback={submitFeedback} onShare={copyChatLink}
                onPin={id && !builder ? pin : undefined} onReact={id && !builder ? react : undefined}
                onFork={!builder && run.status === 'completed' && run.prompt && connected && selectedModel && !busy ? () => void fork(run.id,run.prompt!) : undefined}
                onRetry={!builder && run.retryable && connected && selectedModel && !busy ? () => void retryRun(run) : undefined} />;
            }}</ThreadPrimitive.Messages>
            {builder && questions && <BuilderQuestions key={questions.runId} questions={questions.items}
              disabled={!canSend} onAnswer={send} />}
            {builder?.result}
          </div>
          <div className='pointer-events-none sticky bottom-3 z-10 h-0'>
            <ThreadPrimitive.ScrollToBottom asChild><Button type='button' variant='outline' size='icon'
              aria-label={t('agentStudio.scrollToLatest')} title={t('agentStudio.scrollToLatest')}
              className='pointer-events-auto absolute bottom-0 start-1/2 -translate-x-1/2 rounded-full bg-background-primary shadow-sm disabled:invisible rtl:translate-x-1/2'>
              <ArrowDown size={18} aria-hidden='true' />
            </Button></ThreadPrimitive.ScrollToBottom>
          </div>
        </ThreadPrimitive.Viewport>
      </div>
      <div ref={composerRoot} className='mx-auto w-full max-w-3xl shrink-0 bg-background-primary px-4 pb-2 pt-2 md:px-8'>
        {(error || runs.error || chat.error || agent.error || status.error || models.error) && <div className='mb-2 flex items-center justify-between gap-2'>
          <ErrorMessage code={error || (models.error ? 'model_unavailable' : undefined)} />
          <Button variant='ghost' size='sm' onClick={() => { setError(''); setRevision(x => x+1); setConnectionRevision(x => x+1); }}>{t('agentStudio.retry')}</Button>
        </div>}
        <ChatComposer {...composerProps} />
        <p className='px-2 pt-2 text-center text-xs text-text-tertiary'>{t('agentStudio.chatDisclaimer')}</p>
      </div>
    </> : builder?.result ? <>
      <div className='min-h-0 flex-1 overflow-y-auto p-4'>{builder.result}</div>
      <div ref={composerRoot} className='shrink-0 p-4'><ChatComposer {...composerProps} /></div>
    </> : loadingHistory ? <div role='status' aria-live='polite' className='flex min-h-0 flex-1 items-center justify-center gap-2 text-sm text-text-secondary'>
      <Loader2 className='animate-spin' size={18} aria-hidden='true' />{t('agentStudio.loadingChat')}
    </div> : <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6'>
        {compact && <div aria-hidden='true' className='mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-border-primary bg-background-primary shadow-md'>
          <AIChatMark className='h-8 w-8 text-text-primary' />
        </div>}
        <h2 className={`mb-2 text-center font-semibold text-text-primary ${compact ? 'text-xl md:text-2xl' : 'text-2xl md:text-3xl'}`}>
          {builder ? t('workerPlatform.' + builder.kind) : agentChat && agent.value ? agent.value.data.name :
            t(compact ? 'agentStudio.assistantPanelWelcome' : 'agentStudio.chatWelcome')}
        </h2>
        <p className='max-w-md text-center text-sm leading-6 text-text-secondary'>
          {builder && connected ? builder.intro : connected && agentChat && agent.value?.data.description
            ? agent.value.data.description : t(connected ? 'agentStudio.chatReady' : 'agentStudio.chatConnectHelp')}
        </p>
        {(error || runs.error || chat.error || agent.error || status.error || models.error) && <div className='mt-3 flex w-full max-w-3xl items-center justify-between gap-2'>
          <ErrorMessage code={error || (models.error ? 'model_unavailable' : undefined)} />
          <Button variant='ghost' size='sm' onClick={() => { setError(''); setRevision(x => x+1); setConnectionRevision(x => x+1); }}>{t('agentStudio.retry')}</Button>
        </div>}
        {connected && !builder && <div className='mt-4 grid w-full max-w-3xl grid-cols-1 gap-2 sm:grid-cols-3'>
          {(agentChat ? ['context','steps','review'] : ['summary','draft','plan']).map(key => <button key={key} type='button'
            className='min-h-11 rounded-xl border border-border-primary px-3 py-2 text-start text-sm text-text-secondary transition-colors hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
            onClick={() => suggest((agentChat ? 'agentChatExperience.suggestion.' : 'agentStudio.suggestion.') + key)}>
            {t((agentChat ? 'agentChatExperience.suggestion.' : 'agentStudio.suggestion.') + key)}</button>)}
        </div>}
      </div>
      <div data-testid='chat-composer-dock' ref={composerRoot} className='mx-auto w-full max-w-3xl shrink-0 bg-background-primary px-3 pb-3 pt-2 md:px-8'>
        <ChatComposer {...composerProps} />
        <p className='px-2 pt-2 text-center text-xs text-text-tertiary'>{t('agentStudio.chatDisclaimer')}</p>
      </div>
    </div>}
  </ThreadPrimitive.Root></AssistantRuntimeProvider>;
}

function builderMessage(text:string) {
  const trimmed=text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const value=JSON.parse(trimmed);
      if (typeof value?.message!=='string') return '';
      text=value.message;
    } catch { return ''; }
  }
  if (/^\s*(?:import\s|export\s|function\s+\w+\s*\()/m.test(text)) return '';
  return text.replace(/```[\s\S]*?(?:```|$)/g,'').trim();
}

function RunView({ workspace, run, onChange, onAnswer, onFeedback, onShare, onFork, onRetry, onPin, onReact, builderMode = false }: {
  workspace: string;
  run: Run;
  builderMode?: boolean;
  onChange: () => void;
  onAnswer: (id: string, text: string) => void;
  onFeedback: (id: string, value: 'positive' | 'negative' | null) => Promise<boolean>;
  onShare: () => Promise<boolean>;
  onFork?: () => void;
  onRetry?: () => void;
  onPin?: (id:string, pinned:boolean) => Promise<boolean>;
  onReact?: ReactToMessage;
}) {
  const { t, i18n } = useTranslation();
  const [events,setEvents] = useState<RunEvent[]>([]);
  const [error,setError] = useState(false);
  const [deciding,setDeciding] = useState(false);
  const [revision,setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setEvents([]); setError(false);
    let last = '';
    let answer = '';
    let pending: RunEvent[] = [];
    let pendingAnswer: string | undefined;
    let frame: number | undefined;

    const flush = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (controller.signal.aborted) return;
      if (pending.length) {
        const batch = pending;

        pending = [];
        setEvents(old => appendRunEvents(old,batch));
      }

      if (pendingAnswer !== undefined) {
        onAnswer(run.id,pendingAnswer);
        pendingAnswer = undefined;
      }
    };

    streamRun(workspace,run.id,controller.signal,e => {
      if (controller.signal.aborted) return;
      last = e.type;
      if (e.type === 'steering_applied') { answer = ''; pendingAnswer = ''; }
      if (e.type === 'delta') { answer += e.text ?? ''; pendingAnswer = answer; }

      if (e.type === 'completed' && e.text) pendingAnswer = e.text;
      pending.push(e);
      if (e.type === 'delta') {
        if (frame === undefined) frame = requestAnimationFrame(flush);
      } else {
        flush();
      }
    }).then(() => {
      flush();
      if (!controller.signal.aborted && ((['queued','running'].includes(run.status) && last === 'approval') || (['queued','running','approval'].includes(run.status) && ['completed','error','cancelled'].includes(last)))) onChange();
    }).catch(() => {
      flush();
      if (!controller.signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
    // The parent callback only refreshes the run list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace,run.id,revision,onAnswer]);
  const approvalItems=events.flatMap((event,index) => {
    if (event.type!=='approval') return [];
    const nextApproval=events.findIndex((next,nextIndex)=>nextIndex>index && next.type==='approval');
    const following=events.slice(index+1,nextApproval<0 ? undefined : nextApproval);
    const decision=following.find(next=>next.type==='decision');
    const latestApproval=events.map(next=>next.type).lastIndexOf('approval');

    return [{event,decision,interactive:!decision && run.status==='approval' && index===latestApproval}];
  });
  const decide = async (approval: RunEvent, approved: boolean, forRun=false) => {
    if (deciding) return;
    setDeciding(true);
    try { await agentApi(workspace,'runs/' + run.id + '/approval','POST',{digest:approval.digest,approved,...(forRun ? {forRun:true} : {})}); setRevision(x => x+1); }
    catch { setError(true); }
    finally { setDeciding(false); }
  };

  const lastGuidance = events.map(e => e.type).lastIndexOf('steering_applied');
  const rawAnswer = events.find(e => e.type === 'completed')?.text || events.slice(lastGuidance+1).filter(e => e.type === 'delta').map(e => e.text).join('');
  const answer = builderMode ? builderMessage(rawAnswer) : rawAnswer;
  const tokensUsed = events.reduce((total, event) => total + (event.type === 'usage' ? Number(event.tokens) || 0 : 0), 0);
  const contextUsage = events.slice().reverse().find(event => event.type === 'usage' && Number.isSafeInteger(event.inputTokens));
  const toolEvents=events.flatMap((event,index) => event.type==='tool' ? [{
    event,
    result:events.slice(index+1).find(next=>next.type==='tool_result' && next.name===event.name),
  }] : []);
  const pendingApproval=approvalItems.some(item=>item.interactive);

  return <article className='flex flex-col gap-4'>
    {!run.prompt && events.filter(e => e.type === 'user').map((event,index) => <p key={index} dir='auto' className='max-w-[85%] self-end rounded-[22px] bg-fill-theme-thick px-4 py-2.5 leading-6 text-text-on-fill whitespace-pre-wrap sm:max-w-[70%]'>{event.text}</p>)}
    {events.filter(e => e.type==='steering').map((e,index) => <div key={index} className='rounded-lg border border-border-primary p-3 text-sm'>
      <p className='font-medium'>{t('agentStudio.steering')}</p><p dir='auto'>{e.text}</p>
    </div>)}
    {events.some(e => e.type==='steering_applied') && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.steeringApplied')}</p>}
    {toolEvents.map(({event,result},index) => <ToolActivity key={index} workspace={workspace} event={event} result={result} compact={builderMode} completed={Boolean(result) || run.status==='completed'} />)}
    {!builderMode && tokensUsed > 0 && <details className='text-xs text-text-tertiary'>
      <summary className='min-h-8 cursor-pointer'>{t('agentStudio.usageDetails')}: {tokensUsed.toLocaleString(i18n.language)} {t('agentStudio.tokens')}</summary>
      <p className='mb-2 max-w-xl'>{t('agentStudio.contextUsageHelp')}</p>
      <dl className='grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3'>
        <div><dt>{t('agentStudio.contextInputTokens')}</dt><dd className='text-text-secondary'>{contextUsage ? Number(contextUsage.inputTokens).toLocaleString(i18n.language) : t('agentStudio.usageNotReported')}</dd></div>
        <div><dt>{t('agentStudio.outputTokens')}</dt><dd className='text-text-secondary'>{contextUsage && Number.isSafeInteger(contextUsage.outputTokens) ? Number(contextUsage.outputTokens).toLocaleString(i18n.language) : t('agentStudio.usageNotReported')}</dd></div>
        {contextUsage && Number.isSafeInteger(contextUsage.cachedInputTokens) && <div><dt>{t('agentStudio.cachedInputTokens')}</dt><dd className='text-text-secondary'>{Number(contextUsage.cachedInputTokens).toLocaleString(i18n.language)}</dd></div>}
        {contextUsage && Number.isSafeInteger(contextUsage.reasoningTokens) && <div><dt>{t('agentStudio.reasoningTokens')}</dt><dd className='text-text-secondary'>{Number(contextUsage.reasoningTokens).toLocaleString(i18n.language)}</dd></div>}
      </dl>
    </details>}
    {answer && <div className='min-w-0 text-text-primary'><MessageMarkdown text={answer} /></div>}
    {!answer && ['queued','running'].includes(run.status) && !pendingApproval && <p role='status' className='flex items-center gap-2 text-sm text-text-secondary'>
      <Loader2 className='animate-spin' size={17} aria-hidden='true' />{t('agentStudio.thinking')}
    </p>}
    {approvalItems.map(({event,decision,interactive},index) => <div key={index} className='rounded-xl border border-border-primary bg-background-primary p-3'>
      <p className='font-medium text-text-primary'>{decision ? t(decision.approved ? 'agentStudio.toolApproved' : 'agentStudio.toolRejected') : t('agentStudio.approval')}</p>
      <p className='mt-1 text-sm text-text-secondary' dir='auto'>{toolLabel(event,t)}</p>
      {!builderMode && !(event.name==='mcp_write' && componentOperation(event)) && <details className='mt-2'>
        <summary className='min-h-9 cursor-pointer text-sm text-text-secondary'>{t('agentStudio.toolArguments')}</summary>
        <pre dir='ltr' className='max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-fill-content p-2 text-xs text-text-primary'>{JSON.stringify(event.args,null,2)}</pre>
      </details>}
      {interactive && <div className='mt-3 flex flex-wrap gap-2'>
        {event.approvalMode === 'run' && <p className='w-full text-sm text-text-secondary'>{t('agentStudio.approvalRunHelp')}</p>}
        <Button disabled={deciding} onClick={() => void decide(event,true)}>{t('agentStudio.approve')}</Button>
        {event.approvalMode !== 'run' && <Button variant='outline' disabled={deciding} onClick={() => void decide(event,true,true)}>{t('agentStudio.approveRun')}</Button>}
        <Button variant='ghost' disabled={deciding} onClick={() => void decide(event,false)}>{t('agentStudio.reject')}</Button>
      </div>}
    </div>)}
    {!builderMode && answer && run.status === 'completed' && <AssistantActions workspace={workspace} run={run} text={answer} onFeedback={onFeedback} onShare={onShare} onFork={onFork} onPin={onPin} onReact={onReact} />}
    {!answer && onRetry && <Button variant='outline' size='sm' className='self-start' onClick={onRetry}>
      <RotateCcw size={15} aria-hidden='true' />{t('agentStudio.retryRun')}
    </Button>}
    {events.filter(e => e.type === 'error').map((e,i) => <p role='alert' key={i} className='text-sm text-text-error'>{t('agentWorkspace.errors.' + e.code,{defaultValue:t('agentStudio.error.' + e.code,{defaultValue:t('agentStudio.unavailable')})})}</p>)}
    {error && <><ErrorMessage /><Button variant='outline' onClick={() => setRevision(x => x+1)}>{t('agentStudio.retry')}</Button></>}
  </article>;
}

function CodexChatgptLogin({ workspace, onConnected }: { workspace: string; onConnected: () => void }) {
  const { t } = useTranslation();
  const [login,setLogin] = useState<{id:string;verificationUrl:string;userCode:string}>();
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  const connected = useRef(onConnected);

  connected.current=onConnected;
  useEffect(() => {
    if (!login?.id) return;
    let live=true;
    let timer: ReturnType<typeof setTimeout>;
    const poll=async () => {
      try {
        const result=await agentApi<{state:string}>(workspace,'chatgpt/codex-login/'+login.id);

        if (!live) return;
        if (result.state==='completed') { setLogin(undefined); connected.current(); return; }

        if (result.state!=='pending') { setLogin(undefined); setFailed(true); return; }

        timer=setTimeout(()=>void poll(),3000);
      } catch {
        if (live) { setLogin(undefined); setFailed(true); }
      }
    };

    timer=setTimeout(()=>void poll(),3000);
    return () => { live=false; clearTimeout(timer); };
  },[login?.id,workspace]);

  const start=async () => {
    setBusy(true); setFailed(false);
    const tab=window.open('about:blank','_blank');

    if (tab) tab.opener=null;
    try {
      const result=await agentApi<{id:string;verificationUrl:string;userCode:string}>(workspace,'chatgpt/codex-login','POST',{});

      setLogin(result);
      if (tab) tab.location.replace(result.verificationUrl);
    } catch { tab?.close(); setFailed(true); }
    finally { setBusy(false); }
  };

  return <div className='flex flex-col gap-3 rounded-md border border-border-primary p-3'>
    <Button disabled={busy || Boolean(login)} onClick={()=>void start()}>{t('agentStudio.continueWithChatgpt')}</Button>
    {login && <div role='status' className='flex flex-col gap-2'>
      <p className='text-sm text-text-secondary'>{t('agentStudio.chatgptDeviceHelp')}</p>
      <code dir='ltr' className='select-all text-lg font-medium text-text-primary'>{login.userCode}</code>
      <a className='text-sm text-text-action' href={login.verificationUrl} target='_blank' rel='noopener noreferrer'>
        {t('agentStudio.chatgptDeviceOpen')} <ExternalLink size={14} className='inline' aria-hidden='true' />
      </a>
    </div>}
    {failed && <p role='alert' className='text-sm text-text-error'>{t('agentStudio.chatgptDeviceFailed')}</p>}
  </div>;
}

function DefaultModelPreference({ workspace, revision, refresh }: { workspace: string; revision: number; refresh: () => void }) {
  const { t } = useTranslation();
  const settings = useLoad<Item<AgentSettings>[]>(workspace,'objects/settings',revision);
  const status = useLoad<Status>(workspace,'status',revision);
  const connected = Boolean(status.value?.activeChatgptId);
  const [modelsRevision, setModelsRevision] = useState(0);
  const models = useLoad<Model[]>(workspace,connected ? 'models' : '',revision + modelsRevision);
  const [selected,setSelected] = useState('');
  const [saving,setSaving] = useState(false);
  const [saved,setSaved] = useState(false);
  const [failed,setFailed] = useState(false);

  useEffect(() => {
    if (settings.value) setSelected(settings.value[0]?.data.defaultModel ?? '');
  },[settings.value]);

  const current = settings.value?.[0];
  const currentModel = current?.data.defaultModel ?? '';
  const save = async () => {
    if (!settings.value || !models.value || (selected !== '' && !models.value.some(model => model.id === selected))) return;
    setSaving(true); setFailed(false); setSaved(false);
    try {
      await saveItem(workspace,'settings',{
        name:current?.data.name || t('agentStudio.preferences'),
        defaultModel:selected,
        workspaceContext:current?.data.workspaceContext ?? '',
      },current);
      setSaved(true);
      refresh();
    } catch { setFailed(true); }
    finally { setSaving(false); }
  };

  const modelAvailable = !selected || Boolean(models.value?.some(model => model.id === selected));
  const modelOptions: ChatGPTSelectorOption[] = [
    { value: '', label: t('agentStudio.automaticModel') },
    ...(!modelAvailable && selected ? [{ value: selected, label: t('agentStudio.defaultModelUnavailable') + ': ' + selected }] : []),
    ...(models.value ?? []).map(model => ({
      value: model.id,
      label: model.name + (model.hidden ? ' · ' + t('agentStudio.additionalModel') : ''),
    })),
  ];
  const modelStatus: ChatGPTSelectorStatus = models.error ? 'error'
    : models.value === undefined ? 'loading'
      : models.value.length ? 'ready' : 'empty';

  return <section className='flex flex-col gap-3 rounded-xl border border-border-primary bg-background-primary p-4'>
    <div>
      <h2 className='font-semibold text-text-primary'>{t('agentStudio.defaultModelTitle')}</h2>
      <p className='mt-1 text-sm text-text-secondary'>{t('agentStudio.defaultModelDescription')}</p>
    </div>
    {status.value === undefined && !status.error ? <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.loading')}</p>
      : !connected ? <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.defaultModelConnectHelp')}</p>
        : <div className='flex flex-wrap items-end gap-3'>
              <Field label={t('agentStudio.defaultModel')}>
                <ChatGPTModelSelector modelName={models.value?.find(model => model.id === selected)?.name
                  ?? (!modelAvailable ? t('agentStudio.defaultModelUnavailable') + ': ' + selected : t('agentStudio.automaticModel'))}
                  modelOptions={modelOptions} effortOptions={[]} selectedModel={selected} selectedEffort=''
                  labels={{ ...getChatGPTModelSelectorLabels(t), model: t('agentStudio.defaultModel'), dialog: t('agentStudio.defaultModel') }}
                  disabled={!settings.value || saving} dir='auto' modelOnly modelStatus={modelStatus}
                  onRetryModels={() => setModelsRevision(value => value + 1)}
                  onModelChange={value => { setSelected(value); setSaved(false); }} onEffortChange={() => undefined}
                  className='w-full min-w-[180px] max-w-[320px] align-middle' />
              </Field>
              <Button disabled={!settings.value || saving || selected === currentModel || !modelAvailable}
                onClick={() => void save()}>{saving ? t('agentStudio.saving') : t('agentStudio.save')}</Button>
            </div>}
    {settings.value === undefined && !settings.error && <p role='status' className='text-xs text-text-secondary'>{t('agentStudio.loading')}</p>}
    {saved && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.defaultModelSaved')}</p>}
    {(failed || settings.error || status.error) && <ErrorMessage />}
  </section>;
}

function WorkspaceContextPreference({ workspace, revision, refresh }: { workspace: string; revision: number; refresh: () => void }) {
  const { t } = useTranslation();
  const settings = useLoad<Item<AgentSettings>[]>(workspace,'objects/settings',revision);
  const current=settings.value?.[0];
  const [context,setContext]=useState('');
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const [failed,setFailed]=useState(false);

  useEffect(() => {
    if (settings.value) setContext(current?.data.workspaceContext ?? '');
  },[settings.value,current?.data.workspaceContext]);

  const save=async()=>{
    if (!settings.value || saving) return;
    setSaving(true); setFailed(false); setSaved(false);
    try {
      await saveItem(workspace,'settings',{
        name:current?.data.name || t('agentStudio.preferences'),
        defaultModel:current?.data.defaultModel ?? '',
        workspaceContext:context,
      },current);
      setSaved(true); refresh();
    } catch { setFailed(true); }
    finally { setSaving(false); }
  };

  return <section className='flex flex-col gap-3 rounded-xl border border-border-primary bg-background-primary p-4'>
    <div>
      <h2 className='font-semibold text-text-primary'>{t('agentStudio.workspaceContextTitle')}</h2>
      <p className='mt-1 text-sm text-text-secondary'>{t('agentStudio.workspaceContextDescription')}</p>
    </div>
    {settings.value ? <>
      <Field label={t('agentStudio.workspaceContextLabel')}>
        <textarea className={fieldClass} rows={5} dir='auto' maxLength={8000} value={context}
          placeholder={t('agentStudio.workspaceContextPlaceholder')} disabled={saving}
          onChange={event => { setContext(event.target.value); setSaved(false); }} />
      </Field>
      <div className='flex flex-wrap items-center gap-3'>
        <Button disabled={saving || context===(current?.data.workspaceContext ?? '')}
          onClick={() => void save()}>{saving ? t('agentStudio.saving') : t('agentStudio.save')}</Button>
        {saved && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.workspaceContextSaved')}</p>}
      </div>
    </> : !settings.error && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.loading')}</p>}
    {(failed || settings.error) && <ErrorMessage />}
  </section>;
}

function Connections({ workspace, revision, refresh, chatgptOnly = false }: { workspace: string; revision: number; refresh: () => void; chatgptOnly?: boolean }) {
  const { t } = useTranslation();
  const { value: status, error } = useLoad<Status>(workspace,'status',revision);
  const [failed,setFailed] = useState(false);
  const [revocationUnconfirmed,setRevocationUnconfirmed] = useState(false);
  const [server,setServer] = useState('');
  const [token,setToken] = useState('');
  const [remoteTools,setRemoteTools] = useState<{name:string;description?:string}[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [credentialFile,setCredentialFile] = useState<File>();
  const [passphrase,setPassphrase] = useState('');
  const [importFailed,setImportFailed] = useState(false);
  const [importing,setImporting] = useState(false);
  const [enrollmentCode,setEnrollmentCode] = useState('');
  const [enrollmentFailed,setEnrollmentFailed] = useState(false);
  const connect = async (provider: string) => {
    try { const r = await agentApi<{url:string}>(workspace,'oauth/' + provider,'POST',{});

 window.location.assign(r.url); }
    catch { setFailed(true); }
  };

  const disconnect = async (c: Connection) => {
    if (!window.confirm(t('agentStudio.confirmDisconnect'))) return;
    try {
      const result = await agentApi<{revoked?:boolean}>(workspace,'objects/connection/' + c.id,'DELETE');

      if (result.revoked === false) setRevocationUnconfirmed(true);
      notifyAgentsChanged(workspace); refresh();
    } catch { setFailed(true); }
  };

  const importAccount = async () => {
    if (!credentialFile || credentialFile.size>100000 || passphrase.length<12) return;
    setImporting(true); setImportFailed(false);
    try {
      await agentApi(workspace,'chatgpt/import','POST',{file:await credentialFile.text(),passphrase});
      setCredentialFile(undefined); setPassphrase('');
      notifyAgentsChanged(workspace); refresh();
    } catch { setImportFailed(true); }
    finally { setImporting(false); }
  };

  const selectAccount = async (id: string) => {
    try {
      await agentApi(workspace,'chatgpt/select','POST',{id});
      notifyAgentsChanged(workspace); refresh();
    } catch { setFailed(true); }
  };

  const enroll = async () => {
    setEnrollmentFailed(false);
    try {
      await agentApi(workspace,'chatgpt/enroll','POST',{code:enrollmentCode});
      setEnrollmentCode(''); refresh();
    } catch { setEnrollmentFailed(true); }
  };

  const discover = async () => {
    try {
      const tools = await agentApi<{name:string;description?:string}[]>(workspace,'mcp/discover','POST',{server,token});

      setRemoteTools(tools); setSelected(tools.map(tool => tool.name));
    } catch { setFailed(true); }
  };

  const saveMcp = async () => {
    try {
      await agentApi(workspace,'mcp/connect','POST',{server,token,tools:selected});
      setToken(''); setRemoteTools([]); setSelected([]); notifyAgentsChanged(workspace); refresh();
    } catch { setFailed(true); }
  };

  return <div className='flex flex-col gap-4'>
    {!chatgptOnly && <>
      <WorkspaceContextPreference workspace={workspace} revision={revision} refresh={refresh} />
      <DefaultModelPreference workspace={workspace} revision={revision} refresh={refresh} />
    </>}
    {new URLSearchParams(window.location.search).get('connectionError') === '1' && <ErrorMessage />}
    {!chatgptOnly && <p className='text-sm text-text-secondary'>{t('agentStudio.connectionInfo')}</p>}
    {(['chatgpt','google','github','slack'] as const).filter(provider => !chatgptOnly || (provider === 'chatgpt' && status?.chatgptAvailable)).map(provider => <div key={provider} className='flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-primary p-3'>
      <div><h2 className='font-medium'>{provider === 'chatgpt' ? 'ChatGPT' : provider === 'google' ? 'Google' : provider === 'slack' ? 'Slack' : 'GitHub'}</h2>
        {!status?.[provider + 'Available' as 'chatgptAvailable' | 'googleAvailable' | 'githubAvailable' | 'slackAvailable'] && !(provider==='chatgpt' && status?.chatgptImportAvailable) &&
          <p className='text-xs text-text-secondary'>{t(provider==='chatgpt' ? 'agentStudio.chatgptHostedRequired' : 'agentStudio.setupRequired')}</p>}</div>
      <Button variant='outline' disabled={!status?.[provider + 'Available' as 'chatgptAvailable' | 'googleAvailable' | 'githubAvailable' | 'slackAvailable']}
        onClick={() => void connect(provider)}>{t(provider==='chatgpt' ? 'agentStudio.continueWithChatgpt' : 'agentStudio.connect')}</Button>
    </div>)}
    {status?.chatgptCodexAvailable && <CodexChatgptLogin workspace={workspace}
      onConnected={()=>{ notifyAgentsChanged(workspace); refresh(); }} />}
    {chatgptOnly && status && !status.chatgptAvailable && !status.chatgptCodexAvailable && <div className='flex flex-col gap-2'>
      <p className='text-sm text-text-secondary'>{t('agentStudio.chatgptWebUnavailable')}</p>
      <a className='text-sm text-text-action' href='https://openai.com/form/sign-in-with-chatgpt-interest/' target='_blank' rel='noopener noreferrer'>
        {t('agentStudio.chatgptRequestWebAccess')} <ExternalLink size={14} className='inline' aria-hidden='true' />
      </a>
    </div>}
    {(status?.chatgptEnrollmentAvailable || status?.chatgptImportAvailable) && <details className='rounded-md border border-border-primary p-3'>
      <summary className='cursor-pointer text-sm font-medium text-text-primary'>{t('agentStudio.chatgptPersonalSetup')}</summary>
      <div className='mt-3 flex flex-col gap-3'>
    {status?.chatgptEnrollmentAvailable && <div className='flex flex-col gap-3 rounded-md border border-border-primary p-3'>
      <p className='text-sm text-text-secondary'>{t('agentStudio.chatgptEnrollmentHelp')}</p>
      <Field label={t('agentStudio.chatgptEnrollmentCode')}><Input type='password' size='md' autoComplete='off' value={enrollmentCode}
        onChange={e => setEnrollmentCode(e.target.value.trim())} /></Field>
      <Button disabled={enrollmentCode.length!==43} onClick={() => void enroll()}>{t('agentStudio.activatePersonal')}</Button>
      {enrollmentFailed && <p role='alert' className='text-sm text-text-error'>{t('agentStudio.enrollmentFailed')}</p>}
    </div>}
    {status?.chatgptImportAvailable && <div className='flex flex-col gap-3 rounded-md border border-border-primary p-3'>
      <h2 className='font-medium'>{t('agentStudio.chatgptSelfHosted')}</h2>
      <p className='text-sm text-text-secondary'>{t('agentStudio.chatgptImportHelp')}</p>
      <a className='text-sm text-text-action' href='/agent-api/chatgpt/connector' download>{t('agentStudio.downloadConnector')}</a>
      <code dir='ltr' className='text-sm text-text-primary'>node hambaft-chatgpt-connect.mjs</code>
      <Field label={t('agentStudio.credentialFile')}>
        <input type='file' accept='.json,application/json' onChange={e => setCredentialFile(e.target.files?.[0])} />
      </Field>
      <Field label={t('agentStudio.filePassphrase')}><Input type='password' size='md' autoComplete='off' value={passphrase} onChange={e => setPassphrase(e.target.value)} /></Field>
      <Button disabled={importing || !credentialFile || credentialFile.size>100000 || passphrase.length<12}
        onClick={() => void importAccount()}>{t('agentStudio.importAccount')}</Button>
      {importFailed && <p role='alert' className='text-sm text-text-error'>{t('agentStudio.chatgptImportFailed')}</p>}
    </div>}
      </div>
    </details>}
    {status?.connections.filter(c => !chatgptOnly || c.data.provider === 'chatgpt').map(c => <div key={c.id} className='flex flex-wrap items-center justify-between gap-2 rounded-md bg-fill-content p-3'>
      <span dir='auto'>{c.data.name} · {c.data.provider}</span>
      <div className='flex items-center gap-2'>
        {c.data.provider==='chatgpt' && (status.activeChatgptId===c.id
          ? <span className='text-xs text-text-secondary'>{t('agentStudio.activeAccount')}</span>
          : <Button variant='outline' onClick={() => void selectAccount(c.id)}>{t('agentStudio.useAccount')}</Button>)}
        <Button variant='ghost' onClick={() => void disconnect(c)}>{t('agentStudio.disconnect')}</Button>
      </div>
    </div>)}
    {!chatgptOnly && Boolean(status?.mcpServers.length) && <div className='flex flex-col gap-3 rounded-md border border-border-primary p-3'>
      <Field label={t('agentStudio.mcpServer')}><select className={fieldClass} value={server} onChange={e => { setServer(e.target.value); setRemoteTools([]); setSelected([]); }}>
        <option value=''>{t('agentStudio.select')}</option>{status?.mcpServers.map(s => <option key={s}>{s}</option>)}</select></Field>
      <Field label={t('agentStudio.token')}><Input type='password' size='md' value={token} onChange={e => { setToken(e.target.value); setRemoteTools([]); setSelected([]); }} /></Field>
      <Button variant='outline' disabled={!server} onClick={() => void discover()}>{t('agentStudio.discover')}</Button>
      <ToggleList title={t('agentStudio.tools')} items={remoteTools.map(x => ({id:x.name,name:x.name}))} selected={selected} onChange={setSelected} />
      <Button disabled={!selected.length} onClick={() => void saveMcp()}>{t('agentStudio.connect')}</Button>
    </div>}
    {(error || failed) && <ErrorMessage />}
    {revocationUnconfirmed && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.remoteRevocationUnconfirmed')}</p>}
  </div>;
}

function TriggerEditor({ workspace, revision, refresh }: { workspace: string; revision: number; refresh: () => void }) {
  const { t } = useTranslation();
  const { value: agents } = useLoad<Agent[]>(workspace,'objects/agent',revision);
  const { value: triggers, error } = useLoad<Trigger[]>(workspace,'objects/trigger',revision);
  const [selected,setSelected] = useState<Trigger>();
  const [name,setName] = useState('');
  const [agentId,setAgentId] = useState('');
  const [type,setType] = useState<'interval'|'change'>('interval');
  const [minutes,setMinutes] = useState(60);
  const [objectId,setObjectId] = useState('');
  const [objectType,setObjectType] = useState('document');
  const [prompt,setPrompt] = useState('');
  const [failed,setFailed] = useState(false);
  const reset = () => { setSelected(undefined); setName(''); setAgentId(''); setType('interval'); setMinutes(60); setObjectId(''); setPrompt(''); };

  const select = (x: Trigger) => { setSelected(x); setName(x.data.name); setAgentId(x.data.agentId); setType(x.data.type); setMinutes(x.data.minutes ?? 60); setObjectId(x.data.objectId ?? ''); setObjectType(x.data.objectType ?? 'document'); setPrompt(x.data.prompt); };

  const save = async () => {
    try {
      await saveItem(workspace,'trigger',{name,agentId,type,minutes,objectId,objectType,prompt},selected);
      reset(); refresh();
    } catch { setFailed(true); }
  };

  return <div className='flex flex-col gap-3'>
    {triggers?.map(x => <div key={x.id} className='flex flex-wrap items-center gap-2'>
      <Button variant='ghost' onClick={() => select(x)}>{x.data.name}</Button>
      <TriggerActions workspace={workspace} trigger={x} refresh={refresh} revision={revision} />
    </div>)}
    <Button variant='outline' onClick={reset}>{t('agentStudio.newTrigger')}</Button>
    <Field label={t('agentStudio.name')}><Input size='md' value={name} onChange={e => setName(e.target.value)} /></Field>
    <Field label={t('agentStudio.agents')}><select className={fieldClass} value={agentId} onChange={e => setAgentId(e.target.value)}>
      <option value=''>{t('agentStudio.select')}</option>{agents?.map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</select></Field>
    <Field label={t('agentStudio.triggerType')}><select className={fieldClass} value={type} onChange={e => setType(e.target.value as 'interval'|'change')}>
      <option value='interval'>{t('agentStudio.interval')}</option><option value='change'>{t('agentStudio.change')}</option></select></Field>
    {type === 'interval' ? <Field label={t('agentStudio.minutes')}><Input type='number' min={15} max={525600} size='md' value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></Field>
      : <><Field label={t('agentStudio.objectId')}><Input size='md' value={objectId} onChange={e => setObjectId(e.target.value)} /></Field>
        <Field label={t('agentStudio.objectType')}><select className={fieldClass} value={objectType} onChange={e => setObjectType(e.target.value)}>
          <option value='document'>{t('agentStudio.document')}</option><option value='database'>{t('agentStudio.database')}</option></select></Field></>}
    <Field label={t('agentStudio.message')}><textarea className={fieldClass} rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} /></Field>
    <Button disabled={!name.trim() || !agentId || !prompt.trim() || (type === 'change' && !objectId)} onClick={() => void save()}>{t('agentStudio.save')}</Button>
    {(failed || error) && <ErrorMessage />}
  </div>;
}

function TriggerActions({ workspace, trigger, refresh, revision }: { workspace: string; trigger: Trigger; refresh: () => void; revision: number }) {
  const { t } = useTranslation();
  const { value, error } = useLoad<{enabled:boolean;error?:string}>(workspace,'schedules/' + trigger.id,revision);
  const [failed,setFailed] = useState(false);
  const toggle = async () => {
    if (!value?.enabled && !window.confirm(t('agentStudio.confirmSchedule'))) return;
    try {
      await agentApi(workspace,'schedules/' + trigger.id,'POST',{enabled:!value?.enabled,confirm:true});
      refresh();
    } catch { setFailed(true); }
  };

  const remove = async () => {
    if (!window.confirm(t('agentStudio.confirmDelete'))) return;
    try { await agentApi(workspace,'objects/trigger/' + trigger.id,'DELETE'); notifyAgentsChanged(workspace); refresh(); } catch { setFailed(true); }
  };

  return <><Button variant='outline' size='sm' disabled={!value} onClick={() => void toggle()}>{t(value?.enabled ? 'agentStudio.pause' : 'agentStudio.enable')}</Button>
    <Button variant='ghost' size='sm' onClick={() => void remove()}>{t('agentStudio.delete')}</Button>
    {(failed || error || value?.error) && <ErrorMessage />}</>;
}
