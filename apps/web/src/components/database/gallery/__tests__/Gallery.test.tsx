import * as Y from 'yjs';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import {
  useDatabaseContext,
  useDatabaseGroupFieldIdSelector,
  useFieldsSelector,
  useFieldSelector,
  useGalleryLayoutSettings,
  useReadOnly,
  useRowOrdersSelector,
} from '@/application/database-yjs';
import { FieldType } from '@/application/database-yjs/database.type';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { usePublishRowOrders } from '@/application/database-yjs/row-orders-store';
import { GalleryCardPreview, GalleryCardSize, UIVariant, YDatabaseField, YDoc, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import { useDatabaseSearch } from '@/components/database/components/conditions/DatabaseSearchContext';
import { useFeedSearch } from '@/components/database/feed/useFeedSearch';

import { Gallery } from '../Gallery';

jest.mock('@atlaskit/pragmatic-drag-and-drop/reorder', () => ({ reorder: jest.fn() }));
jest.mock('@atlaskit/pragmatic-drag-and-drop-hitbox/util/get-reorder-destination-index', () => ({
  getReorderDestinationIndex: jest.fn(),
}));

jest.mock('@/application/database-yjs', () => ({
  FieldType: { CreatedBy: 13, LastEditedBy: 14, MultiSelect: 4, SingleSelect: 3 },
  FieldVisibility: {
    AlwaysHidden: 2,
    AlwaysShown: 0,
    HideWhenEmpty: 1,
  },
  useDatabaseContext: jest.fn(),
  useDatabaseGroupFieldIdSelector: jest.fn(),
  useFieldsSelector: jest.fn(),
  useFieldSelector: jest.fn(),
  useGalleryLayoutSettings: jest.fn(),
  usePrimaryFieldId: () => undefined,
  useReadOnly: jest.fn(),
  useRowOrdersSelector: jest.fn(),
}));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({ useNativeViewExtra: jest.fn() }));
const mockAccountId = jest.fn<string | undefined, []>();
jest.mock('@/components/main/app.hooks', () => ({
  useIsAuthenticatedOptional: () => Boolean(mockAccountId()),
  useAuthenticatedUserIdOptional: () => mockAccountId(),
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useReorderRowDispatch: () => jest.fn() }));
jest.mock('@/application/database-yjs/row-orders-store', () => ({ usePublishRowOrders: jest.fn() }));
jest.mock('@/components/database/components/conditions/DatabaseSearchContext', () => ({
  useDatabaseSearch: jest.fn(),
}));
jest.mock('@/components/database/feed/useFeedSearch', () => ({
  useFeedSearch: jest.fn(({ rows }: { rows: unknown }) => rows),
}));
let mockGalleryLanguage = 'en';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { value?: string }) => key === 'nativeSprint.taskCount' ? `${key}:${values?.value}` : key,
    i18n: { resolvedLanguage: mockGalleryLanguage },
  }),
}));

const mockLoadedCards = new Set<string>();

jest.mock('../GalleryCard', () => ({
  __esModule: true,
  default: ({ fields, rowId, onOpenRow, reportRowLoad, visibleSubItemCount }: {
    fields: Array<{ fieldId: string }>; rowId: string; onOpenRow?: (rowId: string) => void;
    reportRowLoad?: (id: string, loaded: boolean) => void; visibleSubItemCount?: number;
  }) => {
    const loaded = mockLoadedCards.has(rowId);

    jest.requireActual('react').useEffect(() => {
      if (!loaded || !reportRowLoad) return;
      reportRowLoad(rowId, true);
      return () => reportRowLoad(rowId, false);
    }, [loaded, reportRowLoad, rowId]);
    return <button type='button' data-gallery-open-row={rowId} data-field-ids={fields.map((field) => field.fieldId).join(',')}
      data-child-count={visibleSubItemCount}
      data-testid={`mock-gallery-card-${rowId}`}
      onClick={() => onOpenRow?.(rowId)} />;
  },
}));
const mockUseGalleryView = jest.fn();

jest.mock('../GalleryViewContext', () => ({ useGalleryView: () => mockUseGalleryView() }));
jest.mock('../GalleryGroupFooter', () => ({
  GalleryGroupFooter: ({ groupId }: { groupId: string }) => <div data-testid={`mock-group-footer-${groupId}`} />,
  GalleryGroupNewPageTile: ({ groupId }: { groupId: string }) => <div data-testid={`mock-group-tile-${groupId}`} />,
}));
jest.mock('../GalleryNewGroup', () => ({
  GalleryNewGroup: ({ fieldId }: { fieldId: string }) => <div data-testid={`mock-new-group-${fieldId}`} />,
}));
jest.mock('../GalleryDeleteGroupConfirm', () => ({
  GalleryDeleteGroupConfirm: ({ groupId, rows }: { groupId: string; rows: Array<{ id: string }> }) => (
    <div data-row-count={rows.length} data-testid={`mock-delete-group-${groupId}`} />
  ),
}));
jest.mock('@/components/database/list/ListGroup', () => ({
  ListGroupHeader: ({
    group,
    onDeleteGroup,
    variant,
  }: {
    group: { id: string };
    onDeleteGroup?: () => void;
    variant?: string;
  }) => (
    <div data-testid={`mock-group-header-${group.id}`} data-variant={variant}>
      {onDeleteGroup ? (
        <button data-testid={`mock-delete-${group.id}`} onClick={onDeleteGroup} type='button'>
          delete
        </button>
      ) : null}
    </div>
  ),
}));
jest.mock('../GalleryNewRow', () => ({
  __esModule: true,
  default: () => <button type='button'>New row</button>,
}));
jest.mock('../GallerySortState', () => ({
  GallerySortSubscription: ({ children }: { children: React.ReactNode }) => children,
}));

const mockUseDatabaseContext = useDatabaseContext as jest.MockedFunction<typeof useDatabaseContext>;
const mockUseDatabaseGroupFieldIdSelector = useDatabaseGroupFieldIdSelector as jest.MockedFunction<
  typeof useDatabaseGroupFieldIdSelector
>;
const mockUseFieldsSelector = useFieldsSelector as jest.MockedFunction<typeof useFieldsSelector>;
const mockUseGalleryLayoutSettings = useGalleryLayoutSettings as jest.MockedFunction<typeof useGalleryLayoutSettings>;
const mockUseReadOnly = useReadOnly as jest.MockedFunction<typeof useReadOnly>;
const mockUseRowOrdersSelector = useRowOrdersSelector as jest.MockedFunction<typeof useRowOrdersSelector>;
const mockUseDatabaseSearch = useDatabaseSearch as jest.MockedFunction<typeof useDatabaseSearch>;
const mockUseFeedSearch = useFeedSearch as jest.MockedFunction<typeof useFeedSearch>;
const mockUsePublishRowOrders = usePublishRowOrders as jest.MockedFunction<typeof usePublishRowOrders>;

const rows = Array.from({ length: 100 }, (_, index) => ({ height: 36, id: `row-${index}` }));

describe('Gallery pagination lifecycle', () => {
  let resizeObserverRecords: Array<{
    callback: ResizeObserverCallback;
    elements: Set<Element>;
    observer: ResizeObserver;
  }>;
  let scrollHeight: number;
  let originalResizeObserver: typeof ResizeObserver | undefined;
  let clientHeightDescriptor: PropertyDescriptor | undefined;
  let clientWidthDescriptor: PropertyDescriptor | undefined;
  let scrollHeightDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    resizeObserverRecords = [];
    mockLoadedCards.clear();
    mockAccountId.mockReturnValue(undefined);
    scrollHeight = 500;
    jest.mocked(useNativeViewExtra).mockReturnValue({ scope: 'gallery', extra: null });
    jest.mocked(useFieldSelector).mockReturnValue({ field: undefined, clock: 0 });
    originalResizeObserver = globalThis.ResizeObserver;
    clientHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    clientWidthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    scrollHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');

    class MockResizeObserver {
      private readonly elements = new Set<Element>();

      constructor(callback: ResizeObserverCallback) {
        resizeObserverRecords.push({
          callback,
          elements: this.elements,
          observer: this as unknown as ResizeObserver,
        });
      }

      disconnect = jest.fn(() => this.elements.clear());
      observe = jest.fn((element: Element) => this.elements.add(element));
      unobserve = jest.fn((element: Element) => this.elements.delete(element));
    }

    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 1_000 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1_000 });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scrollHeight });

    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'gallery-view',
      isDocumentBlock: false,
      onRendered: jest.fn(),
    } as ReturnType<typeof useDatabaseContext>);
    mockUseDatabaseGroupFieldIdSelector.mockReturnValue(undefined);
    mockUseFieldsSelector.mockReturnValue([]);
    mockUseGalleryLayoutSettings.mockReturnValue({
      cardPreview: GalleryCardPreview.PageCover,
      cardSize: GalleryCardSize.Medium,
      fitImage: false,
      showCover: true,
    });
    mockUseReadOnly.mockReturnValue(false);
    mockUseRowOrdersSelector.mockReturnValue(rows);
    // Earlier tests pin a return value; restore the pass-through for each test.
    mockUseFeedSearch.mockImplementation(({ rows: candidates }: { rows: unknown }) => candidates as typeof rows);
    mockUseGalleryView.mockImplementation(() => ({
      grouping: { rowOrders: useRowOrdersSelector(), visibleGroups: [], isGrouped: false, ready: true },
      compactMode: false,
    }));
    mockUseDatabaseSearch.mockReturnValue({ query: '', setQuery: jest.fn() });
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver as typeof ResizeObserver;

    if (clientHeightDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeightDescriptor);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
    }

    if (clientWidthDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidthDescriptor);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
    }

    if (scrollHeightDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', scrollHeightDescriptor);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
    }
  });

  it('reviews only displayed ungrouped Gallery cards in the authenticated editable view', () => {
    scrollHeight = 2_000; // Keep auto-pagination idle until the fixture changes the search.
    mockAccountId.mockReturnValue('owner');
    mockUseDatabaseContext.mockReturnValue({
      ...mockUseDatabaseContext(),
      workspaceId: 'workspace',
      canWrite: true,
    });
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-owner',
      extra: {
        databaseSprintsV1: {
          version: 1,
          assignments: { 'row-0': 'visible', 'row-1': 'filtered', 'row-99': 'later' },
          sprints: [
            { id: 'visible', name: 'Visible sprint', phase: 'active', start: '2026-12-01', end: '2026-12-07' },
            { id: 'filtered', name: 'Filtered sprint', phase: 'planned', start: '2026-12-08', end: '2026-12-14' },
            { id: 'later', name: 'Later sprint', phase: 'planned', start: '2026-12-15', end: '2026-12-22' },
          ],
        },
      },
    });
    const { rerender } = render(<Gallery />);

    expect(screen.getByText('Visible sprint')).toBeTruthy();
    expect(screen.getByText('Filtered sprint')).toBeTruthy();
    expect(screen.queryByText('Later sprint')).toBeNull();

    mockUseDatabaseSearch.mockReturnValue({ query: 'example', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue([rows[0], rows[99]]);
    rerender(<Gallery />);
    expect(screen.getByText('Visible sprint')).toBeTruthy();
    expect(screen.getByText('Later sprint')).toBeTruthy();
    expect(screen.queryByText('Filtered sprint')).toBeNull();

    mockUseReadOnly.mockReturnValue(true);
    rerender(<Gallery />);
    expect(screen.queryByText('nativeSprint.overview')).toBeNull();
  });

  it('offers to clear an unmatched flat Gallery search without removing creation', () => {
    const clearSearch = jest.fn();

    mockUseDatabaseSearch.mockReturnValue({ query: 'پیدا نشد', setQuery: jest.fn(), clearSearch });
    mockUseFeedSearch.mockReturnValue([]);
    const { rerender } = render(<Gallery />);

    expect(screen.getByTestId('database-search-empty-state').textContent).toContain('gallery.noSearchResultsYet');
    expect(screen.getByRole('button', { name: 'New row' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'databaseSearch.clearSearch' }));
    expect(clearSearch).toHaveBeenCalledWith({ focusSearch: true });

    mockUseFeedSearch.mockReturnValue([rows[0]]);
    rerender(<Gallery />);
    expect(screen.queryByTestId('database-search-empty-state')).toBeNull();
    expect(screen.getByTestId('mock-gallery-card-row-0')).toBeTruthy();
  });

  it('counts only opt-in loaded sub-items on the current flat Gallery page', () => {
    scrollHeight = 2_000;
    mockAccountId.mockReturnValue('account');
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'gallery-view', workspaceId: 'workspace', canWrite: true,
    } as ReturnType<typeof useDatabaseContext>);
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'account:workspace:gallery',
      extra: { databaseSubItemsV1: { version: 1, enabled: true, parents: {
        'row-1': 'row-0', 'row-2': 'row-0', 'row-99': 'row-0', missing: 'row-0',
      } } },
    });
    ['row-0', 'row-1', 'row-99'].forEach((id) => mockLoadedCards.add(id));

    const { rerender } = render(<Gallery />);
    const parent = () => screen.getByTestId('mock-gallery-card-row-0');

    expect(parent().getAttribute('data-child-count')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'gallery.visibleSubItems' }));
    expect(parent().getAttribute('data-child-count')).toBe('1');
    expect(screen.queryByTestId('mock-gallery-card-row-99')).toBeNull();

    mockUseDatabaseSearch.mockReturnValue({ query: 'parent only', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue([rows[0]]);
    rerender(<Gallery />);
    expect(parent().getAttribute('data-child-count')).toBeNull();

    mockUseReadOnly.mockReturnValue(true);
    mockUseFeedSearch.mockReturnValue([rows[0], rows[1]]);
    rerender(<Gallery />);
    expect(screen.queryByRole('button', { name: 'gallery.visibleSubItems' })).toBeNull();
    expect(parent().getAttribute('data-child-count')).toBeNull();
  });

  it('distinguishes a confirmed empty read-only gallery from loading', () => {
    mockUseReadOnly.mockReturnValue(true);
    mockUseRowOrdersSelector.mockReturnValue(undefined);
    const { rerender } = render(<Gallery />);

    expect(screen.getByTestId('gallery-loading')).toBeTruthy();
    expect(screen.queryByTestId('gallery-empty')).toBeNull();

    mockUseRowOrdersSelector.mockReturnValue([]);
    rerender(<Gallery />);

    expect(screen.getByTestId('gallery-empty').textContent).toBe('gallery.empty');
    expect(screen.queryByTestId('gallery-loading')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New row' })).toBeNull();
  });

  it('retains the creation tile in an editable empty gallery', () => {
    mockUseRowOrdersSelector.mockReturnValue([]);

    render(<Gallery />);

    expect(screen.getByRole('button', { name: 'New row' })).toBeTruthy();
    expect(screen.queryByTestId('gallery-empty')).toBeNull();
  });

  it('keeps loading until a non-overflowing viewport is filled', async () => {
    render(<Gallery />);

    await waitFor(() => {
      expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(rows.length);
    });
  });

  it('loads more when a grid-only resize leaves room below the rendered cards', async () => {
    scrollHeight = 2_000;
    render(<Gallery />);

    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);

    const grid = screen.getByTestId('gallery-content');

    scrollHeight = 500;
    act(() => {
      for (const record of resizeObserverRecords) {
        if (record.elements.has(grid)) record.callback([], record.observer);
      }
    });

    await waitFor(() => {
      expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(rows.length);
    });
  });

  it('searches every row instead of limiting candidates to the current page', () => {
    scrollHeight = 2_000;
    mockUseDatabaseSearch.mockReturnValue({ query: 'only in row 99', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue([rows[99]]);

    render(<Gallery />);

    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(expect.objectContaining({ rows }));
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(1);
    expect(screen.getByTestId('mock-gallery-card-row-99')).toBeTruthy();
  });

  it('pages broad search matches and resets the window when the query changes', () => {
    const candidates = Array.from({ length: 2_000 }, (_, index) => ({ height: 36, id: `row-${index}` }));

    scrollHeight = 2_000;
    mockUseRowOrdersSelector.mockReturnValue(candidates);
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'gallery-view',
      isDocumentBlock: true,
    } as ReturnType<typeof useDatabaseContext>);
    mockUseDatabaseSearch.mockReturnValue({ query: 'row', setQuery: jest.fn() });
    const { rerender } = render(<Gallery />);

    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);
    expect(screen.getByTestId('gallery-load-more').textContent).toContain('1950');
    try {
      mockGalleryLanguage = 'fa';
      rerender(<Gallery />);
      expect(screen.getByTestId('gallery-load-more').textContent).toContain('(۱۹۵۰)');
      expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);
    } finally {
      mockGalleryLanguage = 'en';
    }
    rerender(<Gallery />);
    expect(mockUsePublishRowOrders).toHaveBeenLastCalledWith(candidates, true, { layout: 'gallery', query: 'row' });
    fireEvent.click(screen.getByTestId('gallery-load-more'));
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(80);

    mockUseDatabaseSearch.mockReturnValue({ query: 'row-', setQuery: jest.fn() });
    rerender(<Gallery />);
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);
    expect(screen.getByTestId('gallery-load-more').textContent).toContain('1950');
  });

  it('lets read-only standalone users explicitly load the rest of a filtered page', () => {
    scrollHeight = 2_000;
    mockUseReadOnly.mockReturnValue(true);
    mockUseDatabaseSearch.mockReturnValue({ query: 'matching rows', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue(rows.slice(0, 80));

    render(<Gallery />);

    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);
    expect(screen.getByRole('button', { name: /grid.row.loadMore/ }).textContent).toContain('(30)');

    const more = screen.getByRole('button', { name: /grid.row.loadMore/ });

    more.focus();
    fireEvent.click(more);

    expect(document.activeElement).toBe(screen.getByTestId('mock-gallery-card-row-50'));
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(80);
    expect(screen.getByTestId('mock-gallery-card-row-79')).toBeTruthy();
    expect(screen.queryByTestId('mock-gallery-card-row-80')).toBeNull();
    expect(screen.queryByTestId('gallery-load-more')).toBeNull();
  });

  it('loads the next search page when scrolling an overflowing standalone gallery', () => {
    scrollHeight = 2_000;
    mockUseDatabaseSearch.mockReturnValue({ query: 'row', setQuery: jest.fn() });
    render(<Gallery />);

    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(50);
    fireEvent.scroll(screen.getByTestId('database-gallery'), { target: { scrollTop: 1_000 } });
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(rows.length);
  });

  it('publishes the search-narrowed order for the row peek instead of the raw view order', () => {
    const matching = [rows[0], rows[99]];

    mockUseDatabaseSearch.mockReturnValue({ query: 'row', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue(matching);

    render(<Gallery />);

    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(expect.objectContaining({ rows, query: 'row' }));
    expect(mockUsePublishRowOrders).toHaveBeenLastCalledWith(matching, true, { layout: 'gallery', query: 'row' });
    expect(screen.getAllByTestId(/^mock-gallery-card-/).map((card) => card.dataset.testid)).toEqual([
      'mock-gallery-card-row-0',
      'mock-gallery-card-row-99',
    ]);
  });

  it('keeps an explicit zero inset and excludes the preserved grouping field', () => {
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'gallery-view',
      isDocumentBlock: false,
      paddingEnd: 0,
      paddingStart: 0,
    } as ReturnType<typeof useDatabaseContext>);
    mockUseDatabaseGroupFieldIdSelector.mockReturnValue('status');
    mockUseFieldsSelector.mockReturnValue([
      { fieldId: 'name', isPrimary: true, visibility: 0 },
      { fieldId: 'status', isPrimary: false, visibility: 0 },
      { fieldId: 'owner', isPrimary: false, visibility: 0 },
    ] as ReturnType<typeof useFieldsSelector>);
    mockUseRowOrdersSelector.mockReturnValue(rows.slice(0, 1));

    render(<Gallery />);

    const container = screen.getByTestId('database-gallery').firstElementChild as HTMLElement;

    expect(container.style.paddingInlineStart).toBe('0');
    expect(container.style.paddingInlineEnd).toBe('0');
    expect(screen.getByTestId('mock-gallery-card-row-0').getAttribute('data-field-ids')).toBe('name,owner');
  });

  const groupRows = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({ height: 36, id: `${prefix}-${index}` }));

  function mockGroupedView(
    groups: Array<{ id: string; rows: ReturnType<typeof groupRows>; isDefault?: boolean; collapsed?: boolean }>,
    fieldName = 'Status',
    fieldType = 3
  ) {
    const gridGroups = groups.map((group) => ({ ...group, collapsed: !!group.collapsed, isDefault: !!group.isDefault, label: group.id }));

    mockUseGalleryView.mockReturnValue({
      compactMode: false,
      grouping: {
        fieldId: 'status',
        fieldName,
        fieldType,
        groupId: 'group-config',
        groups: gridGroups,
        isGrouped: true,
        ready: true,
        rowOrders: groups.flatMap((group) => group.rows),
        visibleGroups: gridGroups,
      },
    });
  }

  it('sizes cards from native Gallery metadata only until the view saves a valid web size', () => {
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-view', extra: { appflowy_gallery_view_settings: { card_size: 'large' } },
    });
    const web = mockUseGalleryLayoutSettings();
    const { rerender } = render(<Gallery />);

    expect(screen.getByTestId('gallery-grid').dataset.cardSize).toBe(String(GalleryCardSize.Large));
    mockUseGalleryLayoutSettings.mockReturnValue({ ...web, storedCardSize: GalleryCardSize.Medium });
    rerender(<Gallery />);
    expect(screen.getByTestId('gallery-grid').dataset.cardSize).toBe(String(GalleryCardSize.Medium));
  });

  it('opens both flat and grouped Gallery cards in the native mode unless web has its own preference', () => {
    const doc = new Y.Doc() as YDoc;
    const database = new Y.Map();
    const views = new Y.Map();
    const view = new Y.Map();
    const navigateToRow = jest.fn();

    doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
    database.set(YjsDatabaseKey.views, views);
    views.set('gallery-view', view);
    const context = { activeViewId: 'gallery-view', databaseDoc: doc, navigateToRow } as ReturnType<typeof useDatabaseContext>;

    mockUseDatabaseContext.mockReturnValue(context);
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-view', extra: { appflowy_gallery_view_settings: { open_mode: 'fullPage' } },
    });
    const { rerender, unmount } = render(<Gallery />);

    fireEvent.click(screen.getByTestId('mock-gallery-card-row-0'));
    expect(navigateToRow).toHaveBeenLastCalledWith('row-0', undefined, { openPagesIn: 'full_page' });

    mockGroupedView([{ id: 'open', rows: groupRows('task', 2) }]);
    rerender(<Gallery />);
    fireEvent.click(screen.getByTestId('mock-gallery-card-task-0'));
    expect(navigateToRow).toHaveBeenLastCalledWith('task-0', undefined, { openPagesIn: 'full_page' });

    act(() => view.set(YjsDatabaseKey.open_pages_in, 'center_peek'));
    fireEvent.click(screen.getByTestId('mock-gallery-card-task-0'));
    expect(navigateToRow).toHaveBeenLastCalledWith('task-0', undefined, undefined);

    act(() => view.delete(YjsDatabaseKey.open_pages_in));
    mockUseDatabaseContext.mockReturnValue({ ...context, variant: UIVariant.Publish });
    rerender(<Gallery />);
    fireEvent.click(screen.getByTestId('mock-gallery-card-task-0'));
    expect(navigateToRow).toHaveBeenLastCalledWith('task-0');

    unmount();
    doc.destroy();
  });

  it('narrows only the native Gallery card fields and preserves search, grouping, and other surfaces', () => {
    mockUseDatabaseGroupFieldIdSelector.mockReturnValue('status');
    mockUseFieldsSelector.mockReturnValue([
      { fieldId: 'title', isPrimary: true, visibility: 0 },
      { fieldId: 'owner', visibility: 0 },
      { fieldId: 'priority', visibility: 1 },
      { fieldId: 'hidden', visibility: 2 },
      { fieldId: 'status', visibility: 0 },
    ] as ReturnType<typeof useFieldsSelector>);
    const view = { activeViewId: 'gallery-view' } as ReturnType<typeof useDatabaseContext>;
    const allowed = (ids: string[]) => ({
      scope: 'gallery-view', extra: { appflowy_gallery_view_settings: { visible_property_ids: ids } },
    });

    mockUseDatabaseContext.mockReturnValue(view);
    jest.mocked(useNativeViewExtra).mockReturnValue(allowed(['owner', 'hidden', 'status']));
    const { rerender } = render(<Gallery />);

    expect(jest.mocked(useNativeViewExtra)).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId('mock-gallery-card-row-0').dataset.fieldIds).toBe('title,owner');
    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(expect.objectContaining({
      fields: expect.arrayContaining([expect.objectContaining({ fieldId: 'priority' })]),
    }));

    mockGroupedView([{ id: 'open', rows: groupRows('task', 2) }]);
    jest.mocked(useNativeViewExtra).mockReturnValue(allowed([]));
    rerender(<Gallery />);
    expect(screen.getByTestId('mock-gallery-card-task-0').dataset.fieldIds).toBe('title');

    mockUseDatabaseContext.mockReturnValue({ ...view, variant: UIVariant.Publish });
    rerender(<Gallery />);
    expect(screen.getByTestId('mock-gallery-card-task-0').dataset.fieldIds).toBe('title,owner,priority');

    mockUseDatabaseContext.mockReturnValue({ ...view, dataSource: { type: 'history', id: 'snapshot' } });
    rerender(<Gallery />);
    expect(jest.mocked(useNativeViewExtra)).toHaveBeenLastCalledWith(false);
    expect(screen.getByTestId('mock-gallery-card-task-0').dataset.fieldIds).toBe('title,owner,priority');
  });

  it('updates subgroups from the live row doc and does not carry values across views', async () => {
    const fieldDoc = new Y.Doc();
    const rowDoc = new Y.Doc() as YDoc;
    const field = fieldDoc.getMap('field') as YDatabaseField;
    const row = new Y.Map();
    const cells = new Y.Map();
    const checkbox = new Y.Map();

    field.set(YjsDatabaseKey.type, FieldType.Checkbox);
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    row.set(YjsDatabaseKey.cells, cells);
    cells.set('complete', checkbox);
    checkbox.set(YjsDatabaseKey.field_type, FieldType.Checkbox);
    checkbox.set(YjsDatabaseKey.data, 'Yes');

    mockGroupedView([{ id: 'open', rows: groupRows('task', 2) }]);
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'gallery-view',
      rowMap: { 'task-0': rowDoc },
    } as ReturnType<typeof useDatabaseContext>);
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-view', extra: { databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true } },
    });
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 0 });

    const { rerender, unmount } = render(<Gallery />);

    expect(within(screen.getByTestId('gallery-subgroup-checked')).getByTestId('mock-gallery-card-task-0')).toBeTruthy();
    expect(within(screen.getByTestId('gallery-subgroup-unknown')).getByTestId('mock-gallery-card-task-1')).toBeTruthy();
    expect(screen.queryByTestId('gallery-subgroup-unchecked')).toBeNull();

    const checked = within(screen.getByTestId('gallery-subgroup-checked'));
    const checkedToggle = checked.getByRole('button', { expanded: true });
    expect(checkedToggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(checkedToggle);
    expect(checkedToggle.getAttribute('aria-expanded')).toBe('false');
    expect(checked.queryByTestId('mock-gallery-card-task-0')).toBeNull();
    expect(within(screen.getByTestId('gallery-subgroup-unknown')).getByTestId('mock-gallery-card-task-1')).toBeTruthy();
    fireEvent.click(checkedToggle);
    expect(checked.getByTestId('mock-gallery-card-task-0')).toBeTruthy();

    await act(async () => { checkbox.set(YjsDatabaseKey.data, 'No'); });
    expect(within(screen.getByTestId('gallery-subgroup-unchecked')).getByTestId('mock-gallery-card-task-0')).toBeTruthy();
    expect(screen.queryByTestId('gallery-subgroup-checked')).toBeNull();

    // A linked view of the same database can use the same field and row IDs.
    // The new scope must not retain the old row doc or its bucket.
    mockUseDatabaseContext.mockReturnValue({ activeViewId: 'other-gallery', rowMap: {} } as ReturnType<typeof useDatabaseContext>);
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'other-gallery', extra: { databaseSubgroupV1: { version: 1, fieldId: 'complete', hideEmpty: true } },
    });
    rerender(<Gallery />);

    expect(within(screen.getByTestId('gallery-subgroup-unknown')).getByTestId('mock-gallery-card-task-0')).toBeTruthy();
    expect(screen.queryByTestId('gallery-subgroup-unchecked')).toBeNull();

    unmount();
    rowDoc.destroy();
    fieldDoc.destroy();
  });

  it('reviews only distinct cards rendered in open primary Gallery groups', () => {
    const first = groupRows('open', 60);

    mockGroupedView([
      { id: 'open', rows: first },
      { id: 'duplicate', rows: first.slice(0, 1) },
      { id: 'collapsed', rows: groupRows('closed', 1), collapsed: true },
    ]);
    mockAccountId.mockReturnValue('owner');
    mockUseDatabaseContext.mockReturnValue({
      ...mockUseDatabaseContext(), workspaceId: 'workspace', canWrite: true,
    });
    const extra = {
      databaseSprintsV1: {
        version: 1,
        assignments: { 'open-0': 'visible', 'open-59': 'later', 'closed-0': 'collapsed' },
        sprints: [
          { id: 'visible', name: 'Visible sprint', phase: 'active', start: '2026-12-01', end: '2026-12-07' },
          { id: 'later', name: 'Later sprint', phase: 'planned', start: '2026-12-08', end: '2026-12-14' },
          { id: 'collapsed', name: 'Collapsed sprint', phase: 'planned', start: '2026-12-15', end: '2026-12-22' },
        ],
      },
    };
    jest.mocked(useNativeViewExtra).mockReturnValue({ scope: 'gallery-owner', extra });
    const { rerender } = render(<Gallery />);
    const visible = screen.getByText('Visible sprint').closest('li')!;

    expect(visible.textContent).toContain('nativeSprint.taskCount:1');
    expect(screen.queryByText('Later sprint')).toBeNull();
    expect(screen.queryByText('Collapsed sprint')).toBeNull();
    fireEvent.click(screen.getByTestId('gallery-load-more'));
    expect(screen.getByText('Later sprint')).toBeTruthy();
    expect(screen.queryByText('Collapsed sprint')).toBeNull();

    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-owner',
      extra: { ...extra, databaseSubgroupV1: { version: 1, fieldId: 'secondary' } },
    });
    rerender(<Gallery />);
    expect(screen.queryByText('nativeSprint.overview')).toBeNull();
  });

  it('reviews only distinct cards in open secondary Gallery sections and the current page', () => {
    const fieldDoc = new Y.Doc();
    const rowDoc = new Y.Doc() as YDoc;
    const field = fieldDoc.getMap('field') as YDatabaseField;
    const typeOptions = new Y.Map();
    const multiSelect = new Y.Map();
    const row = new Y.Map();
    const cells = new Y.Map();
    const value = new Y.Map();

    field.set(YjsDatabaseKey.type, FieldType.MultiSelect);
    field.set(YjsDatabaseKey.type_option, typeOptions);
    typeOptions.set(String(FieldType.MultiSelect), multiSelect);
    multiSelect.set(YjsDatabaseKey.content, JSON.stringify({ options: [{ id: 'a', name: 'Group A' }, { id: 'b', name: 'Group B' }] }));
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    row.set(YjsDatabaseKey.cells, cells);
    cells.set('secondary', value);
    value.set(YjsDatabaseKey.field_type, FieldType.MultiSelect);
    value.set(YjsDatabaseKey.data, 'a,b');
    mockGroupedView([{ id: 'open', rows: groupRows('task', 60) }]);
    mockAccountId.mockReturnValue('owner');
    mockUseDatabaseContext.mockReturnValue({
      ...mockUseDatabaseContext(), workspaceId: 'workspace', canWrite: true, rowMap: { 'task-0': rowDoc },
    });
    jest.mocked(useFieldSelector).mockReturnValue({ field, clock: 0 });
    jest.mocked(useNativeViewExtra).mockReturnValue({
      scope: 'gallery-owner',
      extra: {
        databaseSubgroupV1: { version: 1, fieldId: 'secondary' },
        databaseSprintsV1: {
          version: 1,
          assignments: { 'task-0': 'visible', 'task-59': 'later' },
          sprints: [
            { id: 'visible', name: 'Visible sprint', phase: 'active', start: '2026-12-01', end: '2026-12-07' },
            { id: 'later', name: 'Later sprint', phase: 'planned', start: '2026-12-08', end: '2026-12-14' },
          ],
        },
      },
    });

    const { rerender, unmount } = render(<Gallery />);

    expect(screen.getAllByTestId('mock-gallery-card-task-0')).toHaveLength(2);
    expect(screen.getByText('Visible sprint').closest('li')?.textContent).toContain('nativeSprint.taskCount:1');
    expect(screen.queryByText('Later sprint')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Group A' }));
    expect(screen.getAllByTestId('mock-gallery-card-task-0')).toHaveLength(1);
    expect(screen.getByText('Visible sprint')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Group B' }));
    expect(screen.queryByText('Visible sprint')).toBeNull();
    fireEvent.click(screen.getByTestId('gallery-load-more'));
    expect(screen.getByText('Later sprint')).toBeTruthy();
    expect(screen.queryByText('Visible sprint')).toBeNull();

    mockUseDatabaseSearch.mockReturnValue({ query: 'اولین کارت', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue(groupRows('task', 1));
    rerender(<Gallery />);
    expect(screen.queryByText('Later sprint')).toBeNull();
    expect(screen.queryByText('Visible sprint')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Group A' }));
    expect(screen.getByText('Visible sprint')).toBeTruthy();

    mockAccountId.mockReturnValue(undefined);
    rerender(<Gallery />);
    expect(screen.queryByText('Visible sprint')).toBeNull();
    unmount();
    rowDoc.destroy();
    fieldDoc.destroy();
  });

  it('pages each group on its own so Load more grows the group it was clicked in', () => {
    mockGroupedView([
      { id: 'a', rows: groupRows('a', 40) },
      { id: 'b', rows: groupRows('b', 40) },
      { id: 'c', rows: groupRows('c', 60) },
    ]);

    render(<Gallery />);

    expect(screen.getAllByTestId(/^mock-gallery-card-a-/)).toHaveLength(40);
    expect(screen.getAllByTestId(/^mock-gallery-card-b-/)).toHaveLength(40);
    expect(screen.getAllByTestId(/^mock-gallery-card-c-/)).toHaveLength(50);
    expect(screen.getAllByTestId('gallery-load-more')).toHaveLength(1);

    const more = screen.getByTestId('gallery-load-more');

    more.focus();
    fireEvent.click(more);

    expect(document.activeElement).toBe(screen.getByTestId('mock-gallery-card-c-50'));
    expect(screen.getAllByTestId(/^mock-gallery-card-c-/)).toHaveLength(60);
    expect(screen.queryByTestId('gallery-load-more')).toBeNull();
    expect(screen.getAllByTestId(/^mock-gallery-card-/)).toHaveLength(140);
  });

  it('puts New page in a free slot of the last row and uses the footer when the row is full', () => {
    // 1000px fits three Medium cards (260px minimum each, 16px gaps).
    mockGroupedView([
      { id: 'partial', rows: groupRows('partial', 2) },
      { id: 'full', rows: groupRows('full', 3) },
      { id: 'empty', rows: groupRows('empty', 0) },
    ]);

    render(<Gallery />);

    expect(screen.getByTestId('mock-group-tile-partial')).toBeTruthy();
    expect(screen.queryByTestId('mock-group-footer-partial')).toBeNull();
    expect(screen.getByTestId('mock-group-footer-full')).toBeTruthy();
    expect(screen.queryByTestId('mock-group-tile-full')).toBeNull();
    expect(screen.getByTestId('mock-group-footer-empty')).toBeTruthy();
    expect(screen.getByTestId('mock-group-header-partial').dataset.variant).toBe('gallery');
  });

  it('offers New group for select grouping and deletes a group with every page in it', () => {
    mockGroupedView([
      { id: 'status', rows: groupRows('none', 1), isDefault: true },
      { id: 'todo', rows: groupRows('todo', 4) },
    ]);

    render(<Gallery />);

    expect(screen.getByTestId('mock-new-group-status')).toBeTruthy();
    // The default "No status" group is derived, so desktop delete_group leaves it alone.
    expect(screen.queryByTestId('mock-delete-status')).toBeNull();
    fireEvent.click(screen.getByTestId('mock-delete-todo'));
    expect(screen.getByTestId('mock-delete-group-todo').dataset.rowCount).toBe('4');
  });

  it('keeps New group and Delete away from read-only and non-select groupings', () => {
    mockGroupedView([{ id: 'Yes', rows: groupRows('yes', 1) }], 'Done', 5);
    const { unmount } = render(<Gallery />);

    expect(screen.queryByTestId('mock-new-group-status')).toBeNull();
    expect(screen.getByTestId('mock-delete-Yes')).toBeTruthy();
    unmount();

    mockUseReadOnly.mockReturnValue(true);
    mockGroupedView([{ id: 'todo', rows: groupRows('todo', 1) }]);
    render(<Gallery />);
    expect(screen.queryByTestId('mock-new-group-status')).toBeNull();
    expect(screen.queryByTestId('mock-delete-todo')).toBeNull();
    expect(screen.queryByTestId('mock-group-tile-todo')).toBeNull();
  });

  it('shows the desktop empty state when grouping leaves no visible group', () => {
    mockGroupedView([], 'Category');

    render(<Gallery />);

    expect(screen.getByTestId('gallery-no-groups').textContent).toContain('gallery.noGroupsForField');
    expect(screen.queryByTestId('gallery-grid')).toBeNull();
  });
});
