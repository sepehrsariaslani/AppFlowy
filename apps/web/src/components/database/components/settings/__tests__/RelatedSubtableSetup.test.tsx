import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { readInvoiceCatalogMapping } from '@/application/database-yjs/invoice-catalog-mapping';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { RelationLimit } from '@/application/database-yjs/fields/relation/relation.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { readPendingSubtableCreations, removePendingSubtableCreation, writePendingSubtableCreation } from '@/application/database-yjs/pending-subtable-creation';
import { getRelatedSubtableSnapshot, isRelatedSubtableIndependent, isRelatedSubtableLineItems, readRelatedSubtable, scopedSubtableRows } from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { AccessLevel, ViewLayout, type YDatabase, type YDatabaseField, type YDatabaseRow, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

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
  let defaultRequestViewId = '';
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, parent_view_id: 'folder', access_level: AccessLevel.ReadAndWrite, layout: ViewLayout.Document,
    extra: id === defaultRequestViewId ? { database_id: 'created' } : null,
  }));
  const loadView = jest.fn(async () => target.doc);
  const addPage = jest.fn(async (_parentId: string, payload: { view_id: string }) => {
    defaultRequestViewId = payload.view_id;
    return { database_id: 'created', view_id: 'created-view' };
  });

  mockDatabase = source.data;
  mockContext = {
    databaseDoc: source.doc, workspaceId: 'ws', databasePageId: 'source-view', activeViewId: 'grid',
    canWrite: true, readOnly: false, loadViewMeta, loadView, addPage, ...override,
  };
  mockCandidates.mockResolvedValue({
    candidates: [{ databaseId: 'expense', viewId: 'expense-view', displayView: { name: 'هزینه‌ها' }, path: ['هزینه‌ها'] }],
  });
  const onClose = jest.fn();

  const rendered = render(<RelatedSubtableSetup onClose={onClose} {...setupOptions} />);

  return { source, target, loadViewMeta, loadView, addPage, onClose, unmount: rendered.unmount };
}

function chooseTarget() {
  fireEvent.change(screen.getByRole('combobox', { name: 'relatedSubtables.destination' }), { target: { value: 'expense' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
}

async function previewMigration() {
  fireEvent.click(screen.getByRole('button', { name: 'subtableMigration.preview' }));
  await screen.findByRole('button', { name: 'subtableMigration.start' }, { timeout: 15000 });
}

async function startMigration() {
  fireEvent.click(screen.getByRole('button', { name: 'subtableMigration.start' }));
}

async function confirmMigration() {
  fireEvent.click(await screen.findByRole('button', { name: 'subtableMigration.confirm' }, { timeout: 10000 }));
}

it('configures one real Yjs Relation for an existing database across all rows without a template', async () => {
  const f = fixture();

  fireEvent.click(screen.getByLabelText('relatedSubtables.existing'));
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

  expect((screen.getByLabelText('relatedSubtables.createIndependent') as HTMLInputElement).checked).toBe(true);
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش‌ها' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  expect(f.addPage).toHaveBeenCalledTimes(1);
  expect(f.addPage).toHaveBeenCalledWith('folder', {
    name: 'سفارش‌ها', layout: ViewLayout.Grid, view_id: expect.any(String),
  });
  const [id] = JSON.parse(getRelatedSubtableSnapshot(f.source.data)) as string[];

  expect(readRelatedSubtable(f.source.data.get(K.fields).get(id))).toBe('created');
  expect(isRelatedSubtableIndependent(f.source.fields.get(id))).toBe(true);
  expect(isRelatedSubtableLineItems(f.source.fields.get(id))).toBe(false);
  const owner = parseRelationTypeOption(f.source.fields.get(id));
  const childOwner = parseRelationTypeOption(child.fields.get(owner.reciprocal_field_id!));

  expect(owner.target_limit).toBe(RelationLimit.OneOnly);
  expect(childOwner.source_limit).toBe(RelationLimit.OneOnly);
});

it('resumes a confirmed table after closing and reloading without creating a second table', async () => {
  const child = database('created');
  let requestedViewId = '';
  let authoritativeDatabaseId = 'different';
  const addPage = jest.fn(async (_parent: string, payload: { view_id: string }) => {
    requestedViewId = payload.view_id;
    return { database_id: 'created', view_id: 'created-view' };
  });
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, parent_view_id: 'folder', workspace_id: 'ws', access_level: AccessLevel.ReadAndWrite,
    layout: ViewLayout.Document, extra: id === requestedViewId ? { database_id: authoritativeDatabaseId } : null,
  }));
  const loadView = jest.fn().mockRejectedValueOnce(new Error('temporary target failure')).mockResolvedValue(child.doc);
  const f = fixture({ addPage, loadView, loadViewMeta });

  fireEvent.click(screen.getByLabelText('relatedSubtables.createIndependent'));
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش‌ها' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.targetNotWritable');
  expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1);
  f.unmount();

  const restored = new Y.Doc();

  Y.applyUpdate(restored, Y.encodeStateAsUpdate(f.source.doc));
  mockDatabase = restored.getMap(E.data_section).get(E.database) as YDatabase;
  mockContext = { ...mockContext, databaseDoc: restored };
  const onClose = jest.fn();

  render(<RelatedSubtableSetup onClose={onClose} />);
  fireEvent.click(await screen.findByRole('button', { name: 'relatedSubtables.pendingResume' }));
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.pendingIdentityMismatch');
  expect(JSON.parse(getRelatedSubtableSnapshot(mockDatabase))).toEqual([]);
  expect(addPage).toHaveBeenCalledTimes(1);
  authoritativeDatabaseId = 'created';
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(addPage).toHaveBeenCalledTimes(1);
  expect(readPendingSubtableCreations(mockDatabase)).toEqual([]);
  expect(JSON.parse(getRelatedSubtableSnapshot(mockDatabase))).toHaveLength(1);
});

it('resumes an unconfirmed creation by replaying the same request ID without waiting for the catalog', async () => {
  mockCandidates.mockClear();
  const child = database('created');
  let requestedViewId = '';
  const requestViewIds: string[] = [];
  let loseFirstResponse = true;
  const addPage = jest.fn(async (_parent: string, payload: { view_id: string }) => {
    requestedViewId = payload.view_id;
    requestViewIds.push(payload.view_id);
    if (loseFirstResponse) {
      loseFirstResponse = false;
      throw new Error('connection lost after request');
    }

    return { database_id: 'created', view_id: 'created-view' };
  });
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, parent_view_id: 'folder', workspace_id: 'ws', access_level: AccessLevel.ReadAndWrite,
    layout: ViewLayout.Document, extra: id === requestedViewId ? { database_id: 'created' } : null,
  }));
  const f = fixture({ addPage, loadView: jest.fn(async () => child.doc), loadViewMeta });

  fireEvent.click(screen.getByLabelText('relatedSubtables.createIndependent'));
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش‌ها' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.createUnconfirmed');
  expect(readPendingSubtableCreations(f.source.data)[0]?.requestViewId).toBe(requestedViewId);
  f.unmount();

  const restored = new Y.Doc();

  Y.applyUpdate(restored, Y.encodeStateAsUpdate(f.source.doc));
  mockDatabase = restored.getMap(E.data_section).get(E.database) as YDatabase;
  mockContext = { ...mockContext, databaseDoc: restored };
  mockCandidates.mockResolvedValue({ candidates: [
    { databaseId: 'other', viewId: 'other-view', displayView: { view_id: 'other-container', name: 'سفارش‌ها' }, path: ['سفارش‌ها'] },
  ] });
  const onClose = jest.fn();

  render(<RelatedSubtableSetup onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.pendingResume' }));
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  console.log('UNCONFIRMED RECOVERY ERROR', screen.queryByRole('alert')?.textContent, 'ADD DISABLED', (screen.getByRole('button', { name: 'relatedSubtables.add' }) as HTMLButtonElement).disabled);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(addPage).toHaveBeenCalledTimes(2);
  expect(requestViewIds).toEqual([requestedViewId, requestedViewId]);
  expect(mockCandidates).toHaveBeenCalledTimes(2);
  expect(readPendingSubtableCreations(mockDatabase)).toEqual([]);
});

it('resumes a product-relation conversion after reload using the original child database', async () => {
  const child = database('created');
  const products = database('products');
  let productLoads = 0;
  const f = fixture({
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) => {
      if (options?.databaseId === 'products' && ++productLoads === 3) {
        throw new Error('temporary product load failure');
      }

      return options?.databaseId === 'products' ? products.doc : child.doc;
    }),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products', name: 'کالا' }));
  });

  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'اقلام فاکتور' } });
  await previewMigration();
  await startMigration();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.attachFailed');
  expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1);
  f.unmount();

  const restored = new Y.Doc();

  Y.applyUpdate(restored, Y.encodeStateAsUpdate(f.source.doc));
  mockDatabase = restored.getMap(E.data_section).get(E.database) as YDatabase;
  mockContext = { ...mockContext, databaseDoc: restored };
  const onClose = jest.fn();

  render(<RelatedSubtableSetup onClose={onClose} initialProductDatabaseId='products' initialName='کالا' replaceFieldId='product-link' />);
  fireEvent.click(await screen.findByRole('button', { name: 'relatedSubtables.pendingResume' }));
  await previewMigration();
  await startMigration();
  await confirmMigration();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(f.addPage).toHaveBeenCalledTimes(1);
  expect(readPendingSubtableCreations(mockDatabase)).toEqual([]);
  const [relationId] = JSON.parse(getRelatedSubtableSnapshot(mockDatabase)) as string[];

  expect(readRelatedSubtable(mockDatabase.get(K.fields).get(relationId))).toBe('created');
  expect(isRelatedSubtableLineItems(mockDatabase.get(K.fields).get(relationId))).toBe(true);
});

it('does not reattach or recreate a pending record removed while the request is in flight', async () => {
  const child = database('created');
  let resolveCreate!: (result: { database_id: string; view_id: string }) => void;
  const addPage = jest.fn(() => new Promise<{ database_id: string; view_id: string }>((resolve) => { resolveCreate = resolve; }));
  const f = fixture({ addPage, loadView: jest.fn(async () => child.doc) });

  fireEvent.click(screen.getByLabelText('relatedSubtables.createIndependent'));
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش‌ها' } });
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  await waitFor(() => expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1));
  const requestViewId = readPendingSubtableCreations(f.source.data)[0].requestViewId;

  act(() => removePendingSubtableCreation(f.source.data, requestViewId));
  await act(async () => resolveCreate({ database_id: 'created', view_id: 'created-view' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.attachFailed');
  expect(readPendingSubtableCreations(f.source.data)).toEqual([]);
  expect(f.source.fields.size).toBe(0);
  expect(child.fields.size).toBe(0);
  expect(addPage).toHaveBeenCalledTimes(1);
});

it('asks before forgetting recovery metadata and rechecks write permission', async () => {
  let allowed = false;
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, parent_view_id: 'folder', workspace_id: 'ws',
    access_level: allowed ? AccessLevel.ReadAndWrite : AccessLevel.ReadOnly,
    layout: ViewLayout.Document, extra: null,
  }));
  const f = fixture({ loadViewMeta }, {}, (source) => {
    writePendingSubtableCreation(source.data, {
      version: 1, requestViewId: 'request-1', parentViewId: 'folder', mode: 'new', name: 'سفارش',
      productDatabaseId: '', productFieldId: '',
    });
  });

  fireEvent.click(await screen.findByRole('button', { name: 'relatedSubtables.pendingForget' }));
  let confirmation = screen.getByRole('alertdialog');

  expect(within(confirmation).getByText('relatedSubtables.pendingForgetWarning')).toBeTruthy();
  fireEvent.click(within(confirmation).getByRole('button', { name: 'button.cancel' }));
  expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.pendingForget' }));
  confirmation = screen.getByRole('alertdialog');
  fireEvent.click(within(confirmation).getByRole('button', { name: 'relatedSubtables.pendingForget' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1);
  expect(f.addPage).not.toHaveBeenCalled();

  allowed = true;
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.pendingForget' }));
  confirmation = screen.getByRole('alertdialog');
  fireEvent.click(within(confirmation).getByRole('button', { name: 'relatedSubtables.pendingForget' }));
  await waitFor(() => expect(readPendingSubtableCreations(f.source.data)).toEqual([]));
  expect(f.source.fields.size).toBe(0);
  expect(f.addPage).not.toHaveBeenCalled();
});

it('blocks creation for unreadable recovery data and does not erase it if another editor repairs it', async () => {
  const f = fixture({}, {}, (source) => {
    (source.data as Y.Map<unknown>).set('hambaftPendingSubtableCreationV1:request-1', '{');
  });

  expect(screen.getByText('relatedSubtables.pendingCorruptAbout')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('relatedSubtables.createIndependent'));
  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'سفارش' } });
  expect((screen.getByRole('button', { name: 'relatedSubtables.add' })).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.pendingForgetInvalid' }));
  const confirmation = screen.getByRole('alertdialog');

  act(() => writePendingSubtableCreation(f.source.data, {
    version: 1, requestViewId: 'request-1', parentViewId: 'folder', mode: 'new', name: 'سفارش',
    productDatabaseId: '', productFieldId: '',
  }));
  fireEvent.click(within(confirmation).getByRole('button', { name: 'relatedSubtables.pendingForget' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(readPendingSubtableCreations(f.source.data)).toHaveLength(1);
  expect(f.addPage).not.toHaveBeenCalled();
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
  await previewMigration();
  await startMigration();
  await confirmMigration();

  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  const childSubtableId = Array.from(f.source.fields.keys()).find((id) => id !== 'product-link');
  const relationField = childSubtableId ? f.source.fields.get(childSubtableId) : undefined;
  const childProductFieldId = Array.from(child.fields.keys()).find((id) => id !== 'primary');
  const childProductField = childProductFieldId ? child.fields.get(childProductFieldId) : undefined;

  expect(f.addPage).toHaveBeenCalledWith('folder', {
    name: 'اقلام فاکتور', layout: ViewLayout.Grid, view_id: expect.any(String),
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
    .toEqual([FieldType.Relation, FieldType.RichText, FieldType.Number]);
});

it('fails closed without adding a field if write access is gone at submission', async () => {
  const f = fixture({ canWrite: false });

  fireEvent.click(screen.getByLabelText('relatedSubtables.existing'));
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

  fireEvent.click(screen.getByLabelText('relatedSubtables.existing'));
  expect(await screen.findByRole('option', { name: 'هزینه‌ها' })).toBeTruthy();
  chooseTarget();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.targetNotWritable');
  expect(f.source.fields.size).toBe(0);
  expect(f.target.fields.size).toBe(0);
});

it('does not create a child database when the selected product relation was retargeted', async () => {
  const f = fixture({}, { initialProductDatabaseId: 'products', initialName: 'کالا' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products', name: 'کالا' }));
  });
  const relation = f.source.fields.get('product-link') as YDatabaseField;
  const option = relation.get(K.type_option)?.get(String(FieldType.Relation)) as Y.Map<unknown>;

  option.set(K.database_id, 'different-products');
  fireEvent.click(screen.getByLabelText('relatedSubtables.createInvoiceItems'));
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(f.addPage).not.toHaveBeenCalled();
  expect(readPendingSubtableCreations(f.source.data)).toEqual([]);
});

it('does not attach a table if a loader returns a different database identity', async () => {
  const wrong = database('wrong');
  const f = fixture({ loadView: jest.fn(async () => wrong.doc) });

  fireEvent.click(screen.getByLabelText('relatedSubtables.existing'));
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

  fireEvent.click(screen.getByLabelText('relatedSubtables.createInvoiceItems'));
  await screen.findByRole('option', { name: 'هزینه‌ها' });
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
  await previewMigration();
  await startMigration();
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.attachFailed');
  expect(f.onClose).not.toHaveBeenCalled();
  expect(f.source.fields.get('product-link')?.get('hambaftRelatedSubtablePendingMigrationV1')).toBe('created');
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .not.toBe(FieldVisibility.AlwaysHidden);

  await startMigration();
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .not.toBe(FieldVisibility.AlwaysHidden);
  await confirmMigration();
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

it.each([true, false])('checks the product of an ambiguously created line item (matching=%s)', async (matchingProduct) => {
  const child = database('created');
  const childView = new Y.Map();

  childView.set(K.row_orders, new Y.Array<{ id: string; height: number }>());
  child.data.get(K.views)?.set('created-view', childView);
  const products = database('products');

  products.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'product-1', height: 0 }]);
  const invoice = new Y.Doc({ guid: 'invoice-1' });
  const invoiceRow = new Y.Map();
  const invoiceCells = new Y.Map();
  const oldRelation = new Y.Map();
  const productIds = new Y.Array<string>();

  productIds.push(['product-1']);
  oldRelation.set(K.field_type, FieldType.Relation);
  oldRelation.set(K.data, productIds);
  invoiceCells.set('product-link', oldRelation);
  invoiceRow.set(K.id, 'invoice-1');
  invoiceRow.set(K.database_id, 'source');
  invoiceRow.set(K.cells, invoiceCells);
  invoice.getMap(E.data_section).set(E.database_row, invoiceRow);
  const remoteRows = new Map<string, Y.Doc>();
  const createRow = jest.fn(async (key: string) => remoteRows.get(key) ?? new Y.Doc());
  const f = fixture({
    rowMap: { 'invoice-1': invoice }, createRow,
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
      options?.databaseId === 'products' ? products.doc : child.doc),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products', name: 'کالا' }));
    source.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'invoice-1', height: 0 }]);
  });

  mockCreateCloudRow.mockReset().mockImplementationOnce(async (intent) => {
    const remote = new Y.Doc();

    Y.applyUpdate(remote, Y.encodeStateAsUpdate(intent.rowDoc));
    if (!matchingProduct) {
      const productFieldId = Array.from(child.fields.keys()).find((id) =>
        Number(child.fields.get(id)?.get(K.type)) === FieldType.Relation &&
        parseRelationTypeOption(child.fields.get(id)).database_id === 'products');
      const childRow = remote.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
      const data = childRow.get(K.cells).get(productFieldId!)?.get(K.data) as Y.Array<string>;

      data.delete(0, data.length);
      data.push(['other-product']);
    }

    remoteRows.set(intent.rowKey, remote);
    childView.get(K.row_orders).push([{ id: intent.rowId, height: 0 }]);
    throw new Error('response lost after server commit');
  });

  fireEvent.change(screen.getByRole('textbox', { name: 'relatedSubtables.name' }), { target: { value: 'اقلام فاکتور' } });
  await previewMigration();
  await startMigration();
  if (matchingProduct) {
    await confirmMigration();
    await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  } else {
    expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.attachFailed');
    expect(f.onClose).not.toHaveBeenCalled();
    const newRelationId = Array.from(f.source.fields.keys()).find((id) => id !== 'product-link');

    expect(getRelationRowIdsFromCell(invoiceCells.get(newRelationId))).toEqual([]);
    expect(f.source.fields.get('product-link')?.get('hambaftRelatedSubtablePendingMigrationV1')).toBe('created');
  }

  expect(mockCreateCloudRow).toHaveBeenCalledTimes(1);
});

it('keeps the original column visible while only selected parents are migrated, then resumes without duplicates', async () => {
  const child = database('created');
  const childView = new Y.Map();
  const products = database('products');
  const rows: Record<string, Y.Doc> = {};
  const created = new Map<string, Y.Doc>();

  childView.set(K.row_orders, new Y.Array());
  child.data.get(K.views)?.set('created-view', childView);
  products.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'product-1', height: 0 }]);
  for (const id of ['invoice-1', 'invoice-2']) {
    const doc = new Y.Doc({ guid: id });
    const row = new Y.Map();
    const cells = new Y.Map();
    const cell = new Y.Map();
    const data = new Y.Array<string>();

    doc.getMap(E.data_section).set(E.database_row, row);
    row.set(K.id, id);
    row.set(K.database_id, 'source');
    row.set(K.cells, cells);
    cells.set('product-link', cell);
    cell.set(K.field_type, FieldType.Relation);
    cell.set(K.data, data);
    data.push(['product-1']);
    rows[id] = doc;
  }

  const f = fixture({
    rowMap: rows, createRow: jest.fn(async (key: string) => created.get(key)),
    getViewIdFromDatabaseId: jest.fn(async (id: string) => `${id}-view`),
    loadView: jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
      options?.databaseId === 'products' ? products.doc : child.doc),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products' }));
    source.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([
      { id: 'invoice-1', height: 0 }, { id: 'invoice-2', height: 0 },
    ]);
  });

  mockCreateCloudRow.mockReset().mockImplementation(async (intent) => {
    childView.get(K.row_orders).push([{ id: intent.rowId, height: 0 }]);
    created.set(intent.rowKey, intent.rowDoc);
    await intent.registerRow();
  });

  await previewMigration();
  expect(f.addPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox', { name: /invoice-2/ }));
  await startMigration();
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  expect(mockCreateCloudRow).toHaveBeenCalledTimes(1);
  expect(f.source.data.get(K.views)?.get('grid')?.get(K.field_settings)?.get('product-link')?.get(K.visibility))
    .not.toBe(FieldVisibility.AlwaysHidden);

  f.unmount();
  const onClose = jest.fn();

  render(<RelatedSubtableSetup onClose={onClose} initialProductDatabaseId='products' initialName='کالا' replaceFieldId='product-link' />);
  fireEvent.click(await screen.findByRole('button', { name: 'relatedSubtables.pendingResume' }));
  await previewMigration();
  expect((screen.getByRole('checkbox', { name: /invoice-1/ }) as HTMLInputElement).disabled).toBe(true);
  await startMigration();
  await confirmMigration();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(mockCreateCloudRow).toHaveBeenCalledTimes(2);
  expect(f.addPage).toHaveBeenCalledTimes(1);
});

it('does not create a child database when the preview becomes stale', async () => {
  const products = database('products');
  const sourceRow = new Y.Doc();
  const row = new Y.Map();
  const cells = new Y.Map();
  const cell = new Y.Map();
  const data = new Y.Array<string>();

  products.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'p1', height: 0 }, { id: 'p2', height: 0 }]);
  sourceRow.getMap(E.data_section).set(E.database_row, row);
  row.set(K.id, 'invoice');
  row.set(K.database_id, 'source');
  row.set(K.cells, cells);
  cells.set('product-link', cell);
  cell.set(K.field_type, FieldType.Relation);
  cell.set(K.data, data);
  data.push(['p1']);
  const f = fixture({
    rowMap: { invoice: sourceRow }, getViewIdFromDatabaseId: jest.fn(async () => 'products-view'),
    loadView: jest.fn(async () => products.doc),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products' }));
    source.data.get(K.views)?.get('grid')?.get(K.row_orders)?.push([{ id: 'invoice', height: 0 }]);
  });

  await previewMigration();
  data.delete(0, 1);
  data.push(['p2']);
  await startMigration();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(f.addPage).not.toHaveBeenCalled();
  expect(f.source.fields.size).toBe(1);
});

it('does not preview product data when read access is unconfirmed', async () => {
  const products = database('products');
  const loadView = jest.fn(async () => products.doc);
  const f = fixture({
    getViewIdFromDatabaseId: jest.fn(async () => 'products-view'),
    loadView,
    loadViewMeta: jest.fn(async (id: string) => ({
      view_id: id, access_level: id === 'source-view' ? AccessLevel.ReadAndWrite : undefined,
    })),
  }, { initialProductDatabaseId: 'products', initialName: 'کالا', replaceFieldId: 'product-link' }, (source) => {
    source.fields.set('product-link', createRelationField('product-link', { database_id: 'products' }));
  });

  fireEvent.click(screen.getByRole('button', { name: 'subtableMigration.preview' }));
  expect((await screen.findByRole('alert')).textContent).toBe('subtableMigration.previewFailed');
  expect(f.addPage).not.toHaveBeenCalled();
  expect(loadView).not.toHaveBeenCalled();
});

it('loads catalog fields on request and saves the selected mapping to the child', async () => {
  const products = database('products');
  const child = database('created');
  const name = new Y.Map();
  const price = new Y.Map();
  name.set(K.id, 'name');
  name.set(K.name, 'نام کالا');
  name.set(K.type, FieldType.RichText);
  price.set(K.id, 'price');
  price.set(K.name, 'قیمت');
  price.set(K.type, FieldType.Number);
  products.fields.set('name', name);
  products.fields.set('price', price);
  const loadView = jest.fn(async (_id: string, _a: unknown, _b: unknown, options?: { databaseId?: string }) =>
    options?.databaseId === 'products' ? products.doc : child.doc);
  const f = fixture({ getViewIdFromDatabaseId: jest.fn(async () => 'products-view'), loadView },
    { initialProductDatabaseId: 'products', initialName: 'اقلام', replaceFieldId: 'product-link' }, (source) => {
      source.fields.set('product-link', createRelationField('product-link', { database_id: 'products' }));
    });

  expect(loadView).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'invoiceItems.catalogMapping' }));
  expect(await screen.findAllByRole('option', { name: 'نام کالا' }, { timeout: 15000 })).toHaveLength(2);
  expect(screen.getAllByRole('option', { name: 'قیمت' })).toHaveLength(1);
  expect(loadView).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole('combobox', { name: 'invoiceItems.description' }), { target: { value: 'name' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'relatedSubtables.lineItemUnitPrice' }), { target: { value: 'price' } });
  await previewMigration();
  await startMigration();
  await confirmMigration();
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1));
  const productField = Array.from(child.fields.values()).find((field) => readInvoiceCatalogMapping(field));
  expect(readInvoiceCatalogMapping(productField)).toMatchObject({
    databaseId: 'products', fields: { description: { source: 'name' }, unitPrice: { source: 'price' } },
  });
});
