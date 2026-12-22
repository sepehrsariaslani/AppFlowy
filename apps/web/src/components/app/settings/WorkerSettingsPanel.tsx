import { ArrowLeft, Plus, Settings2, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { WorkerStudioSurface } from '@/components/workers/WorkerStudioDialog';

import { SettingsSection } from './billing/SettingsPanelShell';
import { WorkerRunHistory } from './WorkerRunHistory';

interface WorkerSettingsPanelProps {
  workspaceId: string;
  onManageAIAccount: () => void;
  onClose?: () => void;
  visible?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onDetailChange?: (detail: boolean) => void;
}

type Worker = { id: string; name: string; kind: string; current_version: number; shared: boolean; can_manage: boolean;
  is_owner?:boolean; can_read_source?:boolean; project_id?:string | null; project_name?:string | null; project_version?:number | null };
type Job = { id: string; worker_id: string; enabled: boolean; kind: string; last_error: string | null; admin_paused: boolean };

export function WorkerSettingsPanel({ workspaceId, onManageAIAccount, onClose, onDirtyChange, onDetailChange, visible = true }: WorkerSettingsPanelProps) {
  const { t, i18n } = useTranslation();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [resolvedWorkspace, setResolvedWorkspace] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pending, setPending] = useState('');
  const [query, setQuery] = useState('');
  const [adminAccess, setAdminAccess] = useState<'loading' | 'allowed' | 'denied' | 'error'>('loading');
  const [adminRevision, setAdminRevision] = useState(0);
  const [creationAccess, setCreationAccess] = useState<'loading'|'allowed'|'denied'|'error'>('loading');
  const [creationRevision, setCreationRevision] = useState(0);
  const [view, setView] = useState<'overview' | 'studio' | 'admin'>('overview');
  const [editor, setEditor] = useState<{ workerId?: string; revision: number }>();
  const editorDirty = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const workerList = useRef<HTMLElement>(null);
  const previousView = useRef(view);
  const lastWorker = useRef<string>();
  const openEditor = (workerId?: string, reset = false) => {
    if (!workerId && creationAccess !== 'allowed' && (!editor || reset)) return;
    if (!editor || editor.workerId !== workerId || reset) {
      if (editorDirty.current && !window.confirm(t('workerSettings.replaceEditorNotice'))) return;
      editorDirty.current = false;
      onDirtyChange?.(false);
      setEditor({ workerId, revision: (editor?.revision ?? 0) + 1 });
    }

    setView('studio');
  };

  useEffect(() => { onDetailChange?.(view === 'studio'); }, [view, onDetailChange]);
  useEffect(() => {
    const previous = previousView.current;

    previousView.current = view;
    if (view === 'studio' && previous !== 'studio') heading.current?.focus();
    if (view === 'overview' && previous === 'studio') {
      const button = Array.from(workerList.current?.querySelectorAll<HTMLButtonElement>('[data-worker-id]') ?? [])
        .find(item => item.dataset.workerId === lastWorker.current);

      (button ?? heading.current)?.focus();
    }
  }, [view]);

  const refresh = useCallback(async (signal?: AbortSignal, background = false) => {
    if (!background) setState('loading');
    try {
      const [definitions, scheduled] = await Promise.all([
        agentApi<Worker[]>(workspaceId, 'workers/definitions', 'GET', undefined, signal),
        agentApi<Job[]>(workspaceId, 'workers/jobs', 'GET', undefined, signal),
      ]);

      if (signal?.aborted) return;
      setWorkers(definitions); setJobs(scheduled); setResolvedWorkspace(workspaceId); setState('ready');
    } catch {
      if (!signal?.aborted) setState('error');
    }
  }, [workspaceId]);

  useEffect(() => {
    const controller = new AbortController();

    void refresh(controller.signal);
    const onFocus = () => void refresh(controller.signal);

    window.addEventListener('focus', onFocus);
    return () => { controller.abort(); window.removeEventListener('focus', onFocus); };
  }, [refresh]);
  useEffect(() => {
    if (view === 'overview' && editor) void refresh(undefined, true);
  }, [view, editor, refresh]);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();

    setCreationAccess('loading');
    void agentApi<{ canCreate: boolean }>(workspaceId, 'workers/creation-access', 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setCreationAccess(result.canCreate === true ? 'allowed' : 'denied'); })
      .catch(() => { if (!controller.signal.aborted) setCreationAccess('error'); });
    const refreshAccess = () => setCreationRevision(n => n + 1);

    window.addEventListener('focus', refreshAccess);
    return () => { controller.abort(); window.removeEventListener('focus', refreshAccess); };
  }, [workspaceId, visible, view, creationRevision]);
  useEffect(() => {
    const controller = new AbortController();

    setAdminAccess('loading');
    void agentApi(workspaceId, 'workers/workspace-admin/access', 'GET', undefined, controller.signal)
      .then(() => { if (!controller.signal.aborted) setAdminAccess('allowed'); })
      .catch(error => {
        if (!controller.signal.aborted) setAdminAccess(error instanceof Error && error.message === 'access_denied' ? 'denied' : 'error');
      });
    return () => controller.abort();
  }, [workspaceId, adminRevision]);
  const toggleJob = async (job: Job) => {
    if (pending || (!job.enabled && !window.confirm(t('workerPlatform.jobConsent')))) return;
    setPending(job.id);
    try {
      await agentApi(workspaceId, `workers/jobs/${encodeURIComponent(job.id)}`, 'POST', {
        enabled: !job.enabled, ...(!job.enabled ? { consent: true } : {}),
      });
      await refresh();
    } catch { setState('error'); } finally { setPending(''); }
  };

  const matching = workers.filter(worker => [worker.name,worker.project_name ?? '']
    .some(name => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const seenProjects = new Set<string>();
  const visibleWorkers = matching.flatMap(worker => {
    if (!worker.project_id) return [worker];
    if (seenProjects.has(worker.project_id)) return [];
    seenProjects.add(worker.project_id);
    return [{...worker,name:worker.project_name ?? worker.name,kind:'project',
      current_version:worker.project_version ?? worker.current_version}];
  });
  const selectedWorker = resolvedWorkspace === workspaceId
    ? workers.find(worker => worker.id === editor?.workerId) : undefined;

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden' data-testid='worker-settings-panel'>
      <header className='border-b border-border-primary px-4 pb-4 pt-5 md:px-8 md:pt-6'>
        <div className='mx-auto w-full max-w-[90rem]'>
        {view !== 'overview' && <Button variant='ghost' size='sm' className='mb-3 -ms-2'
          onClick={() => setView('overview')}>
          <ArrowLeft aria-hidden='true' className='h-4 w-4 rtl:rotate-180' /> {t('workerSettings.backToWorkers')}
        </Button>}
        <div className='flex flex-wrap items-start justify-between gap-4'>
          <div className='min-w-0'>
            <h2 id='worker-settings-title' ref={heading} tabIndex={-1}
              className='text-2xl font-semibold text-text-primary outline-none md:text-3xl'>
              {view === 'overview' ? t('workerSettings.title') : view === 'admin' ? t('workerSettings.adminTab')
                : editor?.workerId ? t('workerSettings.detailTitle', {
                  name: workers.find(worker => worker.id === editor.workerId)?.project_name ??
                    workers.find(worker => worker.id === editor.workerId)?.name ?? '',
                }) : t('workerSettings.createWorker')}
            </h2>
            <p className='mt-1 max-w-3xl text-sm leading-6 text-text-secondary'>
              {t(view === 'overview' ? 'workerSettings.description' : 'workerSettings.detailDescription')}
            </p>
          </div>
          <div className='flex items-center gap-2'>
            {view === 'overview' && <>
              {adminAccess === 'allowed' && <Button variant='outline' onClick={() => setView('admin')}>
                {t('workerSettings.adminTab')}
              </Button>}
              <Button disabled={creationAccess !== 'allowed'} onClick={() => openEditor(undefined, true)} className='shrink-0'>
                <Plus aria-hidden='true' className='h-4 w-4' /> {t('workerSettings.createWorker')}
              </Button>
            </>}
            {onClose && <Button variant='ghost' size='icon' className={view === 'studio' ? 'inline-flex' : 'hidden md:inline-flex'}
              aria-label={t('workerSettings.closeSettings')} onClick={onClose}><X aria-hidden='true' className='h-4 w-4' /></Button>}
          </div>
        </div>
        {view === 'studio' && selectedWorker && <dl className='mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-secondary'>
          <div className='flex gap-2'><dt>{t('workerSettings.type')}</dt>
            <dd className='font-medium text-text-primary'>{t(selectedWorker.project_id ? 'workerProjects.project' : `workerPlatform.${selectedWorker.kind}`)}</dd></div>
          <div className='flex gap-2'><dt>{t('workerSettings.version')}</dt>
            <dd className='font-medium text-text-primary'>
              {new Intl.NumberFormat(i18n?.language || 'en').format(selectedWorker.project_version ?? selectedWorker.current_version)}
            </dd></div>
          <div className='flex gap-2'><dt>{t('workerSettings.access')}</dt>
            <dd className='font-medium text-text-primary'>{t((selectedWorker.is_owner ?? selectedWorker.can_manage)
              ? 'workerSettings.owner' : selectedWorker.can_manage ? 'workerProjects.memberManage' : 'workerSettings.sharedWithYou')}</dd></div>
        </dl>}
        </div>
      </header>
      {creationAccess === 'denied' && <p role='status' className='px-4 py-2 text-sm text-text-secondary md:px-8'>{t('workerCreation.denied')}</p>}
      {creationAccess === 'error' && <div role='alert' className='flex items-center gap-2 px-4 py-2 text-sm text-text-secondary md:px-8'>
        {t('workerCreation.loadError')} <Button variant='outline' size='sm' onClick={() => setCreationRevision(n => n + 1)}>{t('workerPlatform.retry')}</Button>
      </div>}
      <div className='flex min-h-0 flex-1 flex-col'>
        {view === 'overview' && <section ref={workerList} className='appflowy-scroller h-full overflow-y-auto px-4 py-6 md:px-8'>
          <div className='mx-auto flex w-full max-w-[90rem] flex-col gap-7'>
          <SettingsSection title={t('workerSettings.myWorkers')}>
            <p className='text-sm text-text-secondary'>{t('workerSettings.listDescription')}</p>
            <input aria-label={t('workerSettings.search')} value={query} onChange={event => setQuery(event.target.value)}
              placeholder={t('workerSettings.search')} className='w-full max-w-sm rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary' />
            {state === 'loading' && <p role='status' className='text-sm text-text-secondary'>{t('workerSettings.loading')}</p>}
            {state === 'error' && <div role='alert' className='flex flex-wrap items-center gap-3 text-sm text-text-secondary'>
              {t('workerSettings.loadError')} <Button variant='outline' onClick={() => void refresh()}>{t('workerPlatform.retry')}</Button>
            </div>}
            {state === 'ready' && (visibleWorkers.length ? <div className='overflow-x-auto rounded-md border border-border-primary'>
              <table className='w-full text-start text-sm max-md:block'>
                <thead className='border-b border-border-primary text-text-secondary max-md:sr-only'><tr>
                  <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.name')}</th>
                  <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.type')}</th>
                  <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.version')}</th>
                  <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.access')}</th>
                  <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.manage')}</th>
                </tr></thead>
                <tbody className='max-md:block'>{visibleWorkers.map(worker => <tr key={worker.id} className='border-b border-border-primary last:border-0 max-md:grid max-md:grid-cols-2 max-md:gap-x-3 max-md:p-3'>
                  <td className='px-3 py-3 font-medium text-text-primary max-md:col-span-2 max-md:px-0 max-md:py-1'><bdi>{worker.name}</bdi></td>
                  <td className='px-3 py-3 text-text-secondary max-md:px-0 max-md:py-1'>
                    <span className='hidden text-xs md:hidden max-md:block'>{t('workerSettings.type')}</span>
                    {t(worker.project_id ? 'workerProjects.project' : `workerPlatform.${worker.kind}`)}
                  </td>
                  <td className='px-3 py-3 text-text-secondary max-md:px-0 max-md:py-1'>
                    <span className='hidden text-xs max-md:block'>{t('workerSettings.version')}</span>{worker.current_version}
                  </td>
                  <td className='px-3 py-3 text-text-secondary max-md:px-0 max-md:py-1'>
                    <span className='hidden text-xs max-md:block'>{t('workerSettings.access')}</span>
                    {t((worker.is_owner ?? worker.can_manage) ? 'workerSettings.owner' : worker.can_manage ? 'workerProjects.memberManage' : 'workerSettings.sharedWithYou')}
                  </td>
                  <td className='px-3 py-3 max-md:self-end max-md:px-0 max-md:py-1'><Button variant='ghost' size='sm'
                    data-worker-id={worker.id} onClick={() => { lastWorker.current = worker.id; openEditor(worker.id); }}
                    aria-label={t(worker.can_manage && worker.can_read_source!==false ? 'workerSettings.manageWorker' : 'workerProjects.openWorker', { name: worker.name })}>
                    {worker.can_manage && worker.can_read_source!==false && <Settings2 aria-hidden='true' className='h-4 w-4' />}
                    {t(worker.can_manage && worker.can_read_source!==false ? 'workerSettings.settings' : 'workerProjects.openConnection')}
                  </Button></td>
                </tr>)}</tbody>
              </table>
            </div> : <p className='rounded-md border border-border-primary p-4 text-sm text-text-secondary'>
              {t(query.trim() ? 'workerSettings.noMatches' : 'workerSettings.empty')}
            </p>)}
          </SettingsSection>
          {state === 'ready' && jobs.length > 0 && <SettingsSection title={t('workerSettings.scheduledJobs')}>
            <p className='text-sm text-text-secondary'>{t('workerSettings.jobsDescription')}</p>
            <div className='divide-y divide-border-primary rounded-md border border-border-primary'>
              {jobs.map(job => <div key={job.id} className='flex flex-wrap items-center justify-between gap-3 p-3'>
                <div className='min-w-0 text-sm'><div className='font-medium text-text-primary'>
                  <bdi>{workers.find(worker => worker.id === job.worker_id)?.name ?? job.worker_id}</bdi>
                </div><div className='text-text-secondary'>{t(job.admin_paused ? 'workerAdmin.blocked' : job.last_error ? 'workerSettings.jobError' : job.enabled ? 'workerSettings.active' : 'workerSettings.paused')}</div></div>
                <Button variant='outline' disabled={!!pending || job.admin_paused} onClick={() => void toggleJob(job)}>
                  {t(job.enabled ? 'workerPlatform.pause' : 'workerPlatform.resume')}
                </Button>
              </div>)}
            </div>
          </SettingsSection>}
          <WorkerRunHistory key={workspaceId} workspaceId={workspaceId}
            workers={resolvedWorkspace === workspaceId ? workers : []} />
          {adminAccess === 'error' && <div role='alert' className='flex items-center gap-3 text-sm text-text-secondary'>
            {t('workerAdmin.loadError')} <Button variant='outline' onClick={() => setAdminRevision(n => n + 1)}>{t('workerPlatform.retry')}</Button>
          </div>}
          <div className='border-t border-border-primary' />
          <SettingsSection title={t('workerSettings.aiTitle')}>
            <p className='max-w-2xl text-sm leading-6 text-text-secondary'>{t('workerSettings.aiDescription')}</p>
            <div>
              <Button variant='outline' onClick={onManageAIAccount}>
                <Sparkles aria-hidden='true' className='h-4 w-4' />
                {t('workerSettings.manageAIAccount')}
              </Button>
            </div>
          </SettingsSection>
          </div>
        </section>}
        {editor && <div className={view === 'studio' ? 'flex h-full min-h-0 flex-col' : 'hidden'}>
          <WorkerStudioSurface key={editor.revision} workspaceId={workspaceId} workerId={editor.workerId}
            onManageAI={onManageAIAccount} visible={visible && view === 'studio'} onDirtyChange={dirty => { editorDirty.current = dirty; onDirtyChange?.(dirty); }} embedded />
        </div>}
        {adminAccess === 'allowed' && view === 'admin' && <div className='flex h-full min-h-0 flex-col'>
          <WorkerStudioSurface workspaceId={workspaceId} onManageAI={onManageAIAccount} workspaceAdmin embedded />
        </div>}
      </div>
    </div>
  );
}
