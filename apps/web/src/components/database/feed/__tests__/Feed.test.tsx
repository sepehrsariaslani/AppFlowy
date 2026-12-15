import { fireEvent, render, screen } from '@testing-library/react';

import { FieldType, FieldVisibility, useDatabaseContext, useFieldsSelector, usePrimaryFieldId, useReadOnly } from '@/application/database-yjs';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { usePublishRowOrders } from '@/application/database-yjs/row-orders-store';
import { useDatabaseSearch } from '@/components/database/components/conditions/DatabaseSearchContext';

import { Feed } from '../Feed';
import { useFeedRowData } from '../useFeedRowOrders';
import { useFeedSearch } from '../useFeedSearch';

jest.mock('@/application/database-yjs', () => ({
  FieldType: jest.requireActual('@/application/database-yjs/database.type').FieldType,
  FieldVisibility: jest.requireActual('@/application/database-yjs/database.type').FieldVisibility,
  useDatabaseContext: jest.fn(),
  usePrimaryFieldId: jest.fn(),
  useReadOnly: jest.fn(),
  useFieldsSelector: jest.fn(),
}));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({ useNativeViewExtra: jest.fn() }));
jest.mock('@/application/database-yjs/row-orders-store', () => ({ usePublishRowOrders: jest.fn() }));
jest.mock('@/components/database/components/conditions/DatabaseSearchContext', () => ({
  useDatabaseSearch: jest.fn(),
}));
let mockLanguage = 'en';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { resolvedLanguage: mockLanguage },
  }),
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useNewRowDispatch: jest.fn() }));
jest.mock('../useFeedRowOrders', () => ({ useFeedRowData: jest.fn() }));
jest.mock('../useFeedSearch', () => ({ useFeedSearch: jest.fn(({ rows }: { rows: unknown }) => rows) }));
jest.mock('../FeedMembersContext', () => ({
  FeedMembersProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('../FeedCard', () => ({
  FeedCard: ({ hidden, onDraftChange, peekMode, primaryFieldId, propertyLayout, rowId, showContent, showCover }: {
    hidden: boolean; onDraftChange: (id: string, hasDraft: boolean) => void; peekMode?: string; primaryFieldId: string;
    propertyLayout: string; rowId: string; showContent: boolean; showCover: boolean;
  }) => {
    mockRenderedRows.add(rowId);
    return <div hidden={hidden} data-primary-field-id={primaryFieldId} data-testid={`mock-feed-card-${rowId}`}
      data-show-content={showContent} data-show-cover={showCover} data-property-layout={propertyLayout} data-peek-mode={peekMode}>
      <button type='button' data-feed-open-row={rowId} data-testid={`mock-open-feed-${rowId}`} />
      <button type='button' data-testid={`mock-draft-feed-${rowId}`} onClick={() => onDraftChange(rowId, true)} />
    </div>;
  },
}));
jest.mock('../FeedControls', () => ({
  FeedEmptyState: () => <div data-testid='feed-empty' />,
  FeedLoadingIndicator: () => <div data-testid='feed-loading' />,
  FeedLoadMore: jest.requireActual('../FeedControls').FeedLoadMore,
  FeedNewRow: () => <button data-testid='feed-new-row' type='button' />,
}));

const mockUseNativeViewExtra = jest.mocked(useNativeViewExtra);
const mockRenderedRows = new Set<string>();
const mockUseFeedSearch = useFeedSearch as jest.MockedFunction<typeof useFeedSearch>;
const mockUseDatabaseContext = useDatabaseContext as jest.MockedFunction<typeof useDatabaseContext>;
const mockUsePrimaryFieldId = usePrimaryFieldId as jest.MockedFunction<typeof usePrimaryFieldId>;
const mockUseReadOnly = useReadOnly as jest.MockedFunction<typeof useReadOnly>;
const mockUseDatabaseSearch = useDatabaseSearch as jest.MockedFunction<typeof useDatabaseSearch>;
const mockUseFeedRowData = useFeedRowData as jest.MockedFunction<typeof useFeedRowData>;
const mockUsePublishRowOrders = usePublishRowOrders as jest.MockedFunction<typeof usePublishRowOrders>;

const rows = Array.from({ length: 35 }, (_, index) => ({ height: 36, id: `row-${index}` }));

describe('Feed', () => {
  const onRendered = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockRenderedRows.clear();
    mockLanguage = 'en';
    mockUseNativeViewExtra.mockReturnValue({ scope: 'feed-view', extra: null });
    mockUseFeedSearch.mockImplementation(({ rows }) => rows);
    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'feed-view',
      isDocumentBlock: false,
      onRendered,
    } as unknown as ReturnType<typeof useDatabaseContext>);
    jest.mocked(useFieldsSelector).mockReturnValue([]);
    mockUsePrimaryFieldId.mockReturnValue('primary');
    mockUseReadOnly.mockReturnValue(false);
    mockUseDatabaseSearch.mockReturnValue({ query: '', setQuery: jest.fn() });
    mockUseFeedRowData.mockReturnValue({ rowOrders: rows, cachedRowDocs: {} });
  });

  it('uses the native per-view cover and document preview settings with strict boolean values', () => {
    mockUseNativeViewExtra.mockReturnValue({
      scope: 'feed-view',
      extra: { appflowy_feed_view_settings: { show_cover: false, show_content: false, property_layout: 'stacked' } },
    });
    const { rerender } = render(<Feed />);
    const card = screen.getByTestId('mock-feed-card-row-0');

    expect(card.getAttribute('data-show-cover')).toBe('false');
    expect(card.getAttribute('data-property-layout')).toBe('stacked');
    expect(card.getAttribute('data-show-content')).toBe('false');

    mockUseNativeViewExtra.mockReturnValue({
      scope: 'feed-view-2',
      extra: JSON.stringify({ appflowy_feed_view_settings: { show_cover: 'false', show_content: false } }),
    });
    rerender(<Feed />);
    expect(card.getAttribute('data-show-cover')).toBe('true');
    expect(card.getAttribute('data-show-content')).toBe('false');

    mockUseNativeViewExtra.mockReturnValue({ scope: 'feed-view-3', extra: 'invalid' });
    rerender(<Feed />);
    expect(card.getAttribute('data-show-cover')).toBe('true');
    expect(card.getAttribute('data-show-content')).toBe('true');
    expect(card.getAttribute('data-property-layout')).toBe('compact');
  });

  it('uses the native field selection in view order, ignores deleted fields, and keeps the title', () => {
    const fields = [
      { fieldId: 'primary', fieldType: FieldType.RichText, visibility: FieldVisibility.AlwaysShown },
      { fieldId: 'status', fieldType: FieldType.SingleSelect, visibility: FieldVisibility.AlwaysHidden },
      { fieldId: 'owner', fieldType: FieldType.Person, visibility: FieldVisibility.AlwaysShown },
      { fieldId: 'deleted', fieldType: NaN, visibility: FieldVisibility.AlwaysShown },
    ] as ReturnType<typeof useFieldsSelector>;
    jest.mocked(useFieldsSelector).mockReturnValue(fields);
    const setSelection = (ids: unknown) => mockUseNativeViewExtra.mockReturnValue({
      scope: 'feed-view',
      extra: { appflowy_feed_view_settings: { visible_property_ids: ids } },
    });

    setSelection(['owner', 'status', 'deleted', 'missing', 22, 'status']);
    const { rerender } = render(<Feed />);

    expect(useFieldsSelector).toHaveBeenLastCalledWith(expect.arrayContaining([FieldVisibility.AlwaysHidden]));
    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(expect.objectContaining({ fields: fields.slice(0, 3) }));

    setSelection([]);
    rerender(<Feed />);
    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(expect.objectContaining({ fields: fields.slice(0, 1) }));

    setSelection('owner');
    rerender(<Feed />);
    expect(useFieldsSelector).toHaveBeenLastCalledWith(undefined);
    expect(mockUseFeedSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ fields: [fields[0], fields[2], fields[3]] })
    );
  });

  it('translates native side and center peeks but does not introduce automatic full-page routing', () => {
    const setMode = (openMode: string) => mockUseNativeViewExtra.mockReturnValue({
      scope: 'feed-view',
      extra: { appflowy_feed_view_settings: { open_mode: openMode } },
    });

    setMode('side');
    const { rerender } = render(<Feed />);
    const card = screen.getByTestId('mock-feed-card-row-0');

    expect(card.getAttribute('data-peek-mode')).toBe('side_peek');
    setMode('center');
    rerender(<Feed />);
    expect(card.getAttribute('data-peek-mode')).toBe('center_peek');
    setMode('fullPage');
    rerender(<Feed />);
    expect(card.hasAttribute('data-peek-mode')).toBe(false);
  });

  it('shows the loading indicator until row orders and the primary field resolve', () => {
    mockUseFeedRowData.mockReturnValue({ rowOrders: undefined, cachedRowDocs: {} });
    render(<Feed />);

    expect(screen.getByTestId('feed-loading')).toBeTruthy();
    expect(onRendered).not.toHaveBeenCalled();
  });

  it('shows the Desktop empty state without the new-row button when there are no rows', () => {
    mockUseFeedRowData.mockReturnValue({ rowOrders: [], cachedRowDocs: {} });
    render(<Feed />);

    expect(screen.getByTestId('feed-empty')).toBeTruthy();
    expect(screen.queryByTestId('feed-new-row')).toBeNull();
    expect(onRendered).toHaveBeenCalledTimes(1);
  });

  it('renders 20 cards initially and loads 10 more per click (kInitialVisibleRows / kLoadMoreRowsIncrement)', () => {
    render(<Feed />);

    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(20);
    expect(screen.getByTestId('mock-feed-card-row-0').getAttribute('data-primary-field-id')).toBe('primary');
    expect(screen.getByTestId('feed-load-more').textContent).toContain('15');

    const more = screen.getByTestId('feed-load-more');

    more.focus();
    fireEvent.click(more);
    expect(document.activeElement).toBe(screen.getByTestId('mock-open-feed-row-20'));
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(30);
    expect(screen.getByTestId('feed-load-more').textContent).toContain('5');

    more.focus();
    fireEvent.click(more);
    expect(document.activeElement).toBe(screen.getByTestId('mock-open-feed-row-30'));
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(35);
    expect(screen.queryByTestId('feed-load-more')).toBeNull();
    expect(screen.getByTestId('feed-new-row')).toBeTruthy();
  });

  it('shows the remaining matches with interface digits without resetting Feed pagination', () => {
    mockLanguage = 'fa';
    mockUseDatabaseSearch.mockReturnValue({ query: 'پیگیری', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue(rows.slice(0, 31));
    const { rerender } = render(<Feed />);
    const more = screen.getByRole('button', { name: 'grid.row.loadMore (۱۱)' });

    more.focus();
    fireEvent.click(more);
    expect(document.activeElement).toBe(screen.getByTestId('mock-open-feed-row-20'));
    expect(screen.getByRole('button', { name: 'grid.row.loadMore (۱)' })).toBe(more);

    mockLanguage = 'en';
    rerender(<Feed />);
    expect(screen.getByRole('button', { name: 'grid.row.loadMore (1)' })).toBe(more);
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(30);
  });

  it('publishes the search-narrowed on-screen order for the row peek', () => {
    const matching = [rows[3], rows[1]];

    mockUseDatabaseSearch.mockReturnValue({ query: 'row', setQuery: jest.fn() });
    mockUseFeedSearch.mockReturnValue(matching);

    render(<Feed />);

    expect(mockUsePublishRowOrders).toHaveBeenLastCalledWith(matching, true, { layout: 'feed', query: 'row' });
  });

  it('hides the new-row action in readonly mode', () => {
    mockUseReadOnly.mockReturnValue(true);
    render(<Feed />);

    expect(screen.queryByTestId('feed-new-row')).toBeNull();
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(20);
  });

  it('keeps matching search results paginated', () => {
    mockUseDatabaseSearch.mockReturnValue({ query: 'hello', setQuery: jest.fn() });
    render(<Feed />);

    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(20);
    expect(screen.getByTestId('feed-load-more').textContent).toContain('15');
  });

  it('offers to clear an unmatched search without unmounting a hidden draft card', () => {
    const clearSearch = jest.fn();
    const { rerender } = render(<Feed />);
    const draftedCard = screen.getByTestId('mock-feed-card-row-0');

    fireEvent.click(screen.getByTestId('mock-draft-feed-row-0'));
    mockUseDatabaseSearch.mockReturnValue({ query: 'missing', setQuery: jest.fn(), clearSearch });
    mockUseFeedSearch.mockReturnValue([]);
    rerender(<Feed />);

    expect(screen.getByRole('status').textContent).toContain('feed.noSearchResultsYet');
    expect(screen.getByTestId('mock-feed-card-row-0')).toBe(draftedCard);
    expect(draftedCard.hasAttribute('hidden')).toBe(true);
    expect(screen.queryByTestId('mock-feed-card-row-1')).toBeNull();

    fireEvent.click(screen.getByTestId('database-search-clear-search'));
    expect(clearSearch).toHaveBeenCalledWith({ focusSearch: true });
    mockUseDatabaseSearch.mockReturnValue({ query: '', setQuery: jest.fn(), clearSearch });
    mockUseFeedSearch.mockReturnValue(rows);
    rerender(<Feed />);

    expect(screen.getByTestId('mock-feed-card-row-0')).toBe(draftedCard);
    expect(draftedCard.hasAttribute('hidden')).toBe(false);
    expect(screen.queryByTestId('database-search-empty-state')).toBeNull();
  });

  it('resets the result window before rendering a different query', () => {
    const allRows = Array.from({ length: 70 }, (_, index) => ({ id: `row-${index}`, height: 36 }));

    mockUseFeedRowData.mockReturnValue({ rowOrders: allRows, cachedRowDocs: {} });
    mockUseFeedSearch.mockImplementation(({ query }) => (query === 'next' ? allRows.slice(35) : allRows.slice(0, 35)));
    const { rerender } = render(<Feed />);

    fireEvent.click(screen.getByTestId('feed-load-more'));
    fireEvent.click(screen.getByTestId('feed-load-more'));
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(35);
    mockRenderedRows.clear();
    mockUseDatabaseSearch.mockReturnValue({ query: 'next', setQuery: jest.fn() });
    rerender(<Feed />);
    expect(screen.getAllByTestId(/^mock-feed-card-/)).toHaveLength(20);
    expect(mockRenderedRows.size).toBe(20);
  });

  it('limits only embedded feeds with an explicit width preset and keeps their host insets', () => {
    const host = { activeViewId: 'feed-view', isDocumentBlock: true, paddingStart: 12, paddingEnd: 8 };
    mockUseDatabaseContext.mockReturnValue(host as ReturnType<typeof useDatabaseContext>);
    const setWidth = (cardWidth: string) => mockUseNativeViewExtra.mockReturnValue({
      scope: 'feed-view',
      extra: { appflowy_feed_view_settings: { card_width: cardWidth } },
    });

    setWidth('reading');
    const { rerender } = render(<Feed />);
    const list = () => screen.getByTestId('feed-list');

    expect(list().style.maxWidth).toBe('700px');
    expect(list().classList.contains('mx-auto')).toBe(true);

    setWidth('wide');
    rerender(<Feed />);
    expect(list().style.maxWidth).toBe('1020px');

    setWidth('invalid');
    rerender(<Feed />);
    expect(list().style.maxWidth).toBe('');

    setWidth('reading');
    mockUseDatabaseContext.mockReturnValue({ ...host, isDocumentBlock: false } as ReturnType<typeof useDatabaseContext>);
    rerender(<Feed />);
    expect(list().style.maxWidth).toBe('');
  });

  it('uses the Desktop inline insets unless the host provides padding', () => {
    const { rerender } = render(<Feed />);

    expect(screen.getByTestId('feed-list').style.paddingInlineStart).toBe('96px');

    mockUseDatabaseContext.mockReturnValue({
      activeViewId: 'feed-view',
      isDocumentBlock: true,
      onRendered,
      paddingStart: 12,
      paddingEnd: 8,
    } as unknown as ReturnType<typeof useDatabaseContext>);
    rerender(<Feed />);

    expect(screen.getByTestId('feed-list').style.paddingInlineStart).toBe('12px');
    expect(screen.getByTestId('feed-list').style.paddingInlineEnd).toBe('8px');
    expect(screen.getByTestId('database-feed').className).toContain('overflow-visible');
  });
});
