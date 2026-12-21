import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { Grid } from '@/components/database/grid';

import { WorkerFrame } from './WorkerFrame';

export function WorkerGrid({ viewId, history = false }: { viewId: string; history?: boolean }) {
  const { t } = useTranslation();
  const { workspaceId, loadViewMeta, readOnly } = useDatabaseContext();
  const database = useDatabase();
  const databaseId = database?.get(YjsDatabaseKey.id) as string | undefined;
  const [meta, setMeta] = useState<{ viewId: string; instanceId?: string; failed?: boolean }>();

  useEffect(() => {
    let current = true;
    if (history || !loadViewMeta) return;

    const accept = (view: Awaited<ReturnType<typeof loadViewMeta>>) => {
      if (!current) return;
      const marker = view?.extra?.hambaft_worker_view_v1;
      setMeta({ viewId, instanceId: marker?.instanceId });
    };

    loadViewMeta(viewId, accept).then(accept, () => {
      if (current) setMeta({ viewId, failed: true });
    });
    return () => { current = false; };
  }, [viewId, loadViewMeta, history]);

  if (history || !loadViewMeta) return <Grid />;
  if (meta?.viewId !== viewId) return <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>;
  // A native grid remains available when metadata cannot be loaded.
  if (!meta.instanceId || !databaseId) return <Grid />;
  return <WorkerFrame workspaceId={workspaceId} instanceId={meta.instanceId} kind='customView'
    targetId={databaseId} placement='view' readOnly={readOnly} />;
}
