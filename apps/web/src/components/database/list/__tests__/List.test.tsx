import { act, fireEvent, render, screen, within } from '@testing-library/react';

import * as Y from 'yjs';

import { useDatabaseContext, useFieldSelector, useFieldsSelector, useReadOnly, useSortsSelector } from '@/application/database-yjs';

import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { FieldType } from '@/application/database-yjs/database.type';
import { YDatabaseField, YDoc, YjsDatabaseKey, YjsEditorKey } from '@/application/types';

import { List } from '../List';

const grouping = {
  activeGroupIds: [],
  groups: [],
  hideEmptyGroups: true,
  isGrouped: false,
  ready: true,
  rowOrders: Array.from({ length: 100 }, (_, index) => ({ height: 36, id: `row-${index + 1}` })),
  visibleGroups: [],
};
const mockCreateRow = jest.fn();
let mockSearchQuery = '';
let mockAccountId: string | undefined;

jest.mock('@/application/database-yjs', () => ({
  FieldVisibility: { AlwaysHidden: 2, AlwaysShown: 0, HideWhenEmpty: 1 },
  isAIFieldType: () => false,
  useDatabaseContext: jest.fn(),
  useDatabaseSearchQuery: () => mockSearchQuery,
  usePrimaryFieldId: () => 'name',
  useIsRowLoaded: () => true,
  useCellSelector: () => undefined,
  useFieldSelector: jest.fn(),
  useFieldsSelector: jest.fn(),
  useReadOnly: jest.fn(),
  useSortsSelector: jest.fn(),
}));

jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({ useNativeViewExtra: jest.fn() }));

jest.mock('@/application/database-yjs/dispatch', () => ({
  useNewRowDispatch: () => mockCreateRow,
  useReorderRowDispatch: () => jest.fn(),
}));

jest.mock('@/components/app/app.hooks', () => ({
  useAIEnabled: () => true,
}));

jest.mock('@/components/main/app.hooks', () => ({
  useIsAuthenticatedOptional: () => Boolean(mockAccountId),
  useAuthenticatedUserIdOptional: () => mockAccountId,
}));

let mockListLanguage = 'en';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl', resolvedLanguage: mockListLanguage } }),
}));

// These settings are fetched independently; this suite models a settled List.
jest.mock('@/application/database-yjs/list-view-settings', () => {
  const { DEFAULT_LIST_VIEW_SETTINGS } = jest.requireActual<
    typeof import('@/application/database-yjs/list-view-settings')
  >('@/application/database-yjs/list-view-settings');

  return { useListViewSettings: () => DEFAULT_LIST_VIEW_SETTINGS };
});

jest.mock('../useListDisplaySettings', () => ({
  useListDisplaySettings: () => ({ showIcon: true, showCover: true }),
}));

jest.mock('../ListGroupingContext', () => ({
  ListGroupingProvider: ({ children }: { children: React.ReactNode }) => children,
  useListGrouping: () => grouping,
}));

const mockRenderOpenRowButton = jest.fn(() => false);

jest.mock('../ListRow', () => {
  const { useListRowLayout } = jest.requireActual<typeof import('../ListRowLayout')>('../ListRowLayout');

  return {
    ListRow: ({
      fields,
      reorderable,
      hideRowActions,
      subItemCount,
      rowId,
    }: {
      fields: Array<{ fieldId: string }>;
      reorderable: boolean;
      hideRowActions?: boolean;
      subItemCount?: number;
      rowId: string;
    }) => (
      <div
        data-field-ids={fields.map((field) => field.fieldId).join(',')}
        data-layout={useListRowLayout()}
        data-reorderable={String(reorderable)}
        data-hide-actions={String(Boolean(hideRowActions))}
        data-sub-item-count={subItemCount}
        data-testid={`list-row-${rowId}`}
      >
        {mockRenderOpenRowButton() && <button data-testid={`list-row-open-${rowId}`} type='button' />}
      </div>
    ),
  };
});

jest.mock('../ListGroup', () => ({
  ListGroupFooter: ({ groupId }: { groupId: string }) => <div data-testid={`list-group-footer-${groupId}`} />,
  ListGroupHeader: ({ group }: { group: { id: string } }) => <div data-testid={`list-group-header-${group.id}`} />,
  ListGroupSeparator: () => <div data-testid='list-group-separator' />,
}));

const mockUseDatabaseContext = useDatabaseContext as jest.MockedFunction<typeof useDatabaseContext>;
const mockUseFieldsSelector = useFieldsSelector as jest.MockedFunction<typeof useFieldsSelector>;
const mockUseReadOnly = useReadOnly as jest.MockedFunction<typeof useReadOnly>;
const mockUseSortsSelector = useSortsSelector as jest.MockedFunction<typeof useSortsSelector>;

const defaultListFields = [
  { fieldId: 'name', fieldType: 0, isPrimary: true, visibility: 0 },
  { fieldId: 'type', fieldType: 3, isPrimary: false, visibility: 0 },
  { fieldId: 'done', fieldType: 5, isPrimary: false, visibility: 0 },
  { fieldId: 'notes', fieldType: 0, isPrimary: false, visibility: 2 },
] as ReturnType<typeof useFieldsSelector>;
const allVisibleListFields = defaultListFields.map((field) => ({ ...field, visibility: 0 })) as ReturnType<
  typeof useFieldsSelector
>;

describe('List incremental rendering', () => {
  const onRendered = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockListLanguage = 'en';
    mockSearchQuery = '';
    mockAccountId = undefined;
    mockRenderOpenRowButton.mockReturnValue(false);
    jest.mocked(useNativeViewExtra).mockReturnValue({ extra: null, scope: 'list-view' });
    jest.mocked(useFieldSelector).mockReturnValue({ field: undefined, clock: 0 });
    grouping.isGrouped = false;
    grouping.visibleGroups = [];
    grouping.rowOrders = Array.from({ length: 100 }, (_, index) => ({ height: 36, id: `row-${index + 1}` }));
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'list-view',
      isDocumentBlock: true,
      onRendered,
      paddingEnd: 96,
      paddingStart: 96,
    } as ReturnType<typeof useDatabaseContext>);
    mockUseReadOnly.mockReturnValue(false);
    mockUseSortsSelector.mockReturnValue([]);
    mockUseFieldsSelector.mockReturnValue([{ fieldId: 'title', fieldType: 0, isPrimary: true }] as ReturnType<
      typeof useFieldsSelector
    >);
    mockCreateRow.mockResolvedValue('new-row');
  });

  function setUpFlatFilter(parents: Record<string, string>) {
    mockAccountId = 'account-1';
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'list-view', isDocumentBlock: false, workspaceId: 'workspace',
    } as ReturnType<typeof useDatabaseContext>);
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view', extra: { databaseSubItemsV1: { version: 1, parents } },
    });
  }

  it('reviews sprints only for shown rows, including ungrouped sub-item modes', () => {
    setUpFlatFilter({ 'row-2': 'row-1' });
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view',
      extra: {
        databaseSubItemsV1: { version: 1, parents: { 'row-2': 'row-1' } },
        databaseSprintsV1: {
          version: 1,
          sprints: [
            { id: 'shown', name: 'اسپرینت نمایان', start: '2026-12-01', end: '2026-12-02', phase: 'active' },
            { id: 'child', name: 'اسپرینت زیرتسک', start: '2026-12-03', end: '2026-12-04', phase: 'planned' },
            { id: 'later', name: 'اسپرینت ردیف پنهان', start: '2026-12-05', end: '2026-12-06', phase: 'planned' },
          ],
          assignments: { 'row-1': 'shown', 'row-2': 'child', 'row-100': 'later' },
        },
      },
    });

    render(<List />);
    const overview = screen.getByText('nativeSprint.overview');
    const review = within(overview.closest('details')!);

    const mode = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });

    expect(review.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(review.getByText('اسپرینت زیرتسک')).toBeTruthy();
    expect(review.queryByText('اسپرینت ردیف پنهان')).toBeNull();
    expect(screen.queryByTestId('list-row-row-100')).toBeNull();

    fireEvent.change(mode, { target: { value: 'children' } });
    expect(review.queryByText('اسپرینت نمایان')).toBeNull();
    expect(review.getByText('اسپرینت زیرتسک')).toBeTruthy();

    fireEvent.change(mode, { target: { value: 'parents' } });
    expect(review.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(review.queryByText('اسپرینت زیرتسک')).toBeNull();

    fireEvent.change(mode, { target: { value: 'nested' } });
    expect(review.getByText('اسپرینت زیرتسک')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'grid.subItemBranches.collapse' }));
    expect(review.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(review.queryByText('اسپرینت زیرتسک')).toBeNull();
    expect(review.queryByText('اسپرینت ردیف پنهان')).toBeNull();
  });

  it('chooses parents or sub-items before the page slice and never adds back filtered rows', () => {
    setUpFlatFilter({ 'row-60': 'row-1', 'row-61': 'missing-parent', 'missing-child': 'row-1' });
    render(<List />);
    const control = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });

    expect(screen.getByTestId('database-list').getAttribute('dir')).toBe('rtl');
    expect(screen.getByTestId('list-new-row')).toBeTruthy();
    expect(screen.queryByTestId('list-row-row-60')).toBeNull();

    fireEvent.change(control, { target: { value: 'children' } });
    expect(screen.getAllByTestId(/^list-row-row-/).map((row) => row.getAttribute('data-testid'))).toEqual([
      'list-row-row-60', 'list-row-row-61',
    ]);
    expect(screen.getByTestId('list-row-row-60').getAttribute('data-hide-actions')).toBe('true');
    expect(screen.queryByTestId('list-new-row')).toBeNull();

    fireEvent.change(control, { target: { value: 'parents' } });
    expect(screen.getByTestId('list-row-row-1').getAttribute('data-sub-item-count')).toBe('1');
    expect(screen.queryByTestId('list-row-row-60')).toBeNull();

    fireEvent.change(control, { target: { value: 'all' } });
    expect(screen.getByTestId('list-row-row-1').getAttribute('data-reorderable')).toBe('true');
    expect(screen.getByTestId('list-new-row')).toBeTruthy();
  });

  it('expands and folds nested sub-items without changing the search or showing excluded rows', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-2', 'missing-child': 'row-1' });
    grouping.rowOrders = grouping.rowOrders.slice(0, 4);
    const { rerender } = render(<List />);
    const control = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });

    fireEvent.change(control, { target: { value: 'nested' } });
    expect(screen.getByTestId('list-tree-row-row-2').getAttribute('data-depth')).toBe('1');
    expect(screen.getByTestId('list-tree-row-row-3').getAttribute('data-depth')).toBe('2');
    expect(screen.queryByTestId('list-row-missing-child')).toBeNull();
    expect(screen.getByTestId('list-row-row-2').getAttribute('data-reorderable')).toBe('false');

    const parent = screen.getAllByRole('button', { name: 'list.collapseSubItems' })[0];

    fireEvent.click(parent);
    expect(screen.queryByTestId('list-row-row-3')).toBeNull();
    mockSearchQuery = 'Search';
    rerender(<List />);
    expect(screen.getByTestId('list-row-row-3')).toBeTruthy();
    mockSearchQuery = '';
    rerender(<List />);
    expect(screen.queryByTestId('list-row-row-3')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'list.expandSubItems' }));
    expect(screen.getByTestId('list-row-row-3')).toBeTruthy();
    fireEvent.change(control, { target: { value: 'all' } });
    expect(screen.getByTestId('list-row-row-2').getAttribute('data-reorderable')).toBe('true');
  });

  it('expands and collapses all branches of the ungrouped tree without restoring excluded rows', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-2', 'row-5': 'row-4', 'outside': 'row-1' });
    grouping.rowOrders = grouping.rowOrders.slice(0, 5);
    const { rerender } = render(<List />);
    const action = (name: string) => screen.getByRole('button', { name: 'grid.subItemBranches.' + name }) as HTMLButtonElement;
    const branchGroup = () => screen.queryByRole('group', { name: 'grid.subItemBranches.label' });

    expect(branchGroup()).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'grid.subItemInclude.label' }), { target: { value: 'nested' } });
    expect(action('expand').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(action('collapse'));
    for (const id of ['row-2', 'row-3', 'row-5']) expect(screen.queryByTestId('list-row-' + id)).toBeNull();

    mockSearchQuery = 'Search';
    rerender(<List />);
    expect(branchGroup()).toBeNull();
    expect(screen.getByTestId('list-row-row-3')).toBeTruthy();
    mockSearchQuery = '';
    rerender(<List />);
    expect(screen.queryByTestId('list-row-row-3')).toBeNull();

    const expandButton = action('expand');

    expandButton.focus();
    fireEvent.click(expandButton);
    expect(document.activeElement).toBe(expandButton);
    expect(expandButton.tabIndex).toBe(-1);
    for (const id of ['row-2', 'row-3', 'row-5']) expect(screen.getByTestId('list-row-' + id)).toBeTruthy();
    expect(action('expand').getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByTestId('list-row-outside')).toBeNull();
  });

  it('nests only within each visible group and folds repeated parents independently', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-1', 'row-4': 'row-1' });
    grouping.isGrouped = true;
    const [parent, first, second, hidden] = grouping.rowOrders.slice(0, 4);

    grouping.rowOrders = [parent, first, second];
    grouping.visibleGroups = [
      { id: 'todo', rows: [parent, first, hidden] },
      { id: 'doing', rows: [parent, second] },
      { id: 'done', rows: [second] },
    ].map((group) => ({ ...group, label: group.id, visible: true } as (typeof grouping.visibleGroups)[number]));
    const { container } = render(<List />);
    const scope = (id: string) => within(container.querySelector<HTMLElement>(`[data-group-id="${id}"]`)!);

    fireEvent.change(screen.getByRole('combobox', { name: 'grid.subItemInclude.label' }), { target: { value: 'nested' } });
    expect(scope('todo').getByTestId('list-tree-row-row-2').getAttribute('data-depth')).toBe('1');
    expect(scope('doing').getByTestId('list-tree-row-row-3').getAttribute('data-depth')).toBe('1');
    expect(scope('done').getByTestId('list-tree-row-row-3').getAttribute('data-depth')).toBe('0');
    expect(screen.queryByTestId('list-row-row-4')).toBeNull();

    fireEvent.click(scope('todo').getByRole('button', { name: 'list.collapseSubItems' }));
    expect(scope('todo').queryByTestId('list-row-row-2')).toBeNull();
    expect(scope('doing').getByTestId('list-row-row-3')).toBeTruthy();
    expect(scope('done').getByTestId('list-row-row-3')).toBeTruthy();
    expect(screen.queryByTestId('list-group-footer-todo')).toBeNull();

    const display = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });

    fireEvent.change(display, { target: { value: 'all' } });
    expect(scope('todo').getByTestId('list-row-row-2')).toBeTruthy();
    fireEvent.change(display, { target: { value: 'nested' } });
    expect(scope('todo').queryByTestId('list-row-row-2')).toBeNull();
    expect(scope('doing').getByTestId('list-row-row-3')).toBeTruthy();
    expect(screen.queryByTestId('list-row-row-4')).toBeNull();
  });

  it('bulk folds only open List groups and preserves an already closed group’s branch state', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-1', 'outside': 'row-1' });
    grouping.isGrouped = true;
    const [parent, first, second] = grouping.rowOrders.slice(0, 3);

    grouping.rowOrders = [parent, first, second];
    grouping.visibleGroups = [
      { id: 'todo', rows: [parent, first] },
      { id: 'doing', rows: [parent, second] },
      { id: 'done', rows: [second] },
    ].map((group) => ({ ...group, label: group.id, collapsed: false, hidden: false, isDefault: false, visible: true }));
    const { container, rerender } = render(<List />);
    const scope = (id: string) => within(container.querySelector<HTMLElement>(`[data-group-id="${id}"]`)!);
    const action = (name: string) => screen.getByRole('button', { name: 'grid.subItemBranches.' + name });

    fireEvent.change(screen.getByRole('combobox', { name: 'grid.subItemInclude.label' }), { target: { value: 'nested' } });
    fireEvent.click(action('collapse'));
    expect(scope('todo').queryByTestId('list-row-row-2')).toBeNull();
    expect(scope('doing').queryByTestId('list-row-row-3')).toBeNull();
    expect(scope('done').getByTestId('list-row-row-3')).toBeTruthy();

    grouping.visibleGroups = grouping.visibleGroups.map((group) => group.id === 'doing' ? { ...group, collapsed: true } : group);
    rerender(<List />);
    fireEvent.click(action('expand'));
    expect(scope('todo').getByTestId('list-row-row-2')).toBeTruthy();
    expect(scope('doing').queryByTestId('list-row-row-1')).toBeNull();

    grouping.visibleGroups = grouping.visibleGroups.map((group) => group.id === 'doing' ? { ...group, collapsed: false } : group);
    rerender(<List />);
    expect(scope('doing').getByTestId('list-row-row-1')).toBeTruthy();
    expect(scope('doing').queryByTestId('list-row-row-3')).toBeNull();
    expect(screen.queryByTestId('list-row-outside')).toBeNull();
  });

  it('keeps group counts local and removes generic group creation in a subset', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-1' });
    grouping.isGrouped = true;
    grouping.rowOrders = grouping.rowOrders.slice(0, 3);
    grouping.visibleGroups = [
      { id: 'todo', rows: grouping.rowOrders.slice(0, 2) },
      { id: 'doing', rows: [grouping.rowOrders[0], grouping.rowOrders[2]] },
      { id: 'done', rows: [grouping.rowOrders[0]] },
    ].map((group) => ({ ...group, label: group.id, collapsed: false, hidden: false, isDefault: false, visible: true }));
    render(<List />);

    const control = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });
    fireEvent.change(control, { target: { value: 'parents' } });
    expect(screen.getAllByTestId('list-row-row-1').map((row) => row.getAttribute('data-sub-item-count')))
      .toEqual(['1', '1', '0']);
    expect(screen.getByTestId('list-group-header-done')).toBeTruthy();
    expect(screen.queryByTestId('list-group-footer-todo')).toBeNull();

    fireEvent.change(control, { target: { value: 'children' } });
    expect(screen.getByText('list.noMatchingSubItemRows')).toBeTruthy();
    expect(screen.queryByTestId('list-row-row-1')).toBeNull();
  });

  it('never applies an account’s choice to another or shows it for an embedded or read-only List', () => {
    setUpFlatFilter({ 'row-2': 'row-1' });
    const ctx = mockUseDatabaseContext.getMockImplementation()?.() as ReturnType<typeof useDatabaseContext>;
    const { rerender } = render(<List />);
    const selector = () => screen.queryByRole('combobox', { name: 'grid.subItemInclude.label' });

    fireEvent.change(selector()!, { target: { value: 'children' } });
    expect(screen.queryByTestId('list-row-row-1')).toBeNull();

    mockAccountId = 'account-2';
    rerender(<List />);
    expect((selector() as HTMLSelectElement).value).toBe('all');
    expect(screen.getByTestId('list-row-row-1')).toBeTruthy();

    mockUseReadOnly.mockReturnValue(true);
    rerender(<List />);
    expect(selector()).toBeNull();
    mockUseReadOnly.mockReturnValue(false);
    mockUseDatabaseContext.mockReturnValue({ ...ctx, isDocumentBlock: true });
    rerender(<List />);
    expect(selector()).toBeNull();
    expect(jest.mocked(useNativeViewExtra)).toHaveBeenLastCalledWith(false);
  });

  it('replaces the rows and the new row with "No results" when a search matches nothing (WP09)', () => {
    mockSearchQuery = 'zzqx';
    grouping.rowOrders = [];
    render(<List />);

    expect(screen.getByTestId('database-search-empty-state').getAttribute('role')).toBe('status');
    expect(screen.queryByTestId('list-new-row')).toBeNull();
    expect(screen.queryAllByTestId(/^list-row-row-/)).toHaveLength(0);
  });

  it('keeps an empty list without a search as it is (no search empty state)', () => {
    grouping.rowOrders = [];
    render(<List />);

    expect(screen.queryByTestId('database-search-empty-state')).toBeNull();
  });

  it('database_list_load_more.dart: list view shows imported rows (seeded 100-row Web equivalent)', () => {
    render(<List />);

    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
    expect(screen.getByTestId('list-row-row-1')).toBeTruthy();
    expect(screen.getByTestId('list-row-row-50')).toBeTruthy();
    expect(screen.getByTestId('list-load-more').textContent).toContain('50');

    fireEvent.click(screen.getByTestId('list-load-more'));

    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(100);
    expect(screen.queryByTestId('list-load-more')).toBeNull();
    expect(onRendered).toHaveBeenCalled();
  });

  it('displays the remaining inline List rows using the interface digits', () => {
    mockListLanguage = 'fa';
    const { rerender } = render(<List />);

    expect(screen.getByTestId('list-load-more').textContent).toContain('(۵۰)');
    mockListLanguage = 'en';
    rerender(<List />);
    expect(screen.getByTestId('list-load-more').textContent).toContain('(50)');
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
  });

  it.each([0, 1])('moves inline List focus only for keyboard loading (click detail %s)', (detail) => {
    mockRenderOpenRowButton.mockReturnValue(true);
    render(<List />);
    const more = screen.getByTestId('list-load-more');

    more.focus();
    fireEvent.click(more, { detail });

    expect(screen.queryByTestId('list-load-more')).toBeNull();
    const firstNewRow = screen.getByTestId('list-row-open-row-51');

    if (detail === 0) expect(document.activeElement).toBe(firstNewRow);
    else expect(document.activeElement).not.toBe(firstNewRow);
  });

  it('keeps embedded Flutter initial loading outside row insets with 30px top padding', () => {
    grouping.rowOrders = undefined;
    render(<List />);

    const list = screen.getByTestId('database-list');
    const indicator = screen.getByRole('status', { name: 'grid.row.loadingRows' });

    expect(indicator.parentElement).toBe(list);
    expect(indicator.className).toContain('pt-[30px]');
    expect(indicator.className).not.toContain('h-full');
    expect(mockUseSortsSelector).not.toHaveBeenCalled();
  });

  it('expands Flutter initial loading to center vertically in a standalone List', () => {
    grouping.rowOrders = undefined;
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'list-view',
      isDocumentBlock: false,
      onRendered,
      paddingEnd: 96,
      paddingStart: 96,
    } as ReturnType<typeof useDatabaseContext>);
    render(<List />);

    const indicator = screen.getByRole('status', { name: 'grid.row.loadingRows' });

    expect(indicator.className).toContain('h-full');
    expect(indicator.className).toContain('items-center');
    expect(indicator.className).toContain('pt-[30px]');
  });

  it("database_list_load_more.dart: scroll through list view loads all 100 rows at Flutter's 200px threshold", () => {
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'list-view',
      isDocumentBlock: false,
      onRendered,
      paddingEnd: 96,
      paddingStart: 96,
    } as ReturnType<typeof useDatabaseContext>);
    render(<List />);

    const list = screen.getByTestId('database-list');

    Object.defineProperties(list, {
      clientHeight: { configurable: true, value: 600 },
      scrollHeight: { configurable: true, value: 2000 },
      scrollTop: { configurable: true, value: 1250 },
    });

    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
    fireEvent.scroll(list);
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(100);
    expect(screen.queryByRole('status', { name: 'grid.row.loadingRows' })).toBeNull();
  });

  it('fills a tall standalone viewport even when the initial 50 rows cannot emit a scroll event', () => {
    const clientHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    const scrollHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');

    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 2_000 });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 1_800 });
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'list-view',
      isDocumentBlock: false,
      onRendered,
      paddingEnd: 96,
      paddingStart: 96,
    } as ReturnType<typeof useDatabaseContext>);

    try {
      render(<List />);
      expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(100);
    } finally {
      if (clientHeightDescriptor) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeightDescriptor);
      } else {
        delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
      }

      if (scrollHeightDescriptor) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', scrollHeightDescriptor);
      } else {
        delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
      }
    }
  });

  it('database_list_load_more.dart: create new row in list view increases count and opens row detail', async () => {
    grouping.rowOrders = grouping.rowOrders.slice(0, 3);
    const { rerender } = render(<List />);

    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(3);
    fireEvent.click(screen.getByTestId('list-new-row'));

    expect(mockCreateRow).toHaveBeenCalledWith({ openAfterCreate: true, tailing: true });
    // Model the row-order selector update emitted after the create dispatch.
    grouping.rowOrders = [...(grouping.rowOrders ?? []), { height: 36, id: 'row-4' }];
    rerender(<List key='after-create' />);
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(4);
  });

  it('database_list_default_visibility_test.dart: creating list view should show only 3 properties and hide others', () => {
    grouping.rowOrders = grouping.rowOrders.slice(0, 1);
    mockUseFieldsSelector.mockReturnValue(defaultListFields);
    render(<List />);

    expect(screen.getByTestId('list-row-row-1').getAttribute('data-field-ids')).toBe('name,type,done');
  });

  it('database_list_default_visibility_test.dart: toggling hidden fields makes them visible in list view; database_list_field_display.dart: changing field visibility affects list display', () => {
    grouping.rowOrders = grouping.rowOrders.slice(0, 1);
    mockUseFieldsSelector.mockReturnValue(defaultListFields);
    const { rerender } = render(<List />);

    expect(screen.getByTestId('list-row-row-1').getAttribute('data-field-ids')).toBe('name,type,done');
    mockUseFieldsSelector.mockReturnValue(allVisibleListFields);
    rerender(<List />);

    expect(screen.getByTestId('list-row-row-1').getAttribute('data-field-ids')).toBe('name,type,done,notes');
  });

  it('suppresses row creation and reordering in readonly mode', () => {
    mockUseReadOnly.mockReturnValue(true);
    render(<List />);

    expect(screen.queryByTestId('list-new-row')).toBeNull();
    expect(screen.getByTestId('list-row-row-1').getAttribute('data-reorderable')).toBe('false');
    expect(mockUseSortsSelector).not.toHaveBeenCalled();
  });

  it('uses one List-level sort consumer for all editable rows', () => {
    render(<List />);

    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
    // React's development lifecycle may replay the single consumer, but the
    // count must remain constant rather than scale with the 50 mounted rows.
    expect(mockUseSortsSelector.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it.each([0, 1])('focuses newly loaded rows only in the active List group (click detail %s)', (detail) => {
    mockRenderOpenRowButton.mockReturnValue(true);
    grouping.isGrouped = true;
    const rows = grouping.rowOrders!.slice(0, 52);
    const firstNewRow = rows[49];

    grouping.visibleGroups = [
      { id: 'other', label: 'Other', rows: [firstNewRow], collapsed: false, hidden: false, isDefault: false, visible: true },
      { id: 'todo', label: 'To do', rows, collapsed: false, hidden: false, isDefault: false, visible: true },
    ];

    const { container } = render(<List />);
    const scope = (id: string) => within(container.querySelector<HTMLElement>(`[data-group-id="${id}"]`)!);
    const rowTestId = `list-row-open-${firstNewRow.id}`;
    const duplicate = scope('other').getByTestId(rowTestId);
    const more = scope('todo').getByTestId('list-load-more');

    expect(scope('todo').queryByTestId(rowTestId)).toBeNull();
    more.focus();
    fireEvent.click(more, { detail });

    expect(scope('todo').queryByTestId('list-load-more')).toBeNull();
    const firstAdded = scope('todo').getByTestId(rowTestId);

    expect(document.activeElement).not.toBe(duplicate);
    if (detail === 0) expect(document.activeElement).toBe(firstAdded);
    else expect(document.activeElement).not.toBe(firstAdded);
  });

  it('renders grouped rows with headers and footers but never enables grouped dragging', () => {
    grouping.isGrouped = true;
    grouping.rowOrders = [
      { height: 36, id: 'row-1' },
      { height: 36, id: 'row-2' },
    ];
    grouping.visibleGroups = [
      {
        collapsed: false,
        hidden: false,
        id: 'todo',
        isDefault: false,
        label: 'To do',
        rows: grouping.rowOrders,
        visible: true,
      },
    ];

    render(<List />);

    expect(screen.getByTestId('list-group-header-todo')).toBeTruthy();
    expect(screen.getByTestId('list-group-footer-todo')).toBeTruthy();
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(2);
    expect(screen.getByTestId('list-row-row-1').getAttribute('data-reorderable')).toBe('false');
    expect(screen.getByTestId('list-row-row-1').getAttribute('data-layout')).toBe('wide');
    expect(screen.queryByTestId('list-new-row')).toBeNull();
  });

  it('list_row.dart LayoutBuilder: measures the row layout once per List and hands it to every row', () => {
    const originalResizeObserver = global.ResizeObserver;
    const observers: Array<{ callback: ResizeObserverCallback; targets: Element[] }> = [];

    global.ResizeObserver = class {
      private readonly entry: { callback: ResizeObserverCallback; targets: Element[] };

      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, targets: [] };
        observers.push(this.entry);
      }

      observe(target: Element) {
        this.entry.targets.push(target);
      }

      unobserve() {
        /* noop */
      }

      disconnect() {
        /* noop */
      }
    } as unknown as typeof ResizeObserver;

    try {
      render(<List />);

      const content = screen.getByTestId('database-list').firstElementChild as HTMLElement;
      const layoutObservers = observers.filter((entry) => entry.targets.includes(content));
      const resize = (width: number) =>
        act(() => {
          layoutObservers[0].callback(
            [{ contentRect: { width } } as ResizeObserverEntry],
            layoutObservers[0] as unknown as ResizeObserver
          );
        });

      // One observer for the List, not one per mounted row.
      expect(layoutObservers).toHaveLength(1);
      expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
      expect(screen.getAllByTestId(/^list-row-row-/).every((row) => row.getAttribute('data-layout') === 'wide')).toBe(
        true
      );

      resize(400);
      expect(
        screen.getAllByTestId(/^list-row-row-/).every((row) => row.getAttribute('data-layout') === 'narrow')
      ).toBe(true);

      resize(1200);
      expect(screen.getAllByTestId(/^list-row-row-/).every((row) => row.getAttribute('data-layout') === 'wide')).toBe(
        true
      );
      expect(observers.filter((entry) => entry.targets.includes(content))).toHaveLength(1);
    } finally {
      global.ResizeObserver = originalResizeObserver;
    }
  });

  it('keeps the initial grouped row subscription budget global across many groups', () => {
    grouping.isGrouped = true;
    grouping.rowOrders = Array.from({ length: 60 }, (_, index) => ({ height: 36, id: `row-${index + 1}` }));
    grouping.visibleGroups = grouping.rowOrders.map((row, index) => ({
      collapsed: false,
      hidden: false,
      id: `group-${index + 1}`,
      isDefault: false,
      label: `Group ${index + 1}`,
      rows: [row],
      visible: true,
    }));

    render(<List />);

    expect(screen.getAllByTestId(/^list-group-header-/)).toHaveLength(60);
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(50);
    expect(screen.getAllByTestId('list-load-more')).toHaveLength(10);

    fireEvent.click(screen.getAllByTestId('list-load-more')[0]);
    expect(screen.getAllByTestId(/^list-row-row-/)).toHaveLength(60);
    expect(screen.queryByTestId('list-load-more')).toBeNull();
  });

  it('reviews sprints for visible primary groups without exposing closed, hidden or unpaged rows', () => {
    setUpFlatFilter({});
    const rows = grouping.rowOrders!;
    const makeGroup = (id: string, groupRows: typeof rows, collapsed = false) => ({
      id, label: id, rows: groupRows, collapsed, hidden: false, isDefault: false, visible: true,
    });

    grouping.isGrouped = true;
    grouping.visibleGroups = [
      makeGroup('first', rows.slice(0, 60)),
      makeGroup('closed', rows.slice(60, 61), true),
    ];
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view',
      extra: {
        databaseSprintsV1: {
          version: 1,
          sprints: [
            { id: 'shown', name: 'اسپرینت نمایان', start: '2026-12-01', end: '2026-12-02', phase: 'active' },
            { id: 'later', name: 'اسپرینت صفحهٔ بعد', start: '2026-12-03', end: '2026-12-04', phase: 'planned' },
            { id: 'closed', name: 'اسپرینت گروه بسته', start: '2026-12-05', end: '2026-12-06', phase: 'planned' },
            { id: 'hidden', name: 'اسپرینت گروه پنهان', start: '2026-12-07', end: '2026-12-08', phase: 'planned' },
          ],
          assignments: { 'row-1': 'shown', 'row-51': 'later', 'row-61': 'closed', 'row-62': 'hidden' },
        },
      },
    });

    const { rerender, unmount } = render(<List />);
    const review = within(screen.getByText('nativeSprint.overview').closest('details')!);

    expect(review.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(review.queryByText('اسپرینت صفحهٔ بعد')).toBeNull();
    expect(review.queryByText('اسپرینت گروه بسته')).toBeNull();
    expect(review.queryByText('اسپرینت گروه پنهان')).toBeNull();

    fireEvent.click(screen.getByTestId('list-load-more'));
    expect(review.getByText('اسپرینت صفحهٔ بعد')).toBeTruthy();
    expect(review.queryByText('اسپرینت گروه بسته')).toBeNull();
    expect(review.queryByText('اسپرینت گروه پنهان')).toBeNull();

    const { extra } = jest.mocked(useNativeViewExtra).getMockImplementation()?.(true) ?? {};
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view',
      extra: { ...extra, databaseSubgroupV1: { version: 1, fieldId: 'stale-secondary', hideEmpty: false } },
    });
    rerender(<List />);
    expect(screen.queryByText('nativeSprint.overview')).toBeNull();

    const fieldDoc = new Y.Doc();
    const field = fieldDoc.getMap('field') as YDatabaseField;

    field.set(YjsDatabaseKey.type, FieldType.RichText);
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 1 });
    rerender(<List />);
    const primaryReview = within(screen.getByText('nativeSprint.overview').closest('details')!);
    expect(primaryReview.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(primaryReview.queryByText('اسپرینت گروه بسته')).toBeNull();
    expect(primaryReview.queryByText('اسپرینت گروه پنهان')).toBeNull();

    field.set(YjsDatabaseKey.type, FieldType.Checkbox);
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 2 });
    rerender(<List />);
    const secondaryReview = within(screen.getByText('nativeSprint.overview').closest('details')!);
    expect(secondaryReview.getByText('اسپرینت نمایان')).toBeTruthy();
    expect(secondaryReview.queryByText('اسپرینت گروه پنهان')).toBeNull();

    unmount();
    fieldDoc.destroy();
  });

  it('folds a repeated parent only in its known secondary subgroup', () => {
    setUpFlatFilter({ 'row-2': 'row-1', 'row-3': 'row-1', 'row-4': 'row-1', 'row-5': 'row-1' });
    const fieldDoc = new Y.Doc();
    const field = fieldDoc.getMap('field') as YDatabaseField;
    const typeOptions = new Y.Map();
    const option = new Y.Map();
    const kind = FieldType.MultiSelect;

    field.set(YjsDatabaseKey.type, kind);
    field.set(YjsDatabaseKey.type_option, typeOptions);
    typeOptions.set(String(kind), option);
    option.set(YjsDatabaseKey.content, JSON.stringify({ options: [
      { id: 'a', name: 'Team A' }, { id: 'b', name: 'Team B' }, { id: 'c', name: 'Team C' },
    ] }));

    function rowDoc(data: string) {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const cell = new Y.Map();

      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      row.set(YjsDatabaseKey.cells, cells);
      cells.set('team', cell);
      cell.set(YjsDatabaseKey.field_type, kind);
      cell.set(YjsDatabaseKey.data, data);
      return doc;
    }

    grouping.isGrouped = true;
    const [parent, childA, childB, orphan, filtered] = grouping.rowOrders.slice(0, 5);

    grouping.rowOrders = [parent, childA, childB, orphan];
    grouping.visibleGroups = [{
      collapsed: false, hidden: false, id: 'open', isDefault: false, label: 'Open',
      rows: [parent, childA, childB, orphan, filtered], visible: true,
    }];
    const rowMap = {
      'row-1': rowDoc('a,b'), 'row-2': rowDoc('a'), 'row-3': rowDoc('b'),
      'row-4': rowDoc('c'), 'row-5': rowDoc('a'),
    };
    const context = mockUseDatabaseContext.getMockImplementation()?.() as ReturnType<typeof useDatabaseContext>;
    const { extra } = jest.mocked(useNativeViewExtra).getMockImplementation()?.(true) ?? {};
    mockUseDatabaseContext.mockReturnValue({ ...context, rowMap });
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view',
      extra: {
        ...extra,
        databaseSubgroupV1: { version: 1, fieldId: 'team', hideEmpty: true },
        databaseSprintsV1: {
          version: 1,
          sprints: [
            { id: 'shared', name: 'اسپرینت مشترک', start: '2026-12-01', end: '2026-12-02', phase: 'active' },
            { id: 'child-a', name: 'اسپرینت فرزند الف', start: '2026-12-03', end: '2026-12-04', phase: 'planned' },
            { id: 'child-b', name: 'اسپرینت فرزند ب', start: '2026-12-05', end: '2026-12-06', phase: 'planned' },
          ],
          assignments: { 'row-1': 'shared', 'row-2': 'child-a', 'row-3': 'child-b' },
        },
      },
    });
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 0 });

    const { unmount } = render(<List />);
    const control = screen.getByRole('combobox', { name: 'grid.subItemInclude.label' });

    const teamA = within(screen.getByTestId('list-subgroup-option:a')).getByRole('button', { name: 'Team A' });
    const teamB = within(screen.getByTestId('list-subgroup-option:b')).getByRole('button', { name: 'Team B' });
    expect(screen.getByText('اسپرینت مشترک')).toBeTruthy();
    fireEvent.click(teamA);
    expect(screen.getByText('اسپرینت مشترک')).toBeTruthy();
    fireEvent.click(teamB);
    expect(screen.queryByText('اسپرینت مشترک')).toBeNull();
    fireEvent.click(teamA);
    fireEvent.click(teamB);
    expect(within(control).queryByRole('option', { name: 'grid.subItemInclude.parents' })).toBeNull();
    fireEvent.change(control, { target: { value: 'nested' } });
    expect(screen.getByText('اسپرینت فرزند الف')).toBeTruthy();
    expect(screen.getByText('اسپرینت فرزند ب')).toBeTruthy();

    const a = within(screen.getByTestId('list-subgroup-option:a'));
    const b = within(screen.getByTestId('list-subgroup-option:b'));
    const c = within(screen.getByTestId('list-subgroup-option:c'));

    expect(a.getByTestId('list-tree-row-row-2').getAttribute('data-depth')).toBe('1');
    expect(b.getByTestId('list-tree-row-row-3').getAttribute('data-depth')).toBe('1');
    expect(c.getByTestId('list-tree-row-row-4').getAttribute('data-depth')).toBe('0');
    expect(screen.queryByTestId('list-row-row-5')).toBeNull();
    expect(c.queryByRole('group', { name: 'grid.subItemBranches.label' })).toBeNull();
    fireEvent.click(a.getByRole('button', { name: 'grid.subItemBranches.collapse' }));
    expect(a.queryByTestId('list-row-row-2')).toBeNull();
    expect(b.getByTestId('list-row-row-3')).toBeTruthy();
    expect(screen.queryByText('اسپرینت فرزند الف')).toBeNull();
    expect(screen.getByText('اسپرینت فرزند ب')).toBeTruthy();
    fireEvent.click(b.getByRole('button', { name: 'list.collapseSubItems' }));
    fireEvent.click(a.getByRole('button', { name: 'grid.subItemBranches.expand' }));
    expect(a.getByTestId('list-row-row-2')).toBeTruthy();
    expect(b.queryByTestId('list-row-row-3')).toBeNull();
    expect(screen.getByText('اسپرینت فرزند الف')).toBeTruthy();
    expect(screen.queryByText('اسپرینت فرزند ب')).toBeNull();
    fireEvent.click(b.getByRole('button', { name: 'Team B' }));
    expect(b.queryByRole('group', { name: 'grid.subItemBranches.label' })).toBeNull();
    fireEvent.click(b.getByRole('button', { name: 'Team B' }));
    expect(b.queryByTestId('list-row-row-3')).toBeNull();
    expect(screen.queryByTestId('list-group-footer-open')).toBeNull();

    unmount();
    fieldDoc.destroy();
    Object.values(rowMap).forEach((doc) => doc.destroy());
  });

  it('places only the rendered page into native subgroups and keeps unloaded data separate', async () => {
    setUpFlatFilter({});
    const doc = new Y.Doc() as YDoc;
    const fieldDoc = new Y.Doc();
    const field = fieldDoc.getMap('field') as YDatabaseField;
    const row = new Y.Map();
    const cells = new Y.Map();
    const checkbox = new Y.Map();

    field.set(YjsDatabaseKey.type, FieldType.Checkbox);
    doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    row.set(YjsDatabaseKey.cells, cells);
    cells.set('complete', checkbox);
    checkbox.set(YjsDatabaseKey.field_type, FieldType.Checkbox);
    checkbox.set(YjsDatabaseKey.data, 'Yes');

    grouping.isGrouped = true;
    grouping.rowOrders = grouping.rowOrders.slice(0, 51);
    grouping.visibleGroups = [{
      collapsed: false, hidden: false, id: 'open', isDefault: false, label: 'Open',
      rows: grouping.rowOrders, visible: true,
    }];
    const context = mockUseDatabaseContext.getMockImplementation()?.() as ReturnType<typeof useDatabaseContext>;
    mockUseDatabaseContext.mockReturnValue({ ...context, rowMap: { 'row-51': doc } });
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'list-view',
      extra: {
        databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true },
        databaseSprintsV1: {
          version: 1,
          sprints: [
            { id: 'first', name: 'اسپرینت اول', start: '2026-12-01', end: '2026-12-02', phase: 'active' },
            { id: 'later', name: 'اسپرینت بعد', start: '2026-12-03', end: '2026-12-04', phase: 'planned' },
          ],
          assignments: { 'row-1': 'first', 'row-51': 'later' },
        },
      },
    });
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 0 });

    const { rerender, unmount } = render(<List />);

    expect(screen.queryByTestId('list-row-row-51')).toBeNull();
    expect(within(screen.getByTestId('list-subgroup-unknown')).getAllByTestId(/^list-row-row-/)).toHaveLength(50);
    const sprintReview = () => within(screen.getByText('nativeSprint.overview').closest('details')!);
    expect(sprintReview().getByText('اسپرینت اول')).toBeTruthy();
    expect(sprintReview().queryByText('اسپرینت بعد')).toBeNull();

    fireEvent.click(screen.getByTestId('list-load-more'));

    expect(within(screen.getByTestId('list-subgroup-checked')).getByTestId('list-row-row-51')).toBeTruthy();
    expect(screen.queryByTestId('list-subgroup-unchecked')).toBeNull();

    const unknown = within(screen.getByTestId('list-subgroup-unknown'));
    const unknownToggle = unknown.getByRole('button');
    fireEvent.click(unknownToggle);
    expect(unknownToggle.getAttribute('aria-expanded')).toBe('false');
    expect(unknown.queryByTestId('list-row-row-1')).toBeNull();
    expect(screen.getByTestId('list-row-row-51')).toBeTruthy();
    expect(sprintReview().queryByText('اسپرینت اول')).toBeNull();
    expect(sprintReview().getByText('اسپرینت بعد')).toBeTruthy();
    fireEvent.click(unknownToggle);
    expect(unknown.getByTestId('list-row-row-1')).toBeTruthy();

    await act(async () => { checkbox.set(YjsDatabaseKey.data, 'No'); });
    expect(within(screen.getByTestId('list-subgroup-unchecked')).getByTestId('list-row-row-51')).toBeTruthy();
    expect(screen.queryByTestId('list-subgroup-checked')).toBeNull();

    // History must never show the live subgroup settings or its cell snapshot.
    mockUseDatabaseContext.mockReturnValue({
      ...context,
      dataSource: { type: 'history', id: 'list-snapshot' },
    } as ReturnType<typeof useDatabaseContext>);
    rerender(<List />);
    expect(jest.mocked(useNativeViewExtra)).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText('nativeSprint.overview')).toBeNull();
    expect(screen.queryByTestId('list-subgroup-unknown')).toBeNull();
    expect(screen.queryByTestId('list-subgroup-unchecked')).toBeNull();
    expect(screen.getByTestId('list-row-row-51')).toBeTruthy();

    unmount();
    doc.destroy();
    fieldDoc.destroy();
  });

  it('does not leak ungrouped rows when all groups are hidden', () => {
    grouping.isGrouped = true;
    grouping.visibleGroups = [];

    render(<List />);

    expect(screen.queryAllByTestId(/^list-row-row-/)).toHaveLength(0);
    expect(screen.queryByTestId('list-new-row')).toBeNull();
  });
});
