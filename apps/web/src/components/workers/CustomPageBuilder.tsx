import { X } from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { v4 as uuid } from 'uuid';

import { updatePageExtraIfUnchanged } from '@/application/services/js-services/http/page-api';
import { AgentError, agentApi, type Named, type Run } from '@/components/app/agents/api';
import { ChatPanelHeader, ChatPanelMark, ChatSidePanel } from '@/components/app/agents/ChatPanelShell';
import { ComponentBuilderChat } from '@/components/app/agents/AgentStudio';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

import { useCustomPageBuilder, type CustomPageTarget } from './CustomPageBuilderContext';
import { WorkerFrame } from './WorkerFrame';
import { WorkerPropertyMapping, type WorkerProperty } from './WorkerPropertyMapping';
import { WorkerResourcePicker } from './WorkerResourcePicker';
import { confirmWorkerProfilePreview, workerLabel } from './worker-frame';
import { isWorkerBuildError, MAX_WORKER_REPAIRS, repairWorker, workerBuildDiagnostic } from './worker-recovery';
import { WorkerFiles } from './WorkerDraftSettings';
import { retryWorkerRequest } from './worker-request';

type Package = {
  manifest: { name: string; kind: 'customPage'; entry: string; placements?: string[];
    databases: Record<string, 'read' | 'write'>; pages?: Record<string, 'read' | 'write'>;
    users?:{scope:'viewer'|'workspace';email?:boolean};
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

    if (value?.manifest?.kind !== 'customPage' || typeof value.files?.[value.manifest.entry]!=='string' || !value.manifest.databases)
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
  const repairs = useRef(0);
  const repairing = useRef(false);
  const autoPreview = useRef(false);
  const autoSaveFailed = useRef(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [working,setWorking] = useState(false);
  const [building,setBuilding] = useState(false);
  const [publishing,setPublishing] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [blocked,setBlocked] = useState(false);
  const [error,setError] = useState('');
  const [,setTurns] = useState<Turn[]>([]);
  const [retry,setRetry] = useState(0);
  const [preview,setPreview] = useState<{ id: string; signature: string; size: 'desktop' | 'mobile' }>();
  const [confirm,setConfirm] = useState(false);
  const [versions,setVersions] = useState<Version[]>([]);
  const [selectedVersion,setSelectedVersion] = useState('');
  const [versionConfirm,setVersionConfirm] = useState(false);
  const [filesOpen,setFilesOpen] = useState(false);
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

  useEffect(() => {
    if (!dirty || saving || building || working || publishing || blocked || autoSaveFailed.current) return;
    const timer=window.setTimeout(()=>{
      void persist(current.current).catch(error=>{
        autoSaveFailed.current=true;
        setError(error instanceof AgentError && error.code==='worker_conflict' ? 'workerPlatform.draftConflict' : 'customPageChat.recoveryError');
      });
    },800);
    return ()=>window.clearTimeout(timer);
  },[draft,dirty,saving,building,working,publishing,blocked,persist]);

  const loadTurns = useCallback(async (chatId?: string, signal?: AbortSignal) => {
    if (!chatId) { if (alive.current) setTurns([]); return; }

    const runs = await agentApi<Run[]>(workspaceId,'runs?chatId=' + encodeURIComponent(chatId),'GET',undefined,signal);
    const items = await Promise.all(runs.filter(run => run.builder_page_id===pageId &&
      (!run.builder_kind || run.builder_kind==='customPage')).slice().reverse().map(async run => {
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
      setLoading(true); setError(''); setBlocked(false); autoSaveFailed.current=false;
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
        if (!next.chatId && target.chatId) next = {...next,chatId:target.chatId};
        if (controller.signal.aborted) return;
        replace(next);
        if (next.chatId) await loadTurns(next.chatId,controller.signal);
      } catch {
        if (!controller.signal.aborted) setError('customPageChat.loadError');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };

    void load();
    return () => { alive.current = false; controller.abort(); };
  }, [workspaceId,pageId,instanceId,target.chatId,replace,loadTurns,retry]);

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
          setError('customPageChat.generationError');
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
          autoPreview.current = true;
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

  const send = async (input: string, model: string): Promise<boolean> => {
    const text = input.trim();
    if (!text || !model || locked.current || draft.pending || blocked) return false;
    repairs.current = 0;
    setError(''); setWorking(true);
    try {
      let chatId = current.current.chatId;
      if (!chatId) {
        const chat = await agentApi<Named>(workspaceId,'objects/chat','POST',{
          name:t('workerPlatform.customPage'),workspaceAccess:false,pageBuilderId:pageId,
        });
        chatId = chat.id;
      }
      await persist({...current.current,chatId,model,conversationVersion:1,
        pending:{id:uuid(),prompt:text,model}});
      return true;
    } catch (e) {
      setError(e instanceof AgentError && e.code === 'worker_conflict' ? 'workerPlatform.draftConflict' : 'customPageChat.generationError');
      return false;
    } finally { setWorking(false); }
  };

  const repairDraft = async (diagnostic: string) => {
    const snapshot = current.current, source = packageFrom(snapshot.source);
    if (!source || !snapshot.model || repairing.current || repairs.current >= MAX_WORKER_REPAIRS) return false;
    repairing.current = true; repairs.current++;
    try {
      const value = await repairWorker(workspaceId,snapshot.model,'customPage','page',source,diagnostic);
      const next = packageFrom(JSON.stringify(value));
      if (!alive.current || !next || signature(current.current) !== signature(snapshot)) return false;
      autoPreview.current = true;
      await persist(revisedDraft(snapshot,next,snapshot.prompt));
      invalidatePreview();
      return true;
    } catch { return false; }
    finally { repairing.current = false; }
  };

  const buildPreview = async () => {
    if (!pkg || !previewReady || locked.current || draft.pending) return;
    if (!confirmWorkerProfilePreview(pkg.manifest.users,key=>workerLabel(t,key))) return;
    setBuilding(true); setError('');
    try {
      if (dirty) await persist(current.current);
      const next = current.current;
      const result = await retryWorkerRequest(() => agentApi<{ id: string }>(workspaceId,'workers/previews','POST',{
        package:pkg,targetType:'page',targetId:pageId,placement:'page',bindings:next.bindings,
        configuration:{pages:next.pages,properties:next.properties},confirmUsers:!!pkg.manifest.users,
      }), () => alive.current && signature(current.current)===signature(next), ['cloud_unavailable','worker_runner_unavailable']);

      setPreview({id:result.id,signature:signature(next),size:'desktop'});
      builder?.setPreview({workspaceId,pageId,id:result.id,size:'desktop'});
    } catch (error) {
      if (!(isWorkerBuildError(error) && await repairDraft(workerBuildDiagnostic(error))))
        setError('customPageChat.previewError');
    }
    finally { setBuilding(false); }
  };

  useEffect(() => {
    if (!autoPreview.current || !previewReady || loading || saving || working || building || draft.pending) return;
    autoPreview.current = false;
    if (pkg?.manifest.users) return;
    void buildPreview();
    // Preview the next generated revision after its bindings are ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft,previewReady,loading,saving,working,building]);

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
        await updatePageExtraIfUnchanged(workspaceId,pageId,expected,extra);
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

  const controls = <>
        {loading && <p role='status'>{t('workerPlatform.loading')}</p>}
        {blocked && <div className='mt-3 flex flex-col gap-2'>
          <p role='alert' className='text-sm text-text-error'>{t('customPageChat.seedUnavailable')}</p>
          <Button variant='outline' disabled={saving} onClick={() => void startFresh()}>{t('workerPlatform.startOver')}</Button>
        </div>}
        {!loading && !blocked && <details className='mt-3 text-sm'>
          <summary className='cursor-pointer text-text-secondary'>{t('workerRecovery.settings')}</summary>
          <div className='mt-3 flex flex-col gap-3'>
          {pkg && <details onToggle={event=>setFilesOpen(event.currentTarget.open)}><summary className='cursor-pointer'>{t('workerRecovery.files')}</summary>
            {filesOpen && <WorkerFiles files={pkg.files} entry={pkg.manifest.entry} disabled={disabled} onChange={files => {
              if (!disabled) change({...draft,source:JSON.stringify({...pkg,files})});
            }} />}
          </details>}
          <details onToggle={event => {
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
          </details>
          </div>
        </details>}
        {pkg && <section className='mt-4 flex flex-col gap-3 rounded-lg border border-border-primary p-3'>
          <h3 className='font-medium'>{t('workerPlatform.generatedDraftReady',{name:pkg.manifest.name})}</h3>
          {(Object.keys(pkg.manifest.databases).length > 0 || Object.keys(pkg.manifest.pages ?? {}).length > 0) &&
            <details open={!previewReady}><summary className='cursor-pointer text-sm text-text-secondary'>{t('workerRecovery.connections')}</summary>
          {Object.entries(pkg.manifest.databases).map(([key,access]) => <div key={key} className='flex flex-col gap-1 text-sm'>
            <span>{key} · {workerLabel(t,'workerPlatform.' + access)}</span>
            <WorkerResourcePicker workspaceId={workspaceId} type='database' value={draft.bindings[key] ?? ''} disabled={disabled}
              onChange={value => change({...draft,bindings:{...draft.bindings,[key]:value},properties:{...draft.properties,[key]:{}}})} />
            {draft.bindings[key] && pkg.manifest.properties?.[key] && <WorkerPropertyMapping workspaceId={workspaceId}
              databaseId={draft.bindings[key]} pageId={pageId} properties={pkg.manifest.properties[key]} value={draft.properties[key] ?? {}}
              disabled={disabled} onChange={value => {
                if (JSON.stringify(value) !== JSON.stringify(current.current.properties[key] ?? {}))
                  change({...current.current,properties:{...current.current.properties,[key]:value}});
              }} />}
          </div>)}
          {Object.entries(pkg.manifest.pages ?? {}).map(([key,access]) => <div key={key} className='flex flex-col gap-1 text-sm'>
            <span>{key} · {workerLabel(t,'workerPlatform.' + access)}</span>
            <WorkerResourcePicker workspaceId={workspaceId} type='page' value={draft.pages[key] ?? ''} disabled={disabled}
              onChange={value => change({...draft,pages:{...draft.pages,[key]:value}})} />
          </div>)}
            </details>}
          <p className='text-xs text-text-secondary'>{t('workerPlatform.previewNotice')}</p>
          <Button type='button' variant='outline' disabled={disabled || !previewReady} onClick={() => void buildPreview()}>
            {t(building ? 'workerPlatform.previewingDraft' : 'workerPlatform.previewDraft')}
          </Button>
          {activePreview && preview && <WorkerFrame workspaceId={workspaceId} instanceId={preview.id} kind='customPage'
            targetId={pageId} placement='page' preview onRuntimeError={diagnostic => {
              invalidatePreview();
              void repairDraft(diagnostic).then(ok => { if (!ok) setError('customPageChat.previewError'); });
            }} />}
          {activePreview && <div className='flex flex-wrap gap-2'>
            {(['desktop','mobile'] as const).map(size => <Button key={size} size='sm'
              variant={preview?.size === size ? 'outline' : 'ghost'} aria-pressed={preview?.size === size} onClick={() => {
                if (!preview) return;
                setPreview({...preview,size}); builder?.setPreview({workspaceId,pageId,id:preview.id,size});
              }}>{workerLabel(t,'workerPlatform.' + size)}</Button>)}
            <Button type='button' disabled={disabled} onClick={() => setConfirm(true)}>{t('customPageChat.publish')}</Button>
          </div>}
        </section>}
        {error && <div role='alert' className='mt-3 flex flex-col gap-2 text-sm text-text-error'>
          <span>{workerLabel(t,error)}</span>
          {(draft.pending || error === 'customPageChat.loadError' || error === 'workerPlatform.draftConflict' || autoSaveFailed.current) &&
            <Button variant='outline' onClick={() => {
              if (dirty && !window.confirm(t('workerPlatform.restoreDraftNotice'))) return;
              setBlocked(false); setDirty(false); setRetry(value => value + 1);
            }}>
              {t('workerPlatform.retry')}
            </Button>}
        </div>}
  </>;

  return <ChatSidePanel direction={i18n.dir()} label={t('workerPlatform.customPage')} testId='custom-page-builder'>
      <ChatPanelHeader>
        <div className='flex min-w-0 items-center gap-2'>
          <ChatPanelMark />
          <h2 className='truncate text-base font-medium'>{t('workerPlatform.customPage')}</h2>
        </div>
        <Button type='button' size='icon' variant='ghost' disabled={saving || building || publishing}
          aria-label={t('button.close')} onClick={() => void close()}><X size={20} /></Button>
      </ChatPanelHeader>
      {!loading && !blocked && <div className='flex min-h-0 flex-1 flex-col'>
        <ComponentBuilderChat workspace={workspaceId} chatId={draft.chatId}
          builder={{pageId,kind:'customPage',placement:'page',intro:t('customPageChat.intro'),result:pkg ? controls : undefined,
            onSend:send,disabled,pending:Boolean(draft.pending),refreshKey:String(draft.pending?.id ?? '')}} />
      </div>}
      {(!pkg || loading || blocked) && <div className='min-h-0 max-h-[45%] shrink-0 overflow-y-auto border-t border-border-primary p-4'>
        {controls}
      </div>}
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
