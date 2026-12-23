import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { updatePageExtraIfUnchanged } from '@/application/services/js-services/http/page-api';
import { AccessLevel, YjsDatabaseKey } from '@/application/types';
import { Grid } from '@/components/database/grid';
import { Button } from '@/components/ui/button';

import { WorkerFrame } from './WorkerFrame';
import { useCustomBlockBuilder } from './CustomBlockBuilderContext';

export function WorkerGrid({ viewId, history = false }: { viewId: string; history?: boolean }) {
  const { t } = useTranslation();
  const { workspaceId, databasePageId, loadViewMeta, readOnly, canWrite } = useDatabaseContext();
  const builder = useCustomBlockBuilder();
  const database = useDatabase();
  const databaseId = database?.get(YjsDatabaseKey.id) as string | undefined;
  const [meta, setMeta] = useState<{ viewId: string; instanceId?: string; failed?: boolean; locked?: boolean; revision?:number }>();
  const [retry,setRetry] = useState(0);
  const [editingData, setEditingData] = useState(false);

  useEffect(() => { setEditingData(false); }, [viewId]);

  useEffect(() => {
    let current = true;
    if (history || !loadViewMeta) return;

    const accept = (view: Awaited<ReturnType<typeof loadViewMeta>>) => {
      if (!current) return;
      if (!view || view.view_id !== viewId) { setMeta({ viewId,failed:true }); return; }
      const marker = view?.extra?.hambaft_worker_view_v1;
      setMeta({ viewId, instanceId: marker?.instanceId, locked:view.is_locked ||
        (view.access_level !== undefined && view.access_level < AccessLevel.ReadAndWrite) });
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
  const instanceId = meta.instanceId;
  const edit = () => builder?.open({workspaceId,pageId:databasePageId,blockId:'view:' + viewId,
    kind:'customView',targetId:databaseId,placement:'view',instanceId,
    onCreated:async next => {
      const current = await loadViewMeta(viewId,undefined,{authoritative:true});
      if (!current || current.view_id !== viewId || current.is_locked ||
          (current.workspace_id && current.workspace_id !== workspaceId) ||
          (current.access_level !== undefined && current.access_level < AccessLevel.ReadAndWrite)) throw new Error('changed');
      const stored = current.extra?.hambaft_worker_view_v1?.instanceId;
      if (stored === next) {
        setMeta(previous => previous?.viewId === viewId ? {...previous,revision:(previous.revision ?? 0)+1} : previous);
        return;
      }
      if (stored !== instanceId) throw new Error('changed');
      const expected = {...(current.extra ?? {})};
      const extra = {...expected,hambaft_worker_view_v1:{instanceId:next}};
      await updatePageExtraIfUnchanged(workspaceId,viewId,expected,extra);
      setMeta(previous => previous?.viewId === viewId ? {...previous,instanceId:next} : previous);
    }});
  return <div className='flex w-full flex-col'>
    {!readOnly && canWrite === true && !meta.locked && <div className='flex justify-end gap-1'>
      <Button type='button' variant='ghost' size='sm' aria-expanded={editingData}
        onClick={() => setEditingData(value => !value)}>
        {t(editingData ? 'workerPlatform.closeViewData' : 'workerPlatform.editViewData')}
      </Button>
      {builder && <Button type='button' variant='ghost' size='sm' onClick={() => {
        try { edit(); } catch { toast.error(t('workerPlatform.unavailable')); }
      }}>{t('customPageChat.edit')}</Button>}
    </div>}
    <WorkerFrame key={instanceId + ':' + (meta.revision ?? 0)} workspaceId={workspaceId} instanceId={instanceId} kind='customView'
      targetId={databaseId} placement='view' readOnly={readOnly || canWrite !== true || Boolean(meta.locked)}
      refreshData={editingData} />
    {editingData && !readOnly && canWrite === true && !meta.locked && <Grid />}
  </div>;
}
