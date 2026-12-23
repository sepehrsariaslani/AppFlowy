import { reorder } from '@atlaskit/pragmatic-drag-and-drop/reorder';
import { getReorderDestinationIndex } from '@atlaskit/pragmatic-drag-and-drop-hitbox/util/get-reorder-destination-index';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  FieldVisibility,
  isAIFieldType,
  useDatabaseContext,
  useDatabaseSearchQuery,
  useFieldsSelector,
  useFieldSelector,
  useReadOnly,
} from '@/application/database-yjs';
import { projectFlatSubItems, projectNativeSubItems, readNativeSubItems } from '@/application/database-yjs/native-sub-items';
import type { FlatSubItemInclude, NativeSubItemTree, ProjectedSubItem } from '@/application/database-yjs/native-sub-items';
import { UIVariant, YjsDatabaseKey } from '@/application/types';
import { useAuthenticatedUserIdOptional, useIsAuthenticatedOptional } from '@/components/main/app.hooks';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { readNativeSubgroupSettings } from '@/application/database-yjs/native-subgroups';
import { useListViewSettings } from '@/application/database-yjs/list-view-settings';
import type { Row } from '@/application/database-yjs';
import { useReorderRowDispatch } from '@/application/database-yjs/dispatch';
import { useAIEnabled } from '@/components/app/app.hooks';
import { SubItemBranchButtons } from '@/components/database/grid/GridSubItemDisplay';
import { VisibleSprintOverview } from '@/components/database/grid/GridSprintOverview';
import { DatabaseSearchEmptyState } from '@/components/database/components/conditions/DatabaseSearchEmptyState';
import { GallerySubgroupCards as NativeSubgroupSections, readGallerySubgroupField as readSubgroupField } from '@/components/database/gallery/GallerySubgroupCards';
import { cn } from '@/lib/utils';

import {
  LIST_DESKTOP_INLINE_PADDING,
  LIST_INITIAL_ROW_LIMIT,
  LIST_LOAD_MORE_INCREMENT,
  LIST_LOAD_MORE_THRESHOLD,
  LIST_ROW_ACTIONS_WIDTH,
} from './list.constants';
import { getListRemainingRowCount, getVisibleListRows } from './list.utils';
import { ListLoadMore, ListLoadMoreIndicator, ListLoadingIndicator, ListNewRow } from './ListControls';
import { ListGroupFooter, ListGroupHeader, ListGroupSeparator } from './ListGroup';
import { useListGrouping } from './ListGroupingContext';
import { ListRow } from './ListRow';
import { ListRowLayoutScope } from './ListRowLayout';
import { ListSortSubscription } from './ListSortState';
import { useListDisplaySettings } from './useListDisplaySettings';

import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

const NO_COLLAPSED = new Set<string>();

type ListHierarchyMode = FlatSubItemInclude | 'nested';

const LIST_FIELD_VISIBILITIES = [
  FieldVisibility.AlwaysShown,
  FieldVisibility.HideWhenEmpty,
  FieldVisibility.AlwaysHidden,
];

function filterRows(rows: Row[], tree: NativeSubItemTree, include: Exclude<FlatSubItemInclude, 'all'>) {
  const projection = new Map(projectFlatSubItems(rows.map((row) => row.id), tree, include)
    .map(({ id, childCount }) => [id, childCount] as const));

  return { rows: rows.filter((row) => projection.has(row.id)), counts: projection };
}

function ListContent() {
  const { i18n, t } = useTranslation();
  const direction = i18n?.dir?.() === 'rtl' ? 'rtl' : 'ltr';
  const { showIcon, showCover } = useListDisplaySettings();
  const grouping = useListGrouping();
  const allFields = useFieldsSelector(LIST_FIELD_VISIBILITIES, true);
  const listSettings = useListViewSettings();
  const aiEnabled = useAIEnabled();
  const fields = useMemo(
    () =>
      allFields.filter(
        (field) =>
          (field.isPrimary || (listSettings.propertySelectionAvailable && (listSettings.visiblePropertyIds
            ? listSettings.visiblePropertyIds.includes(field.fieldId)
            : field.visibility !== FieldVisibility.AlwaysHidden))) &&
          (aiEnabled || !isAIFieldType(field.fieldType))
      ),
    [aiEnabled, allFields, listSettings.propertySelectionAvailable, listSettings.visiblePropertyIds]
  );
  const readOnly = useReadOnly();
  const {
    activeViewId, canWrite, databaseDoc, dataSource, isDashboardWidget, isDocumentBlock, readOnlyPresentation,
    onRendered, paddingEnd, paddingStart, templateEditingRowId, variant, workspaceId,
  } = useDatabaseContext();
  const authenticated = useIsAuthenticatedOptional();
  const accountId = useAuthenticatedUserIdOptional();
  const canReadSubItems = authenticated && Boolean(accountId && activeViewId && workspaceId) &&
    !readOnly && canWrite !== false && !isDashboardWidget && !isDocumentBlock &&
    !templateEditingRowId && variant !== UIVariant.Publish && dataSource?.type !== 'history';
  const rowOrders = grouping.rowOrders;
  // Stay in grouped mode even when every group is hidden. Falling back to the
  // ungrouped row order would leak rows that the user explicitly hid.
  const useGroupedView = grouping.isGrouped;
  const canReadSubgroup = useGroupedView && dataSource?.type !== 'history';
  const { extra, scope: subgroupScope } = useNativeViewExtra(canReadSubgroup || canReadSubItems);
  const subgroup = canReadSubgroup ? readNativeSubgroupSettings(extra) : null;
  const subgroupFieldId = subgroup?.fieldId !== grouping.fieldId ? subgroup?.fieldId : undefined;
  const { field: subgroupField, clock: subgroupFieldVersion } = useFieldSelector(subgroupFieldId ?? '');
  const subgroupModel = useMemo(() => {
    void subgroupFieldVersion;
    return readSubgroupField(subgroupFieldId ? subgroupField : undefined);
  }, [subgroupField, subgroupFieldId, subgroupFieldVersion]);
  const tree = useMemo(() => canReadSubItems ? readNativeSubItems(extra) : null, [canReadSubItems, extra]);
  const paginationScope = useMemo(() => ({ accountId, databaseDoc, subgroupScope, groupId: grouping.groupId }),
    [accountId, databaseDoc, subgroupScope, grouping.groupId]);
  const includeScope = useMemo(() => ({ paginationScope, subgroupFieldId }), [paginationScope, subgroupFieldId]);
  const [includeChoice, setIncludeChoice] = useState<{ scope: typeof includeScope; value: ListHierarchyMode }>();
  const [collapsedRows, setCollapsedRows] = useState<{ scope: typeof includeScope; groups: ReadonlyMap<string | null, ReadonlySet<string>> }>();
  const showInclude = grouping.ready && (!subgroupFieldId || Boolean(subgroupModel)) &&
    Boolean(tree?.enabled && tree.parents.size);
  const preferred = showInclude && includeChoice?.scope === includeScope ? includeChoice.value : 'all';
  const nested = preferred === 'nested';
  const include = preferred === 'nested' ? 'all' : preferred;
  const subset = include !== 'all' || nested;
  const searchQuery = useDatabaseSearchQuery();
  const savedGroups = collapsedRows?.scope === includeScope ? collapsedRows.groups : undefined;
  const effectiveCollapsed = searchQuery ? NO_COLLAPSED : savedGroups?.get(null) ?? NO_COLLAPSED;
  const nestedEntries = useMemo(() => nested && !useGroupedView && tree && rowOrders
    ? projectNativeSubItems(rowOrders.map(({ id }) => id), tree, effectiveCollapsed)
    : undefined, [effectiveCollapsed, nested, rowOrders, tree, useGroupedView]);
  const visibleIds = useMemo(() => new Set(rowOrders?.map(({ id }) => id)), [rowOrders]);
  const branchesByGroup = useMemo(() => {
    const groups = new Map<string | null, string[]>();

    if (!nested || searchQuery || !tree || !rowOrders) return groups;
    const idsIn = (ids: Iterable<string>) => projectNativeSubItems(ids, tree, NO_COLLAPSED)
      .filter(({ childCount }) => childCount > 0).map(({ id }) => id);

    if (!useGroupedView) {
      const branches = idsIn(visibleIds);

      if (branches.length) groups.set(null, branches);
    } else if (!subgroupFieldId) {
      for (const group of grouping.visibleGroups) {
        if (group.collapsed) continue;
        const branches = idsIn(group.rows.flatMap(({ id }) => visibleIds.has(id) ? [id] : []));

        if (branches.length) groups.set(JSON.stringify([group.id]), branches);
      }
    }

    return groups;
  }, [grouping.visibleGroups, nested, rowOrders, searchQuery, subgroupFieldId, tree, useGroupedView, visibleIds]);
  const nestedById = useMemo(() => new Map(nestedEntries?.map((entry) => [entry.id, entry] as const)), [nestedEntries]);
  const filtered = useMemo(() => rowOrders && tree && include !== 'all' ? filterRows(rowOrders, tree, include) : undefined,
    [rowOrders, tree, include]);
  const displayRows = useMemo(() => {
    if (!nestedEntries || !rowOrders) return filtered?.rows ?? rowOrders;
    const byId = new Map(rowOrders.map((row) => [row.id, row] as const));

    return nestedEntries.flatMap(({ id }) => {
      const row = byId.get(id);

      return row ? [row] : [];
    });
  }, [filtered, nestedEntries, rowOrders]);
  const toggleParent = (id: string, group: string | null) => {
    if (!nested || searchQuery) return;
    setCollapsedRows((previous) => {
      const groups = new Map(previous?.scope === includeScope ? previous.groups : undefined);
      const next = new Set(groups.get(group) ?? NO_COLLAPSED);

      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size > 0) groups.set(group, next);
      else groups.delete(group);
      return { scope: includeScope, groups };
    });
  };

  const setBranchesCollapsed = (collapse: boolean, branches: ReadonlyMap<string | null, readonly string[]> = branchesByGroup) => {
    if (!branches.size || !nested || searchQuery) return;
    setCollapsedRows((previous) => {
      const groups = new Map(previous?.scope === includeScope ? previous.groups : undefined);

      for (const [scope, ids] of branches) {
        const next = new Set(groups.get(scope) ?? NO_COLLAPSED);

        for (const id of ids) {
          if (collapse) next.add(id);
          else next.delete(id);
        }

        if (next.size) groups.set(scope, next);
        else groups.delete(scope);
      }

      return { scope: includeScope, groups };
    });
  };

  const [visibleRowLimit, setVisibleRowLimit] = useState(LIST_INITIAL_ROW_LIMIT);
  const [groupLimits, setGroupLimits] = useState<Record<string, number>>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingLoadFocus = useRef<{
    button: HTMLButtonElement;
    rows: typeof displayRows;
    viewId: typeof activeViewId;
    scope: typeof paginationScope;
    search: string;
    index: number;
    rowId: string;
  }>();
  const pendingGroupLoadFocus = useRef<{
    button: HTMLButtonElement;
    section: HTMLElement;
    rows: Row[];
    groupId: string;
    viewId: typeof activeViewId;
    scope: typeof paginationScope;
    search: string;
    index: number;
    rowId: string;
  }>();
  const reorderRow = useReorderRowDispatch();

  useEffect(() => {
    setVisibleRowLimit(LIST_INITIAL_ROW_LIMIT);
    setGroupLimits({});
  }, [activeViewId, grouping.groupId, isDocumentBlock, include, paginationScope, nested]);

  useEffect(() => {
    if (rowOrders !== undefined && grouping.ready) onRendered?.();
  }, [grouping.ready, onRendered, rowOrders]);

  const visibleRows = useMemo(() => getVisibleListRows(displayRows, visibleRowLimit), [displayRows, visibleRowLimit]);
  // A loaded, unsupported field leaves the primary-group projection on screen.
  // An unresolved field may still hydrate into secondary sections, so keep review closed.
  const subgroupType = subgroupField?.get(YjsDatabaseKey.type);
  const usesPrimaryProjection = !subgroupFieldId ||
    (typeof subgroupType === 'number' && Number.isInteger(subgroupType) && !subgroupModel);
  const usesSecondaryProjection = useGroupedView && Boolean(subgroupModel && subgroupFieldId);
  const reviewTree = nested ? tree : null;
  const reviewFolds = nested && !searchQuery ? savedGroups : undefined;
  const reviewScope = useMemo(() => ({ paginationScope, reviewTree, reviewFolds }),
    [paginationScope, reviewTree, reviewFolds]);
  const showSprintReview = canReadSubItems && grouping.ready && (usesPrimaryProjection || usesSecondaryProjection);
  const [reviewedGroups, setReviewedGroups] = useState<ReadonlyMap<string, {
    scope: typeof reviewScope; key: string; projection: string;
  }>>(() => new Map());
  const reportSubgroupRows = useCallback((groupId: string, key: string, projection: string | null) => {
    setReviewedGroups((current) => {
      const group = current.get(groupId);
      const sameScope = group?.scope === reviewScope && group.key === key;

      if (projection === null ? !sameScope : sameScope && group?.projection === projection) return current;
      const next = new Map(current);

      if (projection === null) next.delete(groupId);
      else next.set(groupId, { scope: reviewScope, key, projection });
      return next;
    });
  }, [reviewScope]);
  const groupedSprintRowIds = new Set<string>();
  const remainingRowCount = getListRemainingRowCount(displayRows, visibleRowLimit);
  const loadMoreRows = useCallback(() => {
    setVisibleRowLimit((current) => current + LIST_LOAD_MORE_INCREMENT);
  }, []);

  useLayoutEffect(() => {
    const pending = pendingLoadFocus.current;

    if (!pending) return;
    pendingLoadFocus.current = undefined;
    if (!isDocumentBlock || useGroupedView || pending.viewId !== activeViewId ||
      pending.scope !== paginationScope || pending.rows !== displayRows || pending.search !== searchQuery ||
      visibleRows?.[pending.index]?.id !== pending.rowId) return;

    const doc = pending.button.ownerDocument;

    if (doc.activeElement !== pending.button &&
      (pending.button.isConnected || doc.activeElement !== doc.body)) return;

    const root = scrollContainerRef.current;
    const target = Array.from(root?.querySelectorAll<HTMLButtonElement>('button[data-testid]') ?? [])
      .find((button) => button.dataset.testid === `list-row-open-${pending.rowId}` && button.closest('.database-list') === root);

    target?.focus();
  }, [activeViewId, displayRows, isDocumentBlock, paginationScope, searchQuery, useGroupedView, visibleRows]);

  useLayoutEffect(() => {
    const pending = pendingGroupLoadFocus.current;

    if (!pending) return;
    pendingGroupLoadFocus.current = undefined;
    if (!useGroupedView || !grouping.ready || subset || subgroupFieldId || pending.viewId !== activeViewId ||
      pending.scope !== paginationScope || pending.search !== searchQuery) return;

    const group = grouping.visibleGroups.find(({ id }) => id === pending.groupId);

    if (!group || group.collapsed || group.rows !== pending.rows ||
      group.rows[pending.index]?.id !== pending.rowId) return;

    const root = scrollContainerRef.current;
    const doc = pending.button.ownerDocument;

    if (!root || pending.section.closest('.database-list') !== root ||
      (doc.activeElement !== pending.button && (pending.button.isConnected || doc.activeElement !== doc.body))) return;

    const target = Array.from(pending.section.querySelectorAll<HTMLButtonElement>('button[data-testid]'))
      .find((button) => button.dataset.testid === `list-row-open-${pending.rowId}` &&
        button.closest('section[data-group-id]') === pending.section);

    target?.focus();
  }, [activeViewId, grouping.ready, grouping.visibleGroups, groupLimits, paginationScope, searchQuery,
    subgroupFieldId, subset, useGroupedView]);

  useEffect(() => {
    const listElement = scrollContainerRef.current;

    if (!listElement || isDocumentBlock || useGroupedView || remainingRowCount === 0) return;

    const nearestPageScroller = listElement.closest('.appflowy-scroll-container');
    const scrollElement =
      listElement.scrollHeight > listElement.clientHeight
        ? listElement
        : nearestPageScroller instanceof HTMLElement
        ? nearestPageScroller
        : listElement;

    const handleScroll = () => {
      if (scrollElement.clientHeight <= 0) return;

      const distanceFromBottom =
        scrollElement === listElement
          ? scrollElement.scrollHeight - scrollElement.scrollTop - scrollElement.clientHeight
          : listElement.getBoundingClientRect().bottom - scrollElement.getBoundingClientRect().bottom;

      if (distanceFromBottom <= LIST_LOAD_MORE_THRESHOLD) loadMoreRows();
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
    if (scrollElement !== listElement) resizeObserver?.observe(listElement);
    handleScroll();

    return () => {
      scrollElement.removeEventListener('scroll', handleScroll, listenerOptions);
      resizeObserver?.disconnect();
    };
  }, [isDocumentBlock, loadMoreRows, remainingRowCount, useGroupedView]);

  const handleDropRow = useCallback(
    (sourceRowId: string, targetRowId: string, closestEdgeOfTarget: Edge) => {
      if (!rowOrders || subset) return;

      const startIndex = rowOrders.findIndex((row) => row.id === sourceRowId);
      const indexOfTarget = rowOrders.findIndex((row) => row.id === targetRowId);

      if (startIndex < 0 || indexOfTarget < 0) return;

      const finishIndex = getReorderDestinationIndex({
        axis: 'vertical',
        closestEdgeOfTarget,
        indexOfTarget,
        startIndex,
      });

      if (finishIndex === startIndex) return;

      const nextRows = reorder({ finishIndex, list: rowOrders, startIndex });
      const previousRowId = nextRows[finishIndex - 1]?.id;

      reorderRow(sourceRowId, previousRowId);
    },
    [reorderRow, rowOrders, subset]
  );

  const effectivePaddingStart = paddingStart || LIST_DESKTOP_INLINE_PADDING;
  const effectivePaddingEnd = paddingEnd || LIST_DESKTOP_INLINE_PADDING;
  const contentStyle = {
    paddingInlineEnd: effectivePaddingEnd,
    paddingInlineStart: Math.max(effectivePaddingStart - LIST_ROW_ACTIONS_WIDTH, 0),
  };
  const containerClassName = cn(
    'database-list appflowy-custom-scroller min-h-0 w-full',
    isDocumentBlock ? 'overflow-visible' : 'h-full flex-1 overflow-y-auto overflow-x-hidden'
  );

  if (rowOrders === undefined) {
    return (
      <div className={containerClassName} data-testid='database-list' dir={direction} ref={scrollContainerRef}>
        <ListLoadingIndicator fillAvailable={!isDocumentBlock} />
      </div>
    );
  }

  // A settled search with no match replaces the rows and the new row (WP09 §1.2).
  if (searchQuery !== '' && rowOrders.length === 0) {
    return (
      <div className={containerClassName} data-testid='database-list' dir={direction} ref={scrollContainerRef}>
        <DatabaseSearchEmptyState />
      </div>
    );
  }

  const renderNestedRow = (
    hierarchy: ProjectedSubItem,
    card: React.ReactNode,
    group: string | null,
    collapsed: ReadonlySet<string>,
  ) => {
    const expanded = !collapsed.has(hierarchy.id);

    return (
      <div key={hierarchy.id} className='flex min-w-0 items-start'
        style={{ paddingInlineStart: Math.min(hierarchy.depth, 5) * 14 }}
        data-testid={`list-tree-row-${hierarchy.id}`} data-depth={hierarchy.depth}
      >
        <div className='w-7 shrink-0 self-start pt-1'>
          {hierarchy.childCount > 0 && (
            <button
              type='button'
              aria-expanded={expanded}
              aria-label={t(expanded ? 'list.collapseSubItems' : 'list.expandSubItems')}
              disabled={Boolean(searchQuery)}
              className='flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 disabled:opacity-50'
              onClick={() => toggleParent(hierarchy.id, group)}
            ><span aria-hidden='true'>{expanded ? '▾' : direction === 'rtl' ? '◂' : '▸'}</span></button>
          )}
        </div>
        <div className='min-w-0 flex-1'>{card}</div>
      </div>
    );
  };

  let remainingGroupedRowBudget = visibleRowLimit;
  let subgroupReviewReady = true;
  const rowsContent = useGroupedView ? (
    grouping.visibleGroups.map((group) => {
      const groupLimit = groupLimits[group.id] ?? LIST_INITIAL_ROW_LIMIT;
      const groupRowLimit = Math.min(groupLimit, remainingGroupedRowBudget);
      const filteredGroup = !group.collapsed && tree && include !== 'all' ? filterRows(group.rows, tree, include) : undefined;
      const hasSubgroups = Boolean(subgroupModel && subgroupFieldId);
      const groupScope = JSON.stringify([group.id]);
      const groupCollapsedRows = searchQuery ? NO_COLLAPSED : savedGroups?.get(groupScope) ?? NO_COLLAPSED;
      const visibleNestedRows = nested && !group.collapsed
        ? group.rows.filter(({ id }) => visibleIds.has(id))
        : undefined;
      const nestedCandidates = visibleNestedRows && !hasSubgroups && tree
        ? new Map(visibleNestedRows.map((row) => [row.id, row] as const))
        : undefined;
      const groupEntries = nestedCandidates && tree
        ? projectNativeSubItems(nestedCandidates.keys(), tree, groupCollapsedRows)
        : undefined;
      const groupHierarchy = new Map(groupEntries?.map((entry) => [entry.id, entry] as const));
      const displayGroupRows = groupEntries && nestedCandidates ? groupEntries.flatMap(({ id }) => {
        const row = nestedCandidates.get(id);

        return row ? [row] : [];
      }) : visibleNestedRows ?? filteredGroup?.rows ?? group.rows;
      const groupRows = group.collapsed ? [] : displayGroupRows.slice(0, groupRowLimit);
      const groupRemainingRowCount = group.collapsed ? 0 : Math.max(displayGroupRows.length - groupRows.length, 0);

      remainingGroupedRowBudget -= groupRows.length;
      const renderRows = (
        rows: Row[],
        hierarchies: ReadonlyMap<string, ProjectedSubItem> = groupHierarchy,
        collapseScope = groupScope,
        collapsed = groupCollapsedRows,
      ) => rows.map((row) => {
        const hierarchy = hierarchies.get(row.id);
        const rowView = (
          <ListRow
            fields={fields}
            groupFieldId={grouping.fieldId}
            groupId={group.id}
            hideRowActions={subset}
            subItemCount={hierarchy?.childCount ?? filteredGroup?.counts.get(row.id)}
            key={`${group.id}/${row.id}`}
            openMode={isDashboardWidget ? undefined : listSettings.openMode}
            previewMode={listSettings.cardPreview}
            rowDensity={listSettings.rowDensity}
            colorFieldId={listSettings.colorFieldId}
            colorUnchecked={listSettings.colorUnchecked}
            reorderable={false}
            rowId={row.id}
            rowOrders={rowOrders}
          />
        );

        return hierarchy ? renderNestedRow(hierarchy, rowView, collapseScope, collapsed) : rowView;
      });
      const projectNestedSection = (rows: Row[], sectionId: string) => {
        // Unknown cell data does not establish membership in a real subgroup.
        if (!nested || !tree || sectionId === 'unknown') return;

        const scope = JSON.stringify([group.id, sectionId]);
        const collapsed = searchQuery ? NO_COLLAPSED : savedGroups?.get(scope) ?? NO_COLLAPSED;
        const byId = new Map(rows.map((row) => [row.id, row] as const));
        const projection = projectNativeSubItems(byId.keys(), tree, collapsed);
        const hierarchy = new Map(projection.map((entry) => [entry.id, entry] as const));
        const projectedRows = projection.flatMap(({ id }) => {
          const row = byId.get(id);

          return row ? [row] : [];
        });

        return { byId, collapsed, hierarchy, projectedRows, scope };
      };
      const renderSubgroupRows = (rows: Row[], sectionId: string) => {
        const projection = projectNestedSection(rows, sectionId);

        if (!projection || !tree) return renderRows(rows);

        const { byId, collapsed, hierarchy, projectedRows, scope } = projection;
        const cards = renderRows(projectedRows, hierarchy, scope, collapsed);

        if (searchQuery) return cards;

        const branchIds = projectNativeSubItems(byId.keys(), tree, NO_COLLAPSED)
          .filter(({ childCount }) => childCount > 0).map(({ id }) => id);

        if (!branchIds.length) return cards;

        const branches = new Map([[scope, branchIds]]);

        return (
          <>
            <div className='mb-2 ms-10'>
              <SubItemBranchButtons actions={{
                canExpand: branchIds.some((id) => collapsed.has(id)),
                canCollapse: branchIds.some((id) => !collapsed.has(id)),
                expand: () => setBranchesCollapsed(false, branches),
                collapse: () => setBranchesCollapsed(true, branches),
              }} />
            </div>
            {cards}
          </>
        );
      };

      const review = showSprintReview && usesSecondaryProjection && !group.collapsed ? {
        groupId: group.id,
        key: JSON.stringify([activeViewId, grouping.fieldId, subgroupFieldId, subgroupFieldVersion, searchQuery,
          include, groupRemainingRowCount, groupRows.map(({ id }) => id)]),
        report: reportSubgroupRows,
        projectRowIds: nested ? (rows: Row[], sectionId: string) =>
          (projectNestedSection(rows, sectionId)?.projectedRows ?? rows).map(({ id }) => id)
          : undefined,
      } : undefined;

      if (review) {
        const result = reviewedGroups.get(group.id);

        if (result?.scope === reviewScope && result.key === review.key) {
          (JSON.parse(result.projection) as string[]).forEach((id) => groupedSprintRowIds.add(id));
        } else {
          subgroupReviewReady = false;
        }
      } else if (showSprintReview && usesPrimaryProjection) {
        groupRows.forEach(({ id }) => groupedSprintRowIds.add(id));
      }

      return (
        <section data-group-id={group.id} key={group.id}>
          <ListGroupHeader
            fieldId={grouping.fieldId}
            fieldName={grouping.fieldName}
            fieldType={grouping.fieldType}
            group={group}
            groupConfigId={grouping.groupId}
          />

          {!group.collapsed ? (
            <>
              <div className='py-1'>
                {subgroupModel && subgroupFieldId ? (
                  <NativeSubgroupSections
                    key={JSON.stringify([subgroupScope, activeViewId, subgroupFieldId])}
                    field={subgroupModel}
                    fieldId={subgroupFieldId}
                    hideEmpty={Boolean(subgroup?.hideEmpty && groupRemainingRowCount === 0)}
                    renderCards={renderSubgroupRows}
                    review={review}
                    rows={groupRows}
                    testIdPrefix='list'
                  />
                ) : subset && !displayGroupRows.length ? (
                  <div className='py-2 ps-10 text-sm text-text-secondary'>{t('list.noMatchingSubItemRows')}</div>
                ) : renderRows(groupRows)}
              </div>
              {groupRemainingRowCount > 0 ? (
                <ListLoadMore
                  groupId={group.id}
                  onLoadMore={(event) => {
                    const button = event.currentTarget;
                    const firstNewRow = !subset && !subgroupFieldId ? displayGroupRows[groupRows.length] : undefined;
                    const section = button.closest<HTMLElement>('section[data-group-id]');

                    if (grouping.ready && event.detail === 0 && button.ownerDocument.activeElement === button &&
                      firstNewRow && section?.dataset.groupId === group.id &&
                      !groupRows.some(({ id }) => id === firstNewRow.id)) {
                      pendingGroupLoadFocus.current = {
                        button, section, rows: group.rows, groupId: group.id, viewId: activeViewId,
                        scope: paginationScope, search: searchQuery, index: groupRows.length, rowId: firstNewRow.id,
                      };
                    }

                    setVisibleRowLimit((currentLimit) => currentLimit + LIST_LOAD_MORE_INCREMENT);
                    setGroupLimits((current) => ({
                      ...current,
                      [group.id]: groupLimit + LIST_LOAD_MORE_INCREMENT,
                    }));
                  }}
                  remainingCount={groupRemainingRowCount}
                />
              ) : null}
              {!readOnly && !subset ? <ListGroupFooter fieldId={grouping.fieldId} groupId={group.id} /> : null}
            </>
          ) : null}

          <ListGroupSeparator />
        </section>
      );
    })
  ) : (
    <>
      {visibleRows?.map((row: Row) => {
        const hierarchy = nestedById.get(row.id);
        const rowView = (
          <ListRow
            fields={fields}
            key={row.id}
            onDropRow={handleDropRow}
            openMode={isDashboardWidget ? undefined : listSettings.openMode}
            previewMode={listSettings.cardPreview}
            rowDensity={listSettings.rowDensity}
            colorFieldId={listSettings.colorFieldId}
            colorUnchecked={listSettings.colorUnchecked}
            reorderable={!readOnly && !subset}
            hideRowActions={subset}
            subItemCount={hierarchy?.childCount ?? filtered?.counts.get(row.id)}
            rowId={row.id}
            rowOrders={rowOrders}
          />
        );

        return hierarchy ? renderNestedRow(hierarchy, rowView, null, effectiveCollapsed) : rowView;
      })}

      {remainingRowCount > 0 && isDocumentBlock ? (
        <ListLoadMore
          onLoadMore={(event) => {
            const rowId = displayRows?.[visibleRowLimit]?.id;
            const button = event.currentTarget;

            if (event.detail === 0 && rowId && button.ownerDocument.activeElement === button) {
              pendingLoadFocus.current = {
                button, rows: displayRows, viewId: activeViewId, scope: paginationScope,
                search: searchQuery, index: visibleRowLimit, rowId,
              };
            }

            loadMoreRows();
          }}
          remainingCount={remainingRowCount}
        />
      ) : null}
      {subset && displayRows?.length === 0 ? (
        <p className='py-2 ps-10 text-sm text-text-secondary' role='status'>{t('list.noMatchingSubItemRows')}</p>
      ) : null}
      {!readOnly && !subset ? <ListNewRow /> : null}
      {remainingRowCount > 0 && !isDocumentBlock ? <ListLoadMoreIndicator /> : null}
    </>
  );

  return (
    <div className={containerClassName} data-testid='database-list' dir={direction} ref={scrollContainerRef}
      role={readOnly ? (readOnlyPresentation ? 'list' : undefined) : undefined}
      aria-label={readOnly ? readOnlyPresentation?.label : undefined}>
      <ListRowLayoutScope
        className='w-full py-2'
        showCover={showCover || listSettings.cardPreview === 'cover'}
        showIcon={showIcon}
        style={contentStyle}
      >
        {showInclude && (
          <label className='mb-2 ms-10 flex min-w-0 flex-wrap items-center gap-2 text-sm text-text-secondary'>
            {t('grid.subItemInclude.label')}
            <select
              className='max-w-full rounded-lg border border-border-primary bg-fill-content px-2 py-1 text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
              value={nested ? 'nested' : include}
              onChange={(event) => {
                const value = event.currentTarget.value;

                if (value === 'all' || value === 'nested' ||
                  (!subgroupFieldId && (value === 'parents' || value === 'children'))) {
                  setIncludeChoice({ scope: includeScope, value });
                }
              }}
            >
              <option value='all'>{t('grid.subItemInclude.all')}</option>
              <option value='nested'>{t('list.nestedSubItems')}</option>
              {!subgroupFieldId && (
                <>
                  <option value='parents'>{t('grid.subItemInclude.parents')}</option>
                  <option value='children'>{t('grid.subItemInclude.children')}</option>
                </>
              )}
            </select>
          </label>
        )}
        {branchesByGroup.size > 0 && (
          <div className='mb-2 ms-10'>
            <SubItemBranchButtons actions={{
              canExpand: [...branchesByGroup].some(([scope, ids]) => ids.some((id) => savedGroups?.get(scope)?.has(id))),
              canCollapse: [...branchesByGroup].some(([scope, ids]) => ids.some((id) => !savedGroups?.get(scope)?.has(id))),
              expand: () => setBranchesCollapsed(false),
              collapse: () => setBranchesCollapsed(true),
            }} />
          </div>
        )}
        {showSprintReview && subgroupReviewReady && (
          <VisibleSprintOverview
            scope={subgroupScope}
            extra={extra}
            rowIds={useGroupedView ? [...groupedSprintRowIds] : (visibleRows ?? []).map(({ id }) => id)}
          />
        )}
        {readOnly ? rowsContent : <ListSortSubscription>{rowsContent}</ListSortSubscription>}
      </ListRowLayoutScope>
    </div>
  );
}

export function List() {
  return <ListContent />;
}

export default List;
