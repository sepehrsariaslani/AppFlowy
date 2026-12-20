import * as Y from 'yjs';
import { FieldType } from '@/application/database-yjs/database.type';
import { type YDatabase, type YDatabaseField, type YDatabaseRow, type YDatabaseCells, type YDatabaseFields,
  YjsDatabaseKey as K, YjsEditorKey } from '@/application/types';
import { buttonFormulaContext } from '../button-formula';

it('evaluates the existing database formula language against only the clicked row', () => {
  const dbDoc = new Y.Doc(), rowDoc = new Y.Doc();
  try {
    const database = dbDoc.getMap('database') as YDatabase;
    const fields = new Y.Map() as YDatabaseFields;
    // Use the same nested maps as a stored database.
    const field = new Y.Map() as YDatabaseField;
    database.set(K.fields, fields);
    fields.set('price', field);
    field.set(K.name, 'Price'); field.set(K.type, FieldType.Number);
    const row = new Y.Map() as YDatabaseRow, cells = new Y.Map() as YDatabaseCells, cell = new Y.Map();
    rowDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
    row.set(K.id, 'row'); row.set(K.cells, cells); cells.set('price', cell as never);
    cell.set(K.field_type, FieldType.Number); cell.set(K.data, '7');
    const context = buttonFormulaContext(database, rowDoc);
    expect(context.formula('prop("Price") * 2')).toBe(14);
    expect(context.property('price')).toBe('7');
    expect(() => context.property('unknown')).toThrow('undefinedVariable');
    expect(() => context.formula('unknown(')).toThrow('invalidFormula');
    expect(() => buttonFormulaContext().property('price')).toThrow('undefinedVariable');
  } finally { dbDoc.destroy(); rowDoc.destroy(); }
});
