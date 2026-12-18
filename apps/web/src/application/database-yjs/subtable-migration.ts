import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { getStoredCellFieldType } from '@/application/database-yjs/cell.field-type';
import { getCellDataText } from '@/application/database-yjs/cell.parse';
import { FieldType } from '@/application/database-yjs/database.type';
import { RELATED_SUBTABLE_PENDING_MIGRATION_KEY } from '@/application/database-yjs/related-subtables';
import { getLiveDatabaseRowIds } from '@/application/database-yjs/relation/row-orders';
import { type YDatabase, type YDatabaseCell, type YDatabaseField, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

const CHECKPOINT_PREFIX = 'hambaftSubtableMigrationCheckpointV1:';

export type MigrationIssue = 'row-unavailable' | 'invalid-relation' | 'missing-product' | 'checkpoint-conflict';
export interface MigrationRow {
  ownerId: string;
  label?: string;
  productIds: string[];
  issue?: MigrationIssue;
  completed: boolean;
}
export interface MigrationPreview {
  rows: MigrationRow[];
}
export interface MigrationCheckpoint {
  version: 1;
  destinationId: string;
  items: { productId: string; childId: string }[];
  status: 'pending' | 'complete';
}

function rawRelationIds(cell?: YDatabaseCell): string[] | null {
  if (!cell) return [];
  if (getStoredCellFieldType(cell, FieldType.Relation) !== FieldType.Relation) return null;
  let data: unknown = cell.get(K.data);

  if (data instanceof Y.Array) data = data.toArray();
  if (data === undefined || data === null || data === '') return [];
  if (typeof data === 'string') {
    const text = data;

    try { data = JSON.parse(text); } catch {
      if (['[', '{', '"'].includes(text.trimStart().charAt(0))) return null;
      data = text.split(',');
    }
  }

  if (!Array.isArray(data) || data.some((id) => typeof id !== 'string' || !id.trim())) return null;
  const ids: string[] = data.map((id: string) => id.trim());

  // A legacy relation cannot identify separate occurrences of the same product.
  return new Set(ids).size === ids.length ? ids : null;
}

export function migrationChildId(sourceId: string, fieldId: string, destinationId: string, ownerId: string, productId: string) {
  return uuidv5(`${sourceId}:${fieldId}:${destinationId}:${ownerId}:${productId}`, uuidv5.URL);
}

export function readMigrationCheckpoint(field: YDatabaseField, ownerId: string): MigrationCheckpoint | undefined {
  const raw = (field as Y.Map<unknown>).get(`${CHECKPOINT_PREFIX}${ownerId}`);

  if (typeof raw !== 'string') return;
  try {
    const value = JSON.parse(raw) as Partial<MigrationCheckpoint>;

    if (value && value.version === 1 && typeof value.destinationId === 'string' && value.destinationId &&
        (value.status === 'pending' || value.status === 'complete') && Array.isArray(value.items) &&
        value.items.every((item) => item && typeof item.productId === 'string' && item.productId &&
          typeof item.childId === 'string' && item.childId) &&
        new Set(value.items.map((item) => item.productId)).size === value.items.length) return value as MigrationCheckpoint;
  } catch { /* An unreadable checkpoint must be treated as a conflict. */ }
}

export function writeMigrationCheckpoint(field: YDatabaseField, sourceId: string, fieldId: string, destinationId: string,
  ownerId: string, productIds: string[], status: MigrationCheckpoint['status']): void {
  const checkpoint: MigrationCheckpoint = {
    version: 1, destinationId, status,
    items: productIds.map((productId) => ({ productId, childId: migrationChildId(sourceId, fieldId, destinationId, ownerId, productId) })),
  };

  (field as Y.Map<unknown>).set(`${CHECKPOINT_PREFIX}${ownerId}`, JSON.stringify(checkpoint));
}

export function sameMigrationProducts(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}

/** Read only. Missing rows, malformed relations and changed checkpoints are never selected. */
export async function previewSubtableMigration({ database, fieldId, productIds, loadRow, assertCurrent }: {
  database: YDatabase;
  fieldId: string;
  productIds: ReadonlySet<string>;
  loadRow: (id: string) => Promise<YDoc | undefined>;
  assertCurrent: () => void;
}): Promise<MigrationPreview> {
  const field = database.get(K.fields)?.get(fieldId);
  const ownerIds = getLiveDatabaseRowIds(database);

  if (!field || Number(field.get(K.type)) !== FieldType.Relation || !ownerIds) {
    throw new Error('Migration source membership is unavailable');
  }

  const primary = Array.from(database.get(K.fields)?.entries() ?? []).find(([, item]) => item.get(K.is_primary) === true);
  const rows: MigrationRow[] = [];

  for (let offset = 0; offset < ownerIds.length; offset += 20) {
    assertCurrent();
    const batch = await Promise.all(ownerIds.slice(offset, offset + 20).map(async (ownerId): Promise<MigrationRow> => {
      let doc: YDoc | undefined;

      try { doc = await loadRow(ownerId); } catch { /* Report this row as unavailable. */ }

      const row = doc?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
      const result: MigrationRow = { ownerId, productIds: [], completed: false };

      if (row?.get(K.id) !== ownerId || row.get(K.database_id) !== database.get(K.id) || !row.get(K.cells)) {
        return { ...result, issue: 'row-unavailable' };
      }

      const titleCell = primary ? row.get(K.cells).get(primary[0]) : undefined;

      if (primary && titleCell) {
        try {
          const label = getCellDataText(titleCell, primary[1]).trim().slice(0, 120);

          if (label) result.label = label;
        } catch { /* An unreadable title falls back to the row ID. */ }
      }

      const ids = rawRelationIds(row.get(K.cells).get(fieldId));

      if (!ids) return { ...result, issue: 'invalid-relation' };
      result.productIds = ids;
      const checkpoint = readMigrationCheckpoint(field, ownerId);
      const hasCheckpoint = (field as Y.Map<unknown>).has(`${CHECKPOINT_PREFIX}${ownerId}`);

      const destinationId = (field as Y.Map<unknown>).get(RELATED_SUBTABLE_PENDING_MIGRATION_KEY);

      if (hasCheckpoint && (!checkpoint || checkpoint.destinationId !== destinationId ||
          !sameMigrationProducts(checkpoint.items.map((item) => item.productId), ids) ||
          checkpoint.items.some((item) => item.childId !== migrationChildId(String(database.get(K.id)), fieldId,
            checkpoint.destinationId, ownerId, item.productId)))) {
        return { ...result, issue: 'checkpoint-conflict' };
      }

      if (ids.some((id) => !productIds.has(id))) return { ...result, issue: 'missing-product' };
      result.completed = checkpoint?.status === 'complete';
      return result;
    }));

    assertCurrent();
    rows.push(...batch);
  }

  const currentIds = getLiveDatabaseRowIds(database);

  if (!currentIds || !sameMigrationProducts(ownerIds, currentIds)) throw new Error('Migration membership changed');
  return { rows };
}

export function migrationPreviewIdentity(preview: MigrationPreview): string {
  return JSON.stringify(preview.rows.map(({ ownerId, productIds, issue }) => [ownerId, productIds, issue ?? null]));
}
