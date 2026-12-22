import { ArrowUp, X } from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { v4 as uuid } from 'uuid';

import { executeAPIVoidRequest, getAxios, type APIResponse } from '@/application/services/js-services/http/core';
import { AgentError, agentApi, type Named, type Run } from '@/components/app/agents/api';
import { ChatComposerSurface, ChatPanelHeader, ChatPanelMark, ChatSidePanel } from '@/components/app/agents/ChatPanelShell';
import { ChatGPTModelSelector, getChatGPTModelSelectorLabels } from '@/components/app/agents/ChatGPTModelSelector';
import { ChatGptControls } from '@/components/app/agents/AgentStudio';
import { MessageMarkdown } from '@/components/app/agents/MessageMarkdown';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { TextareaAutosize } from '@/components/ui/textarea-autosize';
import { LocalModelDictation } from '@/components/shared/LocalModelDictation';

import { useCustomPageBuilder, type CustomPageTarget } from './CustomPageBuilderContext';
import { WorkerPropertyMapping, type WorkerProperty } from './WorkerPropertyMapping';
import { WorkerResourcePicker } from './WorkerResourcePicker';

type Package = {
  manifest: { name: string; kind: 'customPage'; entry: string; placements?: string[];
    databases: Record<string, 'read' | 'write'>; pages?: Record<string, 'read' | 'write'>;
    properties?: Record<string, Record<string, WorkerProperty>> };
  files: Record<string, string>;
};
type Publication = {
  definitionKey: string; instanceKey: string;
  definition?: { id: string; version: number }; instance?: { id: string };
};
type Draft = {
  source: string; prompt: string; bindings: Record<string, string>; pages: Record<string, string>;
  properties: Record<string, Record<string, string>>; model?: string; chatId?: string; conversationVersion?: 1;
  baseInstanceId?: string | null; pending?: { id: string; prompt: string; model: string }; publication?: Publication;
};
type Saved = { revision: number; data: Draft };
type Version = { revision: number; created_at?: string };
type Model = { id: string; name: string; hidden?: boolean; isDefault?: boolean };
type Turn = { id: string; prompt: string; message?: string; status: string };
type Reply = { message: string; package?: Package };
type Seed = { package: Package; bindings: Draft['bindings']; pages: Draft['pages']; properties: Draft['properties'] };

function packageFrom(source: string): Package | undefined {
  try {
    const value = JSON.parse(source) as Package;

    if (value?.manifest?.kind !== 'customPage' || !value.files?.[value.manifest.entry] || !value.manifest.databases)
      return undefined;
    return value;
  } catch { return undefined; }
}

function blankDraft(instanceId?: string): Draft {
  return {source:'',prompt:'',bindings:{},pages:{},properties:{},conversationVersion:1,baseInstanceId:instanceId ?? null};
}

function fromSeed(seed: Seed, instanceId?: string): Draft {
  return {...blankDraft(instanceId),source:JSON.stringify(seed.package),bindings:seed.bindings,
    pages:seed.pages,properties:seed.properties};
}

function revisedDraft(current: Draft, pkg: Package, prompt: string): Draft {
  const previous = packageFrom(current.source);
  const bindings = Object.fromEntries(Object.keys(pkg.manifest.databases).map(key => [key,current.bindings[key] ?? '']));
  const pages = Object.fromEntries(Object.keys(pkg.manifest.pages ?? {}).map(key => [key,current.pages[key] ?? '']));
  const properties = Object.fromEntries(Object.entries(pkg.manifest.properties ?? {}).map(([db,fields]) => [db,
    Object.fromEntries(Object.entries(fields).map(([key,field]) => [key,
      previous?.manifest.properties?.[db]?.[key]?.type === field.type ? current.properties[db]?.[key] ?? '' : '']))]));

  return {...current,source:JSON.stringify(pkg),prompt,bindings,pages,properties,pending:undefined,publication:undefined};
}

function readyForPreview(pkg: Package | undefined, draft: Draft) {
  if (!pkg) return false;
  return Object.keys(pkg.manifest.databases).every(key => Boolean(draft.bindings[key])) &&
    Object.keys(pkg.manifest.pages ?? {}).every(key => Boolean(draft.pages[key])) &&
    Object.entries(pkg.manifest.properties ?? {}).every(([db,fields]) =>
      Object.keys(fields).every(key => Boolean(draft.properties[db]?.[key])) &&
      new Set(Object.values(draft.properties[db] ?? {})).size === Object.keys(fields).length);
}

function signature(draft: Draft) {
  return JSON.stringify([draft.source,draft.bindings,draft.pages,draft.properties]);
}

function delay(ms: number) { return new Promise(resolve => window.setTimeout(resolve,ms)); }

export function CustomPageBuilder({ target, onClose }: { target: CustomPageTarget; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const builder = useCustomPageBuilder();
  const operations = useContext(AppOperationsContext);
  const { workspaceId,pageId,instanceId } = target;
  const [draft,setDraft] = useState<Draft>(() => blankDraft(instanceId));
  const current = useRef(draft);
  const revision = useRef(0);
  const locked = useRef(false);
  const alive = useRef(true);
  const [models,setModels] = useState<Model[]>([]);
  const [modelStatus,setModelStatus] = useState<'loading' | 'ready' | 'error' | 'empty'>('loading');
  const [connected,setConnected] = useState(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [working,setWorking] = useState(false);
  const [building,setBuilding] = useState(false);
  const [publishing,setPublishing] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [blocked,setBlocked] = useState(false);
  const [error,setError] = useState('');
  const [turns,setTurns] = useState<Turn[]>([]);
  const [prompt,setPrompt] = useState('');
  const [retry,setRetry] = useState(0);
  const [modelRetry,setModelRetry] = useState(0);
  const [preview,setPreview] = useState<{ id: string; signature: string; size: 'desktop' | 'mobile' }>();
  const [confirm,setConfirm] = useState(false);
  const [versions,setVersions] = useState<Version[]>([]);
  const [selectedVersion,setSelectedVersion] = useState('');
  const [versionConfirm,setVersionConfirm] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const pkg = useMemo(() => packageFrom(draft.source), [draft.source]);
  const previewReady = readyForPreview(pkg,draft);
  const activePreview = preview?.signature === signature(draft);

  const replace = useCallback((next: Draft) => { current.current = next; setDraft(next); }, []);
  const persist = useCallback(async (next: Draft) => {
    if (locked.current) throw new Error('busy');
    locked.current = true;
    if (alive.current) setSaving(true);
    try {
      const saved = await agentApi<Saved>(workspaceId,'workers/page-drafts/' + pageId,'PUT',
        {expectedRevision:revision.current,data:next});

      revision.current = saved.revision;
      if (alive.current) { replace(next); setDirty(false); }
    } finally {
      locked.current = false;
      if (alive.current) setSaving(false);
    }
  }, [workspaceId,pageId,replace]);

  const invalidatePreview = useCallback(() => {
    setPreview(undefined); builder?.setPreview(undefined);
  }, [builder]);

  const change = (next: Draft) => {
    replace({...next,publication:undefined}); setDirty(true); invalidatePreview();
  };

  const loadTurns = useCallback(async (chatId?: string, signal?: AbortSignal) => {
    if (!chatId) { if (alive.current) setTurns([]); return; }

    const runs = await agentApi<Run[]>(workspaceId,'runs?chatId=' + encodeURIComponent(chatId),'GET',undefined,signal);
    const items = await Promise.all(runs.slice().reverse().map(async run => {
      if (run.status === 'completed') {
        try {
          const reply = await agentApi<Reply>(workspaceId,'runs/' + run.id + '/page-draft?pageId=' + encodeURIComponent(pageId),'GET',undefined,signal);

          return {id:run.id,prompt:run.prompt ?? '',message:reply.message,status:run.status};
        } catch { return undefined; }
      }

      return {id:run.id,prompt:run.prompt ?? '',status:run.status};
    }));

    if (alive.current && !signal?.aborted) setTurns(items.filter((item): item is Turn => Boolean(item)));
  }, [workspaceId,pageId]);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setError(''); setBlocked(false);
      try {
        const saved = await agentApi<Saved | null>(workspaceId,'workers/page-drafts/' + pageId,'GET',undefined,controller.signal);
        let next = saved?.data ?? blankDraft(instanceId);

        revision.current = saved?.revision ?? 0;
        if (!saved && instanceId) {
          try {
            const seed = await agentApi<Seed>(workspaceId,'page-conversations/' + pageId + '/seed?instanceId=' + instanceId,
              'GET',undefined,controller.signal);

            next = fromSeed(seed,instanceId);
          } catch {
            if (!controller.signal.aborted) setBlocked(true);
          }
        }

        const publishedMatches = Boolean(instanceId && next.publication?.instance?.id === instanceId);

        if (saved && next.baseInstanceId !== undefined && next.baseInstanceId !== (instanceId ?? null) &&
            !publishedMatches) setBlocked(true);
        if (instanceId && next.publication?.instance?.id === instanceId) next = {...next,baseInstanceId:instanceId};
        if (saved && !next.conversationVersion) next = {...next,chatId:undefined,pending:undefined,conversationVersion:1};
        if (controller.signal.aborted) return;
        replace(next);
        if (next.chatId) await loadTurns(next.chatId,controller.signal);
      } catch {
        if (!controller.signal.aborted) setError('customPageChat.loadError');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };

    void load();
    return () => { alive.current = false; controller.abort(); };
  }, [workspaceId,pageId,instanceId,replace,loadTurns,retry]);

  useEffect(() => {
    const controller = new AbortController();

    setModelStatus('loading');
    void agentApi<Model[]>(workspaceId,'models','GET',undefined,controller.signal).then(items => {
      if (controller.signal.aborted) return;
      const available = items.filter(item => !item.hidden);

      setModels(available); setModelStatus(available.length ? 'ready' : 'empty');
    },() => { if (!controller.signal.aborted) { setModels([]); setModelStatus('error'); } });
    return () => controller.abort();
  }, [workspaceId,modelRetry]);

  useEffect(() => {
    if (modelStatus !== 'error' && modelStatus !== 'empty') return;
    const controller = new AbortController();

    void agentApi<{ activeChatgptId: string | null }>(workspaceId,'status','GET',undefined,controller.signal)
      .then(status => { if (!controller.signal.aborted) setConnected(Boolean(status.activeChatgptId)); },() => undefined);
    return () => controller.abort();
  }, [workspaceId,modelStatus]);

  useEffect(() => {
    if (loading || !dirty || saving || working || building || publishing || draft.pending) return;
    const timer = window.setTimeout(() => {
      void persist(current.current).catch(() => { if (alive.current) setError('workerPlatform.draftConflict'); });
    },700);

    return () => window.clearTimeout(timer);
  }, [draft,dirty,loading,saving,working,building,publishing,persist]);

  useEffect(() => {
    const pending = draft.pending;

    if (!pending || loading || blocked) return;
    const controller = new AbortController();
    const snapshot = draft;
    const resume = async () => {
      setWorking(true); setError('');
      try {
        let status: string;

        try {
          const run = await agentApi<{ status: string }>(workspaceId,'runs/' + pending.id,'GET',undefined,controller.signal);

          status = run.status;
        } catch (e) {
          if (!(e instanceof AgentError) || e.code !== 'not_found') throw e;
          if (!snapshot.chatId) throw new Error('missing_chat');
          const result = await agentApi<{ status: string }>(workspaceId,'chats/' + snapshot.chatId + '/page-draft','POST',{
            pageId,requestId:pending.id,prompt:pending.prompt,model:pending.model,package:packageFrom(snapshot.source),
          },controller.signal);

          status = result.status;
        }

        while (['queued','running'].includes(status) && !controller.signal.aborted) {
          await delay(1500);
          if (controller.signal.aborted) return;
          status = (await agentApi<{ status: string }>(workspaceId,'runs/' + pending.id,'GET',undefined,controller.signal)).status;
        }

        if (controller.signal.aborted) return;
        if (status !== 'completed') {
          setTurns(previous => [...previous.filter(turn => turn.id !== pending.id),
            {id:pending.id,prompt:pending.prompt,status}]);
          await persist({...snapshot,pending:undefined});
          setPrompt(pending.prompt); setError('customPageChat.generationError');
          return;
        }

        const reply = await agentApi<Reply>(workspaceId,'runs/' + pending.id + '/page-draft?pageId=' + encodeURIComponent(pageId),
          'GET',undefined,controller.signal);

        if (controller.signal.aborted) return;
        setTurns(previous => [...previous.filter(turn => turn.id !== pending.id),
          {id:pending.id,prompt:pending.prompt,message:reply.message,status}]);
        let next: Draft = {...snapshot,pending:undefined};

        if (reply.package) {
          next = revisedDraft(snapshot,reply.package,pending.prompt);
          const pageKeys = Object.keys(reply.package.manifest.pages ?? {});

          if (pageKeys.length === 1 && !next.pages[pageKeys[0]]) next.pages[pageKeys[0]] = pageId;
          invalidatePreview();
        }

        await persist(next);
      } catch {
        if (!controller.signal.aborted) setError('customPageChat.recoveryError');
      } finally { if (!controller.signal.aborted) setWorking(false); }
    };

    void resume();
    return () => { controller.abort(); if (alive.current) setWorking(false); };
    // Resume only when the durable request changes or the user retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.pending?.id,loading,blocked,retry,workspaceId,pageId,persist,loadTurns]);

  useEffect(() => { bottom.current?.scrollIntoView?.({block:'nearest'}); }, [turns,working]);

  const selectedModel = models.some(model => model.id === draft.model) ? draft.model! :
    (models.find(model => model.isDefault) ?? models[0])?.id ?? '';
  const send = async () => {
    const text = prompt.trim();

    if (!text || !selectedModel || locked.current || draft.pending || blocked) return;
    setError(''); setWorking(true);
    try {
      let chatId = current.current.chatId;

      if (!chatId) {
        const chat = await agentApi<Named>(workspaceId,'objects/chat','POST',{
          name:t('workerPlatform.customPage'),workspaceAccess:false,pageBuilderId:pageId,
        });

        chatId = chat.id;
      }

      await persist({...current.current,chatId,model:selectedModel,conversationVersion:1,
        pending:{id:uuid(),prompt:text,model:selectedModel}});
      setPrompt('');
    } catch (e) {
      setError(e instanceof AgentError && e.code === 'worker_conflict' ? 'workerPlatform.draftConflict' : 'customPageChat.generationError');
    } finally { setWorking(false); }
  };

  const buildPreview = async () => {
    if (!pkg || !previewReady || locked.current || draft.pending) return;
    setBuilding(true); setError('');
    try {
      if (dirty) await persist(current.current);
      const next = current.current;
      const result = await agentApi<{ id: string }>(workspaceId,'workers/previews','POST',{
        package:pkg,targetType:'page',targetId:pageId,placement:'page',bindings:next.bindings,
        configuration:{pages:next.pages,properties:next.properties},
      });

      setPreview({id:result.id,signature:signature(next),size:'desktop'});
      builder?.setPreview({workspaceId,pageId,id:result.id,size:'desktop'});
    } catch { setError('customPageChat.previewError'); }
    finally { setBuilding(false); }
  };

  const publish = async () => {
    if (!pkg || !activePreview || !operations?.loadViewMeta || locked.current) return;
    setConfirm(false); setPublishing(true); setError('');
    try {
      let next = current.current;

      if (!next.publication) {
        next = {...next,publication:{definitionKey:uuid(),instanceKey:uuid()}};
        await persist(next);
      }

      let publication = next.publication!;

      if (!publication.definition) {
        const definition = await agentApi<{ id: string; version: number }>(workspaceId,'workers/definitions','POST',
          {...pkg,idempotencyKey:publication.definitionKey});

        publication = {...publication,definition}; next = {...next,publication}; await persist(next);
      }

      if (!publication.instance) {
        const instance = await agentApi<{ id: string }>(workspaceId,'workers/instances','POST',{
          workerId:publication.definition!.id,version:publication.definition!.version,targetType:'page',targetId:pageId,
          placement:'page',bindings:next.bindings,configuration:{pages:next.pages,properties:next.properties},
          idempotencyKey:publication.instanceKey,
        });

        publication = {...publication,instance}; next = {...next,publication}; await persist(next);
      }

      const instance = publication.instance!;
      const view = await operations.loadViewMeta(pageId,undefined,{authoritative:true});

      if (!view || view.view_id !== pageId || view.is_locked) throw new Error('page_unavailable');
      const previous = view.extra?.hambaft_worker_page_v1?.instanceId;

      if (previous !== instance.id) {
        if (previous !== instanceId) throw new Error('page_changed');
        const expected = {...(view.extra ?? {})};
        const extra = {...expected,hambaft_worker_page_v1:{instanceId:instance.id}};
        const url = '/api/workspace/' + workspaceId + '/page-view/' + pageId + '/update-extra-if-unchanged';

        await executeAPIVoidRequest(() => getAxios()?.post<APIResponse>(url,{expected_extra:expected,extra}));
      }

      builder?.markInstalled({workspaceId,pageId,instanceId:instance.id});
      builder?.setPreview(undefined);
      try { await persist({...next,baseInstanceId:instance.id}); } catch {
        toast.warning(t('workerPlatform.draftConflict'));
      }

      toast.success(t('customPageChat.published'));
      onClose();
    } catch { setError('customPageChat.publishError'); }
    finally { setPublishing(false); }
  };

  const startFresh = async () => {
    setError('');
    try {
      await persist(blankDraft(instanceId)); setBlocked(false); setTurns([]); invalidatePreview();
    } catch { setError('workerPlatform.draftConflict'); }
  };

  const loadVersions = async () => {
    try { setVersions(await agentApi<Version[]>(workspaceId,'workers/page-drafts/' + pageId + '/versions')); }
    catch { setError('customPageChat.loadError'); }
  };

  const restoreVersion = async () => {
    if (!selectedVersion || locked.current) return;
    setVersionConfirm(false); setError('');
    try {
      const saved = await agentApi<Saved>(workspaceId,'workers/page-drafts/' + pageId + '/versions/' + selectedVersion);

      await persist({...saved.data,chatId:current.current.chatId,model:current.current.model,conversationVersion:1,
        baseInstanceId:instanceId ?? null,pending:undefined,publication:undefined});
      invalidatePreview(); setSelectedVersion(''); await loadVersions();
    } catch { setError('workerPlatform.draftConflict'); }
  };

  const close = async () => {
    if (saving || building || publishing) return;
    try {
      if (dirty && !draft.pending) await persist(current.current);
      onClose();
    } catch { setError('workerPlatform.draftConflict'); }
  };

  const disabled = loading || saving || working || building || publishing || Boolean(draft.pending) || blocked || error === 'customPageChat.loadError';

  return <ChatSidePanel direction={i18n.dir()} label={t('workerPlatform.customPage')} testId='custom-page-builder'>
      <ChatPanelHeader>
        <div className='flex min-w-0 items-center gap-2'>
          <ChatPanelMark />
          <h2 className='truncate text-base font-medium'>{t('workerPlatform.customPage')}</h2>
        </div>
        <Button type='button' size='icon' variant='ghost' disabled={saving || building || publishing}
          aria-label={t('button.close')} onClick={() => void close()}><X size={20} /></Button>
      </ChatPanelHeader>
      <div className='min-h-0 flex-1 overflow-y-auto p-4'>
        {loading && <p role='status'>{t('workerPlatform.loading')}</p>}
        {!loading && turns.length === 0 && <p className='text-sm text-text-secondary'>{t('customPageChat.intro')}</p>}
        <div className='flex flex-col gap-4'>
          {turns.map(turn => <div key={turn.id} className='flex flex-col gap-2'>
            <p dir='auto' className='max-w-[85%] self-end whitespace-pre-wrap rounded-[22px] bg-fill-theme-thick px-4 py-2.5 leading-6 text-text-on-fill'>{turn.prompt}</p>
            {turn.message && <MessageMarkdown text={turn.message} />}
          </div>)}
          {draft.pending && !turns.some(turn => turn.id === draft.pending?.id) &&
            <p dir='auto' className='self-end whitespace-pre-wrap rounded-xl bg-fill-content px-3 py-2 text-sm'>{draft.pending.prompt}</p>}
          {working && <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.aiWorking')}</p>}
          <div ref={bottom} />
        </div>
        {blocked && <div className='mt-3 flex flex-col gap-2'>
          <p role='alert' className='text-sm text-text-error'>{t('customPageChat.seedUnavailable')}</p>
          <Button variant='outline' disabled={saving} onClick={() => void startFresh()}>{t('workerPlatform.startOver')}</Button>
        </div>}
        {!loading && !blocked && <details className='mt-3 text-sm' onToggle={event => {
          if (event.currentTarget.open) void loadVersions();
        }}>
          <summary className='cursor-pointer text-text-action'>{t('workerPlatform.draftVersions')}</summary>
          <div className='mt-2 flex flex-col gap-2'>
            <select value={selectedVersion} aria-label={t('workerPlatform.draftVersions')} disabled={disabled}
              onChange={event => setSelectedVersion(event.target.value)}
              className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
              <option value=''>{t('workerPlatform.select')}</option>
              {versions.map(version => <option key={version.revision} value={version.revision}>{version.revision}</option>)}
            </select>
            <Button type='button' variant='outline' disabled={disabled || !selectedVersion} onClick={() => setVersionConfirm(true)}>
              {t('customPageChat.restoreVersion')}
            </Button>
          </div>
        </details>}
        {pkg && <section className='mt-4 flex flex-col gap-3 rounded-lg border border-border-primary p-3'>
          <h3 className='font-medium'>{t('workerPlatform.generatedDraftReady',{name:pkg.manifest.name})}</h3>
          {Object.entries(pkg.manifest.databases).map(([key,access]) => <div key={key} className='flex flex-col gap-1 text-sm'>
            <span>{key} · {t('workerPlatform.' + access)}</span>
            <WorkerResourcePicker workspaceId={workspaceId} type='database' value={draft.bindings[key] ?? ''} disabled={disabled}
              onChange={value => change({...draft,bindings:{...draft.bindings,[key]:value},properties:{...draft.properties,[key]:{}}})} />
            {draft.bindings[key] && pkg.manifest.properties?.[key] && <WorkerPropertyMapping workspaceId={workspaceId}
              databaseId={draft.bindings[key]} properties={pkg.manifest.properties[key]} value={draft.properties[key] ?? {}}
              disabled={disabled} onChange={value => {
                if (JSON.stringify(value) !== JSON.stringify(current.current.properties[key] ?? {}))
                  change({...current.current,properties:{...current.current.properties,[key]:value}});
              }} />}
          </div>)}
          {Object.entries(pkg.manifest.pages ?? {}).map(([key,access]) => <div key={key} className='flex flex-col gap-1 text-sm'>
            <span>{key} · {t('workerPlatform.' + access)}</span>
            <WorkerResourcePicker workspaceId={workspaceId} type='page' value={draft.pages[key] ?? ''} disabled={disabled}
              onChange={value => change({...draft,pages:{...draft.pages,[key]:value}})} />
          </div>)}
          <p className='text-xs text-text-secondary'>{t('workerPlatform.previewNotice')}</p>
          <Button type='button' variant='outline' disabled={disabled || !previewReady} onClick={() => void buildPreview()}>
            {t(building ? 'workerPlatform.previewingDraft' : 'workerPlatform.previewDraft')}
          </Button>
          {activePreview && <div className='flex flex-wrap gap-2'>
            {(['desktop','mobile'] as const).map(size => <Button key={size} size='sm'
              variant={preview?.size === size ? 'secondary' : 'ghost'} aria-pressed={preview?.size === size} onClick={() => {
                if (!preview) return;
                setPreview({...preview,size}); builder?.setPreview({workspaceId,pageId,id:preview.id,size});
              }}>{t('workerPlatform.' + size)}</Button>)}
            <Button type='button' disabled={disabled} onClick={() => setConfirm(true)}>{t('customPageChat.publish')}</Button>
          </div>}
        </section>}
        {error && <div role='alert' className='mt-3 flex flex-col gap-2 text-sm text-text-error'>
          <span>{t(error)}</span>
          {(draft.pending || error === 'customPageChat.loadError' || error === 'workerPlatform.draftConflict') &&
            <Button variant='outline' onClick={() => { setBlocked(false); setDirty(false); setRetry(value => value + 1); }}>
              {t('workerPlatform.retry')}
            </Button>}
        </div>}
      </div>
      <div className='mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-2 bg-background-primary px-3 pb-3 pt-2 md:px-8'>
        <ChatComposerSurface>
        <TextareaAutosize value={prompt} onChange={event => setPrompt(event.target.value)} minRows={2} maxRows={6} maxLength={4000}
          placeholder={t('customPageChat.placeholder')} aria-label={t('customPageChat.placeholder')} disabled={disabled}
          className='w-full bg-transparent px-3 py-2 text-sm text-text-primary focus:outline-none'
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault(); if (!disabled) void send();
            }
          }} />
        <div className='flex items-center justify-between gap-2'>
          <ChatGPTModelSelector modelName={models.find(model => model.id === selectedModel)?.name ?? t('workerPlatform.model')}
            modelOptions={models.map(model => ({value:model.id,label:model.name || model.id}))} effortOptions={[]}
            selectedModel={selectedModel} selectedEffort='' labels={getChatGPTModelSelectorLabels(t)} modelOnly
            modelStatus={modelStatus} onRetryModels={() => setModelRetry(value => value + 1)} dir={i18n.dir()}
            disabled={disabled || modelStatus !== 'ready'} onModelChange={model => { replace({...current.current,model}); setDirty(true); }}
            onEffortChange={() => undefined} />
          <div className='flex items-center gap-1 px-2 pb-2'>
            <LocalModelDictation disabled={disabled} onTranscript={text =>
              setPrompt(previous => [previous, text].filter(Boolean).join(' ').slice(0, 4000))} />
            <Button type='button' size='icon' disabled={disabled || !prompt.trim() || !selectedModel}
              aria-label={t('customPageChat.send')} onClick={() => void send()}><ArrowUp size={19} /></Button>
          </div>
        </div>
        </ChatComposerSurface>
        {modelStatus !== 'ready' && <p role='status' className='text-xs text-text-secondary'>
          {t(modelStatus === 'loading' ? 'workerPlatform.aiModelsLoading' :
            modelStatus === 'empty' ? 'workerPlatform.aiModelsEmpty' : 'workerPlatform.aiModelsUnavailable')}
        </p>}
        {(modelStatus === 'error' || modelStatus === 'empty') && <ChatGptControls workspace={workspaceId} connected={connected}
          onChanged={() => setModelRetry(value => value + 1)} />}
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('customPageChat.publish')}</AlertDialogTitle>
          <AlertDialogDescription>{t('workerPlatform.consent')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('button.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void publish()}>{t('button.confirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={versionConfirm} onOpenChange={setVersionConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('customPageChat.restoreVersion')}</AlertDialogTitle>
          <AlertDialogDescription>{t('workerPlatform.restoreDraftNotice')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('button.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void restoreVersion()}>{t('button.confirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
  </ChatSidePanel>;
}
