import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

import { WorkerFrame, type WorkerKind, type WorkerPlacement } from './WorkerFrame';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Preview = { name: string; kind: WorkerKind; context: {
  placement: WorkerPlacement; target: { type: 'page' | 'database'; id: string };
} };

export function WorkerPreviewPage() {
  const { workspaceId } = useParams();
  const [search] = useSearchParams();
  return <WorkerPreviewContent workspaceId={workspaceId} previewId={search.get('workerPreview') ?? ''}
    rowId={search.get('rowId') ?? undefined} />;
}

export function WorkerPreviewContent({ workspaceId, previewId, rowId }: {
  workspaceId?: string; previewId: string; rowId?: string;
}) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ key: string; preview?: Preview; expired?: boolean }>();
  const [mobile, setMobile] = useState(false);
  const key = `${workspaceId}/${previewId}/${rowId ?? ''}`;

  useEffect(() => {
    if (!workspaceId || !uuid.test(workspaceId) || !uuid.test(previewId) || (rowId && !uuid.test(rowId))) {
      setResult({ key });
      return;
    }
    const controller = new AbortController();

    void agentApi<Preview>(workspaceId, 'workers/previews/' + previewId, 'GET', undefined, controller.signal).then(preview => {
      if (!controller.signal.aborted) setResult({ key, preview });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, expired: error instanceof AgentError && error.code === 'worker_missing' });
    });
    return () => controller.abort();
  }, [workspaceId, previewId, rowId, key]);

  const current = result?.key === key ? result : undefined;
  const preview = current?.preview;
  const valid = preview && ['customBlock', 'customView', 'customPage'].includes(preview.kind) &&
    ['block', 'view', 'page', 'row'].includes(preview.context?.placement) && uuid.test(preview.context?.target?.id ?? '') &&
    (preview.context.placement !== 'row' || Boolean(rowId));

  return <section className='mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-8'>
    <h1 className='text-lg font-semibold text-text-primary'>{preview?.name ?? t('workerPlatform.preview')}</h1>
    {!current ? <p role='status'>{t('workerPlatform.loading')}</p> : !valid || !workspaceId ?
      <p role='alert'>{t(current.expired ? 'workerPlatform.previewExpired' : 'workerPlatform.unavailable')}</p> : <>
        <p className='text-sm text-text-secondary'>{t('workerPlatform.previewNotice')}</p>
        <div className='flex items-center gap-2'>
          <span className='text-sm text-text-secondary'>{t('workerPlatform.previewSize')}</span>
          <Button size='sm' variant={mobile ? 'ghost' : 'outline'} aria-pressed={!mobile} onClick={() => setMobile(false)}>
            {t('workerPlatform.desktop')}
          </Button>
          <Button size='sm' variant={mobile ? 'outline' : 'ghost'} aria-pressed={mobile} onClick={() => setMobile(true)}>
            {t('workerPlatform.mobile')}
          </Button>
        </div>
        <div className={`mx-auto w-full overflow-hidden rounded-md border border-border-primary ${mobile ? 'max-w-[390px]' : ''}`}>
          <WorkerFrame workspaceId={workspaceId} instanceId={previewId} kind={preview.kind} targetId={preview.context.target.id}
            placement={preview.context.placement} rowId={rowId} preview readOnly />
        </div>
      </>}
  </section>;
}
