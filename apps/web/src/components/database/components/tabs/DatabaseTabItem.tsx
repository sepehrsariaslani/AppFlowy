import { type Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { memo, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import {
  DATABASE_VIEW_LAYOUT_DEFAULT_NAMES,
  DATABASE_VIEW_LAYOUT_TO_VIEW_LAYOUT,
} from '@/application/database-yjs/database-view-doc-ops';
import { DatabaseViewLayout, View, ViewLayout, YDatabaseView, YjsDatabaseKey } from '@/application/types';
import { useReorderableItem } from '@/components/_shared/reorder/useReorderableItem';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import DropColumnIndicator from '@/components/database/components/drag-and-drop/DropColumnIndicator';
import { useMobileViewAppearance as useTabAppearance } from '@/components/database/components/tabs/mobile-view-appearance';
import { DatabaseViewActions } from '@/components/database/components/tabs/ViewActions';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { TabLabel, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const TAB_DRAG_TYPE = 'database-view-tab';
const TAB_DRAG_EDGES: Edge[] = ['left', 'right'];

export interface DatabaseTabItemProps {
  viewId: string;
  view: YDatabaseView;
  /**
   * The database's page ID in the folder/outline structure.
   * This is the main entry point for the database and remains constant.
   */
  databasePageId: string;
  /** Optional name coming from outline/meta when Yjs name is empty. */
  nameOverride?: string;
  menuViewId: string | null;
  readOnly: boolean;
  visibleViewIds: string[];
  appearanceKey?: string;
  onSetMenuViewId: (id: string | null) => void;
  onOpenDeleteModal: (id: string) => void;
  onDuplicate?: (id: string) => void;
  duplicateDisabled?: boolean;
  duplicateDisabledReason?: string;
  onOpenRenameModal: (view: View) => void;
  setTabRef: (id: string, el: HTMLElement | null) => void;
  /** Drag instance of the tab bar group; undefined disables reordering for this tab. */
  reorderInstanceId?: symbol;
}

export const DatabaseTabItem = memo(
  ({
    viewId,
    view,
    databasePageId,
    nameOverride,
    menuViewId,
    readOnly,
    visibleViewIds,
    appearanceKey,
    onSetMenuViewId,
    onOpenDeleteModal,
    onDuplicate,
    duplicateDisabled,
    duplicateDisabledReason,
    onOpenRenameModal,
    setTabRef,
    reorderInstanceId,
  }: DatabaseTabItemProps) => {
    const { t } = useTranslation();
    const { mode, setMode } = useTabAppearance(appearanceKey);
    const canOpenMenu = !readOnly || Boolean(appearanceKey);
    const tabRef = useRef<HTMLElement | null>(null);
    const activeClickScope = useRef<string>();
    const subscribeToView = useCallback(
      (onStoreChange: () => void) => {
        view.observe(onStoreChange);

        return () => {
          view.unobserve(onStoreChange);
        };
      },
      [view]
    );
    const getViewSnapshot = useCallback(() => {
      const name = view.get(YjsDatabaseKey.name) ?? null;
      const layout = view.get(YjsDatabaseKey.layout);

      // Rust-backed Yjs enum values may be BigInt. Normalize only the enum
      // before serializing the primitive external-store snapshot.
      return JSON.stringify([name, layout === null || layout === undefined ? null : String(layout)]);
    }, [view]);

    // Y.Map mutates in place, so React.memo cannot detect a renamed tab from
    // prop identity alone. The primitive snapshot also avoids rerendering this
    // tab when an unrelated view setting changes.
    const viewSnapshot = useSyncExternalStore(subscribeToView, getViewSnapshot, getViewSnapshot);
    const [rawName, rawLayoutValue] = useMemo(
      () => JSON.parse(viewSnapshot) as [string | null, string | number | null],
      [viewSnapshot]
    );

    const { dragState, shouldSuppressClick } = useReorderableItem({
      elementRef: tabRef,
      id: viewId,
      dragType: TAB_DRAG_TYPE,
      instanceId: reorderInstanceId,
      canDrag: Boolean(reorderInstanceId),
      allowedEdges: TAB_DRAG_EDGES,
    });

    const setRefs = useCallback(
      (el: HTMLElement | null) => {
        tabRef.current = el;
        setTabRef(viewId, el);
      },
      [setTabRef, viewId]
    );

    const databaseLayout = (rawLayoutValue === null ? NaN : Number(rawLayoutValue)) as DatabaseViewLayout;

    // The layout's default name when the view has none; an unknown layout is untitled.
    const defaultName = DATABASE_VIEW_LAYOUT_DEFAULT_NAMES[databaseLayout] ?? t('untitled');
    const yjsName = rawName?.trim();
    const override = nameOverride?.trim();
    // Prefer folder/outline name when available (fixes published page tab names)
    const name = override || yjsName || defaultName;

    // The layout for PageIcon (the icon follows the layout type); an unknown layout shows as a Grid.
    const computedLayout = DATABASE_VIEW_LAYOUT_TO_VIEW_LAYOUT[databaseLayout] ?? ViewLayout.Grid;

    // Build minimal View object from YDatabaseView for actions menu
    // This avoids dependency on meta/folderView for display
    const viewForActions: View = useMemo(
      () => ({
        view_id: viewId,
        name: name,
        layout: computedLayout,
        parent_view_id: databasePageId,
        children: [],
        icon: null,
        extra: null,
        is_published: false,
        is_private: false,
      }),
      [viewId, name, computedLayout, databasePageId]
    );

    return (
      <TabsTrigger
        key={viewId}
        value={viewId}
        id={`view-tab-${viewId}`}
        data-testid={`view-tab-${viewId}`}
        data-parity-id='dash-view-tab'
        aria-label={mode === 'icon' ? name : undefined}
        aria-haspopup={canOpenMenu ? 'menu' : undefined}
        aria-expanded={canOpenMenu ? menuViewId === viewId : undefined}
        aria-keyshortcuts={canOpenMenu ? 'Shift+F10' : undefined}
        title={mode === 'icon' ? name : undefined}
        className={cn(mode === 'icon' ? 'min-w-9' : 'min-w-[80px] max-w-[360px]',
          dragState.type === 'dragging' && 'opacity-40')}
        onKeyDown={(event) => {
          if (!canOpenMenu || event.target !== event.currentTarget ||
              (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
          event.preventDefault();
          event.stopPropagation();
          onSetMenuViewId(viewId);
        }}
        ref={setRefs}
        onMouseDownCapture={(event) => {
          // Radix selects tabs on mouse-down. Remember which tab was already
          // active before that selection, so a switch can't also open a menu.
          activeClickScope.current = event.target instanceof Node && event.currentTarget.contains(event.target) &&
            event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
            event.currentTarget.getAttribute('aria-selected') === 'true' ? appearanceKey : undefined;
        }}
        onPointerCancel={() => { activeClickScope.current = undefined; }}
        onClickCapture={(e) => {
          // Portaled menu items can bubble through the React tree, but aren't tab clicks.
          if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
          const originalScope = activeClickScope.current;

          activeClickScope.current = undefined;
          // Swallow the click that fires right after a drag so the dragged tab
          // isn't (re-)selected on drop.
          if (shouldSuppressClick()) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }

          if (originalScope && originalScope === appearanceKey && e.detail > 0 &&
              e.currentTarget.getAttribute('aria-selected') === 'true' && !e.ctrlKey && !e.metaKey &&
              !e.shiftKey && !e.altKey && menuViewId !== viewId) {
            onSetMenuViewId(viewId);
          }
        }}
      >
        <TabLabel
          onPointerDown={(e) => {
            // For left-click, let Radix UI tabs handle it via onValueChange
            if (e.button === 0) {
              return;
            }

            // For right-click and other buttons, prevent default and handle menu
            e.preventDefault();
            e.stopPropagation();

            if (!canOpenMenu) return;

            if (viewId !== menuViewId) {
              onSetMenuViewId(viewId);
            } else {
              onSetMenuViewId(null);
            }
          }}
          className={'flex items-center gap-1.5 overflow-hidden'}
        >
          {mode !== 'name' && (
            <span aria-hidden='true' className='shrink-0'>
              <PageIcon iconSize={16} view={{ layout: computedLayout }} className='!h-4 !w-4 text-base leading-[1.3rem]' />
            </span>
          )}

          {mode !== 'icon' && <Tooltip delayDuration={500}>
            <TooltipTrigger asChild>
              <span
                onContextMenu={(e) => {
                  e.preventDefault();
                }}
                className={'flex-1 truncate'}
              >
                {name || t('grid.title.placeholder')}
              </span>
            </TooltipTrigger>
            <TooltipContent sideOffset={10} side={'right'}>
              {name}
            </TooltipContent>
          </Tooltip>}
        </TabLabel>
        <DropdownMenu
          modal
          onOpenChange={(open) => {
            if (!open) {
              onSetMenuViewId(null);
            }
          }}
          open={menuViewId === viewId}
        >
          <DropdownMenuTrigger asChild>
            <div className={'pointer-events-none absolute bottom-0 left-0 opacity-0'} />
          </DropdownMenuTrigger>
          <DropdownMenuContent side={'bottom'} align={'start'} onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (appearanceKey && document.activeElement === document.body) tabRef.current?.focus();
          }}>
            {menuViewId === viewId && (
              <DatabaseViewActions
                onOpenDeleteModal={onOpenDeleteModal}
                onDuplicate={onDuplicate}
                onOpenRenameModal={onOpenRenameModal}
                deleteDisabled={visibleViewIds.length <= 1}
                duplicateDisabled={duplicateDisabled}
                duplicateDisabledReason={duplicateDisabledReason}
                view={viewForActions}
                appearance={appearanceKey ? { mode, setMode } : undefined}
                readOnly={readOnly}
              />
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {dragState.type === 'over' ? <DropColumnIndicator edge={dragState.closestEdge} /> : null}
      </TabsTrigger>
    );
  }
);

DatabaseTabItem.displayName = 'DatabaseTabItem';
