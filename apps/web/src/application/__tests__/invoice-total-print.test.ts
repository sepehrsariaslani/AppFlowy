import * as Y from 'yjs';

import { buildDatabasePrintRowValues } from '@/application/database-print-data';
import { CalculationType, FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { ensureInvoiceLineItemSchema, ensureInvoiceTotalField, invoiceLineItemSchemaIds } from '@/application/database-yjs/invoice-line-item-schema';
import { markRelatedSubtable, markRelatedSubtableLineItems } from '@/application/database-yjs/related-subtables';
import { evaluateRollupCell } from '@/application/database-yjs/rollup/cache';
import { AccessLevel, type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

jest.mock('@/application/row-document/lifecycle', () => ({
  rowDocumentIdFromRowId: (rowId: string) => `document-${rowId}`,
}));

function fixture() {
  const parentDoc = new Y.Doc() as YDoc;
  const childDoc = new Y.Doc() as YDoc;
  childDoc.guid = 'child-view';
  const parent = new Y.Map() as YDatabase;
  const child = new Y.Map() as YDatabase;
  parentDoc.getMap(E.data_section).set(E.database, parent);
  childDoc.getMap(E.data_section).set(E.database, child);
  parent.set(K.id, 'parent');
  parent.set(K.fields, new Y.Map());
  parent.set(K.views, new Y.Map());
  child.set(K.id, 'child');
  child.set(K.fields, new Y.Map());
  child.set(K.views, new Y.Map());
  const view = new Y.Map();
  const orders = new Y.Array<{ id: string }>();
  child.get(K.views).set('child-view', view);
  view.set(K.is_inline, true);
  view.set(K.row_orders, orders);
  orders.push([{ id: 'a' }, { id: 'b' }]);
  const ids = invoiceLineItemSchemaIds('child', 'catalog');
  ensureInvoiceLineItemSchema(child, 'catalog-db', ids, {
    product: 'Product', quantity: 'Quantity', unitPrice: 'Price', description: 'Description',
    unit: 'Unit', percentDiscount: 'Percentage', discount: 'Discount', amount: 'Amount',
  });
  const relation = createRelationField('items', {
    database_id: 'child', is_two_way: true, reciprocal_field_id: 'owner',
  });
  parent.get(K.fields).set('items', relation);
  markRelatedSubtable(relation, 'child');
  markRelatedSubtableLineItems(relation);
  ensureInvoiceTotalField(parent, 'items', ids.amount, 'Total');
  const total = Array.from(parent.get(K.fields).values()).find((field) => field.get('hambaftInvoiceTotalV1') === 'v1')!;
  const totalId = String(total.get(K.id));
  const makeRow = (id: string, databaseId: string, data: Array<[string, FieldType, unknown]>) => {
    const doc = new Y.Doc() as YDoc;
    const row = new Y.Map() as YDatabaseRow;
    const cells = new Y.Map();
    doc.getMap(E.data_section).set(E.database_row, row);
    row.set(K.id, id);
    row.set(K.database_id, databaseId);
    row.set(K.cells, cells);
    for (const [fieldId, type, value] of data) {
      const cell = new Y.Map();
      cells.set(fieldId, cell);
      cell.set(K.field_type, type);
      cell.set(K.data, value);
    }
    return { doc, row };
  };
  const source = makeRow('invoice', 'parent', [['items', FieldType.Relation, ['a', 'b']]]);
  const rows = new Map<string, YDoc>();
  for (const [id, quantity, price] of [['a', '2', '100'], ['b', '3', '20']] as const) {
    rows.set(id, makeRow(id, 'child', [
      ['owner', FieldType.Relation, ['invoice']],
      [ids.quantity, FieldType.Number, quantity],
      [ids.unitPrice, FieldType.Number, price],
    ]).doc);
  }
  const loadRowDocument = jest.fn(async (documentId: string) => rows.get(documentId.replace(/^document-/, '')) ?? null);
  const context = {
    workspaceId: 'workspace',
    getViewIdFromDatabaseId: async () => 'child-view',
    loadView: async () => childDoc,
    loadViewMeta: async () => ({ view_id: 'child-view', workspace_id: 'workspace', access_level: AccessLevel.ReadOnly }) as never,
    loadRowDocument,
  };
  const template = { schemas: [[{ name: `af_field_${totalId}` }]] } as never;
  const print = () => buildDatabasePrintRowValues(template, parent, source.row, context, undefined, { checked: 'Yes', unchecked: 'No' });
  const rollup = () => evaluateRollupCell({
    baseDoc: parentDoc, database: parent, rollupField: total, row: source.row, rowId: 'invoice', fieldId: totalId,
    loadView: context.loadView, getViewIdFromDatabaseId: context.getViewIdFromDatabaseId,
    createRow: async (key) => rows.get(key.split('_rows_').pop()!)!,
  });
  const close = () => { parentDoc.destroy(); childDoc.destroy(); rows.forEach((doc) => doc.destroy()); source.doc.destroy(); };
  return { print, rollup, rows, orders, ids, total, context, loadRowDocument, close };
}

it('prints and calculates all invoice lines, including repeated products in separate rows', async () => {
  const f = fixture();
  try {
    expect((await f.print())[String(f.total.get(K.id))]).toBe('260');
    expect(f.loadRowDocument).toHaveBeenNthCalledWith(1, 'document-a', {
      requireServerFetch: true,
      rowDocumentSource: { database_id: 'child', database_view_id: 'child-view', row_id: 'a' },
    });
    expect(f.loadRowDocument).toHaveBeenNthCalledWith(2, 'document-b', {
      requireServerFetch: true,
      rowDocumentSource: { database_id: 'child', database_view_id: 'child-view', row_id: 'b' },
    });
    expect((await f.rollup()).rawNumeric).toBe(260);
  } finally { f.close(); }
});

it('rounds the invoice total to cents for display and printing', async () => {
  const f = fixture();
  try {
    for (const [id, price] of [['a', '0.1'], ['b', '0.2']] as const) {
      const row = f.rows.get(id)!.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
      row.get(K.cells).get(f.ids.quantity)!.set(K.data, '1');
      row.get(K.cells).get(f.ids.unitPrice)!.set(K.data, price);
    }
    expect((await f.print())[String(f.total.get(K.id))]).toBe('0.3');
    expect((await f.rollup()).rawNumeric).toBe(0.3);
  } finally { f.close(); }
});

it('refuses partial totals for missing or unowned items', async () => {
  const f = fixture();
  try {
    f.orders.delete(1, 1);
    await expect(f.print()).rejects.toThrow('Invoice items are incomplete');
    f.orders.push([{ id: 'b' }]);
    const row = f.rows.get('b')!.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
    row.get(K.cells).delete('owner');
    await expect(f.print()).rejects.toThrow('Invoice item ownership changed');
    expect((await f.rollup()).errorCode).toBe('invalid-number');
  } finally { f.close(); }
});

it('checks access before reading invoice items for printing', async () => {
  const f = fixture();
  try {
    f.context.loadViewMeta = async () => null as never;
    await expect(f.print()).rejects.toThrow('Invoice items are not accessible');
    expect(f.loadRowDocument).not.toHaveBeenCalled();
  } finally { f.close(); }
});
