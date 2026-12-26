import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

const MIN_HEIGHT = 100;
const MAX_HEIGHT = 10000;
const clampHeight = (height: number) => Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(height)));

export function WorkerBlockResizeHandle({
  instanceId,
  height,
  savedHeight,
  onDraft,
  onCommit,
}: {
  instanceId: string;
  height: number;
  savedHeight?: number;
  onDraft: (height?: number) => void;
  onCommit: (height?: number) => void;
}) {
  const { t } = useTranslation();
  const cleanup = useRef<(() => void) | undefined>();

  useEffect(() => () => cleanup.current?.(), [instanceId, savedHeight]);

  return <div className='flex items-center gap-2' contentEditable={false}>
    <div
      role='separator'
      aria-label={t('workerPlatform.resizeCustomBlock')}
      aria-valuemin={MIN_HEIGHT}
      aria-valuemax={MAX_HEIGHT}
      aria-valuenow={clampHeight(height)}
      aria-orientation='horizontal'
      tabIndex={0}
      className='group flex h-4 min-w-10 flex-1 cursor-row-resize touch-none items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-border-primary'
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        event.stopPropagation();
        onCommit(clampHeight(height + (event.key === 'ArrowDown' ? 20 : -20)));
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        cleanup.current?.();
        const handle = event.currentTarget;
        const { clientY, pointerId } = event;
        let nextHeight = clampHeight(height);

        onDraft(nextHeight);
        try { handle.setPointerCapture(pointerId); } catch { /* Pointer capture can be unavailable in embedded editors. */ }

        const dispose = () => {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', commit);
          handle.removeEventListener('pointercancel', cancel);
          handle.removeEventListener('lostpointercapture', cancel);
          if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
          cleanup.current = undefined;
        };

        const move = (moveEvent: PointerEvent) => {
          nextHeight = clampHeight(height + moveEvent.clientY - clientY);

          onDraft(nextHeight);
        };

        const commit = () => {
          dispose();
          onDraft(undefined);

          onCommit(nextHeight);
        };

        const cancel = () => {
          dispose();

          onDraft(undefined);
        };

        cleanup.current = cancel;
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', commit);
        handle.addEventListener('pointercancel', cancel);
        handle.addEventListener('lostpointercapture', cancel);
      }}
    >
      <span className='h-1 w-12 rounded-full bg-border-primary transition-colors group-hover:bg-text-secondary' />
    </div>
    {savedHeight !== undefined && <Button type='button' variant='ghost' size='sm' onClick={() => onCommit(undefined)}>
      {t('workerPlatform.fitCustomBlockContent')}
    </Button>}
  </div>;
}
