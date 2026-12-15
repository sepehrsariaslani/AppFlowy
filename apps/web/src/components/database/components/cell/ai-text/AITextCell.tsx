import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { AICell, CellProps } from '@/application/database-yjs/cell.type';
import AITextCellActions from '@/components/database/components/cell/ai-text/AITextCellActions';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { copyTextToClipboard } from '@/utils/copy';

export function AITextCell({ cell, style, readOnly, rowId, fieldId, isHovering, wrap }: CellProps<AICell>) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState<{ rowId: string; fieldId: string } | undefined>(undefined);
  const inScope = !readOnly && review?.rowId === rowId && review.fieldId === fieldId;

  type CopyAttempt = { rowId: string; fieldId: string };
  const pendingCopy = useRef<CopyAttempt | null>(null);
  const [copyAttempt, setCopyAttempt] = useState<CopyAttempt | null>(null);
  const copying = !readOnly && copyAttempt?.rowId === rowId && copyAttempt?.fieldId === fieldId;

  // The hover toolbar can disappear before the clipboard resolves. Keep its
  // result on this cell, but invalidate it if the cell itself changes or leaves.
  useLayoutEffect(() => () => { pendingCopy.current = null; }, [rowId, fieldId, readOnly]);

  const handleCopy = async (text: string | undefined, successKey: string) => {
    if (!text || readOnly || pendingCopy.current) return;
    const attempt = { rowId, fieldId };

    pendingCopy.current = attempt;
    setCopyAttempt(attempt);
    try {
      await copyTextToClipboard(text);
      if (pendingCopy.current === attempt) toast.success(t(successKey));
    } catch {
      if (pendingCopy.current === attempt) toast.error(t('grid.aiCellCopyFailed'));
    } finally {
      if (pendingCopy.current === attempt) {
        pendingCopy.current = null;
        setCopyAttempt(null);
      }
    }
  };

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
          copying={copying && pendingCopy.current === copyAttempt}
          isCopyInFlight={() => pendingCopy.current !== null}
          handleCopy={handleCopy}
        />
      )}
    </div>
  );
}
