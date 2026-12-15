import { reorder } from '@atlaskit/pragmatic-drag-and-drop/reorder';
import { getReorderDestinationIndex } from '@atlaskit/pragmatic-drag-and-drop-hitbox/util/get-reorder-destination-index';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { toIntlLocale } from '@/i18n/intl-locale';

import { FieldType, Row, useDatabaseContext, useFieldSelector, useGalleryLayoutSettings, useReadOnly } from '@/application/database-yjs';
import { useNativeRowOpeningContext } from '@/application/database-yjs/hooks/useNativeRowOpeningContext';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { canReadNativeGallerySettings, resolveGalleryCardSize } from '@/application/database-yjs/native-gallery-settings';
import { readNativeCardPropertyIds } from '@/application/database-yjs/native-board-properties';
import { readNativeSubgroupSettings } from '@/application/database-yjs/native-subgroups';
import { projectNativeSubItems, readNativeSubItems } from '@/application/database-yjs/native-sub-items';
import { useReorderRowDispatch } from '@/application/database-yjs/dispatch';
import { usePublishRowOrders } from '@/application/database-yjs/row-orders-store';
import type { GalleryCardSize, YDoc } from '@/application/types';
import { ReactComponent as GalleryIcon } from '@/assets/icons/gallery.svg';
import { ReactComponent as PlusIcon } from '@/assets/icons/plus.svg';
import { useLatest } from '@/components/_shared/hooks/useLatest';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { useDatabaseSearch } from '@/components/database/components/conditions/DatabaseSearchContext';
import { DatabaseSearchEmptyState } from '@/components/database/components/conditions/DatabaseSearchEmptyState';
import { useFeedSearch } from '@/components/database/feed/useFeedSearch';
import { VisibleSprintOverview } from '@/components/database/grid/GridSprintOverview';
import { useAuthenticatedUserIdOptional, useIsAuthenticatedOptional } from '@/components/main/app.hooks';
import { ListGroupHeader } from '@/components/database/list/ListGroup';
import { cn } from '@/lib/utils';

import {
  GALLERY_DESKTOP_INLINE_PADDING,
  GALLERY_GRID_GAP,
  GALLERY_INITIAL_ROW_LIMIT,
  GALLERY_LOAD_MORE_INCREMENT,
  GALLERY_LOAD_MORE_THRESHOLD,
  getGalleryColumnCount,
} from './gallery.constants';
import GalleryCard from './GalleryCard';
import { GalleryDeleteGroupConfirm } from './GalleryDeleteGroupConfirm';
import { GalleryGroupFooter, GalleryGroupNewPageTile } from './GalleryGroupFooter';
import { GalleryNewGroup } from './GalleryNewGroup';
import GalleryNewRow from './GalleryNewRow';
import { GallerySubgroupCards, readGallerySubgroupField } from './GallerySubgroupCards';
import { GallerySortSubscription } from './GallerySortState';
import { useGalleryFields } from './useGalleryFields';
import { useGalleryView } from './GalleryViewContext';

import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

/** The search index loads candidate rows independently of the mounted cards. */
const NO_CACHED_ROW_DOCS: Record<string, YDoc> = {};

function GalleryLoading() {
  const { t } = useTranslation();

  return (
    <div
      aria-label={t('grid.row.loading', 'Loading rows')}
      className='flex w-full justify-center pt-[30px]'
      data-testid='gallery-loading'
      role='status'
    >
      <span className='h-9 w-9 animate-spin rounded-full border-[3px] border-border-primary border-t-fill-theme-thick motion-reduce:animate-none' />
    </div>
  );
}

/** Desktop shows this when a grouping field is set but no group is visible. */
function GalleryNoGroups({ fieldName }: { fieldName?: string }) {
  const { t } = useTranslation();

  return (
    <div
      className='flex w-full justify-center bg-surface-primary px-3 py-10'
      data-testid='gallery-no-groups'
      role='status'
    >
      <div className='flex max-w-[480px] flex-col items-center text-center'>
        <span className='flex h-24 w-24 items-center justify-center rounded-600 bg-surface-layer-01'>
          <GalleryIcon aria-hidden='true' className='h-12 w-12 text-icon-primary' />
        </span>
        <p className='mt-3 text-base font-semibold text-text-primary'>
          {t('gallery.noGroupsForField', { field: fieldName ?? t('board.groupBy') })}
        </p>
        <p className='mt-1.5 text-sm text-text-secondary'>{t('gallery.noGroupsHint')}</p>
      </div>
    </div>
  );
}

function GalleryLoadMore({ onLoadMore, remainingCount }: {
  onLoadMore: (event: MouseEvent<HTMLButtonElement>) => void;
  remainingCount: number;
}) {
  const { t, i18n } = useTranslation();
  const locale = toIntlLocale(i18n?.resolvedLanguage ?? i18n?.language);
  const remaining = remainingCount.toLocaleString(locale, { useGrouping: false });

  return (
    <button
      className='mx-2 flex h-8 items-center justify-start gap-2 rounded-[6px] text-sm font-medium text-text-tertiary hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
      data-testid='gallery-load-more'
      onClick={onLoadMore}
      style={{ gridColumn: '1 / -1' }}
      type='button'
    >
      <PlusIcon aria-hidden='true' className='h-4 w-4 shrink-0' />
      {t('grid.row.loadMore')} ({remaining})
    </button>
  );
}

function useGalleryColumnCount(
  gridRef: React.RefObject<HTMLDivElement>,
  cardSize: GalleryCardSize,
  ready: boolean
): number {
  const [columns, setColumns] = useState(1);

  useLayoutEffect(() => {
    if (!ready) return;

    const element = gridRef.current;

    if (!element) return;

    const update = () => {
      const next = getGalleryColumnCount(element.clientWidth, cardSize);

      setColumns((current) => (current === next ? current : next));
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }

    const observer = new ResizeObserver(update);

    observer.observe(element);
    return () => observer.disconnect();
  }, [cardSize, gridRef, ready]);

  return columns;
}

export function Gallery() {
  const { t } = useTranslation();
  const fields = useGalleryFields();
  const { grouping, compactMode } = useGalleryView();
  const rowOrders = grouping.rowOrders;
  const readOnly = useReadOnly();
  const settings = useGalleryLayoutSettings();
  const { query } = useDatabaseSearch();
  const primaryFieldId = useMemo(() => fields.find((field) => field.isPrimary)?.fieldId, [fields]);
  // Cards and peek navigation share the same search result, including metadata
  // properties such as Created By and Last Edited By.
  const matchingRows = useFeedSearch({
    rows: rowOrders,
    fields,
    primaryFieldId,
    cachedRowDocs: NO_CACHED_ROW_DOCS,
    query,
  });

  const matchingRowIds = useMemo(() => new Set(matchingRows?.map((row) => row.id)), [matchingRows]);
  const visibleGroups = useMemo(
    () =>
      grouping.visibleGroups
        .map((group) => ({
          ...group,
          rows: group.rows.filter((row) => matchingRowIds.has(row.id)),
        }))
        .filter((group) => !query.trim() || group.rows.length > 0),
    [grouping.visibleGroups, matchingRowIds, query]
  );
  const navigationRows = useMemo(() => {
    if (!grouping.isGrouped) return matchingRows;
    if (!grouping.ready || !matchingRows) return undefined;
    const seen = new Set<string>();

    return visibleGroups
      .flatMap((group) => (group.collapsed ? [] : group.rows))
      .filter((row) => {
        if (seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      });
  }, [grouping.isGrouped, grouping.ready, matchingRows, visibleGroups]);

  usePublishRowOrders(navigationRows, true, { layout: 'gallery', query });
  const databaseContext = useDatabaseContext();
  const { activeViewId, dataSource, isDocumentBlock, onRendered, paddingEnd, paddingStart } = databaseContext;
  const loadNativeSubgroups = grouping.isGrouped && dataSource?.type !== 'history';
  const useNativeGallerySettings = canReadNativeGallerySettings(databaseContext);
  const { extra, scope: subgroupScope } = useNativeViewExtra(loadNativeSubgroups || useNativeGallerySettings);
  const nativeExtra = useNativeGallerySettings ? extra : null;
  const authenticated = useIsAuthenticatedOptional();
  const accountId = useAuthenticatedUserIdOptional();
  const showSprintReview = useNativeGallerySettings && grouping.ready &&
    authenticated && Boolean(accountId && databaseContext.workspaceId) && !readOnly && databaseContext.canWrite !== false;
  const cardSize = resolveGalleryCardSize(settings, nativeExtra);
  const { navigateToRow: openGalleryRow } = useNativeRowOpeningContext(databaseContext, nativeExtra, 'gallery');
  const cardFields = useMemo(() => {
    const propertyIds = readNativeCardPropertyIds(nativeExtra, 'gallery');

    // Search and navigation still use the full set of existing Gallery fields.
    // Narrow the card display only and keep its established title fallback.
    if (!propertyIds || !fields.length) return fields;
    const primary = fields.find((field) => field.isPrimary) ?? fields[0];

    return fields.filter((field) => field === primary || propertyIds.has(field.fieldId));
  }, [fields, nativeExtra]);
  const subgroup = loadNativeSubgroups ? readNativeSubgroupSettings(extra) : null;
  const subgroupFieldId = subgroup?.fieldId !== grouping.fieldId ? subgroup?.fieldId : undefined;
  const { field: subgroupField, clock: subgroupFieldVersion } = useFieldSelector(subgroupFieldId ?? '');
  const subgroupModel = useMemo(() => {
    void subgroupFieldVersion;
    return readGallerySubgroupField(subgroupFieldId ? subgroupField : undefined);
  }, [subgroupFieldId, subgroupField, subgroupFieldVersion]);
  const canReviewVisibleCards = showSprintReview && (!subgroupFieldId || Boolean(subgroupModel && grouping.isGrouped));
  const [reviewedGroups, setReviewedGroups] = useState<ReadonlyMap<string, { key: string; projection: string }>>(() => new Map());
  const reportSubgroupRows = useCallback((groupId: string, key: string, projection: string | null) => {
    setReviewedGroups((current) => {
      const currentGroup = current.get(groupId);

      if (projection === null ? currentGroup?.key !== key : currentGroup?.key === key && currentGroup.projection === projection) return current;
      const next = new Map(current);

      if (projection === null) next.delete(groupId);
      else next.set(groupId, { key, projection });
      return next;
    });
  }, []);
  const reorderRow = useReorderRowDispatch();
  const paginationScope = JSON.stringify([activeViewId, grouping.groupId, isDocumentBlock, query]);
  const [pagination, setPagination] = useState({
    scope: paginationScope,
    limit: GALLERY_INITIAL_ROW_LIMIT,
    groups: {} as Record<string, number>,
  });

  // Reset before cards commit so another query cannot inherit an expanded window.
  if (pagination.scope !== paginationScope) {
    setPagination({ scope: paginationScope, limit: GALLERY_INITIAL_ROW_LIMIT, groups: {} });
  }

  const visibleRowLimit = pagination.scope === paginationScope ? pagination.limit : GALLERY_INITIAL_ROW_LIMIT;
  const groupLimits = pagination.scope === paginationScope ? pagination.groups : {};
  const [reorderAnnouncement, setReorderAnnouncement] = useState('');
  const [deleteGroupId, setDeleteGroupId] = useState<string | null>(null);
  const rowOrdersRef = useLatest(rowOrders);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const columnCount = useGalleryColumnCount(
    gridRef,
    cardSize,
    rowOrders !== undefined && (!grouping.isGrouped || grouping.ready)
  );

  useEffect(() => {
    if (rowOrders !== undefined && grouping.ready) onRendered?.();
  }, [onRendered, rowOrders, grouping.ready]);

  const searchActive = query.trim().length > 0;
  const visibleRows = useMemo(() => matchingRows?.slice(0, visibleRowLimit), [matchingRows, visibleRowLimit]);
  const remainingRowCount = Math.max((matchingRows?.length ?? 0) - visibleRowLimit, 0);
  const allowChildCounts = useNativeGallerySettings && grouping.ready && !grouping.isGrouped &&
    authenticated && Boolean(accountId && activeViewId && databaseContext.workspaceId) &&
    !readOnly && databaseContext.canWrite === true && !databaseContext.rowIdScope;
  const childTree = useMemo(() => allowChildCounts ? readNativeSubItems(nativeExtra) : null, [allowChildCounts, nativeExtra]);
  const childCountScope = JSON.stringify([subgroupScope, accountId, activeViewId]);
  const [childCountOptIn, setChildCountOptIn] = useState<string>();
  const showChildCounts = childTree?.enabled === true && childCountOptIn === childCountScope;
  const [loadedCards, setLoadedCards] = useState<{ scope: string; ids: ReadonlySet<string> }>();
  const reportCardLoad = useCallback((id: string, loaded: boolean) => {
    setLoadedCards((previous) => {
      const current = previous?.scope === childCountScope ? previous : undefined;

      if ((current?.ids.has(id) ?? false) === loaded) return previous;
      const ids = new Set(current?.ids);

      if (loaded) ids.add(id);
      else ids.delete(id);
      return { scope: childCountScope, ids };
    });
  }, [childCountScope]);
  const currentChildCounts = useMemo(() => {
    if (!showChildCounts || !childTree || loadedCards?.scope !== childCountScope || !visibleRows) return undefined;
    // Membership is presentation-only: never hydrate or display a row just for its relationship.
    const loadedVisibleIds = visibleRows.filter(({ id }) => loadedCards.ids.has(id)).map(({ id }) => id);

    return new Map(projectNativeSubItems(loadedVisibleIds, childTree, new Set())
      .filter(({ childCount }) => childCount > 0).map(({ id, childCount }) => [id, childCount]));
  }, [childCountScope, childTree, loadedCards, showChildCounts, visibleRows]);
  const loadMoreRows = useCallback(() => {
    setPagination((current) => ({ ...current, limit: current.limit + GALLERY_LOAD_MORE_INCREMENT }));
  }, []);
  const loadMoreGroupRows = useCallback((groupId: string) => {
    setPagination((current) => ({
      ...current,
      groups: {
        ...current.groups,
        [groupId]: (current.groups[groupId] ?? GALLERY_INITIAL_ROW_LIMIT) + GALLERY_LOAD_MORE_INCREMENT,
      },
    }));
  }, []);

  const nextCardFocus = useRef<{ scope: string; rowId: string; trigger: HTMLButtonElement; grid: HTMLElement }>();
  const loadMoreFromButton = (event: MouseEvent<HTMLButtonElement>, rowId: string | undefined, groupId?: string) => {
    const trigger = event.currentTarget;
    const grid = trigger.parentElement;

    if (grid && rowId !== undefined && trigger.ownerDocument.activeElement === trigger) {
      nextCardFocus.current = { scope: paginationScope, rowId, trigger, grid };
    }
    if (groupId === undefined) loadMoreRows();
    else loadMoreGroupRows(groupId);
  };

  useLayoutEffect(() => {
    const pending = nextCardFocus.current;

    if (!pending) return;
    nextCardFocus.current = undefined;
    if (pending.scope !== paginationScope || !pending.grid.isConnected) return;
    const doc = pending.trigger.ownerDocument;
    const active = doc.activeElement;

    if (active !== pending.trigger && (pending.trigger.isConnected || active !== doc.body)) return;
    Array.from(pending.grid.querySelectorAll<HTMLButtonElement>('button[data-gallery-open-row]'))
      .find((button) => button.dataset.galleryOpenRow === pending.rowId)?.focus();
  }, [pagination, paginationScope]);

  useEffect(() => {
    const galleryElement = scrollContainerRef.current;
    const gridElement = gridRef.current;

    if (!galleryElement || !gridElement || isDocumentBlock || grouping.isGrouped || remainingRowCount === 0) return;

    const nearestPageScroller = galleryElement.closest('.appflowy-scroll-container');
    const scrollElement =
      galleryElement.scrollHeight > galleryElement.clientHeight
        ? galleryElement
        : nearestPageScroller instanceof HTMLElement
        ? nearestPageScroller
        : galleryElement;

    const handleScroll = () => {
      if (scrollElement.clientHeight <= 0) return;

      const distanceFromBottom =
        scrollElement === galleryElement
          ? scrollElement.scrollHeight - scrollElement.scrollTop - scrollElement.clientHeight
          : galleryElement.getBoundingClientRect().bottom - scrollElement.getBoundingClientRect().bottom;

      if (distanceFromBottom <= GALLERY_LOAD_MORE_THRESHOLD) loadMoreRows();
    };

    const listenerOptions: AddEventListenerOptions = { passive: true };
    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            handleScroll();
          });

    scrollElement.addEventListener('scroll', handleScroll, listenerOptions);
    resizeObserver?.observe(scrollElement);
    if (scrollElement !== galleryElement) resizeObserver?.observe(galleryElement);
    resizeObserver?.observe(gridElement);
    handleScroll();

    return () => {
      scrollElement.removeEventListener('scroll', handleScroll, listenerOptions);
      resizeObserver?.disconnect();
    };
  }, [isDocumentBlock, loadMoreRows, remainingRowCount, grouping.isGrouped]);

  const handleDropRow = useCallback(
    (sourceRowId: string, targetRowId: string, closestEdgeOfTarget: Edge) => {
      const currentRowOrders = rowOrdersRef.current;

      if (!currentRowOrders) return;

      const startIndex = currentRowOrders.findIndex((row) => row.id === sourceRowId);
      const indexOfTarget = currentRowOrders.findIndex((row) => row.id === targetRowId);

      if (startIndex < 0 || indexOfTarget < 0) return;

      const finishIndex = getReorderDestinationIndex({
        axis: 'horizontal',
        closestEdgeOfTarget,
        indexOfTarget,
        startIndex,
      });

      if (finishIndex === startIndex) return;

      const nextRows = reorder({ finishIndex, list: currentRowOrders, startIndex });
      const previousRowId = nextRows[finishIndex - 1]?.id;

      reorderRow(sourceRowId, previousRowId);
    },
    [reorderRow, rowOrdersRef]
  );

  const handleKeyboardMoveRow = useCallback(
    (rowId: string, direction: -1 | 1) => {
      const currentRows = rowOrdersRef.current;

      if (!currentRows) return;

      const currentIndex = currentRows.findIndex((row) => row.id === rowId);
      const target = currentRows[currentIndex + direction];

      if (currentIndex < 0 || !target) return;

      handleDropRow(rowId, target.id, direction < 0 ? 'left' : 'right');
      setReorderAnnouncement(
        t('gallery.rowMoved', {
          defaultValue: direction < 0 ? 'Row moved left' : 'Row moved right',
          direction: direction < 0 ? 'left' : 'right',
        })
      );
    },
    [handleDropRow, rowOrdersRef, t]
  );

  const effectivePaddingStart = paddingStart ?? GALLERY_DESKTOP_INLINE_PADDING;
  const effectivePaddingEnd = paddingEnd ?? GALLERY_DESKTOP_INLINE_PADDING;
  const containerClassName = cn(
    'database-gallery appflowy-custom-scroller min-h-0 w-full [color-scheme:light] [[data-dark-mode=true]_&]:[color-scheme:dark]',
    isDocumentBlock ? 'overflow-visible' : 'h-full flex-1 overflow-y-auto overflow-x-hidden'
  );

  if (rowOrders === undefined || (grouping.isGrouped && !grouping.ready)) {
    return (
      <div className={containerClassName} data-testid='database-gallery' ref={scrollContainerRef}>
        <GalleryLoading />
      </div>
    );
  }

  const showEmptyGallery = !grouping.isGrouped && !searchActive && readOnly && rowOrders.length === 0;
  const showEmptySearch = !grouping.isGrouped && rowOrders.length > 0 &&
    Boolean(normalizeDatabaseSearchText(query.trim())) && matchingRows?.length === 0;
  const galleryGrid = showEmptyGallery ? (
    <p className='px-3 py-10 text-center text-sm text-text-secondary' data-testid='gallery-empty' role='status'>
      {t('gallery.empty')}
    </p>
  ) : (
    <div
      className='grid w-full items-stretch'
      data-card-size={cardSize}
      data-column-count={columnCount}
      data-testid='gallery-grid'
      style={{
        gap: GALLERY_GRID_GAP,
        gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
      }}
    >
      {visibleRows?.map((row: Row) => (
        <GalleryCard
          cardPreview={settings.cardPreview}
          cardSize={cardSize}
          compactMode={compactMode}
          coverFieldId={settings.coverFieldId}
          fields={cardFields}
          fitImage={settings.fitImage}
          key={row.id}
          onDropRow={handleDropRow}
          onKeyboardMoveRow={handleKeyboardMoveRow}
          onOpenRow={openGalleryRow}
          reportRowLoad={showChildCounts ? reportCardLoad : undefined}
          visibleSubItemCount={currentChildCounts?.get(row.id)}
          reorderable={!readOnly && (visibleRows?.length ?? 0) > 1}
          rowId={row.id}
        />
      ))}

      {!readOnly ? <GalleryNewRow cardSize={cardSize} /> : null}
      {remainingRowCount > 0 ? (
        <GalleryLoadMore onLoadMore={(event) => loadMoreFromButton(event, matchingRows?.[visibleRowLimit]?.id)} remainingCount={remainingRowCount} />
      ) : null}
    </div>
  );

  const isSelectGrouping =
    grouping.fieldType === FieldType.SingleSelect || grouping.fieldType === FieldType.MultiSelect;
  // Desktop `delete_group` skips the default group and attribution fields, whose groups are derived.
  const canDeleteGroups =
    !readOnly && grouping.fieldType !== FieldType.CreatedBy && grouping.fieldType !== FieldType.LastEditedBy;

  const groupedSprintRowIds = new Set<string>();
  let subgroupReviewReady = true;
  // Each group pages on its own, so "Load more" always grows the group it was clicked in.
  const groupedGrid = grouping.isGrouped
    ? visibleGroups.map((group) => {
        const limit = groupLimits[group.id] ?? GALLERY_INITIAL_ROW_LIMIT;
        const rows = group.collapsed ? [] : group.rows.slice(0, limit);

        const remaining = group.rows.length - rows.length;
        const review = canReviewVisibleCards && subgroupModel && subgroupFieldId && !group.collapsed
          ? {
              groupId: group.id,
              key: JSON.stringify([subgroupScope, accountId, databaseContext.workspaceId, paginationScope,
                grouping.fieldId, subgroupFieldId, subgroupFieldVersion, remaining, rows.map(({ id }) => id)]),
              report: reportSubgroupRows,
            }
          : undefined;

        if (review) {
          const result = reviewedGroups.get(group.id);

          if (result?.key === review.key) {
            (JSON.parse(result.projection) as string[]).forEach((id) => groupedSprintRowIds.add(id));
          } else {
            subgroupReviewReady = false;
          }
        } else if (canReviewVisibleCards && !subgroupFieldId) {
          rows.forEach(({ id }) => groupedSprintRowIds.add(id));
        }
        // Figma puts "New page" in the last row's free slot and falls back to the footer when the row is full.
        const showNewPageTile = !subgroupModel && !readOnly && remaining === 0 && rows.length % columnCount !== 0;
        const gridStyle = { gap: GALLERY_GRID_GAP, gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` };
        const renderCards = (sectionRows: Row[], sectionId = '') => sectionRows.map((row) => (
          <GalleryCard
            key={row.id}
            rowId={row.id}
            occurrenceId={sectionId ? JSON.stringify([group.id, sectionId, row.id]) : `${group.id}-${row.id}`}
            fields={cardFields}
            cardSize={cardSize}
            compactMode={compactMode}
            cardPreview={settings.cardPreview}
            coverFieldId={settings.coverFieldId}
            fitImage={settings.fitImage}
            onOpenRow={openGalleryRow}
            reorderable={false}
          />
        ));

        return (
          <section key={group.id} className='mb-5' data-testid={`gallery-group-${group.id}`}>
            <ListGroupHeader
              className='h-10'
              fieldId={grouping.fieldId}
              fieldName={grouping.fieldName}
              fieldType={grouping.fieldType}
              group={group}
              groupConfigId={grouping.groupId}
              onDeleteGroup={canDeleteGroups && !group.isDefault ? () => setDeleteGroupId(group.id) : undefined}
              openAfterCreate
              variant='gallery'
            />
            {!group.collapsed ? (
              <>
                <div
                  className='mt-2 grid items-stretch'
                  style={{ gap: GALLERY_GRID_GAP, gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
                >
                  {subgroupModel && subgroupFieldId ? (
                    <div className='col-span-full'>
                      <GallerySubgroupCards
                        key={JSON.stringify([subgroupScope, activeViewId, subgroupFieldId])}
                        field={subgroupModel}
                        fieldId={subgroupFieldId}
                        hideEmpty={Boolean(subgroup?.hideEmpty && remaining === 0)}
                        renderCards={(sectionRows, sectionId) => (
                          <div className='grid items-stretch' style={gridStyle}>{renderCards(sectionRows, sectionId)}</div>
                        )}
                        rows={rows}
                        review={review}
                      />
                    </div>
                  ) : renderCards(rows)}
                  {showNewPageTile ? (
                    <GalleryGroupNewPageTile cardSize={cardSize} fieldId={grouping.fieldId} groupId={group.id} />
                  ) : null}
                  {remaining > 0 ? (
                    <GalleryLoadMore onLoadMore={(event) => loadMoreFromButton(event, group.rows[limit]?.id, group.id)} remainingCount={remaining} />
                  ) : null}
                </div>
                {!readOnly && !showNewPageTile ? (
                  <div
                    className='mt-4 grid'
                    style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`, gap: GALLERY_GRID_GAP }}
                  >
                    <GalleryGroupFooter fieldId={grouping.fieldId} groupId={group.id} />
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        );
      })
    : null;

  const showNoGroups = grouping.isGrouped && !searchActive && visibleGroups.length === 0;
  const deletingGroup = deleteGroupId ? grouping.groups?.find((group) => group.id === deleteGroupId) : undefined;
  const content = grouping.isGrouped ? (
    <>
      {showNoGroups ? <GalleryNoGroups fieldName={grouping.fieldName} /> : groupedGrid}
      {!readOnly && isSelectGrouping && grouping.fieldId && !searchActive ? (
        <GalleryNewGroup fieldId={grouping.fieldId} />
      ) : null}
      {deletingGroup && grouping.fieldId && grouping.groupId ? (
        <GalleryDeleteGroupConfirm
          fieldId={grouping.fieldId}
          groupConfigId={grouping.groupId}
          groupId={deletingGroup.id}
          onClose={() => setDeleteGroupId(null)}
          rows={deletingGroup.rows}
        />
      ) : null}
    </>
  ) : (
    galleryGrid
  );

  return (
    <div className={containerClassName} data-testid='database-gallery' ref={scrollContainerRef}>
      <div
        className='w-full py-2'
        style={{ paddingInlineEnd: effectivePaddingEnd, paddingInlineStart: effectivePaddingStart }}
      >
        {canReviewVisibleCards && subgroupReviewReady && (
          <VisibleSprintOverview
            scope={subgroupScope}
            extra={nativeExtra}
            rowIds={grouping.isGrouped ? [...groupedSprintRowIds] : (visibleRows ?? []).map(({ id }) => id)}
          />
        )}
        {childTree?.enabled && (
          <button type='button' aria-pressed={showChildCounts}
            className='mb-2 rounded-lg border border-border-primary px-2 py-1 text-start text-sm text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 aria-pressed:bg-fill-content'
            onClick={() => setChildCountOptIn((current) => current === childCountScope ? undefined : childCountScope)}>
            {t('gallery.visibleSubItems')}
          </button>
        )}
        {showEmptySearch && <DatabaseSearchEmptyState message={t('gallery.noSearchResultsYet')} />}
        <div ref={gridRef} data-testid='gallery-content'>
          {readOnly ? content : <GallerySortSubscription>{content}</GallerySortSubscription>}
        </div>
      </div>
      <span aria-live='polite' className='sr-only'>
        {reorderAnnouncement}
      </span>
    </div>
  );
}

export default Gallery;
