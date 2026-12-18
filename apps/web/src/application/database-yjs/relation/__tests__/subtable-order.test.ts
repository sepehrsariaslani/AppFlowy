import * as Y from 'yjs';

import { type YDatabase, YjsDatabaseKey as K } from '@/application/types';

import { orderSubtableRowIds } from '../row-orders';

it('prints independent items in stored order, excluding deleted and unlinked rows', () => {
  const doc = new Y.Doc();
  const database = doc.getMap('database') as YDatabase;
  const views = new Y.Map();
  const inline = new Y.Map();
  const orders = new Y.Array<{ id: string; is_deleted?: boolean }>();

  database.set(K.views, views);
  views.set('inline', inline);
  inline.set(K.is_inline, true);
  inline.set(K.row_orders, orders);
  orders.push([{ id: 'b' }, { id: 'deleted', is_deleted: true }, { id: 'a' }, { id: 'other' }]);

  expect(orderSubtableRowIds(database, 'inline', ['a', 'deleted', 'b', 'a', 'missing'])).toEqual(['b', 'a']);
  orders.delete(0, orders.length);
  orders.push([{ id: 'a' }, { id: 'b' }]);
  expect(orderSubtableRowIds(database, 'inline', ['b', 'a'])).toEqual(['a', 'b']);
  doc.destroy();
});
