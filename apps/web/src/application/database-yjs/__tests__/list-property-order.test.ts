import * as Y from 'yjs';

import { moveListProperty } from '@/application/database-yjs/list-property-order';
import { DatabaseViewLayout, YjsDatabaseKey, type YDatabase, type YDatabaseView } from '@/application/types';

function fixture() {
  const doc = new Y.Doc();
  const view = doc.getMap('list') as YDatabaseView;
  const database = doc.getMap('database') as YDatabase;
  const fields = new Y.Map();
  const orders = new Y.Array<{ id: string }>();
  const ids = ['title', 'owner', 'due', 'status'];

  view.set(YjsDatabaseKey.layout, DatabaseViewLayout.List);
  view.set(YjsDatabaseKey.field_orders, orders);
  database.set(YjsDatabaseKey.fields, fields);
  orders.push(ids.map((id) => ({ id })));
  ids.forEach((id) => {
    const field = new Y.Map();
    field.set(YjsDatabaseKey.is_primary, id === 'title');
    field.set(YjsDatabaseKey.name, id);
    fields.set(id, field);
  });
  return { doc, view, database, orders, fields };
}

it('moves one live field order in the existing List without changing its schema', () => {
  const { doc, view, database, orders, fields } = fixture();
  const originalFields = fields.toJSON();

  doc.transact(() => { expect(moveListProperty(view, database, 'due', -1)).toBe(true); });
  expect(orders.toArray().map(({ id }) => id)).toEqual(['title', 'due', 'owner', 'status']);
  expect(view.get(YjsDatabaseKey.field_orders)).toBe(orders);
  expect(fields.toJSON()).toEqual(originalFields);
  doc.transact(() => { expect(moveListProperty(view, database, 'due', 1)).toBe(true); });
  expect(orders.toArray().map(({ id }) => id)).toEqual(['title', 'owner', 'due', 'status']);
});

it('does not move the title, cross the title, or guess an adjacent deleted or duplicate field', () => {
  const { view, database, orders, fields } = fixture();
  expect(moveListProperty(view, database, 'title', 1)).toBe(false);
  expect(moveListProperty(view, database, 'owner', -1)).toBe(false);
  expect(moveListProperty(view, database, 'status', 1)).toBe(false);
  expect(moveListProperty(view, database, 'unknown', 1)).toBe(false);
  fields.delete('due');
  expect(moveListProperty(view, database, 'owner', 1)).toBe(false);
  orders.push([{ id: 'owner' }]);
  expect(moveListProperty(view, database, 'owner', -1)).toBe(false);
  view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Grid);
  expect(moveListProperty(view, database, 'owner', 1)).toBe(false);
  expect(orders.toArray().map(({ id }) => id)).toEqual(['title', 'owner', 'due', 'status', 'owner']);
});
