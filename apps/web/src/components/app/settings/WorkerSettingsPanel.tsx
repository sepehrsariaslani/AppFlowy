import { ArrowUpRight, Blocks, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

import { SettingsPanelShell, SettingsSection } from './billing/SettingsPanelShell';
import { WorkerRunHistory } from './WorkerRunHistory';

interface WorkerSettingsPanelProps {
  workspaceId: string;
  onManageAIAccount: () => void;
}

type Worker = { id: string; name: string; kind: string; current_version: number; shared: boolean; can_manage: boolean };
type Job = { id: string; worker_id: string; enabled: boolean; kind: string; last_error: string | null; admin_paused: boolean };

export function WorkerSettingsPanel({ workspaceId, onManageAIAccount }: WorkerSettingsPanelProps) {
  const { t } = useTranslation();
  const studioSearch = new URLSearchParams({ agents: 'agents', workerStudio: '1' });
  const studioUrl = `/app/${encodeURIComponent(workspaceId)}?${studioSearch.toString()}`;
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [resolvedWorkspace, setResolvedWorkspace] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pending, setPending] = useState('');
  const [query, setQuery] = useState('');
  const [adminAccess, setAdminAccess] = useState<'loading' | 'allowed' | 'denied' | 'error'>('loading');
  const [adminRevision, setAdminRevision] = useState(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    setState('loading');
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

  const visibleWorkers = workers.filter(worker => worker.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return (
    <SettingsPanelShell title={t('workerSettings.title')} testId='worker-settings-panel'>
      <SettingsSection title={t('workerSettings.myWorkers')}>
        <p className='text-sm text-text-secondary'>{t('workerSettings.listDescription')}</p>
        <input aria-label={t('workerSettings.search')} value={query} onChange={event => setQuery(event.target.value)}
          placeholder={t('workerSettings.search')} className='w-full max-w-sm rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary' />
        {state === 'loading' && <p role='status' className='text-sm text-text-secondary'>{t('workerSettings.loading')}</p>}
        {state === 'error' && <div role='alert' className='flex flex-wrap items-center gap-3 text-sm text-text-secondary'>
          {t('workerSettings.loadError')} <Button variant='outline' onClick={() => void refresh()}>{t('workerPlatform.retry')}</Button>
        </div>}
        {state === 'ready' && (visibleWorkers.length ? <div className='overflow-x-auto rounded-md border border-border-primary'>
          <table className='w-full text-start text-sm'>
            <thead className='border-b border-border-primary text-text-secondary'><tr>
              <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.name')}</th>
              <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.type')}</th>
              <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.version')}</th>
              <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.access')}</th>
              <th className='px-3 py-2 text-start font-medium'>{t('workerSettings.manage')}</th>
            </tr></thead>
            <tbody>{visibleWorkers.map(worker => <tr key={worker.id} className='border-b border-border-primary last:border-0'>
              <td className='px-3 py-3 font-medium text-text-primary'><bdi>{worker.name}</bdi></td>
              <td className='px-3 py-3 text-text-secondary'>{t(`workerPlatform.${worker.kind}`)}</td>
              <td className='px-3 py-3 text-text-secondary'>{worker.current_version}</td>
              <td className='px-3 py-3 text-text-secondary'>{t(worker.can_manage ? 'workerSettings.owner' : 'workerSettings.sharedWithYou')}</td>
              <td className='px-3 py-3'>{worker.can_manage && <Button asChild variant='ghost' size='sm'>
                <a href={`/app/${encodeURIComponent(workspaceId)}?${new URLSearchParams({
                  agents: 'agents', workerStudio: '1', workerId: worker.id,
                })}`} target='_blank' rel='noopener noreferrer' aria-label={t('workerSettings.manageWorker', { name: worker.name })}>
                  {t('workerSettings.manage')}
                </a>
              </Button>}</td>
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
      {adminAccess === 'allowed' && <SettingsSection title={t('workerAdmin.title')}>
        <p className='text-sm text-text-secondary'>{t('workerAdmin.description')}</p>
        <div><Button asChild variant='outline'>
          <a href={`/app/${encodeURIComponent(workspaceId)}?${new URLSearchParams({ agents: 'agents', workerStudio: '1', workerAdmin: '1' })}`}
            target='_blank' rel='noopener noreferrer'>
            {t('workerAdmin.title')} <ArrowUpRight aria-hidden='true' className='h-4 w-4' />
          </a>
        </Button></div>
      </SettingsSection>}
      {adminAccess === 'error' && <div role='alert' className='flex items-center gap-3 text-sm text-text-secondary'>
        {t('workerAdmin.loadError')} <Button variant='outline' onClick={() => setAdminRevision(n => n + 1)}>{t('workerPlatform.retry')}</Button>
      </div>}
      <div className='border-t border-border-primary' />
      <SettingsSection title={t('workerSettings.studioTitle')}>
        <p className='max-w-2xl text-sm leading-6 text-text-secondary'>{t('workerSettings.studioDescription')}</p>
        <div>
          <Button asChild>
            <a href={studioUrl} target='_blank' rel='noopener noreferrer'>
              <Blocks aria-hidden='true' className='h-4 w-4' />
              {t('workerSettings.openStudio')}
              <ArrowUpRight aria-hidden='true' className='h-4 w-4' />
            </a>
          </Button>
        </div>
      </SettingsSection>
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
    </SettingsPanelShell>
  );
}
