import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { getRelatedSubtableSnapshot, readRelatedSubtable, scopedSubtableRows } from '@/application/database-yjs/related-subtables';
import { AccessLevel, ViewLayout, type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import RelatedSubtableSetup from '../RelatedSubtableSetup';

let mockDatabase: YDatabase;
let mockContext: Record<string, unknown>;
const mockCandidates = jest.fn();

jest.mock('@/utils/runtime-config', () => ({ getConfigValue: (_key: string, fallback: string) => fallback }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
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

  view.set(K.field_orders, order);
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
  expect(f.target.fields.size).toBe(0);
  expect(scopedSubtableRows(['one', 'missing', 'one'], ['one', 'other-project'])).toEqual(['one']);
  expect(scopedSubtableRows(['one'], null)).toEqual([]);
});

it('creates the named table once through the existing folder endpoint, then attaches it', async () => {
  const f = fixture();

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
});
