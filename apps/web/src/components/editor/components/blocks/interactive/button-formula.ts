import * as Y from 'yjs';

import { evaluateFormulaExpression } from '@/application/database-yjs/fields/formula/evaluate';
import { readFormulaSchema } from '@/application/database-yjs/fields/formula/schema';
import { type YDatabase, type YDatabaseField, type YDatabaseRow, YjsDatabaseKey as K, YjsEditorKey } from '@/application/types';

/** Evaluate with the same bounded interpreter as database formulas. The caller
 * supplies only the clicked row and its own database schema. */
export function buttonFormulaContext(database?: YDatabase, rowDoc?: Y.Doc) {
  const row = rowDoc?.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow | undefined;
  const schema = readFormulaSchema(database?.get(K.fields));
  const field = new Y.Map() as YDatabaseField;
  const emptyRow = new Y.Map() as YDatabaseRow;
  const evaluate = (expression: string) => {
    if (expression.length > 2000) throw new Error('invalidFormula');
    const result = evaluateFormulaExpression({
      expression, schema, field, fieldId: '__button_expression__',
      row: row || emptyRow, rowId: row?.get(K.id) || '__button__',
    });
    if (result.error) throw new Error('invalidFormula');
    return result;
  };
  const propertyResult = (id: string) => {
    if (!row || !schema.some(entry => entry.id === id)) throw new Error('undefinedVariable');
    return evaluate('prop(' + JSON.stringify(id) + ')');
  };
  const value = (result: ReturnType<typeof evaluate>) => result.rawNumeric ?? result.rawBoolean ?? result.text;
  return {
    formula: (expression: string) => value(evaluate(expression)),
    property: (id: string) => propertyResult(id).text,
    propertyValue: (id: string) => value(propertyResult(id)),
  };
}
