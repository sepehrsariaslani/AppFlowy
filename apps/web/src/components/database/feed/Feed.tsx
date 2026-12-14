import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldVisibility, useDatabaseContext, useFieldsSelector, usePrimaryFieldId, useReadOnly } from '@/application/database-yjs';
import type { Row } from '@/application/database-yjs';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { readNativeFeedPresentation } from '@/application/database-yjs/native-feed-presentation';
import { usePublishRowOrders } from '@/application/database-yjs/row-orders-store';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { useDatabaseSearch } from '@/components/database/components/conditions/DatabaseSearchContext';
import { DatabaseSearchEmptyState } from '@/components/database/components/conditions/DatabaseSearchEmptyState';
import { cn } from '@/lib/utils';

import { FEED_DESKTOP_INLINE_PADDING, FEED_INITIAL_ROW_LIMIT, FEED_LOAD_MORE_INCREMENT } from './feed.constants';
import { FeedCard } from './FeedCard';
import { FeedEmptyState, FeedLoadingIndicator, FeedLoadMore, FeedNewRow } from './FeedControls';
import { FeedMembersProvider } from './FeedMembersContext';
import { useFeedRowData } from './useFeedRowOrders';
import { useFeedSearch } from './useFeedSearch';

const NATIVE_SELECTION_VISIBILITIES = [
  FieldVisibility.AlwaysShown,
  FieldVisibility.HideWhenEmpty,
  FieldVisibility.AlwaysHidden,
];

/**
 * Feed layout (Desktop `DesktopFeedPage`): a vertical list of row cards,
 * newest first, with incremental rendering and a trailing "new page" action.
 */
export function Feed() {
  const { t } = useTranslation();
  const primaryFieldId = usePrimaryFieldId();
  const { activeViewId, dataSource, isDocumentBlock, onRendered, paddingEnd, paddingStart } = useDatabaseContext();
  const { extra } = useNativeViewExtra(dataSource?.type !== 'history');
  const { showCover, showContent, showMedia, peekMode, propertyLayout, visiblePropertyIds, cardWidth } = useMemo(
    () => readNativeFeedPresentation(extra),
    [extra]
  );
  const viewFields = useFieldsSelector(visiblePropertyIds ? NATIVE_SELECTION_VISIBILITIES : undefined);
  const fields = useMemo(
    () => viewFields.filter((field) => {
      if (visiblePropertyIds === null) return field.visibility !== FieldVisibility.AlwaysHidden;
      if (!Number.isFinite(field.fieldType)) return false;

      return field.fieldId === primaryFieldId || visiblePropertyIds.has(field.fieldId);
    }),
    [viewFields, visiblePropertyIds, primaryFieldId]
  );
  const readOnly = useReadOnly();
  const { query } = useDatabaseSearch();
  const { rowOrders, cachedRowDocs } = useFeedRowData(Boolean(query.trim()));
  const matchingRows = useFeedSearch({ rows: rowOrders, fields, primaryFieldId, cachedRowDocs, query });

  // The row peek's previous/next follow the cards as shown: newest-first and
  // narrowed by the search, not the raw view order.
  usePublishRowOrders(matchingRows, true, { layout: 'feed', query });
  const paginationScope = JSON.stringify([activeViewId, isDocumentBlock, query]);
  const [pagination, setPagination] = useState({ scope: paginationScope, limit: FEED_INITIAL_ROW_LIMIT });

  // Reset before children commit so a new query never inherits a previously
  // expanded result window and briefly mounts its covers/composers.
  if (pagination.scope !== paginationScope) {
    setPagination({ scope: paginationScope, limit: FEED_INITIAL_ROW_LIMIT });
  }

  const visibleRowLimit = pagination.scope === paginationScope ? pagination.limit : FEED_INITIAL_ROW_LIMIT;

  useEffect(() => {
    if (rowOrders !== undefined) onRendered?.();
  }, [onRendered, rowOrders]);

  const visibleRows = useMemo(() => matchingRows?.slice(0, visibleRowLimit), [matchingRows, visibleRowLimit]);
  const remainingRowCount = Math.max((matchingRows?.length ?? 0) - visibleRowLimit, 0);
  const listRef = useRef<HTMLDivElement>(null);
  const nextCardFocus = useRef<{ scope: string; rowId: string; trigger: HTMLButtonElement }>();
  const loadMoreRows = (event: MouseEvent<HTMLButtonElement>) => {
    const trigger = event.currentTarget;
    const rowId = matchingRows?.[visibleRowLimit]?.id;

    if (rowId !== undefined && trigger.ownerDocument.activeElement === trigger) {
      nextCardFocus.current = { scope: paginationScope, rowId, trigger };
    }
    setPagination((current) => ({ ...current, limit: current.limit + FEED_LOAD_MORE_INCREMENT }));
  };

  useLayoutEffect(() => {
    const pending = nextCardFocus.current;

    if (!pending) return;
    nextCardFocus.current = undefined;
    if (pending.scope !== paginationScope) return;
    const doc = pending.trigger.ownerDocument;
    const active = doc.activeElement;

    if (active !== pending.trigger && (pending.trigger.isConnected || active !== doc.body)) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-feed-open-row]');

    Array.from(buttons ?? []).find((button) => (
      button.dataset.feedOpenRow === pending.rowId && !button.closest('[hidden]')
    ))?.focus();
  }, [pagination, paginationScope]);

  const containerClassName = cn(
    'database-feed appflowy-custom-scroller min-h-0 w-full',
    isDocumentBlock ? 'overflow-visible' : 'h-full flex-1 overflow-y-auto overflow-x-hidden'
  );
  const paddingInlineEnd = paddingEnd ?? FEED_DESKTOP_INLINE_PADDING;
  const paddingInlineStart = paddingStart ?? FEED_DESKTOP_INLINE_PADDING;
  // Desk's embedded Feed presets size the cards, not the container's inline insets.
  // Leave standalone and older views without a stored preset at the host width.
  const cardMaxWidth = isDocumentBlock && cardWidth ? (cardWidth === 'wide' ? 1000 : 680) : undefined;
  const contentStyle = {
    paddingInlineEnd,
    paddingInlineStart,
    maxWidth: cardMaxWidth === undefined ? undefined : cardMaxWidth + paddingInlineStart + paddingInlineEnd,
  };

  if (rowOrders === undefined || !primaryFieldId) {
    return (
      <div className={containerClassName} data-testid='database-feed'>
        <FeedLoadingIndicator fillAvailable={!isDocumentBlock} />
      </div>
    );
  }

  if (rowOrders.length === 0) {
    return (
      <div className={containerClassName} data-testid='database-feed'>
        <FeedEmptyState />
      </div>
    );
  }

  return (
    <div className={containerClassName} data-testid='database-feed'>
      <FeedMembersProvider>
        <div className={cn('flex w-full flex-col gap-4 py-4', cardMaxWidth !== undefined && 'mx-auto')} data-testid='feed-list' ref={listRef} style={contentStyle}>
          <FeedCards
            fields={fields}
            key={`${activeViewId}:${isDocumentBlock}`}
            peekMode={peekMode}
            primaryFieldId={primaryFieldId}
            propertyLayout={propertyLayout}
            rows={rowOrders}
            showContent={showContent}
            showCover={showCover}
            showMedia={showMedia}
            visibleRows={visibleRows ?? []}
          />

          {normalizeDatabaseSearchText(query.trim()) && matchingRows?.length === 0 && (
            <DatabaseSearchEmptyState message={t('feed.noSearchResultsYet')} />
          )}
          {remainingRowCount > 0 ? <FeedLoadMore onLoadMore={loadMoreRows} remainingCount={remainingRowCount} /> : null}
          {!readOnly ? <FeedNewRow /> : null}
        </div>
      </FeedMembersProvider>
    </div>
  );
}

export default Feed;

/** Retain only cards with drafts/uploads when a search hides their result. */
function FeedCards({
  fields,
  peekMode,
  primaryFieldId,
  propertyLayout,
  rows,
  showContent,
  showCover,
  showMedia,
  visibleRows,
}: {
  fields: React.ComponentProps<typeof FeedCard>['fields'];
  peekMode: React.ComponentProps<typeof FeedCard>['peekMode'];
  primaryFieldId: string;
  propertyLayout: React.ComponentProps<typeof FeedCard>['propertyLayout'];
  rows: Row[];
  showContent: boolean;
  showCover: boolean;
  showMedia: boolean;
  visibleRows: Row[];
}) {
  const [draftIds, setDraftIds] = useState<ReadonlySet<string>>(() => new Set());
  const handleDraftChange = useCallback((rowId: string, hasDraft: boolean) => {
    setDraftIds((current) => {
      if (current.has(rowId) === hasDraft) return current;
      const next = new Set(current);

      if (hasDraft) next.add(rowId);
      else next.delete(rowId);
      return next;
    });
  }, []);
  const visibleIds = new Set(visibleRows.map(({ id }) => id));
  const mountedRows = rows.filter(({ id }) => visibleIds.has(id) || draftIds.has(id));

  return (
    <>
      {mountedRows.map(({ id }) => (
        <FeedCard
          fields={fields}
          hidden={!visibleIds.has(id)}
          key={id}
          onDraftChange={handleDraftChange}
          peekMode={peekMode}
          primaryFieldId={primaryFieldId}
          propertyLayout={propertyLayout}
          rowId={id}
          showContent={showContent}
          showCover={showCover}
          showMedia={showMedia}
        />
      ))}
    </>
  );
}
