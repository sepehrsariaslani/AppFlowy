import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import type { YDatabase, YDatabaseField } from '@/application/types';
import { YjsDatabaseKey as K } from '@/application/types';

export const RELATED_SUBTABLE_KEY = 'hambaftRelatedSubtableV1';
export const RELATED_SUBTABLE_LINE_ITEMS_KEY = 'hambaftRelatedSubtableLineItemsV1';
export const RELATED_SUBTABLE_INDEPENDENT_KEY = 'hambaftRelatedSubtableIndependentV1';
export const RELATED_SUBTABLE_SOURCE_FIELD_KEY = 'hambaftRelatedSubtableSourceFieldV1';
export const RELATED_SUBTABLE_PENDING_MIGRATION_KEY = 'hambaftRelatedSubtablePendingMigrationV1';
export const RELATED_SUBTABLE_FIELDS_KEY = 'hambaftRelatedSubtableFieldsV1';
export const RELATED_SUBTABLE_FIELD_PREFIX = 'hambaftRelatedSubtableFieldV1:';
export const RELATED_SUBTABLE_VALUE_PREFIX = 'hambaftRelatedSubtableValueV1:';

export type RelatedSubtableField = { id: string; name: string; fieldType: FieldType.RichText; createdAt: number };

export function readRelatedSubtableFields(field?: YDatabaseField): RelatedSubtableField[] {
  if (!field) return [];

  const fieldMap = field as Y.Map<unknown>;
  const raw = fieldMap.get(RELATED_SUBTABLE_FIELDS_KEY);
  const values = new Map<string, RelatedSubtableField>();

  fieldMap.forEach((value, key) => {
    if (!key.startsWith(RELATED_SUBTABLE_FIELD_PREFIX)) return;
    const id = key.slice(RELATED_SUBTABLE_FIELD_PREFIX.length);
    const parsed = parseRelatedSubtableField(value);

    if (parsed?.id === id) values.set(id, parsed);
  });

  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        parsed.forEach((item) => {
          const localField = parseRelatedSubtableField(item);

          if (localField && !values.has(localField.id)) values.set(localField.id, localField);
        });
      }
    } catch {
      // Ignore malformed legacy metadata and retain keyed local columns.
    }
  }

  return [...values.values()].sort((first, second) => first.createdAt - second.createdAt ||
    (first.id < second.id ? -1 : first.id > second.id ? 1 : 0));
}

function parseRelatedSubtableField(value: unknown): RelatedSubtableField | undefined {
  let parsed = value;

  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return undefined;
    }
  }

  if (!parsed || typeof parsed !== 'object') return undefined;

  const candidate = parsed as RelatedSubtableField;

  return typeof candidate.id === 'string' && typeof candidate.name === 'string' &&
    candidate.fieldType === FieldType.RichText ? { ...candidate, createdAt: Number(candidate.createdAt) || 0 } : undefined;
}

export function writeRelatedSubtableField(field: YDatabaseField, localField: RelatedSubtableField) {
  (field as Y.Map<unknown>).set(`${RELATED_SUBTABLE_FIELD_PREFIX}${localField.id}`, JSON.stringify(localField));
}

export function relatedSubtableValueKey(rowId: string, fieldId: string) {
  return `${RELATED_SUBTABLE_VALUE_PREFIX}${JSON.stringify([rowId, fieldId])}`;
}

export function readRelatedSubtableValue(cell: Y.Map<unknown> | undefined, rowId: string, fieldId: string): string {
  const value = cell?.get(relatedSubtableValueKey(rowId, fieldId));

  return typeof value === 'string' ? value : '';
}

/** Match the exact configured Relation target. Retargeting must not silently attach a new table. */
export function readRelatedSubtable(field?: YDatabaseField): string | undefined {
  if (!field || Number(field.get(K.type)) !== FieldType.Relation) return undefined;

  const marker = (field as Y.Map<unknown>).get(RELATED_SUBTABLE_KEY);

  return typeof marker === 'string' && marker && parseRelationTypeOption(field).database_id === marker
    ? marker
    : undefined;
}

export function markRelatedSubtable(field: YDatabaseField, target: string) {
  (field as Y.Map<unknown>).set(RELATED_SUBTABLE_KEY, target);
}

/** Mark a relation as an independent line-item table; rows are created in that table, not re-linked. */
export function markRelatedSubtableLineItems(field: YDatabaseField) {
  (field as Y.Map<unknown>).set(RELATED_SUBTABLE_LINE_ITEMS_KEY, 'v1');
  (field as Y.Map<unknown>).set(RELATED_SUBTABLE_INDEPENDENT_KEY, 'v1');
}

export function isRelatedSubtableLineItems(field?: YDatabaseField): boolean {
  return (field as Y.Map<unknown> | undefined)?.get(RELATED_SUBTABLE_LINE_ITEMS_KEY) === 'v1';
}

/** Independent child tables create rows in their own database and bind each row to its owner. */
export function markRelatedSubtableIndependent(field: YDatabaseField) {
  (field as Y.Map<unknown>).set(RELATED_SUBTABLE_INDEPENDENT_KEY, 'v1');
}

/** The line-item marker remains readable for databases created by earlier releases. */
export function isRelatedSubtableIndependent(field?: YDatabaseField): boolean {
  const metadata = field as Y.Map<unknown> | undefined;

  return metadata?.get(RELATED_SUBTABLE_INDEPENDENT_KEY) === 'v1' ||
    metadata?.get(RELATED_SUBTABLE_LINE_ITEMS_KEY) === 'v1';
}

/** Turning the presentation off deliberately leaves field settings and data alone. */
export function unmarkRelatedSubtable(field: YDatabaseField) {
  (field as Y.Map<unknown>).delete(RELATED_SUBTABLE_KEY);
}

export function getRelatedSubtableSnapshot(database?: YDatabase): string {
  const fields: string[] = [];

  database?.get(K.fields)?.forEach((field, id) => {
    if (readRelatedSubtable(field)) fields.push(id);
  });
  return JSON.stringify(fields);
}

export function scopedSubtableRows(linked: string[], live: string[] | null): string[] {
  // Unknown membership is not permission to load row documents.
  if (!live) return [];

  const allowed = new Set(live);

  return [...new Set(linked)].filter((id) => allowed.has(id));
}

/** An existing independent line item may be attached only to its own parent. */
export function assertLineItemOwner(currentOwnerIds: readonly string[], ownerRowId: string): void {
  if (!ownerRowId || currentOwnerIds.some((id) => id !== ownerRowId)) {
    throw new Error('Independent line item belongs to a different parent');
  }
}

/** A resumed migration must never attach an existing row for a different product. */
export function assertLineItemProduct(currentProductIds: readonly string[], productRowId: string): void {
  if (!productRowId || currentProductIds.length !== 1 || currentProductIds[0] !== productRowId) {
    throw new Error('Independent line item belongs to a different product');
  }
}

/** Limit related subtable rendering to the fields assigned to a row-page tab. */
export function filterRelatedSubtableIds(available: string[], selected?: readonly string[]): string[] {
  const allowed = selected === undefined ? undefined : new Set(selected);

  return [...new Set(available)].filter((id) => allowed === undefined || allowed.has(id));
}
