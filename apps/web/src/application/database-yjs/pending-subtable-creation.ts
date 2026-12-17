import * as Y from 'yjs';

import type { YDatabase } from '@/application/types';

const PREFIX = 'hambaftPendingSubtableCreationV1:';

export interface PendingSubtableCreation {
  version: 1;
  requestViewId: string;
  parentViewId: string;
  mode: 'new' | 'line-items';
  name: string;
  productDatabaseId: string;
  productFieldId: string;
  replaceFieldId?: string;
  destinationDatabaseId?: string;
  destinationViewId?: string;
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

function parse(key: string, value: unknown): PendingSubtableCreation | undefined {
  if (typeof value !== 'string' || value.length > 4096) return;
  let raw: unknown;

  try { raw = JSON.parse(value); } catch { return; }

  if (!raw || typeof raw !== 'object') return;
  const record = raw as Partial<PendingSubtableCreation>;

  if (record.version !== 1 || !validId(record.requestViewId) || key !== `${PREFIX}${record.requestViewId}` ||
      !validId(record.parentViewId) || (record.mode !== 'new' && record.mode !== 'line-items') ||
      typeof record.name !== 'string' || !record.name.trim() || record.name.length > 100 ||
      typeof record.productDatabaseId !== 'string' || typeof record.productFieldId !== 'string' ||
      (record.mode === 'line-items' && !validId(record.productDatabaseId)) ||
      (record.replaceFieldId !== undefined && !validId(record.replaceFieldId)) ||
      Boolean(record.destinationDatabaseId) !== Boolean(record.destinationViewId) ||
      (record.destinationDatabaseId !== undefined && !validId(record.destinationDatabaseId)) ||
      (record.destinationViewId !== undefined && !validId(record.destinationViewId))) return;

  return record as PendingSubtableCreation;
}

/** These records are recovery hints, not proof that the server created a database. */
export function readPendingSubtableCreations(database?: YDatabase): PendingSubtableCreation[] {
  const records: PendingSubtableCreation[] = [];

  (database as Y.Map<unknown> | undefined)?.forEach((value, key) => {
    if (!key.startsWith(PREFIX)) return;
    const record = parse(key, value);

    if (record) records.push(record);
  });
  return records.sort((a, b) => a.requestViewId.localeCompare(b.requestViewId));
}

/** An unreadable recovery record must not silently permit another creation. */
export function readInvalidPendingSubtableCreationKeys(database?: YDatabase): string[] {
  const keys: string[] = [];

  (database as Y.Map<unknown> | undefined)?.forEach((value, key) => {
    if (key.startsWith(PREFIX) && !parse(key, value)) keys.push(key);
  });
  return keys.sort();
}

export function writePendingSubtableCreation(database: YDatabase, record: PendingSubtableCreation): void {
  const key = `${PREFIX}${record.requestViewId}`;
  const value = JSON.stringify(record);

  if (!parse(key, value)) throw new Error('Pending subtable creation is invalid');
  (database as Y.Map<unknown>).set(key, value);
}

export function removePendingSubtableCreation(database: YDatabase, requestViewId: string): void {
  if (!validId(requestViewId)) return;
  (database as Y.Map<unknown>).delete(`${PREFIX}${requestViewId}`);
}

/** Never remove a record that became valid while a confirmation was open. */
export function removeInvalidPendingSubtableCreation(database: YDatabase, key: string): boolean {
  const metadata = database as Y.Map<unknown>;

  if (!key.startsWith(PREFIX) || !metadata.has(key) || parse(key, metadata.get(key))) return false;
  metadata.delete(key);
  return true;
}
