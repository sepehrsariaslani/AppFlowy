import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { type YDatabase, type YDatabaseCell, type YDatabaseField, type YDatabaseRow, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import {
  loadInvoiceCatalogValues, planInvoiceCatalogCopy, readInvoiceCatalogMapping, readInvoiceCatalogValues,
  writeInvoiceCatalogMapping, writeInvoiceCatalogSnapshot,
} from '../invoice-catalog-mapping';
import { ensureInvoiceLineItemSchema, invoiceLineItemSchemaIds } from '../invoice-line-item-schema';

function fixture() {
  const doc = new Y.Doc();
  const catalog = new Y.Map() as YDatabase;
  const fields = new Y.Map<YDatabaseField>();
  doc.getMap('root').set('catalog', catalog);
  catalog.set(K.id, 'catalog');
  catalog.set(K.fields, fields);
  for (const [id, type] of [['name', FieldType.RichText], ['price', FieldType.Number]] as const) {
    const field = new Y.Map() as YDatabaseField;
    fields.set(id, field);
    field.set(K.id, id);
    field.set(K.type, type);
  }
  const child = new Y.Map() as YDatabase;
  doc.getMap('root').set('child', child);
  child.set(K.id, 'child');
  child.set(K.fields, new Y.Map());
  child.set(K.views, new Y.Map());
  const ids = invoiceLineItemSchemaIds('child', 'catalog-relation');
  ensureInvoiceLineItemSchema(child, 'catalog', ids, {
    product: 'Product', quantity: 'Quantity', unitPrice: 'Price', description: 'Description',
    unit: 'Unit', percentDiscount: 'Percentage', discount: 'Discount', amount: 'Amount',
  });
  const productField = child.get(K.fields).get(ids.product);
  writeInvoiceCatalogMapping(productField, catalog, ids, { description: 'name', unitPrice: 'price' });
  const mapping = readInvoiceCatalogMapping(productField)!;
  const catalogRow = new Y.Map() as YDatabaseRow;
  const invoiceRow = new Y.Map() as YDatabaseRow;
  doc.getMap('root').set('catalogRow', catalogRow);
  doc.getMap('root').set('invoiceRow', invoiceRow);
  catalogRow.set(K.id, 'product');
  catalogRow.set(K.database_id, 'catalog');
  catalogRow.set(K.cells, new Y.Map());
  invoiceRow.set(K.cells, new Y.Map());
  const put = (row: YDatabaseRow, id: string, type: FieldType, value: string) => {
    const cell = new Y.Map() as YDatabaseCell;
    row.get(K.cells).set(id, cell);
    cell.set(K.field_type, type);
    cell.set(K.data, value);
  };
  put(catalogRow, 'name', FieldType.RichText, 'Product A');
  put(catalogRow, 'price', FieldType.Number, '125.50');
  return { doc, catalog, child, ids, mapping, catalogRow, invoiceRow, put };
}

it('copies raw catalog values once and preserves manual edits when changing products', () => {
  const f = fixture();
  const values = readInvoiceCatalogValues(f.mapping, f.catalog, f.catalogRow);
  expect(values).toEqual({ [f.ids.description]: 'Product A', [f.ids.unitPrice]: '125.50' });
  const first = planInvoiceCatalogCopy(f.invoiceRow, values, f.child, 'product');
  expect(first.writes).toHaveLength(2);
  first.writes.forEach(({ fieldId, type, value }) => f.put(f.invoiceRow, fieldId, type, value));
  writeInvoiceCatalogSnapshot(f.invoiceRow, first.snapshot);
  f.put(f.invoiceRow, f.ids.unitPrice, FieldType.Number, '99');
  const next = planInvoiceCatalogCopy(f.invoiceRow, {
    [f.ids.description]: 'Product B', [f.ids.unitPrice]: '200',
  }, f.child, 'other-product');
  expect(next.writes).toEqual([{ fieldId: f.ids.description, type: FieldType.RichText, value: 'Product B' }]);
  expect(next.snapshot.values[f.ids.unitPrice]).toBeUndefined();
  f.doc.destroy();
});

it('rejects invalid prices, changed catalog identity and unrelated destination fields', () => {
  const f = fixture();
  f.put(f.catalogRow, 'price', FieldType.Number, '-12');
  expect(() => readInvoiceCatalogValues(f.mapping, f.catalog, f.catalogRow)).toThrow('Invalid catalog price');
  f.catalogRow.set(K.database_id, 'other');
  expect(() => readInvoiceCatalogValues(f.mapping, f.catalog, f.catalogRow)).toThrow('Catalog row identity changed');
  expect(() => planInvoiceCatalogCopy(f.invoiceRow, { [f.ids.quantity]: '3' }, f.child, 'product')).toThrow('Invoice field changed');
  f.doc.destroy();
});

it('resets only the selected price on explicit request and retains the other snapshot values', () => {
  const f = fixture();
  const first = planInvoiceCatalogCopy(f.invoiceRow, readInvoiceCatalogValues(f.mapping, f.catalog, f.catalogRow), f.child, 'product');
  first.writes.forEach(({ fieldId, type, value }) => f.put(f.invoiceRow, fieldId, type, value));
  writeInvoiceCatalogSnapshot(f.invoiceRow, first.snapshot);
  f.put(f.invoiceRow, f.ids.unitPrice, FieldType.Number, '99');
  const reset = planInvoiceCatalogCopy(f.invoiceRow, { [f.ids.unitPrice]: '140' }, f.child, 'product',
    { resetPriceFieldId: f.ids.unitPrice });
  expect(reset.writes).toEqual([{ fieldId: f.ids.unitPrice, type: FieldType.Number, value: '140' }]);
  expect(reset.snapshot.values).toEqual({ [f.ids.description]: 'Product A', [f.ids.unitPrice]: '140' });
  expect(() => planInvoiceCatalogCopy(f.invoiceRow, { [f.ids.unitPrice]: '' }, f.child, 'product',
    { resetPriceFieldId: f.ids.unitPrice })).toThrow('Invoice price is unavailable');
  f.doc.destroy();
});

it('preserves a manually cleared price through subsequent product changes', () => {
  const f = fixture();
  const first = planInvoiceCatalogCopy(f.invoiceRow, readInvoiceCatalogValues(f.mapping, f.catalog, f.catalogRow), f.child, 'product');
  first.writes.forEach(({ fieldId, type, value }) => f.put(f.invoiceRow, fieldId, type, value));
  writeInvoiceCatalogSnapshot(f.invoiceRow, first.snapshot);
  f.put(f.invoiceRow, f.ids.unitPrice, FieldType.Number, '');
  const next = planInvoiceCatalogCopy(f.invoiceRow, { [f.ids.unitPrice]: '200' }, f.child, 'second');
  expect(next.writes).toEqual([]);
  writeInvoiceCatalogSnapshot(f.invoiceRow, next.snapshot);
  const later = planInvoiceCatalogCopy(f.invoiceRow, { [f.ids.unitPrice]: '300' }, f.child, 'third');
  expect(later.writes).toEqual([]);
  f.doc.destroy();
});

it('checks access before loading catalog documents', async () => {
  const f = fixture();
  const loadView = jest.fn();
  const createRow = jest.fn();
  await expect(loadInvoiceCatalogValues({
    mapping: f.mapping, productId: 'product', workspaceId: 'workspace', sourceViewId: 'source',
    getViewId: async () => 'catalog-view', loadView, createRow,
    loadViewMeta: async () => null, assertCurrent: () => undefined,
  })).rejects.toThrow('Catalog access changed');
  expect(loadView).not.toHaveBeenCalled();
  expect(createRow).not.toHaveBeenCalled();
  f.doc.destroy();
});
