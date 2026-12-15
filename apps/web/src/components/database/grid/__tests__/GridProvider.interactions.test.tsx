import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useContext } from 'react';
import { createPortal } from 'react-dom';
import * as Y from 'yjs';

import { DatabaseContext, DatabaseSearchQueryContext } from '@/application/database-yjs';
import type { DatabaseContextState, GridGrouping } from '@/application/database-yjs';
import { type View, type YDoc, YjsEditorKey } from '@/application/types';
import { DatabaseHistoryScope } from '@/components/database/DatabaseHistoryScope';
import { useIsDatabaseHistoryScopeActive } from '@/components/database/databaseHistoryScopeCoordinator';
import { GridSubItemToggleContext } from '@/components/database/components/grid/grid-row/GridRowContext';
import { RenderRowType } from '@/components/database/components/grid/grid-row/useRenderRows';
import { GridSubItemDisplay } from '@/components/database/grid/GridSubItemDisplay';
import { GridProvider } from '@/components/database/grid/GridProvider';
import {
  createGridInteractionStore,
  GridInteractionContext,
  useGridContext,
  useGridHistoryScopeId,
  useGridInteractionActions,
  useIsGridCellActive,
  useIsGridRowHovered,
  useRestoreGridHistoryFocus,
} from '@/components/database/grid/useGridContext';
import { useDatabaseRowHistoryHotkeys } from '@/components/database/hooks/useDatabaseRowHistoryHotkeys';

jest.mock('@/components/database/hooks/useDatabaseRowHistoryHotkeys', () => ({
  useDatabaseRowHistoryHotkeys: jest.fn(),
}));

const mockUseDatabaseRowHistoryHotkeys = jest.mocked(useDatabaseRowHistoryHotkeys);

const grouping: GridGrouping = {
  activeGroupIds: [],
  groups: [],
  hideEmptyGroups: true,
  isGrouped: false,
  ready: true,
  rowOrders: [],
  visibleGroups: [],
};

function createContextValue(): DatabaseContextState {
  return {
    activeViewId: 'view-id',
    databaseDoc: new Y.Doc({ guid: 'database-id' }) as YDoc,
    databasePageId: 'database-id',
    readOnly: false,
    rowMap: {},
    workspaceId: 'workspace-id',
  };
}

describe('GridProvider interaction isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads native sub-items for the active Grid and collapses without a server write', async () => {
    const view = {
      view_id: 'view-id',
      workspace_id: 'workspace-id',
      extra: { databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } },
    } as View;
    const loadViewMeta = jest.fn().mockResolvedValue(view);
    const updatePage = jest.fn();

    function Probe() {
      const state = useGridContext();
      const toggle = useContext(GridSubItemToggleContext);
      const { setActiveCell, setHoverRowKey } = useGridInteractionActions();
      const childActive = useIsGridCellActive('child', 'name');
      const childHovered = useIsGridRowHovered('child');
      const parentActive = useIsGridCellActive('parent', 'name');

      return (
        <>
          <output data-testid='sub-items-grid-order'>
            {state.rows.filter(({ type }) => type === RenderRowType.Row).map(({ rowId }) => rowId).join(',')}
          </output>
          <button type='button' onClick={() => toggle?.('parent')}>Toggle parent</button>
          <button type='button' onClick={() => {
            setActiveCell({ rowId: 'child', rowKey: 'child', fieldId: 'name' });
            setHoverRowKey('child');
          }}>Activate child</button>
          <button type='button' onClick={() => setActiveCell({ rowId: 'parent', rowKey: 'parent', fieldId: 'name' })}>
            Activate parent
          </button>
          <output data-testid='sub-items-grid-focus'>
            {`${childActive},${childHovered},${parentActive}`}
          </output>
        </>
      );
    }

    render(
      <DatabaseContext.Provider value={{ ...createContextValue(), loadViewMeta, updatePage }}>
        <GridProvider grouping={{
          ...grouping,
          rowOrders: [{ id: 'child', height: 36 }, { id: 'parent', height: 36 }, { id: 'other', height: 36 }],
        }}>
          <Probe />
        </GridProvider>
      </DatabaseContext.Provider>
    );

    await waitFor(() => expect(screen.getByTestId('sub-items-grid-order').textContent).toBe('parent,child,other'));
    expect(loadViewMeta).toHaveBeenCalledWith('view-id', undefined, { authoritative: true });
    const toggleParent = () => fireEvent.click(screen.getByRole('button', { name: 'Toggle parent' }));
    const focus = () => screen.getByTestId('sub-items-grid-focus').textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Activate child' }));
    expect(focus()).toBe('true,true,false');
    toggleParent();
    expect(screen.getByTestId('sub-items-grid-order').textContent).toBe('parent,other');
    expect(focus()).toBe('false,false,false');

    toggleParent();
    expect(screen.getByTestId('sub-items-grid-order').textContent).toBe('parent,child,other');
    expect(focus()).toBe('false,false,false');
    fireEvent.click(screen.getByRole('button', { name: 'Activate parent' }));
    toggleParent();
    expect(focus()).toBe('false,false,true');
    expect(updatePage).not.toHaveBeenCalled();
    expect(view.extra).toEqual({ databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } });
  });

  it('keeps the matching sub-item hierarchy visible while searching without changing normal folds', async () => {
    const loadViewMeta = jest.fn().mockResolvedValue({
      view_id: 'view-id',
      workspace_id: 'workspace-id',
      extra: { databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } },
    } as View);
    const updatePage = jest.fn();
    const database = { ...createContextValue(), loadViewMeta, updatePage };

    function Probe() {
      const { rows } = useGridContext();
      const toggle = useContext(GridSubItemToggleContext);

      return (
        <>
          <output data-testid='search-tree'>
            {rows.filter((row) => row.type === RenderRowType.Row).map((row) => `${row.rowId}:${row.subItem?.depth}`).join(',')}
          </output>
          <button type='button' disabled={!toggle} onClick={() => toggle?.('parent')}>
            Toggle search parent
          </button>
        </>
      );
    }

    const renderGrid = (query: string, ids: string[]) => (
      <DatabaseContext.Provider value={database}>
        <DatabaseSearchQueryContext.Provider value={query}>
          <GridProvider grouping={{ ...grouping, rowOrders: ids.map((id) => ({ id, height: 36 })) }}>
            <Probe />
          </GridProvider>
        </DatabaseSearchQueryContext.Provider>
      </DatabaseContext.Provider>
    );

    const allRows = ['child', 'parent', 'other'];
    const { rerender } = render(renderGrid('', allRows));
    const tree = () => screen.getByTestId('search-tree').textContent;
    const toggle = () => (screen.getByRole('button', { name: 'Toggle search parent' }) as HTMLButtonElement);

    await waitFor(() => expect(tree()).toBe('parent:0,child:1,other:0'));
    fireEvent.click(toggle());
    expect(tree()).toBe('parent:0,other:0');

    rerender(renderGrid('تسک', ['child', 'parent']));
    expect(tree()).toBe('parent:0,child:1');
    expect(toggle().disabled).toBe(true);
    rerender(renderGrid('زیرتسک', ['child']));
    expect(tree()).toBe('child:0');

    rerender(renderGrid('', allRows));
    expect(tree()).toBe('parent:0,other:0');
    expect(toggle().disabled).toBe(false);
    expect(updatePage).not.toHaveBeenCalled();
  });

  it('shows sub-items as separate rows without changing filters, folds or metadata', async () => {
    const view = {
      view_id: 'view-id',
      workspace_id: 'workspace-id',
      extra: { databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } },
    } as View;
    const updatePage = jest.fn();
    const database = { ...createContextValue(), loadViewMeta: jest.fn().mockResolvedValue(view), updatePage };

    function Probe() {
      const { rows } = useGridContext();
      const toggle = useContext(GridSubItemToggleContext);

      return (
        <>
          <GridSubItemDisplay />
          <output data-testid='display-tree'>
            {rows.filter((row) => row.type === RenderRowType.Row).map((row) => `${row.rowId}:${row.subItem?.depth}`).join(',')}
          </output>
          <output data-testid='display-child-count'>{rows.find((row) => row.rowId === 'parent')?.subItem?.childCount}</output>
          <output data-testid='display-footer'>{rows.filter((row) => row.type === RenderRowType.NewRow ||
            row.type === RenderRowType.CalculateRow).map((row) => row.type).join(',')}</output>
          <button type='button' disabled={!toggle} onClick={() => toggle?.('parent')}>Fold parent</button>
        </>
      );
    }

    const grid = (ids: string[], query = '', readOnly = false) => (
      <DatabaseContext.Provider value={{ ...database, readOnly }}>
        <DatabaseSearchQueryContext.Provider value={query}>
          <GridProvider grouping={{ ...grouping, rowOrders: ids.map((id) => ({ id, height: 36 })) }}>
            <Probe />
          </GridProvider>
        </DatabaseSearchQueryContext.Provider>
      </DatabaseContext.Provider>
    );
    const ids = ['other', 'child', 'parent'];
    const { rerender } = render(grid(ids));
    const tree = () => screen.getByTestId('display-tree').textContent;
    const display = () => screen.getByRole('button', { name: /flatSubItems|separate rows/i });
    const fold = () => (screen.getByRole('button', { name: 'Fold parent' }) as HTMLButtonElement);

    await waitFor(() => expect(tree()).toBe('other:0,parent:0,child:1'));
    const expandAll = () => screen.getByRole('button', { name: /subItemBranches\.expand|Expand all sub-items/i }) as HTMLButtonElement;
    const collapseAll = () => screen.getByRole('button', { name: /subItemBranches\.collapse|Collapse all sub-items/i }) as HTMLButtonElement;
    expect(expandAll().getAttribute('aria-disabled')).toBe('true');
    const collapseButton = collapseAll();

    collapseButton.focus();
    fireEvent.click(collapseButton);
    expect(tree()).toBe('other:0,parent:0');
    expect(document.activeElement).toBe(collapseButton);
    expect(collapseButton.getAttribute('aria-disabled')).toBe('true');
    expect(collapseButton.tabIndex).toBe(-1);
    expect(expandAll().tabIndex).toBe(0);
    fireEvent.click(collapseButton);
    expect(tree()).toBe('other:0,parent:0');

    rerender(grid(['parent'], 'والد'));
    expect(screen.queryByRole('button', { name: /subItemBranches\.expand|Expand all sub-items/i })).toBeNull();
    rerender(grid(ids));
    expect(tree()).toBe('other:0,parent:0');
    fireEvent.click(expandAll());
    expect(tree()).toBe('other:0,parent:0,child:1');

    fireEvent.click(fold());
    expect(tree()).toBe('other:0,parent:0');
    fireEvent.click(display());
    expect(display().getAttribute('aria-pressed')).toBe('true');
    expect(fold().disabled).toBe(true);
    expect(tree()).toBe('other:undefined,child:undefined,parent:undefined');

    const include = () => screen.getByRole('combobox');
    fireEvent.change(include(), { target: { value: 'parents' } });
    expect(tree()).toBe('other:undefined,parent:0');
    expect(screen.getByTestId('display-child-count').textContent).toBe('1');
    expect(screen.getByTestId('display-footer').textContent).toBe('new-row');

    rerender(grid(['parent'], 'والد'));
    expect(tree()).toBe('parent:undefined');
    expect(screen.getByTestId('display-child-count').textContent).toBe('');

    rerender(grid(['child'], 'زیرتسک'));
    expect(tree()).toBe('');
    fireEvent.change(include(), { target: { value: 'children' } });
    expect(tree()).toBe('child:undefined');
    expect(screen.getByTestId('display-footer').textContent).toBe('');

    rerender(grid(ids));
    expect(tree()).toBe('child:undefined');
    fireEvent.change(include(), { target: { value: 'all' } });
    expect(tree()).toBe('other:undefined,child:undefined,parent:undefined');
    expect(screen.getByTestId('display-footer').textContent).toBe('new-row,calculate-row');
    fireEvent.click(display());
    expect(display().getAttribute('aria-pressed')).toBe('false');
    expect(tree()).toBe('other:0,parent:0');

    rerender(grid(ids, '', true));
    expect(screen.queryByRole('button', { name: /flatSubItems|separate rows/i })).toBeNull();
    expect(view.extra).toEqual({ databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } });
    expect(updatePage).not.toHaveBeenCalled();
  });

  it('folds one grouped branch without hiding the same sub-item in another group', async () => {
    const loadViewMeta = jest.fn().mockResolvedValue({
      view_id: 'view-id',
      workspace_id: 'workspace-id',
      extra: { databaseSubItemsV1: { version: 1, enabled: true, parents: { child: 'parent' } } },
    } as View);
    const updatePage = jest.fn();
    const database = { ...createContextValue(), loadViewMeta, updatePage };
    const rows = [{ id: 'parent', height: 36 }, { id: 'child', height: 36 }];
    const grouped: GridGrouping = {
      ...grouping,
      groupId: 'status',
      isGrouped: true,
      rowOrders: rows,
      visibleGroups: ['alpha', 'beta', 'gamma'].map((id) => ({
        id, label: id, rows, isDefault: false, visible: true, hidden: false,
        automaticallyHidden: false, collapsed: id === 'gamma',
      })),
    };

    function Probe() {
      const { rows: stream } = useGridContext();
      const toggle = useContext(GridSubItemToggleContext);
      const { setActiveCell } = useGridInteractionActions();
      const alphaActive = useIsGridCellActive('group:alpha:row:child', 'name');

      return (
        <>
          <GridSubItemDisplay />
          <output data-testid='grouped-tree'>
            {stream.filter((row) => row.type === RenderRowType.Row && row.rowId === 'child').map((row) => row.groupId).join(',')}
          </output>
          <button type='button' disabled={!toggle} onClick={() => toggle?.('parent', 'alpha')}>Toggle alpha</button>
          <button type='button' onClick={() =>
            setActiveCell({ rowId: 'child', rowKey: 'group:alpha:row:child', fieldId: 'name' })
          }>Select alpha child</button>
          <output data-testid='alpha-selection'>{String(alphaActive)}</output>
        </>
      );
    }

    const renderGrouped = (current: GridGrouping) => (
      <DatabaseContext.Provider value={database}>
        <GridProvider grouping={current}><Probe /></GridProvider>
      </DatabaseContext.Provider>
    );
    const { rerender } = render(renderGrouped(grouped));

    const button = screen.getByRole('button', { name: 'Toggle alpha' }) as HTMLButtonElement;

    await waitFor(() => expect(button.disabled).toBe(false));
    const children = () => screen.getByTestId('grouped-tree').textContent;

    expect(children()).toBe('alpha,beta');
    const selected = () => screen.getByTestId('alpha-selection').textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Select alpha child' }));
    expect(selected()).toBe('true');
    fireEvent.click(button);
    expect(children()).toBe('beta');
    expect(selected()).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /subItemBranches\.collapse|Collapse all sub-items/i }));
    expect(children()).toBe('');
    rerender(renderGrouped({
      ...grouped, visibleGroups: grouped.visibleGroups.map((group) => ({ ...group, collapsed: false })),
    }));
    expect(children()).toBe('gamma');
    fireEvent.click(screen.getByRole('button', { name: /subItemBranches\.expand|Expand all sub-items/i }));
    expect(children()).toBe('alpha,beta,gamma');
    rerender(renderGrouped(grouped));
    fireEvent.click(button);
    expect(children()).toBe('beta');
    const display = screen.getByRole('button', { name: /flatSubItems|separate rows/i });

    fireEvent.click(display);
    expect(children()).toBe('alpha,beta');
    expect(button.disabled).toBe(true);
    const include = screen.getByRole('combobox');

    fireEvent.change(include, { target: { value: 'parents' } });
    expect(children()).toBe('');
    fireEvent.change(include, { target: { value: 'children' } });
    expect(children()).toBe('alpha,beta');
    fireEvent.click(display);
    expect(children()).toBe('beta');
    fireEvent.click(button);
    expect(children()).toBe('alpha,beta');
    expect(updatePage).not.toHaveBeenCalled();
  });

  it('notifies only the interaction channel that changed', () => {
    const store = createGridInteractionStore();
    const activeCellListener = jest.fn();
    const hoverRowListener = jest.fn();

    store.subscribeActiveCell(activeCellListener);
    store.subscribeHoverRowKey(hoverRowListener);

    store.setHoverRowKey('row-a');
    expect(hoverRowListener).toHaveBeenCalledTimes(1);
    expect(activeCellListener).not.toHaveBeenCalled();

    store.setActiveCell({ fieldId: 'status', rowId: 'row-a', rowKey: 'row-a' });
    expect(activeCellListener).toHaveBeenCalledTimes(1);
    expect(hoverRowListener).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe disabled hover selectors', () => {
    const store = createGridInteractionStore();
    const subscribeHoverRowKey = jest.spyOn(store, 'subscribeHoverRowKey');
    let renderCount = 0;

    function DisabledHoverProbe() {
      const hovered = useIsGridRowHovered('row-a', false);

      renderCount += 1;
      return <output>{String(hovered)}</output>;
    }

    render(
      <GridInteractionContext.Provider
        value={{
          historyScopeId: 'test-history-scope',
          restoreHistoryFocus: jest.fn(),
          setActiveCell: store.setActiveCell,
          setHoverRowKey: store.setHoverRowKey,
          store,
        }}
      >
        <DisabledHoverProbe />
      </GridInteractionContext.Provider>
    );

    expect(subscribeHoverRowKey).not.toHaveBeenCalled();

    act(() => store.setHoverRowKey('row-a'));
    expect(renderCount).toBe(1);
  });

  it('rerenders only keyed hover and active-cell subscribers', () => {
    const renders = {
      activeA: 0,
      activeB: 0,
      base: 0,
      hoverA: 0,
      hoverB: 0,
    };

    function BaseProbe() {
      useGridContext();
      renders.base += 1;
      return null;
    }

    function HoverProbe({ rowKey, counter }: { rowKey: string; counter: 'hoverA' | 'hoverB' }) {
      const hovered = useIsGridRowHovered(rowKey);

      renders[counter] += 1;
      return <output data-testid={counter}>{String(hovered)}</output>;
    }

    function ActiveProbe({ rowKey, counter }: { rowKey: string; counter: 'activeA' | 'activeB' }) {
      const active = useIsGridCellActive(rowKey, 'status');

      renders[counter] += 1;
      return <output data-testid={counter}>{String(active)}</output>;
    }

    function Controls() {
      const { setActiveCell, setHoverRowKey } = useGridInteractionActions();

      return (
        <>
          <button onClick={() => setHoverRowKey('row-a')} type='button'>
            Hover A
          </button>
          <button onClick={() => setActiveCell({ fieldId: 'status', rowId: 'row-a', rowKey: 'row-a' })} type='button'>
            Activate A
          </button>
          <button onClick={() => setActiveCell({ fieldId: 'status', rowId: 'row-b', rowKey: 'row-b' })} type='button'>
            Activate B
          </button>
        </>
      );
    }

    render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <BaseProbe />
          <HoverProbe counter='hoverA' rowKey='row-a' />
          <HoverProbe counter='hoverB' rowKey='row-b' />
          <ActiveProbe counter='activeA' rowKey='row-a' />
          <ActiveProbe counter='activeB' rowKey='row-b' />
          <Controls />
        </GridProvider>
      </DatabaseContext.Provider>
    );

    expect(renders).toEqual({ activeA: 1, activeB: 1, base: 1, hoverA: 1, hoverB: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Hover A' }));
    expect(screen.getByTestId('hoverA').textContent).toBe('true');
    expect(renders).toEqual({ activeA: 1, activeB: 1, base: 1, hoverA: 2, hoverB: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Activate A' }));
    expect(screen.getByTestId('activeA').textContent).toBe('true');
    expect(renders).toEqual({ activeA: 2, activeB: 1, base: 1, hoverA: 2, hoverB: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Activate B' }));
    expect(screen.getByTestId('activeA').textContent).toBe('false');
    expect(screen.getByTestId('activeB').textContent).toBe('true');
    expect(renders).toEqual({ activeA: 3, activeB: 2, base: 1, hoverA: 2, hoverB: 1 });
  });

  it('scopes wheel suppression to the Grid without provider rerenders', () => {
    let baseRenderCount = 0;

    function Probe() {
      const hovered = useIsGridRowHovered('row-a');

      return <output data-testid='hover-state'>{String(hovered)}</output>;
    }

    function Controls() {
      const { setHoverRowKey } = useGridInteractionActions();

      baseRenderCount += 1;

      return (
        <>
          <button onClick={() => setHoverRowKey('row-a')} type='button'>
            Hover row
          </button>
        </>
      );
    }

    const { container } = render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <Probe />
          <Controls />
        </GridProvider>
      </DatabaseContext.Provider>
    );
    const gridRoot = container.firstElementChild as HTMLElement;

    fireEvent.click(screen.getByRole('button', { name: 'Hover row' }));
    expect(screen.getByTestId('hover-state').textContent).toBe('true');

    fireEvent.wheel(document.body);
    expect(screen.getByTestId('hover-state').textContent).toBe('true');

    fireEvent.wheel(gridRoot);
    expect(screen.getByTestId('hover-state').textContent).toBe('false');

    expect(baseRenderCount).toBe(1);
  });

  it('restores history focus after a grid-owned modal editor closes', () => {
    function Controls() {
      const { setActiveCell } = useGridInteractionActions();
      const historyScopeId = useGridHistoryScopeId();
      const restoreHistoryFocus = useRestoreGridHistoryFocus();

      return (
        <>
          <button onClick={() => setActiveCell({ fieldId: 'status', rowId: 'row-a', rowKey: 'row-a' })} type='button'>
            Activate cell
          </button>
          <button
            onClick={() => {
              restoreHistoryFocus?.();
              setActiveCell(undefined);
            }}
            type='button'
          >
            Close editor
          </button>
          {createPortal(
            <button data-database-history-scope={historyScopeId} type='button'>
              Portaled editor
            </button>,
            document.body
          )}
        </>
      );
    }

    const { container } = render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <Controls />
        </GridProvider>
      </DatabaseContext.Provider>
    );
    const gridRoot = container.firstElementChild as HTMLElement;

    fireEvent.pointerDown(gridRoot);
    fireEvent.click(screen.getByRole('button', { name: 'Activate cell' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Portaled editor' }));

    expect(mockUseDatabaseRowHistoryHotkeys).toHaveBeenLastCalledWith(undefined, {
      enabled: true,
      ignoreInput: true,
      useLatest: true,
    });

    fireEvent.pointerDown(document.documentElement);

    expect(mockUseDatabaseRowHistoryHotkeys).toHaveBeenLastCalledWith(undefined, {
      enabled: false,
      ignoreInput: true,
      useLatest: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));

    expect(mockUseDatabaseRowHistoryHotkeys).toHaveBeenLastCalledWith(undefined, {
      enabled: true,
      ignoreInput: true,
      useLatest: true,
    });

    fireEvent.pointerDown(document.documentElement);

    expect(mockUseDatabaseRowHistoryHotkeys).toHaveBeenLastCalledWith(undefined, {
      enabled: false,
      ignoreInput: true,
      useLatest: true,
    });
  });

  it('assigns a distinct history scope to each grid instance', () => {
    const { container } = render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <span>Grid A</span>
        </GridProvider>
        <GridProvider grouping={grouping}>
          <span>Grid B</span>
        </GridProvider>
      </DatabaseContext.Provider>
    );
    const scopeElements = container.querySelectorAll('[data-database-history-scope]');

    expect(scopeElements).toHaveLength(2);
    expect(scopeElements[0].getAttribute('data-database-history-scope')).not.toBe(
      scopeElements[1].getAttribute('data-database-history-scope')
    );
    expect(screen.getByText('Grid A').closest('[data-database-history-scope]')).toBe(scopeElements[0]);
    expect(screen.getByText('Grid B').closest('[data-database-history-scope]')).toBe(scopeElements[1]);
  });

  it('reuses the surrounding database history scope', () => {
    function HistoryScopeProbe() {
      return <output data-testid='grid-history-scope-id'>{useGridHistoryScopeId()}</output>;
    }

    const { container } = render(
      <DatabaseContext.Provider value={createContextValue()}>
        <DatabaseHistoryScope>
          <GridProvider grouping={grouping}>
            <HistoryScopeProbe />
          </GridProvider>
        </DatabaseHistoryScope>
      </DatabaseContext.Provider>
    );
    const scopeElements = container.querySelectorAll('[data-database-history-scope]');

    expect(scopeElements).toHaveLength(1);
    expect(screen.getByTestId('grid-history-scope-id').textContent).toBe(
      scopeElements[0].getAttribute('data-database-history-scope')
    );
  });

  it('keeps history ownership exclusive when focus moves or a grid restores it', () => {
    function RestoreHistoryButton({ name }: { name: string }) {
      const historyScopeId = useGridHistoryScopeId();
      const restoreHistoryFocus = useRestoreGridHistoryFocus();
      const isHistoryScopeActive = useIsDatabaseHistoryScopeActive(historyScopeId ?? '');

      return (
        <>
          <output data-testid={`history-scope-${name}`}>{String(isHistoryScopeActive)}</output>
          <button onClick={() => restoreHistoryFocus?.()} type='button'>
            Restore {name}
          </button>
        </>
      );
    }

    render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <span>Grid A</span>
          <RestoreHistoryButton name='A' />
        </GridProvider>
        <GridProvider grouping={grouping}>
          <span>Grid B</span>
          <RestoreHistoryButton name='B' />
        </GridProvider>
      </DatabaseContext.Provider>
    );
    const gridA = screen.getByText('Grid A').closest('[data-database-history-scope]') as HTMLElement;
    const gridB = screen.getByText('Grid B').closest('[data-database-history-scope]') as HTMLElement;

    fireEvent.pointerDown(gridA);

    expect(screen.getByTestId('history-scope-A').textContent).toBe('true');
    expect(screen.getByTestId('history-scope-B').textContent).toBe('false');

    fireEvent.pointerDown(gridB);

    expect(screen.getByTestId('history-scope-A').textContent).toBe('false');
    expect(screen.getByTestId('history-scope-B').textContent).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Restore A' }));

    expect(screen.getByTestId('history-scope-A').textContent).toBe('true');
    expect(screen.getByTestId('history-scope-B').textContent).toBe('false');

    fireEvent.pointerDown(document.documentElement);

    expect(screen.getByTestId('history-scope-A').textContent).toBe('false');
    expect(screen.getByTestId('history-scope-B').textContent).toBe('false');
  });

  it('shares one document pointer listener across grid instances', () => {
    const addEventListener = jest.spyOn(document, 'addEventListener');
    const removeEventListener = jest.spyOn(document, 'removeEventListener');
    const { unmount } = render(
      <DatabaseContext.Provider value={createContextValue()}>
        <GridProvider grouping={grouping}>
          <span>Grid A</span>
        </GridProvider>
        <GridProvider grouping={grouping}>
          <span>Grid B</span>
        </GridProvider>
      </DatabaseContext.Provider>
    );

    expect(addEventListener.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1);

    unmount();

    expect(removeEventListener.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1);
  });
});

it('uses the native Grid opening mode for its own rows without overriding explicit or other-view navigation', async () => {
  const loadViewMeta = jest.fn().mockResolvedValue({
    view_id: 'view-id', workspace_id: 'workspace-id',
    extra: { appflowy_grid_view_settings: { open_mode: 'fullPage' } },
  } as View);
  const navigateToRow = jest.fn();
  const updatePage = jest.fn();
  const database = { ...createContextValue(), loadViewMeta, navigateToRow, updatePage };
  const view = new Y.Map();
  const views = new Y.Map();
  const databaseMap = new Y.Map();

  views.set('view-id', view);
  databaseMap.set('views', views);
  database.databaseDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, databaseMap);

  function Probe() {
    const navigate = useContext(DatabaseContext)?.navigateToRow;

    return (
      <>
        <output>{navigate !== navigateToRow ? 'scoped' : 'default'}</output>
        <button type='button' onClick={() => navigate?.('row')}>Open row</button>
        <button type='button' onClick={() => navigate?.('row', 'other')}>Open other view</button>
        <button type='button' onClick={() => navigate?.('row', 'view-id', { openPagesIn: 'side_peek' })}>Open explicitly</button>
      </>
    );
  }

  const renderGrid = (activeViewId: string) => (
    <DatabaseContext.Provider value={{ ...database, activeViewId }}>
      <GridProvider grouping={grouping}><Probe /></GridProvider>
    </DatabaseContext.Provider>
  );
  const { rerender } = render(renderGrid('view-id'));

  await screen.findByText('scoped');
  fireEvent.click(screen.getByRole('button', { name: 'Open row' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('row', undefined, { openPagesIn: 'full_page' });
  fireEvent.click(screen.getByRole('button', { name: 'Open other view' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('row', 'other', undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Open explicitly' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('row', 'view-id', { openPagesIn: 'side_peek' });

  act(() => view.set('open_pages_in', 'center_peek'));
  fireEvent.click(screen.getByRole('button', { name: 'Open row' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('row', undefined, undefined);
  expect(updatePage).not.toHaveBeenCalled();

  await act(async () => { rerender(renderGrid('other')); });
  expect(screen.getByText('default')).toBeTruthy();
});
