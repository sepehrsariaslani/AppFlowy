import * as Y from 'yjs';

import {
  DATABASE_PRINTABLE_FIELD_TYPES,
  databasePrintDatabaseDescriptionKey,
  databasePrintFieldDescriptionKey,
  databasePrintRelatedFieldDescriptionKey,
  databasePrintSubtableInputKey,
  readDatabasePrintSubtableBinding,
} from '@/application/database-print-templates';
import { getCellDataText } from '@/application/database-yjs/cell.parse';
import { FieldType } from '@/application/database-yjs/database.type';
import { evaluateFormulaCell } from '@/application/database-yjs/fields/formula/evaluate';
import { collectFormulaExternalReferences } from '@/application/database-yjs/fields/formula/references';
import { readFormulaSchema } from '@/application/database-yjs/fields/formula/schema';
import { parseNumberTypeOptions, stringifyDesktopNumberValue } from '@/application/database-yjs/fields/number/parse';
import {
  readRelatedSubtable,
  isRelatedSubtableLineItems,
  readRelatedSubtableFields,
  readRelatedSubtableValue,
  scopedSubtableRows,
} from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { getLiveDatabaseRowIds, orderSubtableRowIds } from '@/application/database-yjs/relation/row-orders';
import {
  AccessLevel,
  type LoadRowDocument,
  type LoadView,
  type LoadViewMeta,
  type User,
  type YDatabase,
  type YDatabaseCell,
  type YDatabaseField,
  type YDatabaseRow,
  YjsDatabaseKey as K,
  YjsEditorKey as E,
} from '@/application/types';

import type { Template } from '@pdfme/common';

export interface DatabasePrintRowDataContext {
  workspaceId: string;
  getViewIdFromDatabaseId?: (databaseId: string) => Promise<string | null>;
  loadView?: LoadView;
  loadViewMeta?: LoadViewMeta;
  loadRowDocument?: LoadRowDocument;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function getPrintableValue(
  cell: YDatabaseCell | undefined,
  field: YDatabaseField,
  currentUser: User | undefined,
  checkboxLabels: { checked: string; unchecked: string },
  source: { database: YDatabase; row: YDatabaseRow; fieldId: string; required?: boolean }
): string {
  const fieldType = Number(field.get(K.type)) as FieldType;

  // Formula cells are computed from the row and need not have stored cell data.
  if (fieldType === FieldType.Formula) {
    const schema = readFormulaSchema(source.database.get(K.fields));
    const external = collectFormulaExternalReferences(field, schema);

    // Printing cannot safely substitute empty values for unloaded remote data.
    if (external.people || external.relations.length || external.rollups.length) {
      if (source.required !== false) throw new Error('A printable formula requires unavailable related data');
      return '';
    }

    const result = evaluateFormulaCell({
      schema, field, fieldId: source.fieldId,
      row: source.row, rowId: String(source.row.get(K.id) ?? ''),
    });

    if (result.error) {
      if (source.required !== false) throw new Error('A printable formula could not be calculated');
      return '';
    }

    return result.text;
  }

  if (!cell) return '';

  let value = getCellDataText(cell, field, currentUser);

  if (fieldType === FieldType.Number) {
    const number = cell.get(K.data);

    if (typeof number === 'number' || typeof number === 'string') {
      value = stringifyDesktopNumberValue(number, parseNumberTypeOptions(field).format);
    }
  } else if (fieldType === FieldType.Checkbox) {
    if (value === 'Yes') value = checkboxLabels.checked;
    if (value === 'No') value = checkboxLabels.unchecked;
  }

  return value;
}

async function loadRelatedDescriptions(
  template: Template,
  sourceDatabase: YDatabase,
  context: DatabasePrintRowDataContext,
  fieldValues: Record<string, string>
): Promise<void> {
  const requested = new Map<string, Set<string>>();

  template.schemas.flat().forEach((schema) => {
    const raw = (schema as typeof schema & { appflowyRelatedDescription?: unknown }).appflowyRelatedDescription;

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const candidate = raw as { relationFieldId?: unknown; fieldId?: unknown };

    if (typeof candidate.relationFieldId !== 'string' || typeof candidate.fieldId !== 'string') return;
    const fieldIds = requested.get(candidate.relationFieldId) ?? new Set<string>();

    fieldIds.add(candidate.fieldId);
    requested.set(candidate.relationFieldId, fieldIds);
  });

  if (!context.getViewIdFromDatabaseId || !context.loadView || !context.loadViewMeta) return;

  for (const [relationFieldId, fieldIds] of requested) {
    const relationField = sourceDatabase.get(K.fields)?.get(relationFieldId);
    const targetDatabaseId = readRelatedSubtable(relationField);

    if (!relationField || !targetDatabaseId) continue;
    const baseViewId = await context.getViewIdFromDatabaseId(targetDatabaseId);

    if (!baseViewId) continue;
    const [targetDoc, viewMeta] = await Promise.all([
      context.loadView(baseViewId, false, false, { databaseId: targetDatabaseId, databaseMetadataOnly: true }),
      context.loadViewMeta(baseViewId, undefined, { authoritative: true }),
    ]);
    const targetDatabase = targetDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

    if (!targetDatabase || targetDatabase.get(K.id) !== targetDatabaseId || viewMeta?.view_id !== baseViewId ||
      (viewMeta.workspace_id && viewMeta.workspace_id !== context.workspaceId) ||
      (viewMeta.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadOnly) continue;

    fieldIds.forEach((fieldId) => {
      const description = fieldId === '$database'
        ? readText((targetDatabase as unknown as Y.Map<unknown>).get(K.description))
        : readText((targetDatabase.get(K.fields)?.get(fieldId) as unknown as Y.Map<unknown> | undefined)?.get(K.description));

      if (description) fieldValues[databasePrintRelatedFieldDescriptionKey(relationFieldId, fieldId)] = description;
    });
  }
}

async function loadBoundSubtableRows(
  template: Template,
  sourceDatabase: YDatabase,
  sourceRow: YDatabaseRow,
  context: DatabasePrintRowDataContext,
  currentUser: User | undefined,
  checkboxLabels: { checked: string; unchecked: string },
  fieldValues: Record<string, string>
): Promise<void> {
  const bindings = template.schemas.flat().flatMap((schema) => {
    const binding = readDatabasePrintSubtableBinding(schema);

    return binding ? [{ binding, schemaName: schema.name }] : [];
  });
  const fields = sourceDatabase.get(K.fields);
  const sourceCells = sourceRow.get(K.cells);

  for (const { binding, schemaName } of bindings) {
    const relationField = fields?.get(binding.relationFieldId);
    const targetDatabaseId = readRelatedSubtable(relationField);

    if (!relationField || !targetDatabaseId) {
      fieldValues[databasePrintSubtableInputKey(binding.relationFieldId, schemaName)] = '[]';
      continue;
    }

    if (!context.getViewIdFromDatabaseId || !context.loadView || !context.loadViewMeta || !context.loadRowDocument) {
      throw new Error('Related database cannot be read in this context');
    }

    const parentCell = sourceCells?.get(binding.relationFieldId) as YDatabaseCell | undefined;
    const linkedRowIds = getRelationRowIdsFromCell(parentCell);

    if (linkedRowIds.length === 0) {
      fieldValues[databasePrintSubtableInputKey(binding.relationFieldId, schemaName)] = '[]';
      continue;
    }

    const baseViewId = await context.getViewIdFromDatabaseId(targetDatabaseId);

    if (!baseViewId) throw new Error('Related database view is unavailable');

    const [targetDoc, viewMeta] = await Promise.all([
      context.loadView(baseViewId, false, false, { databaseId: targetDatabaseId, databaseMetadataOnly: true }),
      context.loadViewMeta(baseViewId, undefined, { authoritative: true }),
    ]);
    const targetDatabase = targetDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

    if (!targetDatabase || targetDatabase.get(K.id) !== targetDatabaseId || viewMeta?.view_id !== baseViewId ||
      (viewMeta.workspace_id && viewMeta.workspace_id !== context.workspaceId) ||
      (viewMeta.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadOnly) {
      throw new Error('Related database is not accessible');
    }

    const liveRowIds = getLiveDatabaseRowIds(targetDatabase);

    // Unknown membership is intentionally treated as no membership. A relation
    // cell alone must never authorize loading a row that was deleted/unlinked.
    const allowedRowIds = isRelatedSubtableLineItems(relationField)
      ? orderSubtableRowIds(targetDatabase, baseViewId, linkedRowIds)
      : scopedSubtableRows(linkedRowIds, liveRowIds);
    const targetFields = targetDatabase.get(K.fields);
    const localFields = new Set(readRelatedSubtableFields(relationField).map((field) => field.id));
    const rows: string[][] = [];

    for (let offset = 0; offset < allowedRowIds.length; offset += 8) {
      const batch = allowedRowIds.slice(offset, offset + 8);
      const docs = await Promise.all(batch.map(async (rowId) => {
        if (!context.loadRowDocument) throw new Error('Related database row loader is unavailable');

        const doc = await context.loadRowDocument(rowId, {
          rowDocumentSource: { database_id: targetDatabaseId, database_view_id: baseViewId, row_id: rowId },
        });
        const row = doc?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;

        if (!doc || !row || row.get(K.id) !== rowId || row.get(K.database_id) !== targetDatabaseId) {
          throw new Error('Related database row is unavailable');
        }

        return row;
      }));

      docs.forEach((childRow) => {
        const childCells = childRow.get(K.cells);

        rows.push(binding.columns.map((column) => {
          if (column.source === 'local') {
            return localFields.has(column.fieldId)
              ? readRelatedSubtableValue(parentCell as unknown as Y.Map<unknown>, readText(childRow.get(K.id)), column.fieldId)
              : '';
          }

          const targetField = targetFields?.get(column.fieldId);

          return targetField && DATABASE_PRINTABLE_FIELD_TYPES.has(Number(targetField.get(K.type)) as FieldType)
            ? getPrintableValue(childCells?.get(column.fieldId) as YDatabaseCell | undefined, targetField, currentUser, checkboxLabels,
              { database: targetDatabase, row: childRow, fieldId: column.fieldId })
            : '';
        }));
      });
    }

    const targetDescription = readText((targetDatabase as unknown as Y.Map<unknown>).get(K.description));

    if (targetDescription) {
      fieldValues[databasePrintRelatedFieldDescriptionKey(binding.relationFieldId, '$database')] = targetDescription;
    }

    binding.columns.forEach((column) => {
      if (column.source !== 'database') return;
      const description = readText((targetFields?.get(column.fieldId) as unknown as Y.Map<unknown> | undefined)?.get(K.description));

      if (description) {
        fieldValues[databasePrintRelatedFieldDescriptionKey(binding.relationFieldId, column.fieldId)] = description;
      }
    });

    fieldValues[databasePrintSubtableInputKey(binding.relationFieldId, schemaName)] = JSON.stringify(rows);
  }
}

export async function buildDatabasePrintRowValues(
  template: Template,
  database: YDatabase,
  row: YDatabaseRow,
  context: DatabasePrintRowDataContext,
  currentUser: User | undefined,
  checkboxLabels: { checked: string; unchecked: string }
): Promise<Record<string, string>> {
  const values: Record<string, string> = {};
  const fields = database.get(K.fields);
  const cells = row.get(K.cells);
  const requestedFields = new Set(template.schemas.flat().flatMap((schema) => {
    const fieldId = (schema as typeof schema & { appflowyFieldId?: unknown }).appflowyFieldId;

    return typeof fieldId === 'string' ? [fieldId] : schema.name.startsWith('af_field_') ? [schema.name.slice(9)] : [];
  }));

  values[databasePrintDatabaseDescriptionKey()] = readText((database as unknown as Y.Map<unknown>).get(K.description));

  fields?.forEach((field, fieldId) => {
    const fieldType = Number(field.get(K.type)) as FieldType;

    if (DATABASE_PRINTABLE_FIELD_TYPES.has(fieldType)) {
      values[fieldId] = getPrintableValue(cells?.get(fieldId), field, currentUser, checkboxLabels,
        { database, row, fieldId, required: requestedFields.has(fieldId) });
    }

    const description = readText((field as unknown as Y.Map<unknown>).get(K.description));

    if (description) values[databasePrintFieldDescriptionKey(fieldId)] = description;
  });

  await loadRelatedDescriptions(template, database, context, values);
  await loadBoundSubtableRows(template, database, row, context, currentUser, checkboxLabels, values);

  return values;
}
