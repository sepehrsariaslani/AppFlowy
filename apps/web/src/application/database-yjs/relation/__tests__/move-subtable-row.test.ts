import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { markRelatedSubtable, markRelatedSubtableIndependent } from '@/application/database-yjs/related-subtables';
import { type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { moveIndependentSubtableRow } from '../move-subtable-row';
import { orderSubtableRowIds } from '../row-orders';

function fixture() {
  const docs: YDoc[] = [];
  const doc = () => { const result = new Y.Doc() as YDoc; docs.push(result); return result; };
  const database = (id: string) => {
    const result = doc();
    const db = new Y.Map() as YDatabase;
    result.getMap(E.data_section).set(E.database, db);
    db.set(K.id, id);
    db.set(K.fields, new Y.Map());
    db.set(K.views, new Y.Map());
    const view = new Y.Map();
    const orders = new Y.Array<{ id: string; is_deleted?: boolean; height?: number }>();
    view.set(K.is_inline, true);
    view.set(K.row_orders, orders);
    db.get(K.views).set('inline', view);
    return { doc: result, db, orders };
  };
  const source = database('source');
  const target = database('target');
  source.orders.push([{ id: 'parent' }, { id: 'other-parent' }]);
  target.orders.push([{ id: 'a', height: 42 }, { id: 'other' }, { id: 'b' }, { id: 'c' }, { id: 'deleted', is_deleted: true }]);
  const relation = createRelationField('items', { database_id: 'target', is_two_way: true, reciprocal_field_id: 'owner' });
  markRelatedSubtable(relation, 'target');
  markRelatedSubtableIndependent(relation);
  source.db.get(K.fields).set('items', relation);
  target.db.get(K.fields).set('owner', createRelationField('owner', {
    database_id: 'source', is_two_way: true, reciprocal_field_id: 'items',
  }));
  const row = (id: string, databaseId: string, field: string, values: string[]) => {
    const result = doc();
    const data = new Y.Map() as YDatabaseRow;
    const cells = new Y.Map();
    const cell = new Y.Map();
    result.getMap(E.data_section).set(E.database_row, data);
    data.set(K.id, id);
    data.set(K.database_id, databaseId);
    data.set(K.cells, cells);
    cells.set(field, cell);
    cell.set(K.field_type, FieldType.Relation);
    cell.set(K.data, values);
    return result;
  };
  const linked = ['c', 'a', 'b', 'deleted'];
  const parent = row('parent', 'source', 'items', linked);
  const rows = Object.fromEntries(['a', 'b', 'c', 'other'].map((id) => [id, row(id, 'target', 'owner', [id === 'other' ? 'other-parent' : 'parent'])]));
  const move = (rowId: string, direction: 'up' | 'down') => moveIndependentSubtableRow({
    sourceDoc: source.doc, sourceRowDoc: parent, sourceRowId: 'parent', fieldId: 'items',
    targetDoc: target.doc, targetRows: rows, rowId, direction,
  });
  return { source, target, parent, rows, linked, move, close: () => docs.forEach((item) => item.destroy()) };
}

it('moves owned items in saved order while retaining other rows and metadata', () => {
  const f = fixture();
  try {
    f.move('b', 'up');
    expect(orderSubtableRowIds(f.target.db, 'inline', f.linked)).toEqual(['b', 'a', 'c']);
    expect(f.target.orders.toArray().map((entry) => entry.id)).toEqual(['b', 'a', 'other', 'c', 'deleted']);
    expect(f.target.orders.toArray().find((entry) => entry.id === 'a')?.height).toBe(42);
    f.move('b', 'down');
    expect(orderSubtableRowIds(f.target.db, 'inline', f.linked)).toEqual(['a', 'b', 'c']);
  } finally { f.close(); }
});

it('refuses to move items owned by another parent or missing from the source', () => {
  const f = fixture();
  try {
    const row = f.rows.b.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
    row.get(K.cells).get('owner')!.set(K.data, ['other-parent']);
    const before = f.target.orders.toArray();
    expect(() => f.move('a', 'down')).toThrow('Subtable order is unavailable');
    expect(() => f.move('other', 'up')).toThrow('Subtable order is unavailable');
    expect(f.target.orders.toArray()).toEqual(before);
  } finally { f.close(); }
});

it('refuses ambiguous or missing inline order and deleted parents', () => {
  const f = fixture();
  try {
    f.target.orders.push([{ id: 'b' }]);
    expect(() => f.move('a', 'down')).toThrow('Subtable order is unavailable');
    f.target.orders.delete(f.target.orders.length - 1);
    f.source.orders.delete(0, 1);
    expect(() => f.move('a', 'down')).toThrow('Subtable order is unavailable');
  } finally { f.close(); }
});
