import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useDatabaseContext, useDatabaseSearchQuery } from '@/application/database-yjs';
import type { GridGrouping } from '@/application/database-yjs';
import type { FlatSubItemInclude } from '@/application/database-yjs/native-sub-items';
import { DatabaseContext } from '@/application/database-yjs/context';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { useNativeRowOpeningContext } from '@/application/database-yjs/hooks/useNativeRowOpeningContext';
import {
  EMBEDDED_GRID_INITIAL_ROW_LIMIT,
  EMBEDDED_GRID_LOAD_MORE_INCREMENT,
  getRenderRowKey,
  RenderRowType,
  useRenderRows,
} from '@/components/database/components/grid/grid-row';
import type { RenderRow } from '@/components/database/components/grid/grid-row';
import { GridSubItemToggleContext } from '@/components/database/components/grid/grid-row/GridRowContext';
import { GridSubItemDisplayContext } from '@/components/database/grid/GridSubItemDisplay';
import { useNativeGridSubItems } from '@/components/database/grid/useNativeGridSubItems';
import { createRowSelection, GridRowSelectionContext } from '@/components/database/grid/GridRowSelection';
import { useDatabaseHistoryScopeContext } from '@/components/database/DatabaseHistoryScope';
import { useDatabaseHistoryScope } from '@/components/database/databaseHistoryScopeCoordinator';
import {
  createGridInteractionStore,
  GridContext,
  GridHydrationContext,
  GridInteractionContext,
  GridStickyHeaderContext,
} from '@/components/database/grid/useGridContext';

const SEARCH_EXPANDED_SUB_ITEMS = new Set<string>();

type GridProviderProps = {
  children: ReactNode;
  grouping: GridGrouping;
};

type GridProviderContentProps = GridProviderProps & {
  activateHistoryScope: () => void;
  clearHistoryScope?: () => void;
  historyScopeId: string;
  ownsHistoryScope: boolean;
};

/**
 * The header row of `rows` that shows the open property editor: the one it was
 * opened from (`openedFrom`) while the stream still has it, else the first. A
 * grouped stream repeats its header row once per expanded group; the sticky
 * header is not in the stream.
 */
function getPropertyEditorRowKey(rows: RenderRow[], openedFrom?: string) {
  let firstRowKey: string | undefined;

  for (const row of rows) {
    if (row.type !== RenderRowType.Header) continue;

    const rowKey = getRenderRowKey(row);

    if (rowKey === openedFrom) return rowKey;
    firstRowKey ??= rowKey;
  }

  return firstRowKey;
}

export const GridProvider = (props: GridProviderProps) => {
  const inheritedHistoryScope = useDatabaseHistoryScopeContext();

  if (inheritedHistoryScope) {
    return (
      <GridProviderContent
        {...props}
        activateHistoryScope={inheritedHistoryScope.activateHistoryScope}
        historyScopeId={inheritedHistoryScope.historyScopeId}
        ownsHistoryScope={false}
      />
    );
  }

  return <StandaloneGridProvider {...props} />;
};

function StandaloneGridProvider(props: GridProviderProps) {
  const { readOnly } = useDatabaseContext();
  const { activateHistoryScope, clearHistoryScope, historyScopeId } = useDatabaseHistoryScope({ enabled: !readOnly });

  return (
    <GridProviderContent
      {...props}
      activateHistoryScope={activateHistoryScope}
      clearHistoryScope={clearHistoryScope}
      historyScopeId={historyScopeId}
      ownsHistoryScope
    />
  );
}

function GridProviderContent({
  activateHistoryScope,
  children,
  clearHistoryScope,
  grouping,
  historyScopeId,
  ownsHistoryScope,
}: GridProviderContentProps) {
  const { rowOrders, hydrating } = grouping;
  // The field whose property editor is open, and the header row it was opened from.
  const [activeProperty, setActiveProperty] = useState<{ fieldId: string; rowKey?: string }>();
  const setActivePropertyId = useCallback((fieldId?: string, rowKey?: string) => {
    setActiveProperty(fieldId ? { fieldId, rowKey } : undefined);
  }, []);
  const databaseContext = useDatabaseContext();
  const { isDocumentBlock, activeViewId, isDashboardWidget, dataSource } = databaseContext;
  const searching = useDatabaseSearchQuery() !== '';
  const nativeMetadata = useNativeViewExtra(!isDocumentBlock && !isDashboardWidget && dataSource?.type !== 'history');
  const subItems = useNativeGridSubItems(nativeMetadata, grouping.isGrouped ? grouping.groupId : undefined);
  const [flatScope, setFlatScope] = useState<string>();
  const [includeChoice, setIncludeChoice] = useState<{ scope: string; value: FlatSubItemInclude }>();
  const canChooseSubItemDisplay = Boolean(subItems && subItems.tree.parents.size > 0) && !hydrating &&
    !databaseContext.readOnly && databaseContext.canWrite !== false && !databaseContext.templateEditingRowId;
  const flat = canChooseSubItemDisplay && flatScope === nativeMetadata.scope;
  const include = flat && includeChoice?.scope === nativeMetadata.scope ? includeChoice.value : 'all';
  const visibleBranches = useMemo(() => {
    if (!subItems || !rowOrders || flat || searching || !canChooseSubItemDisplay) return [];
    const visible = new Set(rowOrders.map(({ id }) => id));
    const findParents = (ids: ReadonlySet<string>) => {
      const result = new Set<string>();

      for (const child of ids) {
        const parent = subItems.tree.parents.get(child);

        if (parent && ids.has(parent)) result.add(parent);
      }
      return [...result];
    };

    return grouping.isGrouped
      ? grouping.visibleGroups.filter((group) => !group.collapsed).map((group) => ({
        groupId: group.id,
        ids: findParents(new Set(group.rows.map(({ id }) => id).filter((id) => visible.has(id)))),
        collapsed: subItems.groupCollapsed.get(group.id),
      })).filter(({ ids }) => ids.length > 0)
      : ([{ groupId: undefined, ids: findParents(visible), collapsed: subItems.collapsed }]).filter(({ ids }) => ids.length > 0);
  }, [canChooseSubItemDisplay, flat, grouping.isGrouped, grouping.visibleGroups, rowOrders, searching, subItems]);
  const display = useMemo(() => canChooseSubItemDisplay ? {
    flat,
    include,
    chooseIncluded: (value: FlatSubItemInclude) => setIncludeChoice({ scope: nativeMetadata.scope, value }),
    toggleFlat: () => setFlatScope((previous) => previous === nativeMetadata.scope ? undefined : nativeMetadata.scope),
    branchActions: subItems && visibleBranches.length ? {
      canExpand: visibleBranches.some(({ ids, collapsed }) => ids.some((id) => collapsed?.has(id))),
      canCollapse: visibleBranches.some(({ ids, collapsed }) => ids.some((id) => !collapsed?.has(id))),
      expand: () => subItems.setBranchesCollapsed(visibleBranches, false),
      collapse: () => subItems.setBranchesCollapsed(visibleBranches, true),
    } : undefined,
  } : undefined, [canChooseSubItemDisplay, flat, include, nativeMetadata.scope, subItems, visibleBranches]);
  const scopedDatabaseContext = useNativeRowOpeningContext(databaseContext, nativeMetadata.extra, 'grid');
  const projectedSubItems = useMemo(() => {
    if (hydrating || !subItems) return undefined;

    // Match the installed Sub-items panel: reveal matches without changing the user's folds.
    // The render projection only receives settled, already-filtered rowOrders.
    return searching ? { tree: subItems.tree, collapsed: SEARCH_EXPANDED_SUB_ITEMS } : subItems;
  }, [hydrating, searching, subItems]);
  // Each database view owns independent transient interaction state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const interactionStore = useMemo(() => createGridInteractionStore(), [activeViewId]);
  // Selection is transient and belongs to the current view.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selection = useMemo(() => createRowSelection(), [activeViewId]);
  const [visibleRowLimit, setVisibleRowLimit] = useState(EMBEDDED_GRID_INITIAL_ROW_LIMIT);
  const embeddedVisibleRowLimit = isDocumentBlock ? visibleRowLimit : undefined;
  const {
    rows: initialRows,
    remainingRowCount,
    lastVisibleRowId,
  } = useRenderRows(rowOrders, {
    grouping,
    hydrating,
    visibleRowLimit: embeddedVisibleRowLimit,
    subItems: projectedSubItems,
    flattenSubItems: flat,
    flatSubItemInclude: include,
  });
  const initialRowsRef = useRef(initialRows);

  useEffect(() => {
    if (hydrating || rowOrders === undefined) return;
    selection.retain(new Set(initialRows.filter((row) => row.type === RenderRowType.Row && row.rowId).map((row) => row.rowId as string)));
  }, [hydrating, initialRows, rowOrders, selection]);

  // Publish the latest committed render rows for DnD callbacks. Updating this
  // ref during render would expose data from an interrupted concurrent render.
  useLayoutEffect(() => {
    initialRowsRef.current = initialRows;
  }, [initialRows]);

  // The installed Grid drops selection for descendants hidden by folding.
  // Do this after the row projection commits, not from inside a state updater.
  useLayoutEffect(() => {
    if (!projectedSubItems) return;
    const active = interactionStore.getActiveCell();
    const hovered = interactionStore.getHoverRowKey();

    if (active && !initialRows.some((row) => row.type === RenderRowType.Row && getRenderRowKey(row) === active.rowKey)) {
      interactionStore.setActiveCell(undefined);
    }

    if (hovered && !initialRows.some((row) => row.type === RenderRowType.Row && getRenderRowKey(row) === hovered)) {
      interactionStore.setHoverRowKey(undefined);
    }
  }, [initialRows, interactionStore, projectedSubItems]);
  const [optimisticRows, setOptimisticRows] = useState<{ base: RenderRow[]; value: RenderRow[] } | null>(null);
  const rows = grouping.isGrouped || projectedSubItems || optimisticRows?.base !== initialRows
    ? initialRows
    : optimisticRows.value;
  const setRows = useCallback((value: RenderRow[]) => {
    setOptimisticRows({ base: initialRowsRef.current, value });
  }, []);
  const activePropertyId = activeProperty?.fieldId;
  const activePropertyRowKey = useMemo(
    () => (activeProperty ? getPropertyEditorRowKey(rows, activeProperty.rowKey) : undefined),
    [activeProperty, rows]
  );
  const isWheelingRef = useRef(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleRowLimit(EMBEDDED_GRID_INITIAL_ROW_LIMIT);
    clearHistoryScope?.();
  }, [activeViewId, clearHistoryScope, isDocumentBlock]);

  useEffect(() => {
    const element = ref.current;

    if (!element) return;

    let timeoutId: NodeJS.Timeout | null = null;

    const onWheel = () => {
      timeoutId && clearTimeout(timeoutId);
      isWheelingRef.current = true;
      interactionStore.setHoverRowKey(undefined);

      timeoutId = setTimeout(() => {
        isWheelingRef.current = false;
      }, 300);
    };

    const listenerOptions: AddEventListenerOptions = { passive: true };

    element.addEventListener('wheel', onWheel, listenerOptions);

    return () => {
      element.removeEventListener('wheel', onWheel, listenerOptions);
      if (timeoutId) clearTimeout(timeoutId);
      isWheelingRef.current = false;
    };
  }, [interactionStore]);

  const handleHoverRowStart = useCallback(
    (rowKey?: string) => {
      if (isWheelingRef.current) {
        return;
      }

      interactionStore.setHoverRowKey(rowKey);
    },
    [interactionStore]
  );

  const handleSetActiveCell = useCallback(
    (nextActiveCell: ReturnType<typeof interactionStore.getActiveCell>) => {
      interactionStore.setActiveCell(nextActiveCell);

      if (nextActiveCell) activateHistoryScope();
    },
    [activateHistoryScope, interactionStore]
  );
  const restoreHistoryFocus = activateHistoryScope;

  const loadMoreRows = useCallback(() => {
    setVisibleRowLimit((prev) => prev + EMBEDDED_GRID_LOAD_MORE_INCREMENT);
  }, []);

  const revealCreatedRow = useCallback(() => {
    if (!isDocumentBlock) return;

    setVisibleRowLimit((prev) => prev + 1);
  }, [isDocumentBlock]);

  const [showStickyHeader, setShowStickyHeader] = useState(false);
  const contextValue = useMemo(
    () => ({
      rowOrders,
      rows,
      setRows,
      activePropertyId,
      activePropertyRowKey,
      setActivePropertyId,
      remainingRowCount,
      lastVisibleRowId,
      loadMoreRows,
      revealCreatedRow,
      setShowStickyHeader,
      isGrouped: grouping.isGrouped,
    }),
    [
      rowOrders,
      rows,
      setRows,
      activePropertyId,
      activePropertyRowKey,
      setActivePropertyId,
      remainingRowCount,
      lastVisibleRowId,
      loadMoreRows,
      revealCreatedRow,
      grouping.isGrouped,
    ]
  );
  const interactionContextValue = useMemo(
    () => ({
      historyScopeId,
      restoreHistoryFocus,
      setActiveCell: handleSetActiveCell,
      setHoverRowKey: handleHoverRowStart,
      store: interactionStore,
    }),
    [handleHoverRowStart, handleSetActiveCell, historyScopeId, interactionStore, restoreHistoryFocus]
  );

  return (
    <GridContext.Provider value={contextValue}>
      <GridStickyHeaderContext.Provider value={showStickyHeader}>
        <GridHydrationContext.Provider value={hydrating}>
          <GridInteractionContext.Provider value={interactionContextValue}>
            <GridRowSelectionContext.Provider value={selection}>
            <div
              ref={ref}
              data-database-history-scope={ownsHistoryScope ? historyScopeId : undefined}
              className={'flex min-h-0 flex-1 flex-col'}
            >
              <GridSubItemDisplayContext.Provider value={display}>
                <GridSubItemToggleContext.Provider value={flat || searching || !projectedSubItems ? undefined : subItems?.toggle}>
                  <DatabaseContext.Provider value={scopedDatabaseContext}>{children}</DatabaseContext.Provider>
                </GridSubItemToggleContext.Provider>
              </GridSubItemDisplayContext.Provider>
            </div>
            </GridRowSelectionContext.Provider>
          </GridInteractionContext.Provider>
        </GridHydrationContext.Provider>
      </GridStickyHeaderContext.Provider>
    </GridContext.Provider>
  );
}
