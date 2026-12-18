import { FieldType } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { isDatabaseHistoryDocumentImmutable } from '@/application/database-yjs/immutable';
import { isRelatedSubtableIndependent, readRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { getLiveDatabaseRowIds } from '@/application/database-yjs/relation/row-orders';
import { type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

/** Check membership and, for owned rows, the reciprocal owner before removing anything. */
export function assertSubtableRowAction(args: {
  sourceDoc: YDoc; sourceRowDoc: YDoc; sourceRowId: string; fieldId: string;
  targetDoc: YDoc; targetRowDoc: YDoc; rowId: string; mode: 'owned' | 'linked';
}): void {
  const { sourceDoc, sourceRowDoc, sourceRowId, fieldId, targetDoc, targetRowDoc, rowId, mode } = args;
  const fail = () => { throw new Error('Related row is no longer available'); };

  if (isDatabaseHistoryDocumentImmutable(sourceDoc) || isDatabaseHistoryDocumentImmutable(targetDoc)) fail();
  const source = sourceDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
  const target = targetDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
  const owner = sourceRowDoc.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
  const row = targetRowDoc.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
  const field = source?.get(K.fields)?.get(fieldId);
  const targetId = readRelatedSubtable(field);

  if (!source || !target || !owner || !row || !field || !targetId || target.get(K.id) !== targetId ||
      isRelatedSubtableIndependent(field) !== (mode === 'owned') ||
      owner.get(K.id) !== sourceRowId || owner.get(K.database_id) !== source.get(K.id) ||
      row.get(K.id) !== rowId || row.get(K.database_id) !== targetId ||
      !getLiveDatabaseRowIds(source)?.includes(sourceRowId) || !getLiveDatabaseRowIds(target)?.includes(rowId) ||
      !getRelationRowIdsFromCell(owner.get(K.cells)?.get(fieldId)).includes(rowId)) fail();

  if (mode === 'owned') {
    const relation = parseRelationTypeOption(field!);
    const reciprocal = relation.reciprocal_field_id ? target!.get(K.fields)?.get(relation.reciprocal_field_id) : undefined;

    if (!relation.is_two_way || !reciprocal || Number(reciprocal.get(K.type)) !== FieldType.Relation) fail();
    const reverse = parseRelationTypeOption(reciprocal!);
    const owners = getRelationRowIdsFromCell(row!.get(K.cells)?.get(relation.reciprocal_field_id!));

    if (!reverse.is_two_way || reverse.database_id !== source!.get(K.id) || reverse.reciprocal_field_id !== fieldId ||
        owners.length !== 1 || owners[0] !== sourceRowId) fail();
  }
}
