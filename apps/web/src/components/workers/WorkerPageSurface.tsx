import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { executeAPIVoidRequest, getAxios, type APIResponse } from '@/application/services/js-services/http/core';
import type { LoadViewMeta } from '@/application/types';
import { Button } from '@/components/ui/button';

import { WorkerFrame } from './WorkerFrame';
import { WorkerPicker } from './WorkerPicker';

export function WorkerPageSurface({ workspaceId, viewId, initialInstanceId, readOnly, canWrite,
  loadViewMeta, onRendered, children }: {
  workspaceId: string; viewId: string; initialInstanceId?: string; readOnly: boolean; canWrite?: boolean;
  loadViewMeta?: LoadViewMeta; onRendered?: () => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  const [instanceId,setInstanceId] = useState(initialInstanceId);
  const [open,setOpen] = useState(false);
  const [saving,setSaving] = useState(false);

  useEffect(() => { setInstanceId(initialInstanceId); }, [initialInstanceId]);
  useEffect(() => { if (instanceId) onRendered?.(); }, [instanceId,onRendered]);

  const save = async (next?: string) => {
    if (readOnly || canWrite !== true || !loadViewMeta || saving) throw new Error('unavailable');
    setSaving(true);
    try {
      const current = await loadViewMeta(viewId,undefined,{ authoritative:true });
      if (!current || current.view_id !== viewId || current.is_locked) throw new Error('changed');
      const storedInstanceId = current.extra?.hambaft_worker_page_v1?.instanceId;
      // A previous request may have committed even if its response was lost.
      if (storedInstanceId === next) { setInstanceId(next); return; }
      if (storedInstanceId !== instanceId) throw new Error('changed');
      const expected = { ...(current.extra ?? {}) };
      const extra = { ...expected };
      if (next) extra.hambaft_worker_page_v1 = { instanceId:next };
      else delete extra.hambaft_worker_page_v1;
      const url = '/api/workspace/' + workspaceId + '/page-view/' + viewId + '/update-extra-if-unchanged';
      await executeAPIVoidRequest(() => getAxios()?.post<APIResponse>(url,{expected_extra:expected,extra}));
      setInstanceId(next);
    } finally { setSaving(false); }
  };

  const choose = () => {
    if (window.confirm(t('workerPlatform.pageModeNotice'))) setOpen(true);
  };
  return <div className='flex w-full flex-col items-center'>
    {!readOnly && canWrite === true && loadViewMeta && <div className='flex w-full justify-end gap-2'>
      <Button type='button' variant='ghost' size='sm' disabled={saving} onClick={choose}>
        {t(instanceId ? 'workerPlatform.replace' : 'workerPlatform.customPage')}
      </Button>
      {instanceId && <Button type='button' variant='ghost' size='sm' disabled={saving} onClick={() => {
        if (window.confirm(t('workerPlatform.restoreNotice')))
          void save().catch(() => toast.error(t('workerPlatform.unavailable')));
      }}>{t('workerPlatform.restorePage')}</Button>}
    </div>}
    {instanceId ? <WorkerFrame workspaceId={workspaceId} instanceId={instanceId} kind='customPage' targetId={viewId} placement='page'
      readOnly={readOnly || canWrite !== true} /> : children}
    {open && <WorkerPicker open={open} onClose={() => setOpen(false)} workspaceId={workspaceId}
      kind='customPage' targetType='page' targetId={viewId} onCreated={id => save(id)} />}
  </div>;
}
