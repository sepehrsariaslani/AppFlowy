import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useDatabaseContextOptional, useReadOnly } from '@/application/database-yjs';
import { useDuplicateRowDispatch } from '@/application/database-yjs/dispatch';
import { APP_EVENTS } from '@/application/constants';
import { AppendBreadcrumb } from '@/application/types';
import EditorSkeleton from '@/components/_shared/skeleton/EditorSkeleton';
import TableSkeleton from '@/components/_shared/skeleton/TableSkeleton';
import { useEventEmitter, useToView } from '@/components/app/app.hooks';
import { usePreloadRichTextCellEditor } from '@/components/database/components/cell/text/rich-text/load';
import { DatabaseRowProperties, RowSubDocument } from '@/components/database/components/database-row';
import { RowCommentList } from '@/components/database/components/database-row/comment';
import { RowPageSections } from '@/components/database/components/database-row/RowPageSections';
import { DeleteRowConfirm } from '@/components/database/components/database-row/DeleteRowConfirm';
import DatabaseRowHeader from '@/components/database/components/header/DatabaseRowHeader';
import { DatabaseHistoryScope } from '@/components/database/DatabaseHistoryScope';
import { FeedMembersProvider } from '@/components/database/feed/FeedMembersContext';
import { FeedRowReactions } from '@/components/database/feed/FeedRowReactions';
import { useRowPeekNavigationGuard } from '@/components/database/row-peek/RowPeekNavigation';
import { cn } from '@/lib/utils';

import type { CSSProperties } from 'react';

export function DatabaseRow({
  appendBreadcrumb,
  rowId,
  compact = false,
}: {
  rowId: string;
  appendBreadcrumb?: AppendBreadcrumb;
  compact?: boolean;
}) {
  const readOnly = useReadOnly();
  const databaseContext = useDatabaseContextOptional();
  const duplicateRow = useDuplicateRowDispatch();
  const eventEmitter = useEventEmitter();
  const toView = useToView();
  const { t } = useTranslation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [fullWidth, setFullWidth] = useState(false);
  const flushDocumentMeta = useRef<(() => void) | null>(null);
  const registerMetaFlush = useCallback((flush: (() => void) | null) => {
    flushDocumentMeta.current = flush;
  }, []);

  useRowPeekNavigationGuard(() => {
    flushDocumentMeta.current?.();
    return true;
  });

  useEffect(() => {
    const canWrite = !readOnly && databaseContext?.canWrite !== false;
    const handleDuplicate = (payload?: { rowId?: string }) => {
      if (payload?.rowId !== rowId || !canWrite) return;
      void duplicateRow(rowId).catch(() => {
        toast.error(t('error.generalError'));
      });
    };

    const handleDelete = (payload?: { rowId?: string }) => {
      if (payload?.rowId === rowId && canWrite) setDeleteOpen(true);
    };

    eventEmitter?.on(APP_EVENTS.ROW_PAGE_DUPLICATE, handleDuplicate);
    eventEmitter?.on(APP_EVENTS.ROW_PAGE_DELETE, handleDelete);
    return () => {
      eventEmitter?.off(APP_EVENTS.ROW_PAGE_DUPLICATE, handleDuplicate);
      eventEmitter?.off(APP_EVENTS.ROW_PAGE_DELETE, handleDelete);
    };
  }, [databaseContext?.canWrite, duplicateRow, eventEmitter, readOnly, rowId, t]);

  // The title and Text properties are editable at once; this warms their
  // menus (toolbar, mentions, links).
  usePreloadRichTextCellEditor(!readOnly);

  return (
    <DatabaseHistoryScope
      className={'flex w-full justify-center'}
      rowId={rowId}
      style={{ '--row-page-inset': compact ? '44px' : undefined } as CSSProperties}
    >
      <div
        data-row-page-id={rowId}
        className={cn(
          'row-page-content relative flex min-w-0 max-w-full flex-col gap-4',
          fullWidth ? 'w-full' : 'w-[952px]'
        )}
      >
        <DatabaseRowHeader appendBreadcrumb={appendBreadcrumb} rowId={rowId} />
        <DeleteRowConfirm
          open={deleteOpen}
          rowIds={[rowId]}
          onClose={() => setDeleteOpen(false)}
          onDeleted={() => {
            setDeleteOpen(false);
            const parentViewId = databaseContext?.activeViewId || databaseContext?.databasePageId;

            if (parentViewId) void toView(parentViewId);
          }}
        />

        <RowPageSections
          key={rowId}
          rowId={rowId}
          onFullWidthChange={setFullWidth}
          properties={(options) => (
            <Suspense fallback={<TableSkeleton columns={2} rows={4} />}>
              <DatabaseRowProperties
                rowId={rowId}
                fieldIds={options?.fieldIds}
                excludedFieldIds={options?.excludedFieldIds}
                showAuxiliary={options?.showAuxiliary}
                relatedSubtableFieldIds={options?.relatedSubtableFieldIds}
                displayMode={options?.displayMode}
              />
            </Suspense>
          )}
          discussion={
            <Suspense
              fallback={<div className={'px-24 py-4 text-center text-sm text-text-tertiary max-sm:px-6'}>...</div>}
            >
              <div className={'row-comments px-[var(--row-page-inset,96px)] max-sm:px-6'}>
                <FeedMembersProvider>
                  <FeedRowReactions rowId={rowId} testIdPrefix='detail' showAddReaction={false} />
                </FeedMembersProvider>
                <RowCommentList rowId={rowId} />
              </div>
            </Suspense>
          }
          content={
            <>
              <Suspense fallback={<EditorSkeleton />}>
                <div className={'min-h-[300px]'}>
                  <RowSubDocument rowId={rowId} onRegisterPendingMetaFlush={registerMetaFlush} />
                </div>
              </Suspense>
            </>
          }
        />
      </div>
    </DatabaseHistoryScope>
  );
}

export default DatabaseRow;
