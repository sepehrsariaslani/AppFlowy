import { useEffect, useRef, useState } from 'react';

import { AICell, CellProps } from '@/application/database-yjs/cell.type';
import AITextCellActions from '@/components/database/components/cell/ai-text/AITextCellActions';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

export function AITextCell({ cell, style, readOnly, rowId, fieldId, isHovering, wrap }: CellProps<AICell>) {
  const ref = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState<{ rowId: string; fieldId: string } | undefined>(undefined);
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
      {!readOnly && (isHovering || inScope) && (
        <AITextCellActions key={JSON.stringify([rowId, fieldId])} cell={cell} rowId={rowId} fieldId={fieldId}
          loading={loading} setLoading={setLoading} isHovering={isHovering}
          onReviewOpenChange={(open) => setReview(open ? { rowId, fieldId } : undefined)}
          focusCell={() => ref.current?.focus()}
        />
      )}
    </div>
  );
}
