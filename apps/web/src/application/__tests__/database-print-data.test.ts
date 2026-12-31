import * as Y from 'yjs';

import { buildDatabasePrintRowValues } from '@/application/database-print-data';
import {
  databasePrintDatabaseDescriptionKey,
  databasePrintFieldDescriptionKey,
  databasePrintSubtableInputKey,
} from '@/application/database-print-templates';
import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { AccessLevel, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import type { Template } from '@pdfme/common';

jest.mock('@/application/database-yjs/cell.parse', () => ({
  ...jest.requireActual('@/application/database-yjs/cell.parse'),
  getCellDataText: (cell: Y.Map<unknown>) => String(cell.get('data') ?? ''),
}));

jest.mock('@/application/database-yjs/related-subtables', () => {
  const actual = jest.requireActual('@/application/database-yjs/related-subtables');

  return {
    ...actual,
    readRelatedSubtable: jest.fn(() => 'child-database'),
    readRelatedSubtableFields: jest.fn(() => [{ id: 'local-note', name: 'Local note' }]),
    readRelatedSubtableValue: jest.fn((_cell: Y.Map<unknown>, rowId: string) => `note-${rowId}`),
  };
});

jest.mock('@/application/database-yjs/relation/cell', () => ({
  getRelationRowIdsFromCell: () => ['child-live-1', 'child-live-2', 'child-not-live'],
}));

jest.mock('@/application/database-yjs/relation/row-orders', () => ({
  getLiveDatabaseRowIds: () => ['child-live-1', 'child-live-2'],
}));

jest.mock('@/application/row-document/lifecycle', () => ({
  rowDocumentIdFromRowId: (rowId: string) => `document-${rowId}`,
}));

function addField(fields: Y.Map<unknown>, id: string, type: FieldType, description?: string) {
  const field = new Y.Map<unknown>();

  field.set(K.type, type);
  if (description) field.set(K.description, description);
  fields.set(id, field);

  return field;
}

function createChildRow(id: string, value: string) {
  const doc = new Y.Doc();
  const row = new Y.Map<unknown>();
  const cells = new Y.Map<unknown>();
  const cell = new Y.Map<unknown>();

  row.set(K.id, id);
  row.set(K.database_id, 'child-database');
  cell.set('data', value);
  cells.set('child-title', cell);
  row.set(K.cells, cells);
  doc.getMap(E.data_section).set(E.database_row, row);

  return doc;
}

describe('database print row data', () => {
  it('calculates requested formula fields from the row even without stored formula cells', async () => {
    const doc = new Y.Doc();
    const database = new Y.Map();
    const fields = new Y.Map();
    const row = new Y.Map();
    const cells = new Y.Map();

    doc.getMap(E.data_section).set(E.database, database);
    doc.getMap(E.data_section).set(E.database_row, row);
    database.set(K.id, 'invoice');
    database.set(K.fields, fields);
    row.set(K.id, 'line');
    row.set(K.cells, cells);
    for (const [id, value] of [['quantity', '3'], ['price', '120']] as const) {
      addField(fields, id, FieldType.Number);
      const cell = new Y.Map();

      cell.set(K.field_type, FieldType.Number);
      cell.set(K.data, value);
      cells.set(id, cell);
    }
    const formula = addField(fields, 'total', FieldType.Formula);
    const options = new Y.Map();
    const formulaOptions = new Y.Map();

    formula.set(K.type_option, options);
    options.set(String(FieldType.Formula), formulaOptions);
    formulaOptions.set(K.expression, 'prop("quantity") * prop("price")');
    const template = { schemas: [[{ name: 'af_field_total' }]] } as unknown as Template;
    const print = () => buildDatabasePrintRowValues(template, database as never, row as never,
      { workspaceId: 'workspace' }, undefined, { checked: 'Yes', unchecked: 'No' });

    expect((await print()).total).toBe('360');
    formulaOptions.set(K.expression, 'prop("missing")');
    await expect(print()).rejects.toThrow('A printable formula could not be calculated');
    addField(fields, 'related', FieldType.Relation);
    formulaOptions.set(K.expression, 'length(prop("related"))');
    await expect(print()).rejects.toThrow('A printable formula requires unavailable related data');
    doc.destroy();
  });

  it('prints field and database descriptions with only live rows linked to the parent', async () => {
    const sourceDoc = new Y.Doc();
    const source = new Y.Map<unknown>();
    const sourceFields = new Y.Map<unknown>();
    const sourceCells = new Y.Map<unknown>();
    const titleField = addField(sourceFields, 'title', FieldType.RichText, 'Customer facing title');

    titleField.set(K.visibility, FieldVisibility.AlwaysHidden);
    const relationField = addField(sourceFields, 'items', FieldType.Relation);
    const titleCell = new Y.Map<unknown>();
    const relationCell = new Y.Map<unknown>();

    titleCell.set('data', 'Order 42');
    sourceCells.set('title', titleCell);
    sourceCells.set('items', relationCell);
    source.set(K.id, 'source-database');
    source.set(K.description, 'Orders and fulfillment');
    source.set(K.fields, sourceFields);
    sourceDoc.getMap(E.data_section).set(E.database, source);
    const sourceRow = new Y.Map<unknown>();

    sourceRow.set(K.id, 'parent-row');
    sourceRow.set(K.database_id, 'source-database');
    sourceRow.set(K.cells, sourceCells);
    sourceDoc.getMap(E.data_section).set(E.database_row, sourceRow);

    const childDoc = new Y.Doc();
    const childDatabase = new Y.Map<unknown>();
    const childFields = new Y.Map<unknown>();

    childDatabase.set(K.id, 'child-database');
    childDatabase.set(K.fields, childFields);
    childFields.set('child-title', addField(childFields, 'child-title', FieldType.RichText, 'Item name'));
    childDoc.getMap(E.data_section).set(E.database, childDatabase);

    const childRows = {
      'child-live-1': createChildRow('child-live-1', 'Notebook'),
      'child-live-2': createChildRow('child-live-2', 'Pen'),
    };
    const loadRowDocument = jest.fn(async (documentId: string) => {
      const rowId = documentId.replace(/^document-/, '');

      return childRows[rowId as keyof typeof childRows] ?? null;
    });
    const template = {
      basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
      schemas: [[{
        name: 'items-table',
        type: 'table',
        position: { x: 10, y: 10 },
        width: 180,
        height: 40,
        content: '[]',
        appflowySubtableBinding: {
          relationFieldId: 'items',
          columns: [
            { fieldId: 'child-title', source: 'database' },
            { fieldId: 'local-note', source: 'local' },
          ],
        },
      }, {
        name: 'notes-table', type: 'table', position: { x: 10, y: 60 }, width: 180, height: 40, content: '[]',
        appflowySubtableBinding: { relationFieldId: 'items', columns: [{ fieldId: 'local-note', source: 'local' }] },
      }]],
    } as unknown as Template;
    const values = await buildDatabasePrintRowValues(template, source as never, sourceRow as never, {
      workspaceId: 'workspace',
      getViewIdFromDatabaseId: async () => 'child-view',
      loadView: async () => childDoc as never,
      loadViewMeta: async () => ({
        view_id: 'child-view',
        workspace_id: 'workspace',
        access_level: AccessLevel.ReadOnly,
        name: 'Items',
      }) as never,
      loadRowDocument,
    }, undefined, { checked: 'Checked', unchecked: 'Unchecked' });

    expect(values.title).toBe('Order 42');
    expect(values[databasePrintFieldDescriptionKey('title')]).toBe('Customer facing title');
    expect(values[databasePrintDatabaseDescriptionKey()]).toBe('Orders and fulfillment');
    expect(values[databasePrintSubtableInputKey('items', 'items-table')]).toBe(JSON.stringify([
      ['Notebook', 'note-child-live-1'],
      ['Pen', 'note-child-live-2'],
    ]));
    expect(values[databasePrintSubtableInputKey('items', 'notes-table')]).toBe(JSON.stringify([
      ['note-child-live-1'], ['note-child-live-2'],
    ]));
    expect(loadRowDocument.mock.calls.map(([documentId]) => documentId)).toEqual([
      'document-child-live-1', 'document-child-live-2', 'document-child-live-1', 'document-child-live-2',
    ]);
    expect(loadRowDocument).toHaveBeenNthCalledWith(1, 'document-child-live-1', {
      rowDocumentSource: { database_id: 'child-database', database_view_id: 'child-view', row_id: 'child-live-1' },
    });
    expect(loadRowDocument).not.toHaveBeenCalledWith('document-child-not-live', expect.anything());
    expect(relationField).toBeDefined();
    expect(titleField).toBeDefined();
  });
});
