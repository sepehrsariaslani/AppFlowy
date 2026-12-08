import { FieldType } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import type { YDatabase, YDatabaseField } from '@/application/types';
import { YjsDatabaseKey as K } from '@/application/types';

import type * as Y from 'yjs';

export const RELATED_SUBTABLE_KEY = 'hambaftRelatedSubtableV1';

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

/** Limit related subtable rendering to the fields assigned to a row-page tab. */
export function filterRelatedSubtableIds(available: string[], selected?: readonly string[]): string[] {
  const allowed = selected === undefined ? undefined : new Set(selected);

  return [...new Set(available)].filter((id) => allowed === undefined || allowed.has(id));
}
