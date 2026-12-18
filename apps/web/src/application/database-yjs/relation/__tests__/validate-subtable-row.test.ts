import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { markRelatedSubtable, markRelatedSubtableIndependent } from '@/application/database-yjs/related-subtables';
import { markDatabaseHistoryDocumentImmutable } from '@/application/database-yjs/immutable';
import { type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { assertSubtableRowAction } from '../validate-subtable-row';

function fixture(owned = true) {
  const docs: YDoc[] = [];
  const doc = () => { const result = new Y.Doc() as YDoc; docs.push(result); return result; };
  const database = (id: string, ids: string[]) => {
    const result = doc();
    const db = new Y.Map() as YDatabase;
    const view = new Y.Map();
    const orders = new Y.Array<{ id: string; is_deleted?: boolean }>();

    result.getMap(E.data_section).set(E.database, db);
    db.set(K.id, id);
    db.set(K.fields, new Y.Map());
    db.set(K.views, new Y.Map());
    view.set(K.is_inline, true);
    orders.push(ids.map((rowId) => ({ id: rowId })));
    view.set(K.row_orders, orders);
    db.get(K.views).set('view', view);
    return { doc: result, db, orders };
  };
  const source = database('source', ['parent']);
  const target = database('target', ['child', 'other']);
  const field = createRelationField('items', {
    database_id: 'target', is_two_way: owned, reciprocal_field_id: owned ? 'owner' : undefined,
  });

  markRelatedSubtable(field, 'target');
  if (owned) markRelatedSubtableIndependent(field);
  source.db.get(K.fields).set('items', field);
  target.db.get(K.fields).set('owner', createRelationField('owner', {
    database_id: 'source', is_two_way: true, reciprocal_field_id: 'items',
  }));
  const row = (id: string, databaseId: string, fieldId: string, values: string[]) => {
    const result = doc();
    const data = new Y.Map() as YDatabaseRow;
    const cells = new Y.Map();
    const cell = new Y.Map();

    result.getMap(E.data_section).set(E.database_row, data);
    data.set(K.id, id);
    data.set(K.database_id, databaseId);
    data.set(K.cells, cells);
    cells.set(fieldId, cell);
    cell.set(K.field_type, FieldType.Relation);
    cell.set(K.data, values);
    return result;
  };
  const parent = row('parent', 'source', 'items', ['child']);
  const child = row('child', 'target', 'owner', ['parent']);
  const args = { sourceDoc: source.doc, sourceRowDoc: parent, sourceRowId: 'parent', fieldId: 'items',
    targetDoc: target.doc, targetRowDoc: child, rowId: 'child', mode: owned ? 'owned' as const : 'linked' as const };

  return { source, target, parent, child, field, args, close: () => docs.forEach((item) => item.destroy()) };
}

it('allows removal of an owned row only with its exact reciprocal owner', () => {
  const f = fixture();
  try {
    expect(() => assertSubtableRowAction(f.args)).not.toThrow();
    const row = f.child.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
    row.get(K.cells).get('owner')!.set(K.data, ['another-parent']);
    expect(() => assertSubtableRowAction(f.args)).toThrow();
    row.get(K.cells).get('owner')!.set(K.data, ['parent', 'another-parent']);
    expect(() => assertSubtableRowAction(f.args)).toThrow();
  } finally { f.close(); }
});

it('allows shared unlinking while rejecting unlinked, deleted, retargeted and historical rows', () => {
  const f = fixture(false);
  try {
    expect(() => assertSubtableRowAction(f.args)).not.toThrow();
    expect(() => assertSubtableRowAction({ ...f.args, rowId: 'other' })).toThrow();
    f.target.orders.delete(0, 1);
    f.target.orders.insert(0, [{ id: 'child', is_deleted: true }]);
    expect(() => assertSubtableRowAction(f.args)).toThrow();
    f.target.orders.delete(0, 1);
    f.target.orders.insert(0, [{ id: 'child' }]);
    markRelatedSubtable(f.field, 'different');
    expect(() => assertSubtableRowAction(f.args)).toThrow();
    markRelatedSubtable(f.field, 'target');
    markDatabaseHistoryDocumentImmutable(f.target.doc);
    expect(() => assertSubtableRowAction(f.args)).toThrow();
  } finally { f.close(); }
});
