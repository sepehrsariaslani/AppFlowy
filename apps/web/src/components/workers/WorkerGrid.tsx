import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { Grid } from '@/components/database/grid';
import { Button } from '@/components/ui/button';

import { WorkerFrame } from './WorkerFrame';

export function WorkerGrid({ viewId, history = false }: { viewId: string; history?: boolean }) {
  const { t } = useTranslation();
  const { workspaceId, loadViewMeta, readOnly } = useDatabaseContext();
  const database = useDatabase();
  const databaseId = database?.get(YjsDatabaseKey.id) as string | undefined;
  const [meta, setMeta] = useState<{ viewId: string; instanceId?: string; failed?: boolean }>();
  const [retry,setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    if (history || !loadViewMeta) return;

    const accept = (view: Awaited<ReturnType<typeof loadViewMeta>>) => {
      if (!current) return;
      if (!view || view.view_id !== viewId) { setMeta({ viewId,failed:true }); return; }
      const marker = view?.extra?.hambaft_worker_view_v1;
      setMeta({ viewId, instanceId: marker?.instanceId });
    };

    loadViewMeta(viewId, accept).then(accept, () => {
      if (current) setMeta({ viewId, failed: true });
    });
    return () => { current = false; };
  }, [viewId, loadViewMeta, history,retry]);

  if (history || !loadViewMeta) return <Grid />;
  if (meta?.viewId !== viewId) return <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>;
  if (meta.failed) return <div role='alert' className='flex items-center gap-2 text-sm text-text-secondary'>
    <span>{t('workerPlatform.unavailable')}</span>
    <Button type='button' variant='ghost' size='sm' onClick={() => { setMeta(undefined); setRetry(value => value + 1); }}>
      {t('workerPlatform.retry')}
    </Button>
  </div>;
  if (!meta.instanceId) return <Grid />;
  if (!databaseId) return <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>;
  return <WorkerFrame workspaceId={workspaceId} instanceId={meta.instanceId} kind='customView'
    targetId={databaseId} placement='view' readOnly={readOnly} />;
}
