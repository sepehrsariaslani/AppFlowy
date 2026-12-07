import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AICell, CellProps } from '@/application/database-yjs/cell.type';
import AITextCellActions from '@/components/database/components/cell/ai-text/AITextCellActions';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

export function AITextCell({ cell, style, readOnly, rowId, fieldId, isHovering, wrap }: CellProps<AICell>) {
  const ref = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const { t } = useTranslation();
  const [review, setReview] = useState<{ rowId: string; fieldId: string; names: string[] } | undefined>(undefined);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const inScope = !readOnly && review?.rowId === rowId && review.fieldId === fieldId;

  useEffect(() => {
    if (!inScope && review) setReview(undefined);
  }, [inScope, review]);

  return (
    <div
      style={style}
      ref={ref}
      tabIndex={-1}
      className={cn(wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-nowrap', 'cursor-text select-text')}
    >
      {cell?.data || ''}
      {loading && (
        <div className={'absolute end-1 top-1'}>
          <Progress variant={'primary'} />
        </div>
      )}
      {!readOnly && isHovering && (
        <AITextCellActions cell={cell} rowId={rowId} fieldId={fieldId} loading={loading} setLoading={setLoading}
          onReviewSources={(names, trigger) => {
            returnFocus.current = trigger;
            setReview({ rowId, fieldId, names });
          }}
        />
      )}
      <Dialog open={inScope} onOpenChange={(open) => { if (!open) setReview(undefined); }}>
        {inScope && review && (
          <DialogContent className='whitespace-normal' onClick={(event) => event.stopPropagation()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = returnFocus.current;

              returnFocus.current = null;
              if (trigger?.isConnected) trigger.focus();
              else ref.current?.focus();
            }}>
            <DialogHeader className='pe-10'>
              <DialogTitle>{t('grid.aiCellReviewSources')}</DialogTitle>
              <DialogDescription>{t('grid.aiCellReviewSourcesDescription')}</DialogDescription>
            </DialogHeader>
            {review.names.length ? (
              <ul className='max-h-[45dvh] list-disc overflow-y-auto ps-6 text-sm'>
                {review.names.map((name, index) => <li key={index} className='break-words'><bdi dir='auto'>{name}</bdi></li>)}
              </ul>
            ) : <p className='text-sm text-text-secondary'>{t('grid.aiCellNoSourceText')}</p>}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
