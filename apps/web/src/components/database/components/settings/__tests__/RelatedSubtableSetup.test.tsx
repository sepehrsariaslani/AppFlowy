import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { RelationLimit } from '@/application/database-yjs/fields/relation/relation.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { getRelatedSubtableSnapshot, isRelatedSubtableLineItems, readRelatedSubtable, scopedSubtableRows } from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { AccessLevel, ViewLayout, type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import RelatedSubtableSetup from '../RelatedSubtableSetup';

let mockDatabase: YDatabase;
let mockContext: Record<string, unknown>;
const mockCandidates = jest.fn();
const mockCreateCloudRow = jest.fn();

jest.mock('@/utils/runtime-config', () => ({ getConfigValue: (_key: string, fallback: string) => fallback }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUserOptional: () => undefined }));
jest.mock('@/application/database-yjs/creation/create-row', () => ({ createCloudRow: (...args: unknown[]) => mockCreateCloudRow(...args) }));
jest.mock('@/application/database-yjs', () => ({
  ...jest.requireActual('@/application/database-yjs'),
  useDatabase: () => mockDatabase,
  useDatabaseContext: () => mockContext,
}));
jest.mock('@/components/database/components/property/relation/relationDatabaseCandidates', () => ({
  loadRelationDatabaseCandidates: (...args: unknown[]) => mockCandidates(...args),
}));

function database(id: string) {
  const doc = new Y.Doc();
  const data = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const view = new Y.Map();
  const views = new Y.Map();
  const order = new Y.Array<{ id: string }>();
  const rowOrders = new Y.Array<{ id: string; is_deleted?: boolean }>();

  view.set(K.field_orders, order);
  view.set(K.row_orders, rowOrders);
  view.set(K.field_settings, new Y.Map());
  views.set('grid', view);
  data.set(K.id, id);
  data.set(K.fields, fields);
  data.set(K.views, views);
  doc.getMap(E.data_section).set(E.database, data);
  return { doc, data, fields, order };
}

function fixture(
  override: Record<string, unknown> = {},
  setupOptions: { initialProductDatabaseId?: string; initialName?: string; replaceFieldId?: string } = {},
  seed?: (source: ReturnType<typeof database>) => void
) {
  const source = database('source');
  const target = database('expense');

  seed?.(source);
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, parent_view_id: 'folder', access_level: AccessLevel.ReadAndWrite, layout: ViewLayout.Document, extra: null,
  }));
  const loadView = jest.fn(async () => target.doc);
  const addPage = jest.fn(async () => ({ database_id: 'created', view_id: 'created-view' }));

  mockDatabase = source.data;
  mockContext = {
    databaseDoc: source.doc, workspaceId: 'ws', databasePageId: 'source-view', activeViewId: 'grid',
    canWrite: true, readOnly: false, loadViewMeta, loadView, addPage, ...override,
  };
  mockCandidates.mockResolvedValue({
    candidates: [{ databaseId: 'expense', viewId: 'expense-view', displayView: { name: 'هزینه‌ها' }, path: ['هزینه‌ها'] }],
  });
  const onClose = jest.fn();

  render(<RelatedSubtableSetup onClose={onClose} {...setupOptions} />);
  return { source, target, loadViewMeta, loadView, addPage, onClose };
}

function chooseTarget() {
  fireEvent.change(screen.getByRole('combobox', { name: 'relatedSubtables.destination' }), { target: { value: 'expense' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
}

it('configures one real Yjs Relation for an existing database across all rows without a template', async () => {
  const f = fixture();

  expect(await screen.findByRole('option', { name: 'هزینه‌ها' })).toBeTruthy();
  chooseTarget();
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  const [id] = JSON.parse(getRelatedSubtableSnapshot(f.source.data)) as string[];

  expect(readRelatedSubtable(f.source.data.get(K.fields).get(id))).toBe('expense');
  expect(f.source.order.toArray()).toEqual([{ id }]);
  expect(f.addPage).not.toHaveBeenCalled();
  const parentRelation = f.source.fields.get(id);
  const reciprocalId = parseRelationTypeOption(parentRelation).reciprocal_field_id;

  expect(parseRelationTypeOption(parentRelation).is_two_way).toBe(true);
  expect(f.target.fields.size).toBe(1);
  expect(parseRelationTypeOption(f.target.fields.get(reciprocalId!)).reciprocal_field_id).toBe(id);
  expect(parseRelationTypeOption(f.target.fields.get(reciprocalId!)).is_two_way).toBe(true);
  expect(f.target.order.toArray()).toContainEqual({ id: reciprocalId });
  expect(scopedSubtableRows(['one', 'missing', 'one'], ['one', 'other-project'])).toEqual(['one']);
  expect(scopedSubtableRows(['one'], null)).toEqual([]);
});

it('creates the named table once through the existing folder endpoint, then attaches it', async () => {
  const child = database('created');
  const f = fixture({
    loadView: jest.fn(async () => child.doc),
  });

  fireEvent.click(screen.getByLabelText('relatedSubtables.new'));
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش‌ها' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  expect(f.addPage).toHaveBeenCalledTimes(1);
  expect(f.addPage).toHaveBeenCalledWith('folder', {
    name: 'سفارش‌ها', layout: ViewLayout.Grid, initial_row_count: 0,
  });
  const [id] = JSON.parse(getRelatedSubtableSnapshot(f.source.data)) as string[];

  expect(readRelatedSubtable(f.source.data.get(K.fields).get(id))).toBe('created');
});

it('creates an independent child table whose rows relate to products instead of reusing product rows', async () => {
  const child = database('created');
  const primary = new Y.Map();

  primary.set(K.id, 'primary');
  primary.set(K.name, 'Name');
  primary.set(K.type, FieldType.RichText);
  primary.set(K.is_primary, true);
  child.fields.set('primary', primary);
  child.order.push([{ id: 'primary' }]);
  child.data.get(K.views)?.get('grid')?.get(K.field_settings)?.set('primary', new Y.Map());
  const products = database('products');
  const f = fixture({
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_viewId: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
      options?.databaseId === 'products' ? products.doc : child.doc),
    scheduleDeferredCleanup: jest.fn(),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products', name: 'کالا' }));
    source.order.push([{ id: 'product-link' }]);
  });
  const previous = f.source.fields.get('product-link');

  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'اقلام فاکتور' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));

  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  const childSubtableId = Array.from(f.source.fields.keys()).find((id) => id !== 'product-link');
  const relationField = childSubtableId ? f.source.fields.get(childSubtableId) : undefined;
  const childProductFieldId = Array.from(child.fields.keys()).find((id) => id !== 'primary');
  const childProductField = childProductFieldId ? child.fields.get(childProductFieldId) : undefined;

  expect(f.addPage).toHaveBeenCalledWith('folder', {
    name: 'اقلام فاکتور', layout: ViewLayout.Grid, initial_row_count: 0,
  });
  expect(readRelatedSubtable(relationField)).toBe('created');
  expect(f.source.fields.get('product-link')).toBe(previous);
  expect(readRelatedSubtable(previous)).toBeUndefined();
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .toBe(FieldVisibility.AlwaysHidden);
  expect(childProductField?.get(K.type)).toBe(FieldType.Relation);
  expect((childProductField?.get(K.type_option)?.get(String(FieldType.Relation)) as Y.Map<unknown>).get(K.database_id))
    .toBe('products');
  expect(child.order.toArray().map(({ id }) => Number(child.fields.get(id)?.get(K.type))).slice(0, 3))
    .toEqual([FieldType.Relation, FieldType.Number, FieldType.Number]);
});

it('fails closed without adding a field if write access is gone at submission', async () => {
  const f = fixture({ canWrite: false });

  expect(await screen.findByRole('option', { name: 'هزینه‌ها' })).toBeTruthy();
  chooseTarget();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(f.loadView).not.toHaveBeenCalled();
  expect(f.source.fields.size).toBe(0);
});

it('requires edit access to the destination before creating either side of the relation', async () => {
  const f = fixture({
    loadViewMeta: jest.fn(async (id: string) => ({
      view_id: id,
      parent_view_id: 'folder',
      access_level: id === 'expense-view' ? AccessLevel.ReadOnly : AccessLevel.ReadAndWrite,
      layout: ViewLayout.Document,
      extra: null,
    })),
  });

  expect(await screen.findByRole('option', { name: 'هزینه‌ها' })).toBeTruthy();
  chooseTarget();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.targetNotWritable');
  expect(f.source.fields.size).toBe(0);
  expect(f.target.fields.size).toBe(0);
});

it('does not attach a table if a loader returns a different database identity', async () => {
  const wrong = database('wrong');
  const f = fixture({ loadView: jest.fn(async () => wrong.doc) });

  expect(await screen.findByRole('option', { name: 'هزینه‌ها' })).toBeTruthy();
  chooseTarget();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(f.source.fields.size).toBe(0);
  expect(f.addPage).not.toHaveBeenCalled();
});

it('creates line items by selecting the products table without a parent product relation', async () => {
  const child = database('created');
  const products = database('expense');
  const f = fixture({
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
      options?.databaseId === 'expense' ? products.doc : child.doc),
  });

  await screen.findByRole('option', { name: 'هزینه‌ها' });
  fireEvent.click(screen.getByLabelText('relatedSubtables.createLineItems'));
  fireEvent.change(screen.getByRole('combobox', { name: 'relatedSubtables.productDatabase' }), { target: { value: 'expense' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'اقلام فاکتور' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  const product = Array.from(child.fields.values()).find((field) => Number(field.get(K.type)) === FieldType.Relation);

  expect((product?.get(K.type_option)?.get(String(FieldType.Relation)) as Y.Map<unknown>).get(K.database_id)).toBe('expense');
  const [fieldId] = JSON.parse(getRelatedSubtableSnapshot(f.source.data)) as string[];

  expect(readRelatedSubtable(f.source.fields.get(fieldId))).toBe('created');
  expect(isRelatedSubtableLineItems(f.source.fields.get(fieldId))).toBe(true);
  const ownerOption = parseRelationTypeOption(f.source.fields.get(fieldId));
  const reciprocal = child.fields.get(ownerOption.reciprocal_field_id!);

  expect(ownerOption.target_limit).toBe(RelationLimit.OneOnly);
  expect(parseRelationTypeOption(reciprocal).source_limit).toBe(RelationLimit.OneOnly);
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get(fieldId)?.get(K.visibility))
    .toBe(FieldVisibility.AlwaysHidden);
});

it('migrates existing product links into independent rows and hides the old field only after linking', async () => {
  const child = database('created');
  const childView = new Y.Map();

  childView.set(K.row_orders, new Y.Array<{ id: string; height: number; is_deleted?: boolean }>());
  child.data.get(K.views)?.set('created-view', childView);
  const products = database('products');

  products.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'product-1', height: 0 }]);
  const sourceRowDoc = new Y.Doc({ guid: 'invoice-1' });
  const row = new Y.Map();
  const cells = new Y.Map();
  const oldCell = new Y.Map();
  const productIds = new Y.Array<string>();

  productIds.push(['product-1']);
  oldCell.set(K.field_type, FieldType.Relation);
  oldCell.set(K.data, productIds);
  cells.set('product-link', oldCell);
  row.set(K.id, 'invoice-1');
  row.set(K.database_id, 'source');
  row.set(K.cells, cells);
  sourceRowDoc.getMap(E.data_section).set(E.database_row, row);
  const createdRows = new Map<string, Y.Doc>();
  const registerCreated = jest.fn(async (rowKey: string) => createdRows.get(rowKey) ?? new Y.Doc());
  const f = fixture({
    rowMap: { 'invoice-1': sourceRowDoc },
    createRow: registerCreated,
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
      options?.databaseId === 'products' ? products.doc : child.doc),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products', name: 'کالا' }));
    source.order.push([{ id: 'product-link' }]);
    source.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'invoice-1', height: 0 }]);
  });
  const addTargetRow = async (intent: {
    rowId: string;
    rowKey: string;
    rowDoc: Y.Doc;
    sourceViewId: string;
    registerRow: () => Promise<Y.Doc>;
    databaseDoc: Y.Doc;
  }) => {
    const targetDatabase = intent.databaseDoc.getMap(E.data_section).get(E.database) as YDatabase;

    targetDatabase.get(K.views)?.get(intent.sourceViewId)?.get(K.row_orders)?.push([{ id: intent.rowId, height: 0 }]);
    createdRows.set(intent.rowKey, intent.rowDoc);
    await intent.registerRow();
  };

  mockCreateCloudRow.mockReset().mockRejectedValueOnce(new Error('temporary network failure')).mockImplementationOnce(addTargetRow);
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'اقلام فاکتور' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.attachFailed');
  expect(f.onClose).not.toHaveBeenCalled();
  expect(f.source.fields.get('product-link')?.get('hambaftRelatedSubtablePendingMigrationV1')).toBe('created');
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .not.toBe(FieldVisibility.AlwaysHidden);

  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));

  expect(mockCreateCloudRow).toHaveBeenCalledTimes(2);
  const childRowId = mockCreateCloudRow.mock.calls[1][0].rowId as string;

  expect(mockCreateCloudRow.mock.calls[0][0].rowId).toBe(childRowId);
  const newRelationId = Array.from(f.source.fields.keys()).find((id) => id !== 'product-link');
  const migratedIds = getRelationRowIdsFromCell(cells.get(newRelationId));
  const childProductFieldId = Array.from(child.fields.keys()).find((id) => Number(child.fields.get(id)?.get(K.type)) === FieldType.Relation);
  const childRowDoc = mockCreateCloudRow.mock.calls[1][0].rowDoc as Y.Doc;
  const childRow = childRowDoc.getMap(E.data_section).get(E.database_row) as Y.Map<unknown>;
  const reciprocalId = parseRelationTypeOption(f.source.fields.get(newRelationId)).reciprocal_field_id;

  expect(migratedIds).toEqual([childRowId]);
  expect(getRelationRowIdsFromCell((childRow.get(K.cells) as Y.Map<unknown>).get(childProductFieldId))).toEqual(['product-1']);
  expect(getRelationRowIdsFromCell((childRow.get(K.cells) as Y.Map<unknown>).get(reciprocalId))).toEqual(['invoice-1']);
  expect(getRelationRowIdsFromCell(cells.get('product-link'))).toEqual(['product-1']);
  expect(child.data.get(K.views)?.get('created-view')?.get(K.row_orders)?.toArray()).toEqual([{ id: childRowId, height: 0 }]);
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .toBe(FieldVisibility.AlwaysHidden);
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get(newRelationId)?.get(K.visibility))
    .toBe(FieldVisibility.AlwaysHidden);
  expect(f.source.fields.get('product-link')?.get('hambaftRelatedSubtablePendingMigrationV1')).toBeUndefined();
});
