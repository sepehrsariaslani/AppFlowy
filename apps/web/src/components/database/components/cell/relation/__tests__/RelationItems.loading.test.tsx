import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs';
import { RelationCell } from '@/application/database-yjs/cell.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { getRelatedSubtableSnapshot, markRelatedSubtable, markRelatedSubtableIndependent, readRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { readRelatedSubtableViewSettings } from '@/application/database-yjs/related-subtable-view-settings';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { invalidateDatabaseDependenciesAfterRestore } from '@/application/database-yjs/restore-dependencies';
import { AccessLevel, YDatabase, YDatabaseCell, YDatabaseField, YDatabaseRow, YDoc, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import RelationItems from '@/components/database/components/cell/relation/RelationItems';

jest.mock('@/utils/runtime-config', () => ({
  getConfigValue: (_key: string, fallback: string) => fallback,
}));

const mockDatabaseContext = {
  databasePageId: 'source-view',
  activeViewId: 'source-view',
  workspaceId: 'workspace',
  databaseDoc: null as unknown as YDoc,
  createRow: jest.fn(),
  getViewIdFromDatabaseId: jest.fn(),
  loadView: jest.fn(),
  loadViewMeta: jest.fn(),
  navigateToRow: jest.fn(),
  navigateToView: jest.fn(),
  canWrite: false,
  readOnly: true,
};
let mockRelatedDatabaseId = 'related-database';

jest.mock('@/application/database-yjs', () => ({
  ...jest.requireActual('@/application/database-yjs'),
  useDatabaseContextOptional: () => mockDatabaseContext,
  useDatabaseIdFromField: () => mockRelatedDatabaseId,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { visible?: string; loaded?: string }) =>
      key === 'relatedSubtables.loadedResultCount' ? `${values?.visible}/${values?.loaded}` : key,
  }),
}));

const RELATED_VIEW_ID = 'related-view';
const PRIMARY_FIELD_ID = 'primary-field';

configure({ asyncUtilTimeout: 15000 });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, reject, resolve };
}

function createRelationCell(rowIds: string[]): RelationCell {
  const doc = new Y.Doc();
  const data = doc.getArray<string>('relation');

  data.push(rowIds);

  return {
    createdAt: 0,
    data,
    fieldType: FieldType.Relation,
    lastModified: 0,
  };
}

function createRelatedDatabaseDoc(rowIds?: string[], viewId = RELATED_VIEW_ID, databaseId = 'related-database'): YDoc {
  const doc = new Y.Doc() as YDoc;
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const primaryField = new Y.Map();

  doc.guid = viewId;
  primaryField.set(YjsDatabaseKey.id, PRIMARY_FIELD_ID);
  primaryField.set(YjsDatabaseKey.is_primary, true);
  primaryField.set(YjsDatabaseKey.type, FieldType.RichText);
  fields.set(PRIMARY_FIELD_ID, primaryField);
  database.set(YjsDatabaseKey.id, databaseId);
  database.set(YjsDatabaseKey.fields, fields);
  if (rowIds) {
    const rowOrders = new Y.Array();
    const view = new Y.Map();
    const views = new Y.Map();

    rowOrders.push(rowIds.map((id) => ({ id })));
    view.set(YjsDatabaseKey.row_orders, rowOrders);
    views.set(viewId, view);
    database.set(YjsDatabaseKey.views, views);
  }

  doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);

  return doc;
}

function createSourceDatabaseDoc(fieldId = 'relation-field'): YDoc {
  const doc = new Y.Doc() as YDoc;
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const views = new Y.Map();
  const view = new Y.Map();
  const field = createRelationField(fieldId, { name: 'Linked tasks', database_id: 'related-database', is_two_way: false });

  markRelatedSubtable(field, 'related-database');
  fields.set(fieldId, field);
  view.set(YjsDatabaseKey.field_settings, new Y.Map());
  views.set('source-view', view);
  database.set(YjsDatabaseKey.id, 'source-database');
  database.set(YjsDatabaseKey.fields, fields);
  database.set(YjsDatabaseKey.views, views);
  doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
  return doc;
}

function renderItems(rowIds: string[], onTextChange?: (text: string) => void) {
  return render(
    <RelationItems cell={createRelationCell(rowIds)} fieldId='relation-field' onTextChange={onTextChange} wrap={false} />
  );
}

describe('RelationItems loading state', () => {
  it('renders independent items in saved inline order and follows remote reordering', async () => {
    const source = mockDatabaseContext.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;

    markRelatedSubtableIndependent(source.get(YjsDatabaseKey.fields).get('relation-field'));
    const target = createRelatedDatabaseDoc(['b', 'a', 'other']);
    const database = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const fieldOrders = new Y.Array<{ id: string }>();

    view.set(YjsDatabaseKey.is_inline, true);
    fieldOrders.push([{ id: PRIMARY_FIELD_ID }]);
    view.set(YjsDatabaseKey.field_orders, fieldOrders);
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation(async (key: string) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const cell = new Y.Map();

      cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      cell.set(YjsDatabaseKey.data, key.endsWith('_a') ? 'Item A' : 'Item B');
      cells.set(PRIMARY_FIELD_ID, cell);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return doc;
    });
    render(<RelationItems cell={createRelationCell(['a', 'b'])} fieldId='relation-field' wrap subtable />);

    const rowOrder = () => screen.getAllByTestId(/^related-subtable-row-/).map((element) => element.getAttribute('data-testid'));

    await waitFor(() => expect(rowOrder()).toEqual(['related-subtable-row-b', 'related-subtable-row-a']));
    act(() => {
      const orders = view.get(YjsDatabaseKey.row_orders);

      orders.delete(0, 1);
      orders.insert(1, [{ id: 'b' }]);
    });
    await waitFor(() => expect(rowOrder()).toEqual(['related-subtable-row-a', 'related-subtable-row-b']));
  });

  it('replaces mounted relation labels after restore and ignores an older pending row load', async () => {
    const row = (title: string) => {
      const doc = new Y.Doc() as YDoc;
      const value = new Y.Map();
      const cells = new Y.Map();
      const cell = new Y.Map();

      cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      cell.set(YjsDatabaseKey.data, title);
      cells.set(PRIMARY_FIELD_ID, cell);
      value.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, value);
      return doc;
    };

    const delayed = deferred<YDoc>();

    mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc(['row-1']));
    mockDatabaseContext.createRow.mockReturnValueOnce(delayed.promise);
    const onTextChange = jest.fn();

    renderItems(['row-1'], onTextChange);
    await waitFor(() => expect(mockDatabaseContext.createRow).toHaveBeenCalled());
    for (const title of ['Restored older', 'Restored newer']) {
      act(() => {
        mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc(['row-1']));
        mockDatabaseContext.createRow.mockResolvedValue(row(title));
        invalidateDatabaseDependenciesAfterRestore();
      });
      await waitFor(() => expect(screen.getByText(title)).toBeTruthy(), { timeout: 10000 });
      await waitFor(() => expect(onTextChange).toHaveBeenLastCalledWith(title), { timeout: 10000 });
    }

    await act(async () => delayed.resolve(row('Discarded old load')));
    expect(screen.queryByText('Discarded old load')).toBeNull();
    expect(screen.getByText('Restored newer')).toBeTruthy();
  });


  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDatabaseContext.createRow.mockReset();
    mockDatabaseContext.loadView.mockReset();
    mockRelatedDatabaseId = 'related-database';
    mockDatabaseContext.databaseDoc = createSourceDatabaseDoc();
    mockDatabaseContext.activeViewId = 'source-view';
    mockDatabaseContext.workspaceId = 'workspace';
    mockDatabaseContext.canWrite = false;
    mockDatabaseContext.readOnly = true;
    mockDatabaseContext.loadViewMeta.mockResolvedValue(null);
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockDatabaseContext.getViewIdFromDatabaseId.mockResolvedValue(RELATED_VIEW_ID);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('reloads two project subtables without mixing rows that reference the same catalog item', async () => {
    const expenseMembers = ['expense-a', 'expense-b'];
    const projects = createRelatedDatabaseDoc(['project-a', 'project-b'], 'projects-view', 'projects');
    const expenses = createRelatedDatabaseDoc(expenseMembers);
    const catalog = createRelatedDatabaseDoc(['catalog-item'], 'catalog-view', 'catalog');
    const databaseOf = (doc: YDoc) =>
      doc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const projectField = createRelationField('project-expenses', {
      name: 'هزینه‌های پروژه', database_id: 'related-database', is_two_way: false,
    });
    const catalogField = createRelationField('expense-item', {
      name: 'کالا', database_id: 'catalog', is_two_way: false,
    });
    const amount = new Y.Map() as YDatabaseField;
    amount.set(YjsDatabaseKey.name, 'مبلغ');
    amount.set(YjsDatabaseKey.type, FieldType.Number);
    databaseOf(projects).get(YjsDatabaseKey.fields).set('project-expenses', projectField);
    markRelatedSubtable(projectField, 'related-database');
    databaseOf(expenses).get(YjsDatabaseKey.fields).set('expense-item', catalogField);
    databaseOf(expenses).get(YjsDatabaseKey.fields).set('amount', amount);
    const expenseView = databaseOf(expenses).get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const orderedFields = new Y.Array<{ id: string }>();
    orderedFields.push([{ id: PRIMARY_FIELD_ID }, { id: 'amount' }]);
    expenseView.set(YjsDatabaseKey.field_orders, orderedFields);

    const makeRow = (title: string, relation: { id: string; links: string[] }, price?: string) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const makeCell = (type: FieldType, value: string | Y.Array<string>) => {
        const cell = new Y.Map();
        cell.set(YjsDatabaseKey.field_type, type);
        cell.set(YjsDatabaseKey.data, value);
        return cell;
      };
      cells.set(PRIMARY_FIELD_ID, makeCell(FieldType.RichText, title));
      const ids = new Y.Array<string>();
      ids.push(relation.links);
      cells.set(relation.id, makeCell(FieldType.Relation, ids));
      if (price !== undefined) cells.set('amount', makeCell(FieldType.Number, price));
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return doc;
    };
    const reload = (doc: YDoc) => {
      const fresh = new Y.Doc({ guid: doc.guid }) as YDoc;
      Y.applyUpdate(fresh, Y.encodeStateAsUpdate(doc));
      return fresh;
    };
    const cellOf = (doc: YDoc, id: string) => {
      const row = doc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow;
      return row.get(YjsDatabaseKey.cells).get(id) as YDatabaseCell;
    };

    const projectA = reload(makeRow('پروژه الف', { id: 'project-expenses', links: ['expense-a'] }));
    const projectB = reload(makeRow('پروژه ب', { id: 'project-expenses', links: ['expense-b'] }));
    const expenseA = reload(makeRow('هزینهٔ الف', { id: 'expense-item', links: ['catalog-item'] }, '250'));
    const expenseB = reload(makeRow('هزینهٔ ب', { id: 'expense-item', links: ['catalog-item'] }, '400'));

    expect(cellOf(expenseA, PRIMARY_FIELD_ID).get(YjsDatabaseKey.data)).toBe('هزینهٔ الف');
    expect(cellOf(expenseB, PRIMARY_FIELD_ID).get(YjsDatabaseKey.data)).toBe('هزینهٔ ب');
    const reloadedProjects = databaseOf(reload(projects));
    expect(getRelatedSubtableSnapshot(reloadedProjects)).toBe('["project-expenses"]');
    expect(readRelatedSubtable(reloadedProjects.get(YjsDatabaseKey.fields).get('project-expenses'))).toBe('related-database');
    expect(getRelationRowIdsFromCell(cellOf(expenseA, 'expense-item'))).toEqual(['catalog-item']);
    expect(getRelationRowIdsFromCell(cellOf(expenseB, 'expense-item'))).toEqual(['catalog-item']);
    expect(databaseOf(reload(catalog)).get(YjsDatabaseKey.views).get('catalog-view')
      .get(YjsDatabaseKey.row_orders).toArray()).toEqual([{ id: 'catalog-item' }]);

    const expenseSnapshot = reload(expenses);
    expect(databaseOf(expenseSnapshot).get(YjsDatabaseKey.views).get(RELATED_VIEW_ID)
      .get(YjsDatabaseKey.row_orders).toArray().map(({ id }) => id)).toEqual(expenseMembers);
    mockDatabaseContext.loadView.mockResolvedValue(expenseSnapshot);
    mockDatabaseContext.createRow.mockImplementation((key: string) =>
      Promise.resolve(key.endsWith('_expense-a') ? expenseA : expenseB));
    const show = (doc: YDoc) => ({ createdAt: 0, fieldType: FieldType.Relation, lastModified: 0,
      data: cellOf(doc, 'project-expenses').get(YjsDatabaseKey.data) }) as RelationCell;
    render(<>
      <section aria-label='پروژه الف'><RelationItems cell={show(projectA)} fieldId='project-expenses' wrap subtable /></section>
      <section aria-label='پروژه ب'><RelationItems cell={show(projectB)} fieldId='project-expenses' wrap subtable /></section>
    </>);
    const first = within(screen.getByRole('region', { name: 'پروژه الف' }));
    const second = within(screen.getByRole('region', { name: 'پروژه ب' }));
    const openA = await first.findByRole('button', { name: 'هزینهٔ الف' }, { timeout: 30000 });
    await second.findByRole('button', { name: 'هزینهٔ ب' }, { timeout: 30000 });

    expect(first.queryByText('هزینهٔ ب')).toBeNull();
    expect(second.queryByText('هزینهٔ الف')).toBeNull();
    expect(first.queryByRole('spinbutton')).toBeNull();
    fireEvent.click(openA);
    expect(mockDatabaseContext.navigateToRow).toHaveBeenCalledWith('expense-a', RELATED_VIEW_ID);
    expect(mockDatabaseContext.createRow.mock.calls.map(([key]) => key).sort())
      .toEqual(expenseMembers.map((id) => RELATED_VIEW_ID + '_rows_' + id));
    expect(mockDatabaseContext.getViewIdFromDatabaseId.mock.calls.every(([id]) => id === 'related-database')).toBe(true);
  });

  it('shows an indicator until the related database and linked row are loaded', async () => {
    const view = deferred<YDoc>();
    const rowDoc = deferred<YDoc>();
    const onTextChange = jest.fn();

    mockDatabaseContext.loadView.mockReturnValue(view.promise);
    mockDatabaseContext.createRow.mockReturnValue(rowDoc.promise);

    renderItems(['row-1'], onTextChange);

    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    view.resolve(createRelatedDatabaseDoc(['row-1']));

    await waitFor(() => expect(mockDatabaseContext.createRow).toHaveBeenCalled());
    expect(mockDatabaseContext.loadView).toHaveBeenCalledWith(RELATED_VIEW_ID, false, false, {
      databaseId: 'related-database',
      databaseMetadataOnly: true,
    });
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    const emptyRowDoc = new Y.Doc({ guid: 'row-1' }) as YDoc;

    emptyRowDoc.getMap(YjsEditorKey.data_section);
    await act(async () => {
      rowDoc.resolve(emptyRowDoc);
      await rowDoc.promise;
    });

    // Registering realtime sync does not mean its initial row payload has
    // arrived, so the cell must keep its indicator through this empty shell.
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    const row = new Y.Map();

    act(() => {
      emptyRowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    });
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    const cells = new Y.Map();

    act(() => {
      row.set(YjsDatabaseKey.cells, cells);
    });

    await waitFor(() => expect(screen.queryByRole('status', { name: 'loading' })).toBeNull());

    const primaryCell = new Y.Map();

    act(() => {
      cells.set(PRIMARY_FIELD_ID, primaryCell);
      primaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      primaryCell.set(YjsDatabaseKey.data, 'Design system');
    });

    await waitFor(() => expect(screen.getByText('Design system')).toBeTruthy());
    expect(onTextChange).toHaveBeenLastCalledWith('Design system');
  });

  it('renders only the current parent’s live linked subtable rows and opens the exact target', async () => {
    const target = createRelatedDatabaseDoc(['mine', 'another-parent']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    db.get(YjsDatabaseKey.fields).get(PRIMARY_FIELD_ID).set(YjsDatabaseKey.name, 'Cost item');
    const field = new Y.Map();
    field.set(YjsDatabaseKey.name, 'Internal note');
    field.set(YjsDatabaseKey.type, FieldType.URL);
    db.get(YjsDatabaseKey.fields).set('internal-note', field as YDatabaseField);
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const fieldOrders = new Y.Array();
    fieldOrders.push([{ id: PRIMARY_FIELD_ID }, { id: 'internal-note' }]);
    view.set(YjsDatabaseKey.field_orders, fieldOrders);
    const settings = new Y.Map();
    const visibility = new Y.Map();
    visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysHidden);
    settings.set('internal-note', visibility);
    view.set(YjsDatabaseKey.field_settings, settings);
    const doc = new Y.Doc() as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const cell = new Y.Map();
    cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    cell.set(YjsDatabaseKey.data, 'Poster printing');
    cells.set(PRIMARY_FIELD_ID, cell);
    const url = new Y.Map();
    url.set(YjsDatabaseKey.field_type, FieldType.URL);
    url.set(YjsDatabaseKey.data, 'https://example.invalid/receipt-12');
    cells.set('internal-note', url);
    row.set(YjsDatabaseKey.cells, cells);
    doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockResolvedValue(doc);
    render(<RelationItems cell={createRelationCell(['mine', 'removed'])} fieldId='relation-field' wrap subtable />);
    expect(await screen.findByRole('columnheader', { name: 'Cost item' })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Internal note' })).toBeNull();
    expect(screen.queryByText('https://example.invalid/receipt-12')).toBeNull();
    act(() => visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysShown));
    expect(await screen.findByRole('columnheader', { name: 'Internal note' })).toBeTruthy();
    expect(await screen.findByText('https://example.invalid/receipt-12')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    act(() => visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysHidden));
    expect(screen.queryByText('https://example.invalid/receipt-12')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Internal note' })).toBeNull();
    const openTable = screen.getByRole('button', { name: 'relatedSubtables.openOriginalTable' });
    const dataRegion = screen.getByRole('region', { name: 'relatedSubtables.title' });
    expect(within(dataRegion).getByRole('table')).toBeTruthy();
    expect(dataRegion.contains(openTable)).toBe(false);
    expect(dataRegion.tabIndex).toBe(0);
    dataRegion.focus();
    expect(document.activeElement).toBe(dataRegion);
    fireEvent.click(openTable);
    await waitFor(() => expect(mockDatabaseContext.navigateToView).toHaveBeenCalledWith(RELATED_VIEW_ID));
    expect(mockDatabaseContext.navigateToRow).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Poster printing' }));
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1);
    expect(String(mockDatabaseContext.createRow.mock.calls[0][0])).toContain('mine');
    expect(mockDatabaseContext.navigateToRow).toHaveBeenCalledWith('mine', RELATED_VIEW_ID);

    act(() => cell.set(YjsDatabaseKey.data, '   '));
    expect(await screen.findByText('relatedSubtables.untitledRow')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'relatedSubtables.untitledRow' }));
    expect(mockDatabaseContext.navigateToRow).toHaveBeenLastCalledWith('mine', RELATED_VIEW_ID);
    expect(cell.get(YjsDatabaseKey.data)).toBe('   ');
    act(() => cell.set(YjsDatabaseKey.data, 'Flyer printing'));
    expect(await screen.findByRole('button', { name: 'Flyer printing' })).toBeTruthy();
    expect(screen.queryByText('relatedSubtables.untitledRow')).toBeNull();
  }, 15000);

  it('uses the related database cell editor when both source and target permit writing', async () => {
    const target = createRelatedDatabaseDoc(['line-1', 'unrelated']);
    const database = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const fields = database.get(YjsDatabaseKey.fields);
    const website = new Y.Map() as YDatabaseField;
    website.set(YjsDatabaseKey.name, 'Website');
    website.set(YjsDatabaseKey.type, FieldType.URL);
    fields.set('website', website);
    const amountField = new Y.Map() as YDatabaseField;
    amountField.set(YjsDatabaseKey.name, 'مبلغ');
    amountField.set(YjsDatabaseKey.type, FieldType.Number);
    fields.set('amount', amountField);
    const view = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const orders = new Y.Array<{ id: string }>();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'website' }, { id: 'amount' }]);
    view.set(YjsDatabaseKey.field_orders, orders);

    const rowDoc = new Y.Doc() as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const title = new Y.Map();
    title.set(YjsDatabaseKey.field_type, FieldType.RichText);
    title.set(YjsDatabaseKey.data, 'Invoice line');
    const url = new Y.Map();
    url.set(YjsDatabaseKey.field_type, FieldType.URL);
    url.set(YjsDatabaseKey.data, 'https://example.com');
    cells.set(PRIMARY_FIELD_ID, title);
    cells.set('website', url);
    const amount = new Y.Map();
    amount.set(YjsDatabaseKey.field_type, FieldType.Number);
    amount.set(YjsDatabaseKey.data, '10');
    cells.set('amount', amount);
    row.set(YjsDatabaseKey.cells, cells);
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.canWrite = true;
    mockDatabaseContext.readOnly = false;
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.loadViewMeta.mockResolvedValue({
      view_id: RELATED_VIEW_ID,
      access_level: AccessLevel.ReadAndWrite,
      is_locked: false,
    });
    mockDatabaseContext.createRow.mockResolvedValue(rowDoc);

    render(<RelationItems cell={createRelationCell(['line-1'])} fieldId='relation-field' wrap subtable />);

    const websiteCell = await screen.findByTestId('related-subtable-cell-line-1-website');
    fireEvent.click(screen.getByText('https://example.com'));
    const editor = await within(websiteCell).findByRole('textbox');
    fireEvent.change(editor, { target: { value: 'https://invoice.example.com' } });
    fireEvent.blur(editor);

    await waitFor(() => expect(url.get(YjsDatabaseKey.data)).toBe('https://invoice.example.com'));

    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.showTotals' }));
    const total = () => screen.getByText('relatedSubtables.totalsScope').parentElement?.querySelector('dd')?.textContent;
    expect(total()).toBe('10');
    const amountCell = screen.getByTestId('related-subtable-cell-line-1-amount');
    for (const [typed, expected] of [['۱۷', '17'], ['۰', '0']] as const) {
      const editable = amountCell.firstElementChild;
      if (!editable) throw new Error('Missing number cell');
      fireEvent.click(editable);
      const numberEditor = await within(amountCell).findByRole('textbox');
      fireEvent.change(numberEditor, { target: { value: typed } });
      fireEvent.blur(numberEditor);
      await waitFor(() => {
        expect(String(amount.get(YjsDatabaseKey.data))).toBe(expected);
        expect(total()).toBe(expected);
      });
    }
    expect(mockDatabaseContext.createRow.mock.calls.map(([key]) => key)).toEqual([`${RELATED_VIEW_ID}_rows_line-1`]);
  });

  it('saves sorting with the parent view and restores it when the detail tab is reopened', async () => {
    const ids = ['row-a', 'row-b'];
    const target = createRelatedDatabaseDoc(ids);
    const database = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const amount = new Y.Map() as YDatabaseField;
    amount.set(YjsDatabaseKey.name, 'Amount');
    amount.set(YjsDatabaseKey.type, FieldType.Number);
    database.get(YjsDatabaseKey.fields).set('amount', amount);
    const view = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const orders = new Y.Array<{ id: string }>();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'amount' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    view.set(YjsDatabaseKey.field_settings, new Y.Map());

    const rowDoc = (title: string, value: string) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const titleCell = new Y.Map();
      const amountCell = new Y.Map();
      titleCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      titleCell.set(YjsDatabaseKey.data, title);
      amountCell.set(YjsDatabaseKey.field_type, FieldType.Number);
      amountCell.set(YjsDatabaseKey.data, value);
      cells.set(PRIMARY_FIELD_ID, titleCell);
      cells.set('amount', amountCell);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return doc;
    };

    mockDatabaseContext.canWrite = true;
    mockDatabaseContext.readOnly = false;
    mockDatabaseContext.loadView.mockResolvedValue(target);
    let sourceViewLocked = true;
    const loadViewMeta = async (id: string) => ({
      view_id: id,
      workspace_id: 'workspace',
      access_level: AccessLevel.ReadAndWrite,
      is_locked: id === 'source-view' && sourceViewLocked,
    });
    mockDatabaseContext.loadViewMeta.mockImplementation(loadViewMeta);
    mockDatabaseContext.createRow.mockImplementation(async (key: string) =>
      key.endsWith('_row-a') ? rowDoc('Later', '20') : rowDoc('Sooner', '10')
    );

    const cell = createRelationCell(ids);
    const lockedRender = render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    await screen.findByRole('columnheader', { name: /Amount/u });
    const lockedSave = await screen.findByRole('button', { name: 'relatedSubtables.saveViewSettings' });
    expect((lockedSave as HTMLButtonElement).disabled).toBe(true);
    expect(readRelatedSubtableViewSettings(
      (mockDatabaseContext.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase)
        .get(YjsDatabaseKey.views).get('source-view'),
      'relation-field',
    )).toEqual({});
    lockedRender.unmount();
    sourceViewLocked = false;

    const firstRender = render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    const sortedHeader = await screen.findByRole('columnheader', { name: /Amount/u });
    fireEvent.click(within(sortedHeader).getByRole('button'));
    const orderedRows = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.getAttribute('data-testid'));
    await waitFor(() => expect(orderedRows()).toEqual(['related-subtable-row-row-b', 'related-subtable-row-row-a']));

    const save = await screen.findByRole('button', { name: 'relatedSubtables.saveViewSettings' });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(() => {
      const sourceDatabase = mockDatabaseContext.databaseDoc.getMap(YjsEditorKey.data_section)
        .get(YjsEditorKey.database) as YDatabase;
      const sourceView = sourceDatabase.get(YjsDatabaseKey.views).get('source-view');
      expect(readRelatedSubtableViewSettings(sourceView, 'relation-field').sort)
        .toEqual({ id: 'amount', direction: 'ascending' });
    });
    firstRender.unmount();

    render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    await screen.findByRole('columnheader', { name: /Amount/u });
    await waitFor(() => expect(orderedRows()).toEqual(['related-subtable-row-row-b', 'related-subtable-row-row-a']));
    expect(screen.getByRole('columnheader', { name: /Amount/u }).getAttribute('aria-sort')).toBe('ascending');
  }, 60000);

  it('keeps related row cells read-only when the target database is locked', async () => {
    const target = createRelatedDatabaseDoc(['line-1']);
    const database = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const fields = database.get(YjsDatabaseKey.fields);
    const website = new Y.Map() as YDatabaseField;
    website.set(YjsDatabaseKey.name, 'Website');
    website.set(YjsDatabaseKey.type, FieldType.URL);
    fields.set('website', website);
    const view = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const orders = new Y.Array<{ id: string }>();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'website' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const rowDoc = new Y.Doc() as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const title = new Y.Map();
    title.set(YjsDatabaseKey.field_type, FieldType.RichText);
    title.set(YjsDatabaseKey.data, 'Locked line');
    const url = new Y.Map();
    url.set(YjsDatabaseKey.field_type, FieldType.URL);
    url.set(YjsDatabaseKey.data, 'https://locked.example.com');
    cells.set(PRIMARY_FIELD_ID, title);
    cells.set('website', url);
    row.set(YjsDatabaseKey.cells, cells);
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.canWrite = true;
    mockDatabaseContext.readOnly = false;
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.loadViewMeta.mockResolvedValue({
      view_id: RELATED_VIEW_ID,
      access_level: AccessLevel.ReadAndWrite,
      is_locked: true,
    });
    mockDatabaseContext.createRow.mockResolvedValue(rowDoc);
    render(<RelationItems cell={createRelationCell(['line-1'])} fieldId='relation-field' wrap subtable />);

    const websiteCell = await screen.findByTestId('related-subtable-cell-line-1-website');
    fireEvent.click(await screen.findByText('https://locked.example.com'));
    expect(within(websiteCell).queryByRole('textbox')).toBeNull();
  });

  it('does not expose the original-table navigation for nonmatching loaded metadata', async () => {
    mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc(['linked'], RELATED_VIEW_ID, 'different-db'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(<RelationItems cell={createRelationCell(['linked'])} fieldId='relation-field' wrap subtable />);
      expect(await screen.findByText('relatedSubtables.targetUnavailable')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'relatedSubtables.openOriginalTable' })).toBeNull();
      expect(mockDatabaseContext.navigateToView).not.toHaveBeenCalled();
      expect(mockDatabaseContext.createRow).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('distinguishes a temporarily unreadable linked row from an empty subtable and retries only its scope', async () => {
    const target = createRelatedDatabaseDoc(['linked', 'not-linked']);
    const doc = new Y.Doc() as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const cell = new Y.Map();
    cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    cell.set(YjsDatabaseKey.data, 'Restored expense');
    cells.set(PRIMARY_FIELD_ID, cell);
    row.set(YjsDatabaseKey.cells, cells);
    doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockRejectedValueOnce(new Error('not readable yet')).mockResolvedValue(doc);
    render(<RelationItems cell={createRelationCell(['linked'])} fieldId='relation-field' wrap subtable />);
    const retry = await screen.findByRole('button', { name: 'relatedSubtables.retryRows' });
    expect(screen.getByText('relatedSubtables.unavailableRows')).toBeTruthy();
    expect(screen.queryByText('relatedSubtables.empty')).toBeNull();
    fireEvent.click(retry);
    expect(await screen.findByText('Restored expense')).toBeTruthy();
    expect(screen.queryByText('relatedSubtables.unavailableRows')).toBeNull();
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(2);
    expect(mockDatabaseContext.createRow.mock.calls[0][0]).toBe(mockDatabaseContext.createRow.mock.calls[1][0]);
    expect(String(mockDatabaseContext.createRow.mock.calls[0][0])).not.toContain('not-linked');
  });

  it('allows the next linked row batch even if every row in the first batch is unavailable', async () => {
    const ids = Array.from({ length: 21 }, (_, index) => `batch-expense-${index + 1}`);
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const doc = new Y.Doc() as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const cell = new Y.Map();
    cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    cell.set(YjsDatabaseKey.data, 'Readable next expense');
    cells.set(PRIMARY_FIELD_ID, cell);
    row.set(YjsDatabaseKey.cells, cells);
    doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation(async (key: string) => {
      if (key.endsWith('_rows_batch-expense-21')) return doc;
      throw new Error('row unavailable');
    });
    render(<RelationItems cell={createRelationCell(ids)} fieldId='relation-field' wrap subtable />);
    const more = await screen.findByRole('button', { name: 'relatedSubtables.moreRows' });
    expect(screen.getByText('relatedSubtables.unavailableRows')).toBeTruthy();
    expect(screen.queryByText('relatedSubtables.empty')).toBeNull();
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(20);
    fireEvent.click(more);
    expect(await screen.findByText('Readable next expense')).toBeTruthy();
    expect(screen.getByText('relatedSubtables.unavailableRows')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'relatedSubtables.moreRows' })).toBeNull();
    expect(mockDatabaseContext.createRow.mock.calls.some(([key]) => String(key).includes('other-project'))).toBe(false);
  });

  it('searches only loaded, linked rows and visible columns without loading more rows', async () => {
    const ids = Array.from({ length: 21 }, (_, index) => `expense-${index + 1}`);
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const extra = new Y.Map();
    extra.set(YjsDatabaseKey.name, 'یادداشت');
    extra.set(YjsDatabaseKey.type, FieldType.URL);
    db.get(YjsDatabaseKey.fields).set('note', extra as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'note' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const settings = new Y.Map();
    const visibility = new Y.Map();
    visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysHidden);
    settings.set('note', visibility);
    view.set(YjsDatabaseKey.field_settings, settings);
    const fixtures = new Map(ids.map((id) => {
      const rowDoc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const title = new Y.Map();
      const note = new Y.Map();
      title.set(YjsDatabaseKey.field_type, FieldType.RichText);
      title.set(YjsDatabaseKey.data, id === 'expense-1' ? 'چاپ کارت ۱۲' : id === 'expense-21' ? 'ردیف بعدی' : id);
      note.set(YjsDatabaseKey.field_type, FieldType.URL);
      note.set(YjsDatabaseKey.data, id === 'expense-1' ? 'https://example.invalid/receipt-12' : '');
      cells.set(PRIMARY_FIELD_ID, title);
      cells.set('note', note);
      row.set(YjsDatabaseKey.cells, cells);
      rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return [id, { rowDoc, title }] as const;
    }));
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) =>
      Promise.resolve(fixtures.get(key.split('_rows_')[1])?.rowDoc)
    );

    render(<RelationItems cell={createRelationCell(ids)} fieldId='relation-field' wrap subtable />);
    const input = await screen.findByRole('searchbox', { name: 'relatedSubtables.searchLoadedRows' });
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(20);
    fireEvent.change(input, { target: { value: 'كارت 12' } });
    expect(screen.getByText('چاپ کارت ۱۲')).toBeTruthy();
    expect(screen.queryByText('expense-2')).toBeNull();
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(20);
    act(() => fixtures.get('expense-1')?.title.set(YjsDatabaseKey.data, 'عنوان تازه'));
    expect(screen.getByText('relatedSubtables.noSearchMatches')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'receipt-۱۲' } });
    expect(screen.getByText('relatedSubtables.noSearchMatches')).toBeTruthy();
    act(() => visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysShown));
    expect(await screen.findByText('عنوان تازه')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'ردیف بعدی' } });
    expect(screen.getByText('relatedSubtables.noSearchMatches')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.moreRows' }));
    expect(await screen.findByText('ردیف بعدی')).toBeTruthy();
    expect(mockDatabaseContext.createRow.mock.calls.some(([key]) => String(key).includes('other-project'))).toBe(false);
  });

  it('filters genuinely missing dates separately from invalid values and refreshes a loaded date edit', async () => {
    const ids = ['dated', 'missing', 'invalid', 'unavailable'];
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const dateField = new Y.Map();
    dateField.set(YjsDatabaseKey.name, 'موعد');
    dateField.set(YjsDatabaseKey.type, FieldType.DateTime);
    db.get(YjsDatabaseKey.fields).set('due', dateField as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'due' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const fixtures = new Map(ids.slice(0, 3).map((id, index) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const name = new Y.Map();
      name.set(YjsDatabaseKey.field_type, FieldType.RichText);
      name.set(YjsDatabaseKey.data, id);
      cells.set(PRIMARY_FIELD_ID, name);
      const date = new Y.Map();
      date.set(YjsDatabaseKey.field_type, FieldType.DateTime);
      date.set(YjsDatabaseKey.data, ['1797033600', '', '0xbeef'][index]);
      cells.set('due', date);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return [id, { doc, date }] as const;
    }));
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) => {
      const row = fixtures.get(key.split('_rows_')[1]);
      return row ? Promise.resolve(row.doc) : Promise.reject(Error('fixture unavailable'));
    });
    const relation = createRelationCell(ids);
    render(<RelationItems cell={relation} fieldId='relation-field' wrap subtable />);
    fireEvent.click(await screen.findByText('relatedSubtables.datePresenceFilter'));
    const control = screen.getByRole('combobox', { name: 'relatedSubtables.datePresence' });
    const titles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);
    expect(screen.getByText('relatedSubtables.unavailableRows')).toBeTruthy();
    fireEvent.change(control, { target: { value: 'missing' } });
    expect(titles()).toEqual(['missing']);
    fireEvent.change(control, { target: { value: 'invalid' } });
    expect(titles()).toEqual(['invalid']);
    act(() => fixtures.get('invalid')?.date.set(YjsDatabaseKey.data, '1797033600'));
    expect(screen.getByText('relatedSubtables.rangeNoMatches')).toBeTruthy();
    fireEvent.change(control, { target: { value: 'recorded' } });
    expect(titles()).toEqual(['dated', 'invalid']);

    const lastDay = Math.round(new Date(2026, 11, 6, 23, 55).getTime() / 1000);
    const nextDay = Math.round(new Date(2026, 11, 7, 0, 0).getTime() / 1000);
    act(() => {
      fixtures.get('dated')?.date.set(YjsDatabaseKey.data, String(lastDay));
      fixtures.get('invalid')?.date.set(YjsDatabaseKey.data, String(nextDay));
    });
    fireEvent.change(control, { target: { value: 'between' } });
    expect(titles()).toEqual(['dated', 'missing', 'invalid']);
    const from = screen.getByRole('textbox', { name: 'relatedSubtables.dateFrom' });
    const to = screen.getByRole('textbox', { name: 'relatedSubtables.dateTo' });
    const applyDates = screen.getByRole('button', { name: 'relatedSubtables.dateApply' });
    fireEvent.change(from, { target: { value: '۲۰۲۶/۱۲/۰۵' } });
    fireEvent.change(to, { target: { value: '2026-12-06' } });
    fireEvent.click(applyDates);
    expect(titles()).toEqual(['dated']);
    fireEvent.change(to, { target: { value: '2026-12-32' } });
    fireEvent.click(applyDates);
    expect(screen.getByRole('alert').textContent).toBe('relatedSubtables.dateRangeInvalid');
    expect(titles()).toEqual(['dated']);

    fireEvent.change(from, { target: { value: '2026-12-07' } });
    fireEvent.change(to, { target: { value: '' } });
    fireEvent.click(applyDates);
    expect(titles()).toEqual(['invalid']);
    fireEvent.change(from, { target: { value: '' } });
    fireEvent.change(to, { target: { value: '2026-12-06' } });
    fireEvent.click(applyDates);
    expect(titles()).toEqual(['dated']);
    fireEvent.change(to, { target: { value: '' } });
    fireEvent.click(applyDates);
    expect(screen.getByRole('alert').textContent).toBe('relatedSubtables.dateRangeInvalid');
    expect(titles()).toEqual(['dated']);

    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.clearAllFilters' }));
    expect(titles()).toEqual(['dated', 'missing', 'invalid']);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(ids.length);
    expect((relation.data as Y.Array<string>).toArray()).toEqual(ids);
  });

  it('sorts visible date properties by their stored start time and keeps undefined dates last', async () => {
    const ids = ['late', 'blank', 'range', 'bad', 'tie'];
    const target = createRelatedDatabaseDoc([...ids, 'unrelated']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const dateField = new Y.Map();
    dateField.set(YjsDatabaseKey.name, 'موعد');
    dateField.set(YjsDatabaseKey.type, FieldType.DateTime);
    db.get(YjsDatabaseKey.fields).set('due', dateField as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'due' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const makeRow = (title: string, value?: string, end?: string) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const name = new Y.Map();
      name.set(YjsDatabaseKey.field_type, FieldType.RichText);
      name.set(YjsDatabaseKey.data, title);
      cells.set(PRIMARY_FIELD_ID, name);
      if (value !== undefined) {
        const date = new Y.Map();
        date.set(YjsDatabaseKey.field_type, FieldType.DateTime);
        date.set(YjsDatabaseKey.data, value);
        if (end) {
          date.set(YjsDatabaseKey.is_range, true);
          date.set(YjsDatabaseKey.end_timestamp, end);
        }
        cells.set('due', date);
      }
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return doc;
    };
    const fixtures = {
      late: makeRow('دیرتر', '1797033600'),
      blank: makeRow('بدون موعد'),
      range: makeRow('بازه', '1796860800', '1797206400'),
      bad: makeRow('موعد نامعتبر', 'broken'),
      tie: makeRow('هم‌زمان', '1796860800'),
    };
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) =>
      Promise.resolve(fixtures[key.split('_rows_')[1] as keyof typeof fixtures])
    );
    const cell = createRelationCell(ids);
    render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    const sort = await screen.findByRole('button', { name: 'موعد' });
    const bodyTitles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);

    fireEvent.click(sort);
    expect(screen.getByRole('columnheader', { name: 'موعد' }).getAttribute('aria-sort')).toBe('ascending');
    expect(bodyTitles()).toEqual(['بازه', 'هم‌زمان', 'دیرتر', 'بدون موعد', 'موعد نامعتبر']);
    fireEvent.click(sort);
    expect(bodyTitles()).toEqual(['دیرتر', 'بازه', 'هم‌زمان', 'بدون موعد', 'موعد نامعتبر']);
    fireEvent.click(sort);
    expect(bodyTitles()).toEqual(['دیرتر', 'بدون موعد', 'بازه', 'موعد نامعتبر', 'هم‌زمان']);
    expect((cell.data as Y.Array<string>).toArray()).toEqual(ids);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(ids.length);
  });

  it('sorts numeric subtable columns without reordering Relation data, and restores original order', async () => {
    const ids = ['ten', 'blank', 'two'];
    const target = createRelatedDatabaseDoc([...ids, 'unrelated']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const amount = new Y.Map();
    amount.set(YjsDatabaseKey.name, 'مبلغ');
    amount.set(YjsDatabaseKey.type, FieldType.Number);
    db.get(YjsDatabaseKey.fields).set('amount', amount as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'amount' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const makeRow = (title: string, value?: string) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const name = new Y.Map();
      name.set(YjsDatabaseKey.field_type, FieldType.RichText);
      name.set(YjsDatabaseKey.data, title);
      cells.set(PRIMARY_FIELD_ID, name);
      if (value !== undefined) {
        const number = new Y.Map();
        number.set(YjsDatabaseKey.field_type, FieldType.Number);
        number.set(YjsDatabaseKey.data, value);
        cells.set('amount', number);
      }
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return doc;
    };
    const fixtures = { ten: makeRow('ده', '10'), blank: makeRow('بدون مبلغ'), two: makeRow('دو', '2') };
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) =>
      Promise.resolve(fixtures[key.split('_rows_')[1] as keyof typeof fixtures])
    );
    const cell = createRelationCell(ids);
    render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    const sortByAmount = await screen.findByRole('button', { name: 'مبلغ' });
    const bodyTitles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);

    await waitFor(() => expect(bodyTitles()).toEqual(['ده', 'بدون مبلغ', 'دو']), { timeout: 10000 });
    fireEvent.click(sortByAmount);
    expect(screen.getByRole('columnheader', { name: 'مبلغ' }).getAttribute('aria-sort')).toBe('ascending');
    expect(bodyTitles()).toEqual(['دو', 'ده', 'بدون مبلغ']);
    fireEvent.click(sortByAmount);
    expect(bodyTitles()).toEqual(['ده', 'دو', 'بدون مبلغ']);
    fireEvent.click(sortByAmount);
    expect(bodyTitles()).toEqual(['ده', 'بدون مبلغ', 'دو']);
    expect((cell.data as Y.Array<string>).toArray()).toEqual(ids);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(3);

    expect(screen.queryByText('relatedSubtables.totalsScope')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.showTotals' }));
    const total = () => screen.getByText('relatedSubtables.totalsScope').parentElement?.querySelector('dd')?.textContent;
    expect(total()).toBe('12');
    const input = screen.getByRole('searchbox', { name: 'relatedSubtables.searchLoadedRows' });
    fireEvent.change(input, { target: { value: 'ده' } });
    expect(total()).toBe('10');
    fireEvent.change(input, { target: { value: 'بدون مبلغ' } });
    expect(total()).toBe('relatedSubtables.totalsNoNumbers');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.rangeFilter' }));
    const lower = screen.getByRole('textbox', { name: 'relatedSubtables.rangeMinimum' });
    const upper = screen.getByRole('textbox', { name: 'relatedSubtables.rangeMaximum' });
    const apply = screen.getByRole('button', { name: 'relatedSubtables.rangeApply' });
    fireEvent.change(lower, { target: { value: '۲٫۰' } });
    fireEvent.change(upper, { target: { value: '٢' } });
    fireEvent.click(apply);
    expect(bodyTitles()).toEqual(['دو']);
    expect(total()).toBe('2');
    fireEvent.change(lower, { target: { value: '۱۰' } });
    fireEvent.click(apply);
    expect(screen.getByRole('alert').textContent).toBe('relatedSubtables.rangeInvalid');
    expect(bodyTitles()).toEqual(['دو']);
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.rangeClear' }));
    expect(total()).toBe('12');
    expect(bodyTitles()).toEqual(['ده', 'بدون مبلغ', 'دو']);
    expect(screen.queryByRole('group', { name: 'relatedSubtables.rangeApplied' })).toBeNull();

    // The closed editor shows the applied bound, not a later unsubmitted draft.
    fireEvent.change(upper, { target: { value: '۳' } });
    fireEvent.click(apply);
    fireEvent.change(upper, { target: { value: '۱۰' } });
    const toggle = screen.getByRole('button', { name: 'relatedSubtables.rangeFilter' });
    fireEvent.click(toggle);
    const summary = screen.getByRole('group', { name: 'relatedSubtables.rangeApplied' });
    expect(summary.textContent).toContain('مبلغ');
    expect(summary.textContent).toContain('relatedSubtables.rangeMaximum: 3');
    expect(summary.textContent).not.toContain('relatedSubtables.rangeMinimum');
    expect(bodyTitles()).toEqual(['دو']);
    fireEvent.change(input, { target: { value: 'ده' } });
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.rangeRemoveApplied' }));
    expect(document.activeElement).toBe(toggle);
    expect(screen.queryByRole('group', { name: 'relatedSubtables.rangeApplied' })).toBeNull();
    expect(bodyTitles()).toEqual(['ده']);
    expect(total()).toBe('10');

    fireEvent.change(input, { target: { value: '' } });
    const rowValues = (doc: YDoc) => doc.getMap(YjsEditorKey.data_section)
      .get(YjsEditorKey.database_row) as Y.Map<unknown>;
    act(() => {
      for (const [doc, value] of [[fixtures.ten, '0'], [fixtures.two, 'not-a-number']] as const) {
        const cells = rowValues(doc).get(YjsDatabaseKey.cells) as Y.Map<Y.Map<unknown>>;
        cells.get('amount')?.set(YjsDatabaseKey.data, value);
      }
    });
    fireEvent.click(toggle);
    fireEvent.change(screen.getByRole('combobox', { name: 'relatedSubtables.rangeMode' }), { target: { value: 'empty' } });
    expect(screen.queryByRole('textbox', { name: 'relatedSubtables.rangeMinimum' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.rangeApply' }));
    expect(bodyTitles()).toEqual(['بدون مبلغ']);
    expect(screen.getByRole('group', { name: 'relatedSubtables.rangeApplied' }).textContent).toContain('relatedSubtables.rangeModeEmpty');
    expect(total()).toBe('relatedSubtables.totalsNoNumbers');
    const count = screen.getByTestId('subtable-result-count');
    expect(count.textContent).toBe('1/3');
    fireEvent.click(sortByAmount);
    fireEvent.change(input, { target: { value: 'نمی‌خورد' } });
    expect(count.textContent).toBe('0/3');
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.clearAllFilters' }));
    expect(document.activeElement).toBe(count);
    expect(count.textContent).toBe('3/3');
    expect(screen.getByRole('columnheader', { name: 'مبلغ' }).getAttribute('aria-sort')).toBe('ascending');
    expect(total()).toBe('0');
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(3);
    expect((cell.data as Y.Array<string>).toArray()).toEqual(ids);
  });

  it('filters visible checkbox status without counting unsaved or inaccessible rows as unchecked', async () => {
    const ids = ['paid', 'unpaid', 'unknown'];
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const field = new Y.Map();
    field.set(YjsDatabaseKey.name, 'تأیید پرداخت');
    field.set(YjsDatabaseKey.type, FieldType.Checkbox);
    db.get(YjsDatabaseKey.fields).set('paid-field', field as YDatabaseField);
    const columns = new Y.Array();
    columns.push([{ id: PRIMARY_FIELD_ID }, { id: 'paid-field' }]);
    view.set(YjsDatabaseKey.field_orders, columns);
    const settings = new Y.Map();
    const visibility = new Y.Map();
    settings.set('paid-field', visibility);
    view.set(YjsDatabaseKey.field_settings, settings);
    const fixtures = new Map(ids.map((id) => {
      const rowDoc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const title = new Y.Map();
      title.set(YjsDatabaseKey.field_type, FieldType.RichText);
      title.set(YjsDatabaseKey.data, id);
      cells.set(PRIMARY_FIELD_ID, title);
      const checkbox = new Y.Map();
      if (id !== 'unknown') {
        checkbox.set(YjsDatabaseKey.field_type, FieldType.Checkbox);
        checkbox.set(YjsDatabaseKey.data, id === 'paid' ? 'Yes' : 'No');
        cells.set('paid-field', checkbox);
      }
      row.set(YjsDatabaseKey.cells, cells);
      rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return [id, { rowDoc, checkbox }] as const;
    }));
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) =>
      Promise.resolve(fixtures.get(key.split('_rows_')[1])?.rowDoc)
    );

    const cell = createRelationCell(ids);
    render(<RelationItems cell={cell} fieldId='relation-field' wrap subtable />);
    const filter = await screen.findByRole('combobox', { name: 'relatedSubtables.checkboxState' });
    const rowTitles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);
    expect(screen.getAllByText('relatedSubtables.checkboxChecked')).toHaveLength(2); // option and cell
    fireEvent.change(filter, { target: { value: 'unchecked' } });
    expect(rowTitles()).toEqual(['unpaid']);
    act(() => fixtures.get('unpaid')?.checkbox.set(YjsDatabaseKey.data, 'Yes'));
    expect(rowTitles()).toEqual([]);
    fireEvent.change(filter, { target: { value: 'unknown' } });
    expect(rowTitles()).toEqual(['unknown']);
    act(() => visibility.set(YjsDatabaseKey.visibility, FieldVisibility.AlwaysHidden));
    expect(screen.queryByRole('combobox', { name: 'relatedSubtables.checkboxState' })).toBeNull();
    expect(rowTitles()).toEqual(ids);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(3);
    expect((cell.data as Y.Array<string>).toArray()).toEqual(ids);
  });

  it('sorts a single-select column by stored option order and refreshes when the order changes', async () => {
    const ids = ['one', 'empty', 'two', 'not-an-id', 'many'];
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const field = new Y.Map();
    const typeOptions = new Y.Map();
    const typeConfig = new Y.Map();
    const options = [{ id: 'b', name: 'بازبینی', color: 'Pink' }, { id: 'a', name: 'بازبینی', color: 'Blue' }];
    typeConfig.set(YjsDatabaseKey.content, JSON.stringify({ options }));
    typeOptions.set(String(FieldType.SingleSelect), typeConfig);
    field.set(YjsDatabaseKey.name, 'مرحله');
    field.set(YjsDatabaseKey.type, FieldType.SingleSelect);
    field.set(YjsDatabaseKey.type_option, typeOptions);
    db.get(YjsDatabaseKey.fields).set('stage', field as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'stage' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const fixtures = new Map(ids.map((id, index) => {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const name = new Y.Map();
      name.set(YjsDatabaseKey.field_type, FieldType.RichText);
      name.set(YjsDatabaseKey.data, id);
      cells.set(PRIMARY_FIELD_ID, name);
      const option = new Y.Map();
      option.set(YjsDatabaseKey.field_type, FieldType.SingleSelect);
      option.set(YjsDatabaseKey.data, ['a', '', 'b', 'بازبینی', 'a,b'][index]);
      cells.set('stage', option);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return [id, doc] as const;
    }));
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) => Promise.resolve(fixtures.get(key.split('_rows_')[1])));
    const relation = createRelationCell(ids);
    render(<RelationItems cell={relation} fieldId='relation-field' wrap subtable />);
    const sort = await screen.findByRole('button', { name: 'مرحله' });
    const rowTitles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);

    fireEvent.click(sort);
    expect(rowTitles()).toEqual(['two', 'one', 'empty', 'not-an-id', 'many']);
    act(() => typeConfig.set(YjsDatabaseKey.content, JSON.stringify({ options: [options[1], options[0]] })));
    expect(rowTitles()).toEqual(['one', 'two', 'empty', 'not-an-id', 'many']);
    fireEvent.click(sort);
    expect(rowTitles()).toEqual(['two', 'one', 'empty', 'not-an-id', 'many']);
    fireEvent.click(sort);
    expect(rowTitles()).toEqual(ids);
    expect((relation.data as Y.Array<string>).toArray()).toEqual(ids);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(ids.length);
  });

  it('filters only exact selected option IDs and never broadens on option removal', async () => {
    const ids = ['first', 'second', 'legacy-name'];
    const target = createRelatedDatabaseDoc([...ids, 'other-project']);
    const db = target.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const view = db.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID);
    const field = new Y.Map();
    const typeOptions = new Y.Map();
    const typeConfig = new Y.Map();
    const options = [{ id: 'a', name: 'بازبینی', color: 'Pink' }, { id: 'b', name: 'بازبینی', color: 'Blue' }];
    typeConfig.set(YjsDatabaseKey.content, JSON.stringify({ options }));
    typeOptions.set(String(FieldType.MultiSelect), typeConfig);
    field.set(YjsDatabaseKey.name, 'مرحله');
    field.set(YjsDatabaseKey.type, FieldType.MultiSelect);
    field.set(YjsDatabaseKey.type_option, typeOptions);
    db.get(YjsDatabaseKey.fields).set('stage', field as YDatabaseField);
    const orders = new Y.Array();
    orders.push([{ id: PRIMARY_FIELD_ID }, { id: 'stage' }]);
    view.set(YjsDatabaseKey.field_orders, orders);
    const fixtures = new Map(ids.map((id, index) => {
      const rowDoc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const title = new Y.Map();
      title.set(YjsDatabaseKey.field_type, FieldType.RichText);
      title.set(YjsDatabaseKey.data, id);
      cells.set(PRIMARY_FIELD_ID, title);
      const option = new Y.Map();
      option.set(YjsDatabaseKey.field_type, FieldType.MultiSelect);
      option.set(YjsDatabaseKey.data, ['a,b', 'b', 'بازبینی'][index]);
      cells.set('stage', option);
      row.set(YjsDatabaseKey.cells, cells);
      rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      return [id, rowDoc] as const;
    }));
    mockDatabaseContext.loadView.mockResolvedValue(target);
    mockDatabaseContext.createRow.mockImplementation((key: string) => Promise.resolve(fixtures.get(key.split('_rows_')[1])));
    const relation = createRelationCell(ids);
    render(<RelationItems cell={relation} fieldId='relation-field' wrap subtable />);
    fireEvent.click(await screen.findByText('relatedSubtables.selectFilter'));
    const filter = screen.getByRole('combobox', { name: 'relatedSubtables.selectOption' });
    const rowTitles = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'))
      .map((row) => row.querySelector('td [data-testid^="related-subtable-cell-"]')?.textContent);
    expect(screen.getByRole('option', { name: 'بازبینی (1)' })).toBeTruthy();
    fireEvent.change(filter, { target: { value: 'a' } });
    expect(rowTitles()).toEqual(['first']);
    act(() => typeConfig.set(YjsDatabaseKey.content, JSON.stringify({ options: [options[1]] })));
    expect(rowTitles()).toEqual([]);
    expect(screen.getByRole('option', { name: 'relatedSubtables.selectUnavailable' })).toBeTruthy();
    fireEvent.change(filter, { target: { value: 'b' } });
    expect(rowTitles()).toEqual(['first', 'second']);
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(3);
    expect((relation.data as Y.Array<string>).toArray()).toEqual(ids);
  });

  it('waits for actual membership and does not fetch unknown subtable row documents', async () => {
    mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc());
    render(<RelationItems cell={createRelationCell(['cannot-prove'])} fieldId='relation-field' wrap subtable />);
    await waitFor(() => expect(mockDatabaseContext.loadView).toHaveBeenCalledTimes(1));
    expect(mockDatabaseContext.createRow).not.toHaveBeenCalled();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('does not load the related database for an empty relation cell', async () => {
    renderItems([]);

    await waitFor(() => expect(screen.queryByRole('status', { name: 'loading' })).toBeNull());
    expect(mockDatabaseContext.getViewIdFromDatabaseId).not.toHaveBeenCalled();
    expect(mockDatabaseContext.loadView).not.toHaveBeenCalled();
  });

  it('stops the indicator when a linked row cannot be read', async () => {
    mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc(['row-1']));
    mockDatabaseContext.createRow.mockRejectedValue(new Error('row unavailable'));

    renderItems(['row-1']);

    await waitFor(() => expect(screen.queryByRole('status', { name: 'loading' })).toBeNull());
  });

  it('settles an empty row shell when authoritative row orders say the relation is deleted', async () => {
    const databaseDoc = createRelatedDatabaseDoc();
    const emptyRowDoc = new Y.Doc({ guid: 'related-database_rows_row-1' }) as YDoc;

    mockDatabaseContext.loadView.mockResolvedValue(databaseDoc);
    mockDatabaseContext.createRow.mockResolvedValue(emptyRowDoc);

    renderItems(['row-1']);

    await waitFor(() => expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    act(() => {
      const database = databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
      const rowOrders = new Y.Array();
      const view = new Y.Map();
      const views = new Y.Map();

      view.set(YjsDatabaseKey.row_orders, rowOrders);
      views.set(RELATED_VIEW_ID, view);
      database.set(YjsDatabaseKey.views, views);
    });

    await waitFor(() => expect(screen.queryByRole('status', { name: 'loading' })).toBeNull());
  });

  it('keeps a linked row that is live in another database view', async () => {
    const databaseDoc = createRelatedDatabaseDoc(['row-visible-in-primary']);
    const database = databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const secondaryView = new Y.Map();
    const secondaryRowOrders = new Y.Array();

    secondaryRowOrders.push([{ id: 'row-1' }]);
    secondaryView.set(YjsDatabaseKey.row_orders, secondaryRowOrders);
    database.get(YjsDatabaseKey.views)?.set('secondary-view', secondaryView);

    const rowDoc = new Y.Doc({ guid: 'related-database_rows_row-1' }) as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const primaryCell = new Y.Map();

    primaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    primaryCell.set(YjsDatabaseKey.data, 'Linked from another view');
    cells.set(PRIMARY_FIELD_ID, primaryCell);
    row.set(YjsDatabaseKey.cells, cells);
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);

    mockDatabaseContext.loadView.mockResolvedValue(databaseDoc);
    mockDatabaseContext.createRow.mockResolvedValue(rowDoc);

    renderItems(['row-1']);

    await waitFor(() => expect(screen.getByText('Linked from another view')).toBeTruthy());
    expect(screen.queryByRole('status', { name: 'loading' })).toBeNull();
  });

  it('checks only the row that is still hydrating and releases observers after readiness', async () => {
    mockDatabaseContext.loadView.mockResolvedValue(createRelatedDatabaseDoc(['row-1', 'row-2']));

    const firstRowDoc = new Y.Doc({ guid: 'row-1' }) as YDoc;
    const firstData = firstRowDoc.getMap(YjsEditorKey.data_section);
    const firstRow = new Y.Map();
    const firstCells = new Y.Map();
    const firstPrimaryCell = new Y.Map();

    firstData.set(YjsEditorKey.database_row, firstRow);
    firstRow.set(YjsDatabaseKey.cells, firstCells);
    firstCells.set(PRIMARY_FIELD_ID, firstPrimaryCell);
    firstPrimaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    firstPrimaryCell.set(YjsDatabaseKey.data, 'First');

    const secondRowDoc = new Y.Doc({ guid: 'row-2' }) as YDoc;
    const secondData = secondRowDoc.getMap(YjsEditorKey.data_section);

    mockDatabaseContext.createRow.mockImplementation((rowKey: string) =>
      Promise.resolve(rowKey.endsWith('row-1') ? firstRowDoc : secondRowDoc)
    );

    renderItems(['row-1', 'row-2']);

    await waitFor(() => expect(screen.getByText('First')).toBeTruthy());
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    const secondDataGet = jest.spyOn(secondData, 'get');

    secondDataGet.mockClear();
    act(() => {
      firstData.set('unrelated', true);
    });
    expect(secondDataGet).not.toHaveBeenCalled();

    const secondRow = new Y.Map();
    const secondCells = new Y.Map();
    const secondPrimaryCell = new Y.Map();

    act(() => {
      secondData.set(YjsEditorKey.database_row, secondRow);
      secondRow.set(YjsDatabaseKey.cells, secondCells);
      secondCells.set(PRIMARY_FIELD_ID, secondPrimaryCell);
      secondPrimaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      secondPrimaryCell.set(YjsDatabaseKey.data, 'Second');
    });

    await waitFor(() => expect(screen.queryByRole('status', { name: 'loading' })).toBeNull());
    secondDataGet.mockClear();
    act(() => {
      firstData.set('another-unrelated-key', true);
    });
    expect(secondDataGet).not.toHaveBeenCalled();
  });

  it('isolates row membership from unrelated database and row edits', async () => {
    const databaseDoc = createRelatedDatabaseDoc(['row-1', 'row-2']);
    const database = databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const rowOrders = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID).get(YjsDatabaseKey.row_orders);
    const rowDoc = new Y.Doc({ guid: 'row-1' }) as YDoc;
    const row = new Y.Map();
    const cells = new Y.Map();
    const primaryCell = new Y.Map();

    primaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
    primaryCell.set(YjsDatabaseKey.data, 'Initial title');
    cells.set(PRIMARY_FIELD_ID, primaryCell);
    row.set(YjsDatabaseKey.cells, cells);
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    mockDatabaseContext.loadView.mockResolvedValue(databaseDoc);
    mockDatabaseContext.createRow.mockResolvedValue(rowDoc);

    renderItems(['row-1']);

    await waitFor(() => expect(screen.getByText('Initial title')).toBeTruthy());
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1);

    const toArraySpy = jest.spyOn(rowOrders, 'toArray');

    toArraySpy.mockClear();
    act(() => {
      database.set('unrelated-database-key', true);
      primaryCell.set(YjsDatabaseKey.data, 'Edited title');
    });

    await waitFor(() => expect(screen.getByText('Edited title')).toBeTruthy());
    expect(toArraySpy).not.toHaveBeenCalled();
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1);

    toArraySpy.mockClear();
    act(() => {
      databaseDoc.transact(() => {
        rowOrders.delete(0, rowOrders.length);
        rowOrders.push([{ id: 'row-2' }, { id: 'row-1' }]);
      });
    });

    expect(toArraySpy).toHaveBeenCalled();
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1);

    act(() => {
      rowOrders.delete(1, 1);
    });

    await waitFor(() => expect(screen.queryByText('Edited title')).toBeNull());
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(1);

    act(() => {
      rowOrders.push([{ id: 'row-1' }]);
    });

    await waitFor(() => expect(screen.getByText('Edited title')).toBeTruthy());
    expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(2);
  });

  it('never commits a delayed row result from the previous relation target', async () => {
    const databaseADoc = createRelatedDatabaseDoc(['row-1'], 'view-a', 'database-a');
    const databaseBDoc = createRelatedDatabaseDoc(['row-1'], 'view-b', 'database-b');
    const delayedARow = deferred<YDoc>();
    const rowADoc = new Y.Doc({ guid: 'view-a_rows_row-1' }) as YDoc;
    const rowBDoc = new Y.Doc({ guid: 'view-b_rows_row-1' }) as YDoc;

    const hydrateRow = (doc: YDoc, title: string) => {
      const row = new Y.Map();
      const cells = new Y.Map();
      const primaryCell = new Y.Map();

      primaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      primaryCell.set(YjsDatabaseKey.data, title);
      cells.set(PRIMARY_FIELD_ID, primaryCell);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    };

    hydrateRow(rowADoc, 'Database A row');
    hydrateRow(rowBDoc, 'Database B row');
    mockRelatedDatabaseId = 'database-a';
    mockDatabaseContext.getViewIdFromDatabaseId.mockImplementation((databaseId: string) =>
      Promise.resolve(databaseId === 'database-a' ? 'view-a' : 'view-b')
    );
    mockDatabaseContext.loadView.mockImplementation((viewId: string) =>
      Promise.resolve(viewId === 'view-a' ? databaseADoc : databaseBDoc)
    );
    mockDatabaseContext.createRow.mockImplementation((rowKey: string) =>
      rowKey.startsWith('view-a_rows_') ? delayedARow.promise : Promise.resolve(rowBDoc)
    );

    const cell = createRelationCell(['row-1']);
    const rendered = render(<RelationItems cell={cell} fieldId='relation-field' wrap={false} />);

    await waitFor(() => expect(mockDatabaseContext.createRow).toHaveBeenCalledWith('view-a_rows_row-1'));

    mockRelatedDatabaseId = 'database-b';
    rendered.rerender(<RelationItems cell={cell} fieldId='relation-field' wrap={false} />);

    await waitFor(() => expect(screen.getByText('Database B row')).toBeTruthy());

    await act(async () => {
      delayedARow.resolve(rowADoc);
      await delayedARow.promise;
    });

    expect(screen.queryByText('Database A row')).toBeNull();
    expect(screen.getByText('Database B row')).toBeTruthy();
  });

  it('drops deleted or inaccessible search labels and waits for replacement row hydration', async () => {
    const databaseDoc = createRelatedDatabaseDoc(['row-1']);
    const database = databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
    const rowOrders = database.get(YjsDatabaseKey.views).get(RELATED_VIEW_ID).get(YjsDatabaseKey.row_orders);
    const fields = database.get(YjsDatabaseKey.fields);
    const originalDoc = new Y.Doc() as YDoc;
    const replacementDoc = new Y.Doc() as YDoc;
    const onTextChange = jest.fn();
    const hydrateRow = (doc: YDoc, title: string) => {
      const row = new Y.Map();
      const cells = new Y.Map();
      const primaryCell = new Y.Map();

      primaryCell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      primaryCell.set(YjsDatabaseKey.data, title);
      cells.set(PRIMARY_FIELD_ID, primaryCell);
      row.set(YjsDatabaseKey.cells, cells);
      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    };

    hydrateRow(originalDoc, 'Old title');
    mockDatabaseContext.loadView.mockResolvedValue(databaseDoc);
    mockDatabaseContext.createRow.mockResolvedValue(originalDoc);
    renderItems(['row-1'], onTextChange);
    await waitFor(() => expect(onTextChange).toHaveBeenLastCalledWith('Old title'));

    act(() => rowOrders.delete(0, 1));
    await waitFor(() => expect(onTextChange).toHaveBeenLastCalledWith(''));
    expect(screen.queryByText('Old title')).toBeNull();

    mockDatabaseContext.createRow.mockResolvedValue(replacementDoc);
    onTextChange.mockClear();
    act(() => rowOrders.push([{ id: 'row-1' }]));
    await waitFor(() => expect(mockDatabaseContext.createRow).toHaveBeenCalledTimes(2));
    expect(onTextChange).not.toHaveBeenCalledWith('Old title');
    expect(screen.queryByText('Old title')).toBeNull();
    expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy();

    act(() => hydrateRow(replacementDoc, 'Current title'));
    await waitFor(() => expect(onTextChange).toHaveBeenLastCalledWith('Current title'));
    expect(screen.queryByRole('status', { name: 'loading' })).toBeNull();

    const primaryField = fields.get(PRIMARY_FIELD_ID).clone();

    act(() => fields.delete(PRIMARY_FIELD_ID));
    await waitFor(() => expect(screen.getByText('No access')).toBeTruthy());
    expect(onTextChange).toHaveBeenLastCalledWith('');
    expect(screen.queryByText('Current title')).toBeNull();

    act(() => {
      fields.set(PRIMARY_FIELD_ID, primaryField);
    });
    await waitFor(() => expect(onTextChange).toHaveBeenLastCalledWith('Current title'));
    expect(screen.queryByText('No access')).toBeNull();
  });
});
