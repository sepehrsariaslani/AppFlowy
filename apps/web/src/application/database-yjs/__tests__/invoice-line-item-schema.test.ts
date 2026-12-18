import * as Y from 'yjs';

import { CalculationType, FieldType } from '@/application/database-yjs/database.type';
import { evaluateFormulaCell } from '@/application/database-yjs/fields/formula/evaluate';
import { readFormulaSchema } from '@/application/database-yjs/fields/formula/schema';
import { type YDatabase, type YDatabaseCell, type YDatabaseRow, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { ensureInvoiceLineItemSchema, ensureInvoiceTotalField, invoiceLineItemSchemaIds } from '../invoice-line-item-schema';

function fixture() {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const views = new Y.Map();
  const view = new Y.Map();
  const orders = new Y.Array<{ id: string }>();
  const primary = new Y.Map();
  const ids = invoiceLineItemSchemaIds('items', 'catalog');

  doc.getMap(E.data_section).set(E.database, database);
  database.set(K.id, 'items');
  database.set(K.fields, fields);
  database.set(K.views, views);
  primary.set(K.id, 'primary');
  primary.set(K.type, FieldType.RichText);
  primary.set(K.is_primary, true);
  fields.set('primary', primary);
  views.set('view', view);
  view.set(K.field_orders, orders);
  orders.push([{ id: 'primary' }]);

  const labels = {
    product: 'Product', quantity: 'Quantity', unitPrice: 'Price', description: 'Description',
    unit: 'Unit', percentDiscount: 'Percentage discount', discount: 'Discount', amount: 'Amount',
  };
  const setup = () => doc.transact(() => ensureInvoiceLineItemSchema(database, 'products', ids, labels));
  return { doc, database, fields, orders, ids, setup };
}

function amount(f: ReturnType<typeof fixture>, quantity: string, price: string, discount: string, percent: boolean) {
  const doc = new Y.Doc();
  const row = new Y.Map() as YDatabaseRow;
  const cells = new Y.Map();
  const values: Array<[string, FieldType, string]> = [
    [f.ids.quantity, FieldType.Number, quantity],
    [f.ids.unitPrice, FieldType.Number, price],
    [f.ids.discount, FieldType.Number, discount],
    [f.ids.percentDiscount, FieldType.Checkbox, percent ? 'Yes' : 'No'],
  ];

  doc.getMap('root').set('row', row);
  row.set(K.id, 'row');
  row.set(K.cells, cells);
  values.forEach(([id, type, value]) => {
    const cell = new Y.Map() as YDatabaseCell;
    cells.set(id, cell);
    cell.set(K.field_type, type);
    cell.set(K.data, value);
  });
  const result = evaluateFormulaCell({
    schema: readFormulaSchema(f.database.get(K.fields)), field: f.fields.get(f.ids.amount),
    fieldId: f.ids.amount, row, rowId: 'row',
  });
  doc.destroy();
  return result;
}

it('creates stable, ordered invoice fields and preserves user edits on retry', () => {
  const f = fixture();
  f.setup();
  expect(f.orders.toArray().map(({ id }) => id)).toEqual([
    f.ids.product, f.ids.description, f.ids.quantity, f.ids.unit, f.ids.unitPrice,
    f.ids.percentDiscount, f.ids.discount, f.ids.amount, 'primary',
  ]);
  f.fields.get(f.ids.amount).set(K.name, 'Custom amount');
  f.setup();
  expect(f.fields.get(f.ids.amount).get(K.name)).toBe('Custom amount');
  expect(f.fields.size).toBe(9);
  expect(f.orders.length).toBe(9);
  f.doc.destroy();
});

it('calculates fixed and percentage discounts and rejects invalid amounts', () => {
  const f = fixture();
  f.setup();
  expect(amount(f, '2', '100', '10', false).rawNumeric).toBe(190);
  expect(amount(f, '2', '100', '10', true).rawNumeric).toBe(180);
  expect(amount(f, '2', '100', '101', true).rawNumeric).toBeUndefined();
  expect(amount(f, '2', '100', '201', false).rawNumeric).toBeUndefined();
  expect(amount(f, '-1', '100', '0', false).rawNumeric).toBeUndefined();
  expect(amount(f, '', '100', '0', false).rawNumeric).toBeUndefined();
  expect(amount(f, '2', '100', '', false).rawNumeric).toBe(200);
  expect(amount(f, '3', '0.335', '0', false).rawNumeric).toBe(1.01);
  f.doc.destroy();
});

it('creates an idempotent sum rollup for the invoice relation', () => {
  const f = fixture();
  f.setup();
  f.doc.transact(() => ensureInvoiceTotalField(f.database, f.ids.product, f.ids.amount, 'Total'));
  const totals = Array.from(f.fields.values()).filter((field) => field.get('hambaftInvoiceTotalV1') === 'v1');
  expect(totals).toHaveLength(1);
  const options = totals[0].get(K.type_option).get(String(FieldType.Rollup));
  expect(options.get(K.relation_field_id)).toBe(f.ids.product);
  expect(options.get(K.target_field_id)).toBe(f.ids.amount);
  expect(options.get(K.calculation_type)).toBe(CalculationType.Sum);
  f.doc.transact(() => ensureInvoiceTotalField(f.database, f.ids.product, f.ids.amount, 'Other'));
  expect(totals[0].get(K.name)).toBe('Total');
  f.doc.destroy();
});

it('rejects conflicting field identities before changing the schema', () => {
  const f = fixture();
  const conflict = new Y.Map();
  conflict.set(K.type, FieldType.Number);
  f.fields.set(f.ids.amount, conflict);
  expect(f.setup).toThrow('Invoice line item field identity conflicts');
  expect(f.fields.size).toBe(2);
  f.doc.destroy();
});
