import * as Y from 'yjs';

import { getStoredCellFieldType } from '@/application/database-yjs/cell.field-type';
import { FieldType } from '@/application/database-yjs/database.type';
import { normalizeRelationRowIds } from '@/application/database-yjs/relation/cell';
import { type YDatabaseCell, YjsDatabaseKey as K } from '@/application/types';

export interface LineItemMigrationRow {
  ownerId: string;
  productIds: string[];
}

/** Refuse unreadable legacy cells before hiding or converting their relation. */
export function readLineItemMigrationProducts(cell?: YDatabaseCell): string[] {
  if (!cell) return [];
  if (getStoredCellFieldType(cell, FieldType.Relation) !== FieldType.Relation) {
    throw new Error('Original product cell is not a relation');
  }

  const data = cell.get(K.data);

  if (data === undefined || data === null || data === '') return [];
  let values: unknown;

  if (data instanceof Y.Array) values = data.toArray();
  else if (Array.isArray(data)) values = data;
  else if (typeof data === 'string') {
    try { values = JSON.parse(data); } catch {
      if (['[', '{', '"'].includes(data.trimStart().charAt(0))) throw new Error('Original product cell is unreadable');
      values = data.split(',');
    }
  }

  if (!Array.isArray(values) || values.some((value) => typeof value !== 'string')) {
    throw new Error('Original product cell is unreadable');
  }

  return normalizeRelationRowIds(values);
}

/** Freeze the membership reviewed by the user, independent of view ordering. */
export function normalizeLineItemMigration(rows: readonly LineItemMigrationRow[]): LineItemMigrationRow[] {
  return rows
    .map(({ ownerId, productIds }) => ({ ownerId, productIds: [...new Set(productIds)].sort() }))
    .filter(({ productIds }) => productIds.length > 0)
    .sort((a, b) => a.ownerId.localeCompare(b.ownerId));
}

export function matchesLineItemMigration(
  reviewed: readonly LineItemMigrationRow[], current: readonly LineItemMigrationRow[]
): boolean {
  return JSON.stringify(normalizeLineItemMigration(reviewed)) === JSON.stringify(normalizeLineItemMigration(current));
}

/** A partial migration must keep the original relation visible and resumable. */
export function isCompleteLineItemSelection(rows: readonly LineItemMigrationRow[], selected: ReadonlySet<string>): boolean {
  return rows.every(({ ownerId }) => selected.has(ownerId));
}
