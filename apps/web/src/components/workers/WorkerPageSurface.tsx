import { useContext, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { executeAPIVoidRequest, getAxios, type APIResponse } from '@/application/services/js-services/http/core';
import type { LoadViewMeta } from '@/application/types';
import { AppNavigationContext } from '@/components/app/contexts/AppNavigationContext';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

import { WorkerFrame } from './WorkerFrame';
import { WorkerPicker } from './WorkerPicker';
import { useCustomPageBuilder } from './CustomPageBuilderContext';

export function WorkerPageSurface({ workspaceId, viewId, initialInstanceId, readOnly, canWrite,
  loadViewMeta, onRendered, children }: {
  workspaceId: string; viewId: string; initialInstanceId?: string; readOnly: boolean; canWrite?: boolean;
  loadViewMeta?: LoadViewMeta; onRendered?: () => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  const builder = useCustomPageBuilder();
  const navigation = useContext(AppNavigationContext);
  const operations = useContext(AppOperationsContext);
  const preview = builder?.preview?.workspaceId === workspaceId && builder.preview.pageId === viewId ? builder.preview : undefined;
  const [instanceId,setInstanceId] = useState(initialInstanceId);
  const [open,setOpen] = useState(false);
  const [libraryOpen,setLibraryOpen] = useState(false);
  const [saving,setSaving] = useState(false);
  const [confirmation,setConfirmation] = useState<'choose' | 'library' | 'restore' | null>(null);

  useEffect(() => { setInstanceId(initialInstanceId); }, [initialInstanceId]);
  useEffect(() => { if (instanceId) onRendered?.(); }, [instanceId,onRendered]);
  useEffect(() => {
    const installed = builder?.installed;

    if (installed?.workspaceId === workspaceId && installed.pageId === viewId) setInstanceId(installed.instanceId);
  }, [builder?.installed,workspaceId,viewId]);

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

  return <div className='flex w-full flex-col items-center'>
    {!readOnly && canWrite === true && loadViewMeta && <div className='flex w-full justify-end gap-2'>
      <Button type='button' variant='ghost' size='sm' disabled={saving} onClick={() => setConfirmation('choose')}>
        {t(instanceId ? 'customPageChat.edit' : 'workerPlatform.customPage')}
      </Button>
      <Button type='button' variant='ghost' size='sm' disabled={saving} onClick={() => setConfirmation('library')}>
        {t('customPageChat.chooseExisting')}
      </Button>
      {instanceId && <Button type='button' variant='ghost' size='sm' disabled={saving}
        onClick={() => setConfirmation('restore')}>{t('workerPlatform.restorePage')}</Button>}
    </div>}
    <AlertDialog open={confirmation !== null} onOpenChange={value => { if (!value) setConfirmation(null); }}>
      <AlertDialogContent>
        <AlertDialogTitle>{t(confirmation === 'restore' ? 'workerPlatform.restorePage' :
          confirmation === 'library' ? 'customPageChat.chooseExisting' : 'workerPlatform.customPage')}</AlertDialogTitle>
        <AlertDialogDescription>{t(confirmation === 'restore' ? 'workerPlatform.restoreNotice' : confirmation === 'library' ? 'workerPlatform.consent' :
          instanceId ? 'customPageChat.editNotice' : 'workerPlatform.pageModeNotice')}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('button.cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={() => {
            const action = confirmation;

            setConfirmation(null);
            if (action === 'choose') {
              if (!builder) setOpen(true);
              else {
                navigation?.closePageModal?.();
                void (operations?.toView(viewId) ?? Promise.resolve()).then(() =>
                  builder.open({workspaceId,pageId:viewId,instanceId})).catch(() => toast.error(t('workerPlatform.unavailable')));
              }
            }

            if (action === 'library') setLibraryOpen(true);
            if (action === 'restore') void save().catch(() => toast.error(t('workerPlatform.unavailable')));
          }}>{t('button.confirm')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <div className='w-full' hidden={Boolean(preview)}>
      {instanceId ? <WorkerFrame workspaceId={workspaceId} instanceId={instanceId} kind='customPage' targetId={viewId} placement='page'
        readOnly={readOnly || canWrite !== true} /> : children}
    </div>
    {preview && <div className={preview.size === 'mobile' ? 'mx-auto w-full max-w-[390px]' : 'w-full'}>
      <WorkerFrame workspaceId={workspaceId} instanceId={preview.id} kind='customPage' targetId={viewId}
        placement='page' preview readOnly />
    </div>}
    {open && <WorkerPicker open={open} onClose={() => setOpen(false)} workspaceId={workspaceId}
      kind='customPage' targetType='page' targetId={viewId} onCreated={id => save(id)} />}
    {libraryOpen && <WorkerPicker open libraryOnly onClose={() => setLibraryOpen(false)} workspaceId={workspaceId}
      kind='customPage' targetType='page' targetId={viewId} onCreated={id => save(id)} />}
  </div>;
}
