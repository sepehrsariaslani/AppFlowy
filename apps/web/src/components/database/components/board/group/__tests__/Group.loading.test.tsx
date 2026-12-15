import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { useRowsByGroup } from '@/application/database-yjs';
import { createCell, createRowDoc } from '@/application/database-yjs/__tests__/test-helpers';
import { type BoardGroupCalculation } from '@/application/database-yjs/board-group-calculation';
import { CalculationType, FieldType } from '@/application/database-yjs/database.type';
import { type YDatabaseCells, type YDatabaseFields, type YDatabaseRow, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import { Group } from '@/components/database/components/board/group/Group';

let mockWritable = false;
let mockSprintExtra: unknown = null;
let mockActiveView = 'board-a';
let mockVisibleCards: string[] = [];
let mockCalculation: BoardGroupCalculation | undefined;
let mockFields: YDatabaseFields | undefined;

let mockSearchQuery = '';
let mockSorts: { id: string }[] = [];
const mockUseColumnsDrag = jest.fn();

jest.mock('@/application/database-yjs', () => ({
  FieldType: jest.requireActual('@/application/database-yjs/database.type').FieldType,
  PADDING_END: 100,
  useBoardLayoutSettings: () => ({ groupCalculation: mockCalculation, showColorColumns: false }),
  useDatabaseFields: () => mockFields,
  useDatabaseContext: () => ({
    activeViewId: mockActiveView, workspaceId: 'workspace-a', canWrite: mockWritable, navigateToRow: jest.fn(), paddingEnd: 0, paddingStart: 0,
  }),
  usePrimaryFieldId: () => 'title',
  useCellSelector: ({ rowId }: { rowId: string }) => ({ data: rowId }),
  useDatabaseSearchQuery: () => mockSearchQuery,
  useFieldSelector: () => ({ field: undefined, clock: 0 }),
  useReadOnly: () => false,
  useRowsByGroup: jest.fn(),
  useSortsSelector: () => mockSorts,
}));

jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: () => ({ extra: mockSprintExtra, scope: 'test-board' }),
}));

jest.mock('@/components/main/app.hooks', () => ({
  useIsAuthenticatedOptional: () => true,
  useAuthenticatedUserIdOptional: () => 'account-a',
}));
jest.mock('@/components/database/grid/GridSprintOverview', () => ({
  VisibleSprintOverview: ({ rowIds, extra }: { rowIds: string[]; extra: unknown }) => extra
    ? <output data-testid='board-sprint-rows'>{rowIds.join(',')}</output>
    : null,
}));

// Loading tests exercise the regular board, not the subgroup card editor tree.
jest.mock('@/components/database/components/field/CardField', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/application/database-yjs/hooks/useDatabaseFieldsVersion', () => ({
  useDatabaseFieldsVersion: () => 0,
}));

jest.mock('@/application/database-yjs/dispatch', () => ({
  useNewRowDispatch: () => jest.fn(),
}));
jest.mock('@/components/database/board/BoardProvider', () => ({
  useBoardActions: () => ({ setEditingCardId: jest.fn(), setSelectedCardIds: jest.fn() }),
  useBoardSelection: () => ({}),
}));
jest.mock('@/components/database/components/board/drag-and-drop/useColumnsDrag', () => ({
  useColumnsDrag: (...args: unknown[]) => {
    mockUseColumnsDrag(...args);
    return { contextValue: { instanceId: 'test-board' }, scrollableRef: { current: null } };
  },
}));
jest.mock('@/components/database/components/board/group/Columns', () => {
  const React = jest.requireActual('react') as typeof import('react');
  const { DatabaseContext } = jest.requireActual('@/application/database-yjs/context') as
    typeof import('@/application/database-yjs/context');
  const { useBoardColumnCalculations } = jest.requireActual(
    '@/components/database/components/board/group/board-display-context'
  ) as typeof import('@/components/database/components/board/group/board-display-context');
  const { BoardBulkCardCheckbox } = jest.requireActual('@/components/database/board/BoardBulkSelection') as
    typeof import('@/components/database/board/BoardBulkSelection');

  return {
    __esModule: true,
    default: React.forwardRef<HTMLDivElement>(() => {
      const context = React.useContext(DatabaseContext);
      const calculation = useBoardColumnCalculations()?.get('todo');

      return <div data-testid='board-columns' data-read-only={String(context?.readOnly)}>Hydrated board
        {calculation && <output data-testid='board-todo-calculation'>{calculation.text}</output>}
        {mockVisibleCards.map((row, index) => <BoardBulkCardCheckbox key={index} rowId={row} />)}
      </div>;
    }),
  };
});
jest.mock('@/components/database/components/board/group/GroupStickyHeader', () => {
  const React = jest.requireActual('react') as typeof import('react');

  return {
    __esModule: true,
    default: React.forwardRef<HTMLDivElement>(() => null),
  };
});
jest.mock('@/components/database/components/board/group/useNavigationKey', () => ({
  useNavigationKey: jest.fn(),
}));
jest.mock('@/components/database/components/sticky-overlay/DatabaseStickyBottomOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/database/components/sticky-overlay/DatabaseStickyHorizontalScrollbar', () => {
  const React = jest.requireActual('react') as typeof import('react');

  return {
    __esModule: true,
    default: React.forwardRef<HTMLDivElement>(() => null),
  };
});
jest.mock('@/components/database/components/sticky-overlay/DatabaseStickyTopOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/components/database/grid/GridBulkFields', () => ({
  GridBulkFields: ({ ids }: { ids: () => string[] }) => <output data-testid='board-selected-rows'>{ids().join(',')}</output>,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockUseRowsByGroup = useRowsByGroup as jest.MockedFunction<typeof useRowsByGroup>;
const loadingResult = {
  columns: [],
  fieldId: 'status-field-id',
  groupResult: new Map(),
  groupRowsReady: false,
  hideEmptyGroups: false,
  notFound: false,
  groupingRows: {},
};

describe('Board group loading state', () => {
  afterEach(() => {
    mockUseRowsByGroup.mockReset();
    mockUseColumnsDrag.mockReset();
    mockSearchQuery = '';
    mockSorts = [];
    mockWritable = false;
    mockActiveView = 'board-a';
    mockVisibleCards = [];
    mockCalculation = undefined;
    mockFields = undefined;
  });

  it('keeps the Kanban skeleton through group metadata and first row hydration', () => {
    mockUseRowsByGroup.mockReturnValue({ ...loadingResult, fieldId: null });

    const { rerender } = render(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('kanban-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('board-columns')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();

    mockUseRowsByGroup.mockReturnValue(loadingResult);
    rerender(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('kanban-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('board-columns')).toBeNull();

    mockUseRowsByGroup.mockReturnValue({ ...loadingResult, groupRowsReady: true });
    rerender(<Group groupId='status-group-id' />);

    expect(screen.queryByTestId('kanban-skeleton')).toBeNull();
    expect(screen.getByTestId('board-columns').textContent).toBe('Hydrated board');
  });

  it('shows "No results" in place of the columns when a settled search matches no card (WP09)', () => {
    mockSearchQuery = 'zzqx';
    mockUseRowsByGroup.mockReturnValue({
      ...loadingResult,
      groupRowsReady: true,
      groupResult: new Map([
        ['todo', []],
        ['doing', []],
      ]),
    });

    render(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('database-search-empty-state').getAttribute('role')).toBe('status');
    expect(screen.queryByTestId('board-columns')).toBeNull();
  });

  it('keeps the columns while the search still matches a card, and while it is loading', () => {
    mockSearchQuery = 'mobile';
    mockUseRowsByGroup.mockReturnValue({
      ...loadingResult,
      groupRowsReady: true,
      groupResult: new Map([['todo', [{ id: 'mobile-app', height: 36 }]]]),
    });

    const { rerender } = render(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('board-columns')).toBeTruthy();
    expect(screen.queryByTestId('database-search-empty-state')).toBeNull();

    mockUseRowsByGroup.mockReturnValue(loadingResult);
    rerender(<Group groupId='status-group-id' />);
    expect(screen.getByTestId('kanban-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('database-search-empty-state')).toBeNull();
  });

  it('waits for complete rows and refreshes the aggregate after a cell-map replacement', async () => {
    const fields = new Y.Doc().getMap('fields') as unknown as YDatabaseFields;
    const field = new Y.Map();

    fields.set('amount', field as never);
    field.set(YjsDatabaseKey.id, 'amount');
    field.set(YjsDatabaseKey.name, 'amount');
    field.set(YjsDatabaseKey.type, FieldType.Number);
    mockFields = fields;
    mockCalculation = { type: CalculationType.Sum, fieldId: 'amount' };

    const first = createRowDoc('first', 'db', { amount: createCell(FieldType.Number, '10') });
    const second = createRowDoc('second', 'db', { amount: createCell(FieldType.Number, '20') });
    const groupResult = new Map([['todo', [{ id: 'first', height: 36 }, { id: 'second', height: 36 }]]]);
    const restored = { ...loadingResult, groupRowsReady: true, groupResult };

    mockUseRowsByGroup.mockReturnValue({ ...restored, groupingRows: { first } });
    const { rerender } = render(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('board-columns')).toBeTruthy();
    expect(screen.queryByTestId('kanban-skeleton')).toBeNull();
    expect(screen.getByTestId('board-todo-calculation').textContent).toBe('');

    mockUseRowsByGroup.mockReturnValue({ ...restored, groupingRows: { first, second } });
    rerender(<Group groupId='status-group-id' />);
    expect(screen.getByTestId('board-todo-calculation').textContent).toContain('30');

    const secondRow = second.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow;
    const replacement = createRowDoc('second', 'db', { amount: createCell(FieldType.Number, '50') });
    const replacementRow = replacement.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow;

    act(() => secondRow.delete(YjsDatabaseKey.cells));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toBe(''));

    act(() => secondRow.set(YjsDatabaseKey.cells, new Y.Map() as YDatabaseCells));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toContain('10'));

    act(() => secondRow.set(YjsDatabaseKey.cells, replacementRow.get(YjsDatabaseKey.cells).clone()));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toContain('60'));
  });

  it('ignores malformed and out-of-range timestamps and updates when a valid date arrives', async () => {
    const fields = new Y.Doc().getMap('fields') as unknown as YDatabaseFields;
    const field = new Y.Map();

    fields.set('created', field as never);
    field.set(YjsDatabaseKey.id, 'created');
    field.set(YjsDatabaseKey.name, 'created');
    field.set(YjsDatabaseKey.type, FieldType.CreatedTime);
    mockFields = fields;
    mockCalculation = { type: CalculationType.DateLatest, fieldId: 'created' };

    const task = createRowDoc('task', 'db', {}, '8640000000001');
    const groupResult = new Map([['todo', [{ id: 'task', height: 36 }]]]);

    mockUseRowsByGroup.mockReturnValue({
      ...loadingResult, groupRowsReady: true, groupResult, groupingRows: { task },
    });
    render(<Group groupId='status-group-id' />);

    expect(screen.getByTestId('board-columns')).toBeTruthy();
    expect(screen.getByTestId('board-todo-calculation').textContent).toBe('');

    const row = task.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow;

    act(() => row.set(YjsDatabaseKey.created_at, '1748779200'));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toContain('2025'));

    // A corrupted boolean is not a date one second after the Unix epoch.
    act(() => (row as unknown as Y.Map<unknown>).set(YjsDatabaseKey.created_at, true));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toBe(''));
    expect(screen.getByTestId('board-columns')).toBeTruthy();

    act(() => row.set(YjsDatabaseKey.created_at, '1780272000'));
    await waitFor(() => expect(screen.getByTestId('board-todo-calculation').textContent).toContain('2026'));
  });

  it('tells the drag and drop that the board is sorted (WP09 §1.4)', () => {
    mockSorts = [{ id: 'sort-estimate' }];
    mockUseRowsByGroup.mockReturnValue({ ...loadingResult, groupRowsReady: true });

    render(<Group groupId='status-group-id' />);

    expect(mockUseColumnsDrag).toHaveBeenLastCalledWith(
      'status-group-id',
      [],
      expect.any(Function),
      'status-field-id',
      true
    );
  });
});

it('edits only selected cards in rendered columns, deduplicates placements, and resets on view change', () => {
  mockWritable = true;
  mockVisibleCards = ['task', 'task', 'other', 'hidden'];
  const task = { id: 'task', height: 36 };
  const other = { id: 'other', height: 36 };
  const hidden = { id: 'hidden', height: 36 };
  const columns = ['todo', 'doing'].map((id) => ({ id, name: id, visible: true })) as ReturnType<typeof useRowsByGroup>['columns'];
  mockUseRowsByGroup.mockReturnValue({
    ...loadingResult, groupRowsReady: true, columns,
    groupResult: new Map([['todo', [task, other]], ['doing', [task]], ['hidden', [hidden]]]),
  });

  const { rerender, unmount } = render(<Group groupId='status-group-id' />);
  try {
    fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));
    expect(screen.getByTestId('board-columns').getAttribute('data-read-only')).toBe('true');
    const [first, second] = screen.getAllByRole<HTMLInputElement>('checkbox', { name: 'task' });

    expect(screen.queryByRole('checkbox', { name: 'hidden' })).toBeNull();
    fireEvent.click(first);
    expect(second.checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'other' }));
    expect(screen.getByTestId('board-selected-rows').textContent).toBe('task,other');

    mockUseRowsByGroup.mockReturnValue({
      ...loadingResult, columns, groupRowsReady: true, groupResult: new Map([['todo', [other]], ['hidden', [task]]]),
    });
    rerender(<Group groupId='status-group-id' />);
    expect(screen.getByTestId('board-selected-rows').textContent).toBe('other');

    mockActiveView = 'board-b';
    rerender(<Group groupId='status-group-id' />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByTestId('board-selected-rows')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'other' }));
    mockWritable = false;
    rerender(<Group groupId='status-group-id' />);
    expect(screen.queryByTestId('board-bulk-toolbar')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  } finally {
    unmount();
    mockWritable = false;
    mockActiveView = 'board-a';
    mockVisibleCards = [];
    mockUseRowsByGroup.mockReset();
  }
});


it('reviews only regular-board card IDs and defers while selecting cards', () => {
  mockWritable = true;
  mockSprintExtra = { databaseSprintsV1: { version: 1 } };
  const task = { id: 'task', height: 36 };
  const hidden = { id: 'hidden-task', height: 36 };
  const synthetic = { id: 'new_card', height: 36 };
  const columns = ['todo', 'doing'].map((id) => ({ id, name: id, visible: true })) as ReturnType<typeof useRowsByGroup>['columns'];
  mockUseRowsByGroup.mockReturnValue({
    ...loadingResult, groupRowsReady: true, columns,
    groupResult: new Map([['todo', [task, synthetic]], ['doing', [task]], ['hidden', [hidden]]]),
  });

  const { rerender, unmount } = render(<Group groupId='status-group-id' />);
  try {
    expect(screen.getByTestId('board-sprint-rows').textContent).toBe('task');
    fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));
    expect(screen.queryByTestId('board-sprint-rows')).toBeNull();

    mockActiveView = 'board-b';
    mockSprintExtra = { databaseSubgroupV1: { version: 1, fieldId: 'secondary' } };
    rerender(<Group groupId='status-group-id' />);
    expect(screen.queryByTestId('board-sprint-rows')).toBeNull();
  } finally {
    unmount();
    mockWritable = false;
    mockSprintExtra = null;
    mockActiveView = 'board-a';
    mockUseRowsByGroup.mockReset();
  }
});
