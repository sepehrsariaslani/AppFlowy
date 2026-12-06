import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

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

function fixture(override: Record<string, unknown> = {}) {
  const source = database('source');
  const target = database('expense');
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
  render(<RelatedSubtableSetup onClose={onClose} />);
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
  expect(f.addPage).toHaveBeenCalledWith('folder', { name: 'سفارش‌ها', layout: ViewLayout.Grid });
  const [id] = JSON.parse(getRelatedSubtableSnapshot(f.source.data)) as string[];
  expect(readRelatedSubtable(f.source.data.get(K.fields).get(id))).toBe('created');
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
