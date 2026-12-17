import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { RelationLimit } from '@/application/database-yjs/fields/relation/relation.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import type { YDatabase, YDatabaseField } from '@/application/types';
import { YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { ensureChildTableSchema } from '../child-table-schema';

function fixture() {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const views = new Y.Map();
  const view = new Y.Map();
  const orders = new Y.Array<{ id: string }>();
  const settings = new Y.Map();
  const primary = new Y.Map() as YDatabaseField;
  const primarySetting = new Y.Map();

  primary.set(K.id, 'primary');
  primary.set(K.name, 'Name');
  primary.set(K.type, FieldType.RichText);
  primary.set(K.is_primary, true);
  fields.set('primary', primary);
  orders.push([{ id: 'primary' }]);
  settings.set('primary', primarySetting);
  view.set(K.field_orders, orders);
  view.set(K.field_settings, settings);
  views.set('grid', view);
  database.set(K.id, 'line-items');
  database.set(K.fields, fields);
  database.set(K.views, views);
  doc.getMap(E.data_section).set(E.database, database);
  return { doc, database, fields, orders, settings, view };
}

const ids = { product: 'product-field', quantity: 'quantity-field', unitPrice: 'unit-price-field' };
const labels = { product: 'کالا', quantity: 'تعداد', unitPrice: 'قیمت واحد' };

it('adds editable product, quantity, and price fields first while retaining the primary field hidden', () => {
  const f = fixture();

  f.doc.transact(() => ensureChildTableSchema(f.database, 'products', ids, labels));

  expect(f.orders.toArray().map(({ id }) => id)).toEqual([
    ids.product, ids.quantity, ids.unitPrice, 'primary',
  ]);
  expect(f.settings.get('primary')?.get(K.visibility)).toBe(FieldVisibility.AlwaysHidden);
  expect(f.fields.get(ids.product)?.get(K.type)).toBe(FieldType.Relation);
  expect((f.fields.get(ids.product)?.get(K.type_option)?.get(String(FieldType.Relation)) as Y.Map<unknown>).get(K.database_id))
    .toBe('products');
  expect((f.fields.get(ids.product)?.get(K.type_option)?.get(String(FieldType.Relation)) as Y.Map<unknown>).get(K.source_limit))
    .toBe(RelationLimit.OneOnly);
  expect(f.fields.get(ids.quantity)?.get(K.type)).toBe(FieldType.Number);
  expect(f.fields.get(ids.unitPrice)?.get(K.type)).toBe(FieldType.Number);
});

it('is safe to retry after an interrupted schema setup without duplicating fields or order entries', () => {
  const f = fixture();

  f.doc.transact(() => {
    ensureChildTableSchema(f.database, 'products', ids, labels);
    ensureChildTableSchema(f.database, 'products', ids, labels);
  });

  expect(f.fields.size).toBe(4);
  expect(f.orders.toArray().map(({ id }) => id)).toEqual([
    ids.product, ids.quantity, ids.unitPrice, 'primary',
  ]);
});

it('preserves a user-customized column order and visibility on retry', () => {
  const f = fixture();

  f.doc.transact(() => ensureChildTableSchema(f.database, 'products', ids, labels));
  f.doc.transact(() => {
    f.orders.delete(0, f.orders.length);
    f.orders.insert(0, [ids.unitPrice, ids.product, 'primary', ids.quantity].map((id) => ({ id })));
    f.settings.get('primary')?.set(K.visibility, FieldVisibility.AlwaysShown);
    ensureChildTableSchema(f.database, 'products', ids, labels);
  });

  expect(f.orders.toArray().map(({ id }) => id)).toEqual([ids.unitPrice, ids.product, 'primary', ids.quantity]);
  expect(f.settings.get('primary')?.get(K.visibility)).toBe(FieldVisibility.AlwaysShown);
});

it('refuses to reuse a stable field id for a different product database', () => {
  const f = fixture();
  f.fields.set(ids.product, createRelationField(ids.product, { database_id: 'other-products' }));

  expect(() => f.doc.transact(() => ensureChildTableSchema(f.database, 'products', ids, labels))).toThrow(
    'Child table relation target changed'
  );
});

it('creates field settings when a view is missing them so the required name stays hidden', () => {
  const f = fixture();

  f.view.delete(K.field_settings);
  f.doc.transact(() => ensureChildTableSchema(f.database, 'products', ids, labels));

  expect(f.view.get(K.field_settings)?.get('primary')?.get(K.visibility)).toBe(FieldVisibility.AlwaysHidden);
});
