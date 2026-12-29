import { createHash } from 'node:crypto';
import { parse as parseUuid } from 'uuid';
import * as Y from 'yjs';

export class DatabaseMutationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'DatabaseMutationError';
    this.status = status;
    this.code = code;
  }
}

function invalid(message) {
  throw new DatabaseMutationError(400, 'INVALID_REQUEST', message);
}

function conflict(message) {
  throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function assertSafeJson(value, depth = 0) {
  if (depth > 32) invalid('Database cell data is nested too deeply.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    value.forEach((item) => assertSafeJson(item, depth + 1));
    return;
  }
  if (!isRecord(value)) invalid('Database cell data must contain JSON values.');
  for (const [key, item] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) invalid('Database cell data contains an unsafe property name.');
    assertSafeJson(item, depth + 1);
  }
}

export function validateLegacyRowRequest(input) {
  if (!isRecord(input) || !isRecord(input.cells)) invalid('The row request must include a cells object.');
  const entries = Object.entries(input.cells);
  if (entries.length > 200) invalid('A row can contain at most 200 cell values per request.');
  for (const [key, value] of entries) {
    if (!key || key.length > 256 || ['__proto__', 'prototype', 'constructor'].includes(key)) {
      invalid('A row field identifier is invalid.');
    }
    assertSafeJson(value);
  }
  const document = input.document ?? '';
  if (typeof document !== 'string' || document.length > 1024 * 1024) invalid('The row document value is invalid.');
  if (document.length) {
    throw new DatabaseMutationError(501, 'ROW_DOCUMENTS_NOT_IMPLEMENTED', 'Row document content is not available in this backend yet.');
  }
  if (input.pre_hash !== undefined && (typeof input.pre_hash !== 'string' || input.pre_hash.length < 1 || input.pre_hash.length > 1024)) {
    invalid('pre_hash must contain 1 to 1024 characters.');
  }
  return { cells: input.cells, pre_hash: input.pre_hash };
}

export function mapLegacyCellsToFieldIds(docState, inputCells) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) conflict('The database state is incomplete.');
    const database = doc.getMap('data').get('database');
    const fields = database instanceof Y.Map ? database.get('fields') : undefined;
    if (!(fields instanceof Y.Map)) conflict('Database fields are not available.');

    const byId = new Map();
    const byName = new Map();
    for (const [fieldId, field] of fields.entries()) {
      if (!(field instanceof Y.Map)) continue;
      byId.set(fieldId, fieldId);
      const name = field.get('name');
      if (typeof name !== 'string' || !name) continue;
      const current = byName.get(name);
      byName.set(name, current === undefined ? fieldId : null);
    }

    const cells = {};
    for (const [key, value] of Object.entries(inputCells)) {
      const fieldId = byId.get(key) ?? byName.get(key);
      if (!fieldId) invalid(`Unknown or ambiguous database field: ${key}.`);
      cells[fieldId] = { data: value };
    }
    return cells;
  } finally {
    doc.destroy();
  }
}

export function validateLegacyFieldRequest(input) {
  if (!isRecord(input) || typeof input.name !== 'string') invalid('The database field request is invalid.');
  const name = input.name.trim();
  if (!name || name.length > 120) invalid('The database field name must contain 1 to 120 characters.');
  if (!Number.isInteger(input.field_type) || input.field_type < 0 || input.field_type > 19) {
    invalid('The database field type is invalid.');
  }
  const typeOptionData = input.type_option_data ?? {};
  if (!isRecord(typeOptionData)) invalid('The database field type options must be an object.');
  assertSafeJson(typeOptionData);
  return { name, field_type: input.field_type, type_option_data: typeOptionData };
}

export function appendDatabaseField(databaseDoc, { fieldId, name, fieldType, typeOptionData }) {
  const database = databaseDoc.getMap('data').get('database');
  if (!(database instanceof Y.Map) || typeof database.get('id') !== 'string') {
    conflict('Database state is not available.');
  }
  const fields = database.get('fields');
  const views = database.get('views');
  if (!(fields instanceof Y.Map) || !(views instanceof Y.Map)) conflict('Database fields or views are not available.');
  if (fields.has(fieldId)) conflict('The field identity already exists.');

  const typeOptions = new Y.Map();
  typeOptions.set(String(fieldType), new Y.Map(Object.entries(typeOptionData)));
  fields.set(fieldId, new Y.Map([
    ['id', fieldId],
    ['name', name],
    ['ty', fieldType],
    ['icon', ''],
    ['is_primary', false],
    ['type_option', typeOptions],
  ]));

  for (const view of views.values()) {
    if (!(view instanceof Y.Map)) continue;
    let fieldOrders = view.get('field_orders');
    if (!(fieldOrders instanceof Y.Array)) {
      fieldOrders = new Y.Array();
      view.set('field_orders', fieldOrders);
    }
    if (!fieldOrders.toArray().some((entry) => entry?.id === fieldId)) fieldOrders.push([{ id: fieldId }]);

    let fieldSettings = view.get('field_settings');
    if (!(fieldSettings instanceof Y.Map)) {
      fieldSettings = new Y.Map();
      view.set('field_settings', fieldSettings);
    }
    if (!fieldSettings.has(fieldId)) fieldSettings.set(fieldId, new Y.Map([['visibility', 0], ['width', 180], ['wrap', false]]));
  }
}

export function legacyUpsertRowId(workspaceId, databaseId, preHash) {
  if (typeof preHash !== 'string' || preHash.length < 1 || preHash.length > 1024) {
    invalid('pre_hash must contain 1 to 1024 characters.');
  }
  const workspaceBytes = parseUuid(workspaceId);
  const databaseBytes = parseUuid(databaseId);
  if (!workspaceBytes || !databaseBytes) invalid('workspace_id and database_id must be valid UUIDs.');
  const digest = createHash('sha256')
    .update(workspaceBytes)
    .update(databaseBytes)
    .update(preHash)
    .digest();
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
