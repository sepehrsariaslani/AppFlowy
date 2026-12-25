import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import {
  DatabaseViewLayout,
  type YDatabase,
  type YDatabaseField,
  type YDatabaseFields,
  type YDatabaseRow,
  type YDoc,
  YjsDatabaseKey,
  YjsEditorKey,
} from '@/application/types';

type LibraryRenderField = { id: string; label: string; width: number; fieldType?: FieldType };
type LibraryRenderRecord = { id: string; values: Record<string, string> };

/**
 * Project authorized catalog metadata into isolated, in-memory documents for the
 * existing database renderers. No provider, persistence, or mutation callbacks
 * are attached. Catalog edits still go through DatabaseDetails and its checks.
 */
export function createLibraryRenderData(
  id: string,
  layout: 'grid' | 'list',
  columns: LibraryRenderField[],
  records: LibraryRenderRecord[]
) {
  const viewId = `${id}-view`;
  const databaseDoc = new Y.Doc({ guid: id }) as YDoc;
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map() as YDatabaseFields;
  const views = new Y.Map();
  const view = new Y.Map();
  const fieldOrders = new Y.Array<{ id: string }>();
  const rowOrders = new Y.Array<{ id: string; height: number }>();
  const fieldSettings = new Y.Map();
  const rowMap: Record<string, YDoc> = Object.create(null);

  databaseDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
  database.set(YjsDatabaseKey.id, id);
  database.set(YjsDatabaseKey.fields, fields);
  database.set(YjsDatabaseKey.views, views);
  views.set(viewId, view);
  view.set(YjsDatabaseKey.layout, layout === 'grid' ? DatabaseViewLayout.Grid : DatabaseViewLayout.List);
  view.set(YjsDatabaseKey.field_orders, fieldOrders);
  view.set(YjsDatabaseKey.field_settings, fieldSettings);
  view.set(YjsDatabaseKey.row_orders, rowOrders);

  columns.forEach(({ id: fieldId, label, width, fieldType }, index) => {
    const field = new Y.Map() as YDatabaseField;
    const setting = new Y.Map();

    fields.set(fieldId, field);
    field.set(YjsDatabaseKey.id, fieldId);
    field.set(YjsDatabaseKey.name, label);
    field.set(YjsDatabaseKey.type, fieldType ?? FieldType.RichText);
    if (index === 0) field.set(YjsDatabaseKey.is_primary, true);

    setting.set(YjsDatabaseKey.width, width);
    fieldSettings.set(fieldId, setting);
  });
  fieldOrders.push(columns.map(({ id: fieldId }) => ({ id: fieldId })));
  rowOrders.push(records.map(({ id: rowId }) => ({ id: rowId, height: 36 })));

  records.forEach(({ id: rowId, values }) => {
    const doc = new Y.Doc({ guid: `${id}_rows_${rowId}` }) as YDoc;
    const root = doc.getMap(YjsEditorKey.data_section);
    const row = new Y.Map() as YDatabaseRow;
    const cells = new Y.Map();

    root.set(YjsEditorKey.database_row, row);
    row.set(YjsDatabaseKey.id, rowId);
    row.set(YjsDatabaseKey.database_id, id);
    row.set(YjsDatabaseKey.cells, cells);
    columns.forEach(({ id: fieldId }) => {
      const cell = new Y.Map();

      cells.set(fieldId, cell);
      cell.set(YjsDatabaseKey.field_type, FieldType.RichText);
      cell.set(YjsDatabaseKey.data, values[fieldId] ?? '');
    });
    rowMap[rowId] = doc;
  });

  return { databaseDoc, rowMap, viewId };
}
