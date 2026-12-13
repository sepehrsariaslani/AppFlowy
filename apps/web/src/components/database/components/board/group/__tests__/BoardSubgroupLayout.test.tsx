import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext } from 'react';
import * as Y from 'yjs';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';

import { useDatabaseContext, useFieldSelector, useRowMetaSelector } from '@/application/database-yjs';
import { FieldType } from '@/application/database-yjs/database.type';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { RowCoverType, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import type { YDatabaseField, YDoc } from '@/application/types';

import { SubgroupBoardCover } from '../../card/SubgroupBoardCover';
import { BoardSubgroupLayout } from '../BoardSubgroupLayout';
import { BoardSprintViewContext } from '../board-display-context';

jest.mock('@/application/database-yjs', () => ({
  FieldVisibility: { AlwaysHidden: 2 },
  isAIFieldType: (type: number) => type === 99,
  useFieldsSelector: () => [
    { fieldId: 'title', fieldType: 0, isPrimary: true },
    { fieldId: 'status', fieldType: 3 },
    { fieldId: 'due', fieldType: 2 },
    { fieldId: 'hidden-property', fieldType: 0, visibility: 2 },
    { fieldId: 'ai-property', fieldType: 99 },
  ],
  useCellSelector: ({ rowId }: { rowId: string }) => ({ data: rowId }),
  useDatabaseContext: jest.fn(),
  useFieldSelector: jest.fn(),
  usePrimaryFieldId: () => 'title',
  useRowMetaSelector: jest.fn(),
}));

jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({ useNativeViewExtra: jest.fn() }));
jest.mock('@/components/app/app.hooks', () => ({ useAIEnabled: () => false }));
jest.mock('@/components/main/app.hooks', () => ({
  useIsAuthenticatedOptional: () => true,
  useAuthenticatedUserIdOptional: () => 'account-a',
}));
jest.mock('@/components/database/grid/GridSprintOverview', () => ({
  VisibleSprintOverview: ({ rowIds }: { rowIds: string[] }) => (
    <span data-testid='board-subgroup-sprint-rows'>{rowIds.join(',')}</span>
  ),
}));
jest.mock('@/components/database/components/field/CardField', () => ({
  __esModule: true,
  default: ({ fieldId, forceReadOnly }: { fieldId: string; forceReadOnly: boolean }) => (
    <span data-readonly={forceReadOnly}>{fieldId}</span>
  ),
}));
jest.mock('@/components/database/components/board/column/useRenderColumn', () => ({
  useRenderColumn: (id: string) => ({ header: id }),
}));
jest.mock('@/components/database/grid/GridBulkFields', () => ({
  GridBulkFields: ({ ids }: { ids: () => string[] }) => <output data-testid='subgroup-selected-rows'>{ids().join(',')}</output>,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { shown?: string; total?: string; name?: string }) => {
      if (key === 'board.subgroupPageCount') return `${key}:${values?.shown}/${values?.total}`;
      if (key === 'board.subgroupJumpOption') return `${values?.name} (cards: ${values?.total})`;
      return key;
    },
  }),
}));

function setFixture() {
  const fieldDoc = new Y.Doc();
  const field = fieldDoc.getMap('field') as YDatabaseField;
  const navigateToRow = jest.fn();
  jest.mocked(useRowMetaSelector).mockReturnValue(undefined);

  field.set(YjsDatabaseKey.type, FieldType.Checkbox);
  jest.mocked(useDatabaseContext).mockReturnValue({ navigateToRow } as ReturnType<typeof useDatabaseContext>);
  jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 0 });
  jest.mocked(useNativeViewExtra).mockReturnValue({
    scope: 'board-a', extra: { databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true } },
  });
  return { fieldDoc, navigateToRow };
}

it('opens visible tasks, counts duplicates once per lane and separates unloaded rows', async () => {
  const { fieldDoc, navigateToRow } = setFixture();
  const doc = new Y.Doc() as YDoc;
  const pendingDoc = new Y.Doc() as YDoc;
  const row = new Y.Map();
  const cells = new Y.Map();
  const cell = new Y.Map();
  const shared = { id: 'shared', height: 36 };

  jest.mocked(useRowMetaSelector).mockImplementation((id) => ({
    cover: id === 'shared'
      ? { cover_type: RowCoverType.AssetCover, data: '2', offset: 0 }
      : { cover_type: RowCoverType.FileCover, data: 'https://invalid.example/external.png', offset: 0 },
  }) as ReturnType<typeof useRowMetaSelector>);

  doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
  row.set(YjsDatabaseKey.cells, cells);
  cells.set('complete', cell);
  cell.set(YjsDatabaseKey.field_type, FieldType.Checkbox);
  cell.set(YjsDatabaseKey.data, 'Yes');

  const { unmount } = render(
    <BoardSubgroupLayout
      columns={[{ id: 'todo' }, { id: 'hidden' }, { id: 'done' }]}
      fieldId='status'
      groupResult={new Map([['todo', [shared, { id: 'pending', height: 36 }]], ['done', [shared]]])}
      groupingRows={{ shared: doc, pending: pendingDoc }}
    >
      <div data-testid='ordinary-board' />
    </BoardSubgroupLayout>
  );
  const checked = within(screen.getByTestId('board-subgroup-checked'));
  const board = screen.getByRole('region', { name: 'board.subgroupBoardRegion' });

  expect(board.tabIndex).toBe(0);
  board.focus();
  expect(document.activeElement).toBe(board);

  const checkedToggle = checked.getByRole('button', { name: 'gallery.subgroups.checked 1' });
  const panelId = checkedToggle.getAttribute('aria-controls');
  const checkedPanel = panelId && document.getElementById(panelId);

  expect(checkedPanel).toBeTruthy();
  expect(checkedPanel && checkedPanel.hidden).toBe(false);
  expect(screen.queryByText('board.subgroupAllCollapsed')).toBeNull();
  expect(checked.getAllByTestId('board-subgroup-task-shared')).toHaveLength(2);
  expect(checked.getAllByTestId('board-subgroup-cover-image').map((img) => img.getAttribute('src')))
    .toEqual(['/covers/m_cover_image_2.png', '/covers/m_cover_image_2.png']);
  expect(within(screen.getByTestId('board-subgroup-unknown')).queryByTestId('board-subgroup-cover-image')).toBeNull();
  expect(screen.queryByText('hidden')).toBeNull();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('2');
  expect(screen.getByTestId('board-subgroup-column-count-done').textContent).toBe('1');
  expect(screen.queryByTestId('board-subgroup-column-count-hidden')).toBeNull();
  expect(checked.getAllByText('due')).toHaveLength(2);
  expect(checked.getAllByText('due').every((node) => node.dataset.readonly === 'true')).toBe(true);
  expect(screen.queryByText('hidden-property')).toBeNull();
  expect(screen.queryByText('ai-property')).toBeNull();
  expect(screen.queryByText('status')).toBeNull();
  expect(within(screen.getByTestId('board-subgroup-unknown')).getByTestId('board-subgroup-task-pending')).toBeTruthy();
  expect(screen.queryByTestId('board-subgroup-unchecked')).toBeNull();
  const collapse = screen.getByRole('button', { name: 'board.collapseVisibleSubgroups' });
  const expand = screen.getByRole('button', { name: 'board.expandVisibleSubgroups' });

  collapse.focus();
  fireEvent.click(collapse);
  expect(document.activeElement).toBe(collapse);
  expect(collapse.getAttribute('aria-disabled')).toBe('true');
  expect(screen.queryByTestId('board-subgroup-task-shared')).toBeNull();
  expect(screen.queryByTestId('board-subgroup-task-pending')).toBeNull();
  expect(checkedToggle.getAttribute('aria-controls')).toBe(panelId);
  expect(checkedToggle.getAttribute('aria-expanded')).toBe('false');
  expect(checkedPanel && checkedPanel.hidden).toBe(true);
  expect(screen.getByRole('status').textContent).toBe('board.subgroupAllCollapsed');
  const jump = screen.getByRole<HTMLSelectElement>('combobox', { name: 'board.subgroupJumpLabel' });
  expect(within(jump).getByRole('option', { name: 'gallery.subgroups.checked (cards: 1)' }).getAttribute('value')).toBe('checked');
  expect(within(jump).getByRole('option', { name: 'gallery.subgroups.unknown (cards: 1)' }).getAttribute('value')).toBe('unknown');
  const go = screen.getByRole<HTMLButtonElement>('button', { name: 'board.subgroupJumpGo' });

  expect(go.disabled).toBe(true);
  jump.focus();
  fireEvent.change(jump, { target: { value: 'checked' } });
  expect(document.activeElement).toBe(jump);
  fireEvent.click(go);
  expect(document.activeElement).toBe(checkedToggle);
  expect(checkedToggle.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByTestId('board-subgroup-task-shared')).toBeNull();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('2');
  expect(navigateToRow).not.toHaveBeenCalled();
  fireEvent.click(expand);
  expect(expand.getAttribute('aria-disabled')).toBe('true');
  expect(checkedPanel && checkedPanel.hidden).toBe(false);
  expect(checked.getAllByTestId('board-subgroup-task-shared')).toHaveLength(2);
  expect(screen.getByTestId('board-subgroup-task-pending')).toBeTruthy();
  fireEvent.click(checked.getAllByTestId('board-subgroup-task-shared')[0]);
  expect(navigateToRow).toHaveBeenCalledWith('shared');

  await act(async () => { cell.set(YjsDatabaseKey.data, 'No'); });
  expect(screen.queryByTestId('board-subgroup-checked')).toBeNull();
  expect(jump.value).toBe('');
  expect(go.disabled).toBe(true);
  await act(async () => { cell.set(YjsDatabaseKey.data, 'Yes'); });
  expect(screen.getByTestId('board-subgroup-checked')).toBeTruthy();
  expect(jump.value).toBe('');
  expect(go.disabled).toBe(true);
  await act(async () => { cell.set(YjsDatabaseKey.data, 'No'); });
  const uncheckedLane = () => within(screen.getByTestId('board-subgroup-unchecked'));
  const uncheckedToggle = () => uncheckedLane().getByRole('button', { name: 'gallery.subgroups.unchecked 1' });

  expect(uncheckedLane().getAllByTestId('board-subgroup-task-shared')).toHaveLength(2);
  fireEvent.click(uncheckedToggle());
  fireEvent.click(screen.getByRole('button', { name: 'board.showRegularBoard' }));
  expect(screen.getByTestId('ordinary-board')).toBeTruthy();
  expect(screen.queryByTestId('board-subgroups')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'board.showSubgroupBoard' }));
  expect(screen.getByTestId('board-subgroups')).toBeTruthy();
  expect(uncheckedToggle().getAttribute('aria-expanded')).toBe('false');
  expect(uncheckedLane().queryByTestId('board-subgroup-task-shared')).toBeNull();
  expect(screen.getByTestId('board-subgroup-task-pending')).toBeTruthy();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('2');
  fireEvent.click(uncheckedToggle());
  expect(uncheckedLane().getAllByTestId('board-subgroup-task-shared')).toHaveLength(2);

  unmount();
  fieldDoc.destroy();
  doc.destroy();
  pendingDoc.destroy();
});

it('bounds card placements and preserves the historical board without live metadata', () => {
  const { fieldDoc } = setFixture();
  const rows = Array.from({ length: 51 }, (_, index) => ({ height: 36, id: `task-${index + 1}` }));
  const ui = () => (
    <BoardSubgroupLayout columns={[{ id: 'todo' }]} fieldId='status' groupResult={new Map([['todo', rows]])} groupingRows={{}}>
      <div data-testid='ordinary-board' />
    </BoardSubgroupLayout>
  );
  const { rerender, unmount } = render(ui());

  expect(screen.getAllByTestId(/^board-subgroup-task-/)).toHaveLength(50);
  expect(screen.queryByTestId('board-subgroup-task-task-51')).toBeNull();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('51');
  const more = screen.getByRole('button', { name: 'grid.row.loadMore' });
  const pageCount = screen.getByTestId('board-subgroup-page-count');

  expect(pageCount.textContent).toBe('board.subgroupPageCount:50/51');
  more.focus();
  fireEvent.click(more);
  expect(document.activeElement).toBe(screen.getByTestId('board-subgroup-task-task-51'));
  expect(pageCount.textContent).toBe('board.subgroupPageCount:51/51');
  expect(screen.queryByRole('button', { name: 'grid.row.loadMore' })).toBeNull();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('51');
  const firstPage = screen.getByRole('button', { name: 'board.subgroupFirstPage' });
  const scroller = screen.getByRole('region', { name: 'board.subgroupBoardRegion' });

  scroller.scrollTop = 100;
  firstPage.focus();
  fireEvent.click(firstPage);
  expect(document.activeElement).toBe(scroller);
  expect(scroller.scrollTop).toBe(0);
  expect(screen.queryByTestId('board-subgroup-task-task-51')).toBeNull();
  expect(pageCount.textContent).toBe('board.subgroupPageCount:50/51');
  expect(screen.getByRole('button', { name: 'grid.row.loadMore' })).toBeTruthy();
  expect(screen.getByTestId('board-subgroup-column-count-todo').textContent).toBe('51');

  jest.mocked(useDatabaseContext).mockReturnValue({
    dataSource: { type: 'history', id: 'snapshot' },
  } as ReturnType<typeof useDatabaseContext>);
  rerender(ui());
  expect(jest.mocked(useNativeViewExtra)).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('ordinary-board')).toBeTruthy();
  expect(screen.queryByTestId('board-subgroups')).toBeNull();
  unmount();
  fieldDoc.destroy();
});

it('accepts theme gradients but ignores arbitrary color values', () => {
  const { rerender } = render(
    <SubgroupBoardCover cover={{ cover_type: RowCoverType.GradientCover, data: 'appflowy_them_color_gradient1' }} />
  );

  expect(screen.getByTestId('board-subgroup-cover-paint').getAttribute('aria-hidden')).toBe('true');
  rerender(<SubgroupBoardCover cover={{ cover_type: RowCoverType.ColorCover, data: 'url(https://invalid.example/color.png)' }} />);
  expect(screen.queryByTestId('board-subgroup-cover-paint')).toBeNull();
});

it('applies the native Board mode in subgroup and ordinary cards without changing history or dashboard navigation', () => {
  const { fieldDoc, navigateToRow } = setFixture();
  const doc = new Y.Doc() as YDoc;
  const base: DatabaseContextState = {
    activeViewId: 'board-a', databaseDoc: doc, databasePageId: 'database-a',
    navigateToRow, readOnly: false, rowMap: {}, workspaceId: 'workspace-a',
  };

  jest.mocked(useDatabaseContext).mockImplementation(() => {
    const value = useContext(DatabaseContext);

    if (!value) throw new Error('Board context is required');
    return value;
  });
  jest.mocked(useNativeViewExtra).mockReturnValue({
    scope: 'board-a',
    extra: {
      appflowy_board_view_settings: { open_mode: 'side' },
      databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true },
    },
  });

  function OrdinaryCard() {
    const context = useContext(DatabaseContext);

    return <button type='button' onClick={() => context?.navigateToRow?.('ordinary')}>Open ordinary card</button>;
  }

  const ui = (value: DatabaseContextState) => (
    <DatabaseContext.Provider value={value}>
      <BoardSubgroupLayout columns={[{ id: 'todo' }]} fieldId='status'
        groupResult={new Map([['todo', [{ id: 'task', height: 36 }]]])} groupingRows={{}}>
        <OrdinaryCard />
      </BoardSubgroupLayout>
    </DatabaseContext.Provider>
  );
  const { rerender, unmount } = render(ui(base));

  fireEvent.click(screen.getByTestId('board-subgroup-task-task'));
  expect(navigateToRow).toHaveBeenLastCalledWith('task', undefined, { openPagesIn: 'side_peek' });
  fireEvent.click(screen.getByRole('button', { name: 'board.showRegularBoard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open ordinary card' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('ordinary', undefined, { openPagesIn: 'side_peek' });

  rerender(ui({ ...base, dataSource: { type: 'history', id: 'snapshot' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Open ordinary card' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('ordinary');
  rerender(ui({ ...base, isDashboardWidget: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Open ordinary card' }));
  expect(navigateToRow).toHaveBeenLastCalledWith('ordinary');

  unmount();
  fieldDoc.destroy();
  doc.destroy();
});

it('narrows subgroup card fields without showing hidden fields or removing the title', () => {
  const { fieldDoc } = setFixture();
  const scope = 'board-a';
  const metadata = (ids: string[]) => ({
    scope,
    extra: {
      appflowy_board_view_settings: { visible_property_ids: ids },
      databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true },
    },
  });
  const ui = () => (
    <BoardSubgroupLayout columns={[{ id: 'todo' }]} fieldId='status'
      groupResult={new Map([['todo', [{ id: 'task', height: 36 }]]])} groupingRows={{}}>
      <span>ordinary</span>
    </BoardSubgroupLayout>
  );

  jest.mocked(useNativeViewExtra).mockReturnValue(metadata(['due', 'hidden-property', 'status', 'ai-property']));
  const { rerender, unmount } = render(ui());

  expect(screen.getByTestId('board-subgroup-task-task').textContent).toBe('task');
  expect(screen.getByText('due')).toBeTruthy();
  expect(screen.queryByText('hidden-property')).toBeNull();
  expect(screen.queryByText('ai-property')).toBeNull();
  expect(screen.queryByText('status')).toBeNull();

  jest.mocked(useNativeViewExtra).mockReturnValue(metadata([]));
  rerender(ui());
  expect(screen.getByTestId('board-subgroup-task-task').textContent).toBe('task');
  expect(screen.queryByText('due')).toBeNull();
  unmount();
  fieldDoc.destroy();
});

it('limits subgroup edits to displayed cards, deduplicates copies, and invalidates targets on collapse or revoked access', () => {
  const { fieldDoc, navigateToRow } = setFixture();
  const shared = { height: 36, id: 'shared' };
  const rows = [shared, ...Array.from({ length: 49 }, (_, index) => ({ height: 36, id: `task-${index + 1}` }))];
  const groupResult = new Map([['todo', [shared]], ['doing', rows]]);
  const columns = [{ id: 'todo' }, { id: 'doing' }];
  const groupingRows = {};
  const viewExtra = { scope: 'board-a', extra: { databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true } } };
  jest.mocked(useNativeViewExtra).mockReturnValue(viewExtra);
  const regularContexts = jest.fn();
  function OrdinaryBoard() {
    regularContexts(useContext(BoardSprintViewContext));
    return <div data-testid='ordinary-board' />;
  }
  const ui = () => (
    <BoardSubgroupLayout columns={columns} fieldId='status' groupResult={groupResult} groupingRows={groupingRows}>
      <OrdinaryBoard />
    </BoardSubgroupLayout>
  );

  jest.mocked(useDatabaseContext).mockReturnValue({
    activeViewId: 'board-a', canWrite: true, readOnly: false, navigateToRow, workspaceId: 'workspace-a',
  } as ReturnType<typeof useDatabaseContext>);
  const { rerender, unmount } = render(ui());
  const begin = () => fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));

  const sprintRows = screen.getByTestId('board-subgroup-sprint-rows').textContent?.split(',') ?? [];

  expect(sprintRows.filter((id) => id === 'shared')).toHaveLength(1);
  expect(sprintRows).not.toContain('task-49');
  begin();
  expect(screen.queryByTestId('board-subgroup-sprint-rows')).toBeNull();
  const [first, second] = screen.getAllByRole<HTMLInputElement>('checkbox', { name: 'shared' });

  fireEvent.click(first);
  expect(second.checked).toBe(true);
  expect(screen.getByTestId('subgroup-selected-rows').textContent).toBe('shared');
  expect(screen.queryByRole('checkbox', { name: 'task-49' })).toBeNull();
  expect(screen.getAllByTestId('board-subgroup-task-shared').every((node) => (node as HTMLButtonElement).disabled)).toBe(true);
  const more = screen.getByRole('button', { name: 'grid.row.loadMore' });

  more.focus();
  fireEvent.click(more);
  expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'task-49' }));
  expect(screen.getByTestId('subgroup-selected-rows').textContent).toBe('shared');
  expect(navigateToRow).not.toHaveBeenCalled();

  const lane = within(screen.getByTestId('board-subgroup-unknown')).getByRole('button', { name: /50$/ });

  fireEvent.click(lane);
  expect(screen.queryByTestId('subgroup-selected-rows')).toBeNull();
  fireEvent.click(lane);
  expect(screen.getAllByRole<HTMLInputElement>('checkbox', { name: 'shared' }).every((node) => !node.checked)).toBe(true);

  fireEvent.click(screen.getByRole('checkbox', { name: 'task-49' }));
  expect(regularContexts).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'board.showRegularBoard' }));
  expect(regularContexts).toHaveBeenLastCalledWith(viewExtra);
  expect(screen.queryByTestId('board-subgroup-sprint-rows')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'board.showSubgroupBoard' }));
  expect(screen.queryByTestId('ordinary-board')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByTestId('board-subgroup-sprint-rows').textContent).not.toContain('task-49');
  fireEvent.click(within(screen.getByTestId('board-subgroup-unknown')).getByRole('button', { name: /50$/ }));
  expect(screen.queryByTestId('board-subgroup-sprint-rows')).toBeNull();
  fireEvent.click(within(screen.getByTestId('board-subgroup-unknown')).getByRole('button', { name: /50$/ }));
  begin();
  jest.mocked(useDatabaseContext).mockReturnValue({
    activeViewId: 'board-a', canWrite: false, readOnly: true, navigateToRow,
  } as ReturnType<typeof useDatabaseContext>);
  rerender(ui());
  expect(screen.queryByTestId('board-subgroup-bulk-toolbar')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();

  unmount();
  fieldDoc.destroy();
});
