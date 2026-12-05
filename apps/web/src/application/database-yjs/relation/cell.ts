import * as Y from 'yjs';

import { getStoredCellFieldType } from '@/application/database-yjs/cell.field-type';
import { FieldType } from '@/application/database-yjs/database.type';
import { RowId, YDatabaseCell, YjsDatabaseKey } from '@/application/types';

export function normalizeRelationRowIds(values: readonly unknown[]): RowId[] {
  const ids = new Set<RowId>();

  for (const value of values) {
    // Never turn null, numbers or objects into row IDs. Count all operates
    // on this decoded membership, not on how many raw entries were stored.
    if (typeof value !== 'string') continue;
    const id = value.trim();

    if (id) ids.add(id);
  }

  return Array.from(ids);
}

/**
 * Decode only cells whose raw payload is actually relation data.
 *
 * Several cell types use arrays. Checking the payload shape alone can turn a
 * lazily converted Media/Person cell into relation row IDs and make rollups or
 * reciprocal updates operate on unrelated data.
 */
export function getRelationRowIdsFromCell(cell?: YDatabaseCell): RowId[] {
  if (!cell || getStoredCellFieldType(cell, FieldType.Relation) !== FieldType.Relation) {
    return [];
  }

  const data = cell.get(YjsDatabaseKey.data);

  if (!data) return [];

  if (data instanceof Y.Array) {
    return normalizeRelationRowIds(data.toArray());
  }

  if (typeof data === 'object' && 'toJSON' in data && typeof data.toJSON === 'function') {
    const ids = data.toJSON();

    return Array.isArray(ids) ? normalizeRelationRowIds(ids) : [];
  }

  if (Array.isArray(data)) {
    return normalizeRelationRowIds(data);
  }

  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);

      if (Array.isArray(parsed)) {
        return normalizeRelationRowIds(parsed);
      }
    } catch {
      // A truncated JSON payload is not a legacy comma-delimited ID list.
      if (['[', '{', '"'].includes(data.trimStart().charAt(0))) return [];
      return normalizeRelationRowIds(data.split(','));
    }
  }

  return [];
}
