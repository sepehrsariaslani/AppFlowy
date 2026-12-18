import { FieldType } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { isDatabaseHistoryDocumentImmutable } from '@/application/database-yjs/immutable';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { getLiveDatabaseRowIds, orderSubtableRowIds } from '@/application/database-yjs/relation/row-orders';
import { isRelatedSubtableIndependent, readRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { getInlineViewRowOrders } from '@/application/database-yjs/row-order-visibility';
import { type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

export type SubtableMoveDirection = 'up' | 'down';

/** Move one owned item in the target database's saved inline order. */
export function moveIndependentSubtableRow(args: {
  sourceDoc: YDoc; sourceRowDoc: YDoc; sourceRowId: string; fieldId: string;
  targetDoc: YDoc; targetRows: Record<string, YDoc>; rowId: string; direction: SubtableMoveDirection;
}): void {
  const { sourceDoc, sourceRowDoc, sourceRowId, fieldId, targetDoc, targetRows, rowId, direction } = args;
  const unavailable = () => { throw new Error('Subtable order is unavailable'); };

  if (isDatabaseHistoryDocumentImmutable(sourceDoc) || isDatabaseHistoryDocumentImmutable(targetDoc)) unavailable();
  const source = sourceDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
  const target = targetDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
  const sourceRow = sourceRowDoc.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
  const field = source?.get(K.fields)?.get(fieldId);
  const targetId = readRelatedSubtable(field);

  if (!source || !target || !sourceRow || !field || !targetId || !isRelatedSubtableIndependent(field) ||
      target.get(K.id) !== targetId || sourceRow.get(K.id) !== sourceRowId || sourceRow.get(K.database_id) !== source.get(K.id) ||
      !getLiveDatabaseRowIds(source)?.includes(sourceRowId)) return unavailable();
  const relation = parseRelationTypeOption(field);
  const reciprocalId = relation.reciprocal_field_id;
  const reciprocal = reciprocalId ? target.get(K.fields)?.get(reciprocalId) : undefined;

  if (!relation.is_two_way || relation.database_id !== targetId || !reciprocalId || !reciprocal ||
      Number(reciprocal.get(K.type)) !== FieldType.Relation) return unavailable();
  const reverse = parseRelationTypeOption(reciprocal);

  if (!reverse.is_two_way || reverse.database_id !== source.get(K.id) || reverse.reciprocal_field_id !== fieldId) return unavailable();
  const linked = getRelationRowIdsFromCell(sourceRow.get(K.cells)?.get(fieldId));
  const ordered = orderSubtableRowIds(target, '', linked);
  const index = ordered.indexOf(rowId);
  const neighbor = ordered[index + (direction === 'up' ? -1 : 1)];
  const orders = getInlineViewRowOrders(target);

  if (index < 0 || !neighbor || !orders) return unavailable();
  const entries = orders.toArray();
  const sourceIndex = entries.findIndex((entry) => entry.id === rowId && !entry.is_deleted);
  const targetIndex = entries.findIndex((entry) => entry.id === neighbor && !entry.is_deleted);

  if (sourceIndex < 0 || targetIndex < 0 || new Set(entries.map((entry) => entry.id)).size !== entries.length) return unavailable();
  for (const id of [rowId, neighbor]) {
    const row = targetRows[id]?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
    const owners = getRelationRowIdsFromCell(row?.get(K.cells)?.get(reciprocalId));

    if (!row || row.get(K.id) !== id || row.get(K.database_id) !== targetId ||
        owners.length !== 1 || owners[0] !== sourceRowId) return unavailable();
  }

  const entry = entries[sourceIndex];

  runDatabaseAction(targetDoc, { type: 'relatedSubtable.row.move', rowId, policy: 'capture' }, () => {
    orders.delete(sourceIndex, 1);
    orders.insert(targetIndex, [entry]);
  });
}
