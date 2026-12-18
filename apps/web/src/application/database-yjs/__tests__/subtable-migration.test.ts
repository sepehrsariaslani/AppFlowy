import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { RELATED_SUBTABLE_PENDING_MIGRATION_KEY } from '@/application/database-yjs/related-subtables';
import { type YDatabase, type YDatabaseField, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { migrationPreviewIdentity, previewSubtableMigration, readMigrationCheckpoint, writeMigrationCheckpoint } from '../subtable-migration';

function fixture() {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map<YDatabaseField>();
  const view = new Y.Map();
  const orders = new Y.Array<{ id: string; is_deleted?: boolean }>();
  const views = new Y.Map();
  const rows = new Map<string, Y.Doc>();

  doc.getMap(E.data_section).set(E.database, database);
  database.set(K.id, 'source');
  database.set(K.fields, fields);
  database.set(K.views, views);
  views.set('view', view);
  view.set(K.row_orders, orders);
  fields.set('legacy', createRelationField('legacy', { database_id: 'products' }));
  (fields.get('legacy') as Y.Map<unknown>).set(RELATED_SUBTABLE_PENDING_MIGRATION_KEY, 'child');

  function addRow(id: string, ids: string[], type = FieldType.Relation) {
    const rowDoc = new Y.Doc({ guid: id });
    const row = new Y.Map();
    const cells = new Y.Map();
    const cell = new Y.Map();
    const data = new Y.Array<string>();

    rowDoc.getMap(E.data_section).set(E.database_row, row);
    row.set(K.id, id);
    row.set(K.database_id, 'source');
    row.set(K.cells, cells);
    cells.set('legacy', cell);
    cell.set(K.field_type, type);
    cell.set(K.data, data);
    data.push(ids);
    orders.push([{ id }]);
    rows.set(id, rowDoc);
    return data;
  }

  const preview = () => previewSubtableMigration({
    database, fieldId: 'legacy', productIds: new Set(['p1', 'p2']),
    loadRow: async (id) => rows.get(id), assertCurrent: () => undefined,
  });

  return { doc, database, fields, orders, rows, addRow, preview };
}

it('previews live rows without modifying the source and reports missing or ambiguous links', async () => {
  const f = fixture();

  f.addRow('a', ['p1', 'p2']);
  f.addRow('b', ['missing']);
  f.addRow('c', ['p1', 'p1']);
  f.addRow('d', ['p1'], FieldType.Media);
  f.orders.push([{ id: 'deleted', is_deleted: true }, { id: 'unavailable' }]);
  const before = Y.encodeStateAsUpdate(f.doc);
  const result = await f.preview();

  expect(result.rows.map(({ ownerId, issue }) => [ownerId, issue])).toEqual([
    ['a', undefined], ['b', 'missing-product'], ['c', 'invalid-relation'],
    ['d', 'invalid-relation'], ['unavailable', 'row-unavailable'],
  ]);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
});

it('detects changed or unreadable checkpoints after a reload', async () => {
  const f = fixture();
  const data = f.addRow('a', ['p1']);
  const field = f.fields.get('legacy')!;

  writeMigrationCheckpoint(field, 'source', 'legacy', 'child', 'a', ['p1'], 'complete');
  expect(readMigrationCheckpoint(field, 'a')).toMatchObject({ destinationId: 'child', status: 'complete',
    items: [{ productId: 'p1', childId: expect.any(String) }] });
  expect((await f.preview()).rows[0].completed).toBe(true);
  data.delete(0, 1);
  data.push(['p2']);
  expect((await f.preview()).rows[0].issue).toBe('checkpoint-conflict');
  (field as Y.Map<unknown>).set('hambaftSubtableMigrationCheckpointV1:a', '{');
  expect((await f.preview()).rows[0].issue).toBe('checkpoint-conflict');
});

it('rejects a checkpoint for a different destination or child identity', async () => {
  const f = fixture();
  const field = f.fields.get('legacy')!;

  f.addRow('a', ['p1']);
  writeMigrationCheckpoint(field, 'source', 'legacy', 'other-child', 'a', ['p1'], 'pending');
  expect((await f.preview()).rows[0].issue).toBe('checkpoint-conflict');
  writeMigrationCheckpoint(field, 'source', 'legacy', 'child', 'a', ['p1'], 'pending');
  const checkpoint = readMigrationCheckpoint(field, 'a')!;

  checkpoint.items[0].childId = 'different';
  (field as Y.Map<unknown>).set('hambaftSubtableMigrationCheckpointV1:a', JSON.stringify(checkpoint));
  expect((await f.preview()).rows[0].issue).toBe('checkpoint-conflict');
});

it('rejects membership changes while rows are being read', async () => {
  const f = fixture();

  f.addRow('a', ['p1']);
  await expect(previewSubtableMigration({
    database: f.database, fieldId: 'legacy', productIds: new Set(['p1']),
    loadRow: async (id) => {
      f.orders.push([{ id: 'b' }]);
      return f.rows.get(id);
    },
    assertCurrent: () => undefined,
  })).rejects.toThrow('Migration membership changed');
});

it('changes preview identity when source links change, without treating checkpoints as source edits', async () => {
  const f = fixture();
  const data = f.addRow('a', ['p1']);
  const before = migrationPreviewIdentity(await f.preview());

  writeMigrationCheckpoint(f.fields.get('legacy')!, 'source', 'legacy', 'child', 'a', ['p1'], 'pending');
  expect(migrationPreviewIdentity(await f.preview())).toBe(before);
  expect((await f.preview()).rows[0].completed).toBe(false);
  data.delete(0, 1);
  data.push(['p2']);
  expect(migrationPreviewIdentity(await f.preview())).not.toBe(before);
});
