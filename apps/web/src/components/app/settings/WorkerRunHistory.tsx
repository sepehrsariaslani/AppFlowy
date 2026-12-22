import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { toIntlLocale } from '@/i18n/intl-locale';

import { SettingsSection } from './billing/SettingsPanelShell';

type RunSummary = {
  id: string; worker_id: string; version: number; status: string; created_at: string; finished_at: string | null;
};
type RunDetail = RunSummary & { result: unknown; logs: unknown[] };
type WorkerName = { id: string; name: string };

function runTime(value: string, locale: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
}

export function WorkerRunHistory({ workspaceId, workers }: { workspaceId: string; workers: WorkerName[] }) {
  const { t, i18n } = useTranslation();
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState<RunDetail>();
  const [detailState, setDetailState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [detailRevision, setDetailRevision] = useState(0);
  const locale = toIntlLocale(i18n?.resolvedLanguage ?? i18n?.language);

  useEffect(() => {
    const controller = new AbortController();

    setState('loading');
    void agentApi<RunSummary[]>(workspaceId, 'workers/runs/summary', 'GET', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setRuns(data); setState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [workspaceId, revision]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();

    setDetail(undefined); setDetailState('loading');
    void agentApi<RunDetail>(workspaceId, `workers/runs/${encodeURIComponent(selected)}`, 'GET', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setDetail(data); setDetailState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setDetailState('error'); });
    return () => controller.abort();
  }, [workspaceId, selected, detailRevision]);

  const statusText = (status: string) => t(`workerHistory.${
    ['running', 'completed', 'uncertain', 'rate_limited'].includes(status) ? status : 'unknown'
  }`);

  return <SettingsSection title={t('workerHistory.title')}>
    <div className='flex flex-wrap items-start justify-between gap-3'>
      <p className='text-sm text-text-secondary'>{t('workerHistory.description')}</p>
      <Button variant='outline' size='sm' onClick={() => setRevision(n => n + 1)} disabled={state === 'loading'}>
        {t('workerHistory.refresh')}
      </Button>
    </div>
    {state === 'loading' && <p role='status' className='text-sm text-text-secondary'>{t('workerHistory.loading')}</p>}
    {state === 'error' && <p role='alert' className='text-sm text-text-secondary'>{t('workerHistory.loadError')}</p>}
    {state === 'ready' && (runs.length ? <div className='overflow-x-auto rounded-md border border-border-primary'>
      <table className='w-full text-start text-sm'>
        <thead className='border-b border-border-primary text-text-secondary'><tr>
          {['worker', 'status', 'time', 'details'].map(key => <th key={key} scope='col' className='px-3 py-2 text-start font-medium'>
            {t(`workerHistory.${key}`)}
          </th>)}
        </tr></thead>
        <tbody>{runs.map(run => <tr key={run.id} className='border-b border-border-primary last:border-0'>
          <td className='px-3 py-3 text-text-primary'><bdi>{workers.find(w => w.id === run.worker_id)?.name ?? run.worker_id}</bdi>
            <span className='ms-2 text-text-secondary'>{t('workerHistory.version', { version: run.version })}</span></td>
          <td className='px-3 py-3 text-text-secondary'>{statusText(run.status)}</td>
          <td className='whitespace-nowrap px-3 py-3 text-text-secondary'>{runTime(run.created_at, locale)}</td>
          <td className='px-3 py-3'><Button variant='ghost' size='sm' onClick={() => {
            setDetail(undefined); setDetailState('loading'); setSelected(run.id);
          }}>
            {t('workerHistory.details')}
          </Button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className='rounded-md border border-border-primary p-4 text-sm text-text-secondary'>{t('workerHistory.empty')}</p>)}
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(undefined); }}>
      <DialogContent className='max-h-[85dvh] overflow-y-auto'>
        <DialogTitle>{t('workerHistory.details')}</DialogTitle>
        <DialogDescription>{t('workerHistory.detailDescription')}</DialogDescription>
        {detailState === 'loading' && <p role='status'>{t('workerHistory.loading')}</p>}
        {detailState === 'error' && <p role='alert'>{t('workerHistory.loadError')}</p>}
        {detailState === 'ready' && detail && detail.id === selected && <>
          <p className='text-sm text-text-secondary'>{statusText(detail.status)} · {runTime(detail.created_at, locale)}</p>
          <h3 className='text-sm font-medium text-text-primary'>{t('workerHistory.result')}</h3>
          <pre dir='ltr' className='max-h-64 overflow-auto rounded-md border border-border-primary p-3 text-start text-xs text-text-primary'>
            {JSON.stringify(detail.result ?? null, null, 2)}
          </pre>
          <h3 className='text-sm font-medium text-text-primary'>{t('workerHistory.logs')}</h3>
          <pre dir='ltr' className='max-h-64 overflow-auto rounded-md border border-border-primary p-3 text-start text-xs text-text-primary'>
            {JSON.stringify(detail.logs ?? [], null, 2)}
          </pre>
        </>}
        <Button variant='outline' size='sm' disabled={detailState === 'loading'} onClick={() => setDetailRevision(n => n + 1)}>
          {t('workerHistory.refresh')}
        </Button>
      </DialogContent>
    </Dialog>
  </SettingsSection>;
}
