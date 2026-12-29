import * as Y from 'yjs';
import { databaseRowMetaId } from './database-row-meta.js';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_REQUEST_BYTES = 1024 * 1024;
const META_NAMESPACE_KEYS = {
  documentEmpty: 'is_document_empty',
  icon: 'icon_id',
  cover: 'cover_id',
};

export class DatabaseRowCreationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'DatabaseRowCreationError';
    this.status = status;
    this.code = code;
  }
}

function invalid(message) {
  throw new DatabaseRowCreationError(400, 'INVALID_REQUEST', message);
}

function conflict(message) {
  throw new DatabaseRowCreationError(409, 'ROW_CREATION_CONFLICT', message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function assertSafeJson(value, depth = 0) {
  if (depth > 32) invalid('Row cells are nested too deeply.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    value.forEach((child) => assertSafeJson(child, depth + 1));
    return;
  }
  if (!isRecord(value)) invalid('Row cells contain an unsupported value.');
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) invalid('Row cells contain an unsafe property name.');
    assertSafeJson(child, depth + 1);
  }
}

function assertUuid(value, name) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    invalid(`${name} must be a UUID.`);
  }
}

export function validateDefaultRowRequest(request) {
  if (!isRecord(request) || request.schema_version !== 'v1') invalid('The row creation request is invalid.');
  assertUuid(request.request_id, 'request_id');
  assertUuid(request.row_id, 'row_id');
  if (typeof request.database_restore_id !== 'string' ||
      (request.database_restore_id !== NIL_UUID && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.database_restore_id))) {
    invalid('database_restore_id must be a UUID.');
  }
  assertUuid(request.source_view_id, 'source_view_id');
  request.request_id = request.request_id.toLowerCase();
  request.row_id = request.row_id.toLowerCase();
  request.source_view_id = request.source_view_id.toLowerCase();
  request.database_restore_id = request.database_restore_id.toLowerCase();
  if (!isRecord(request.cells)) invalid('cells must be an object.');
  for (const [fieldId, cell] of Object.entries(request.cells)) {
    if (!fieldId || ['__proto__', 'prototype', 'constructor'].includes(fieldId) || !isRecord(cell)) {
      invalid('Each row cell must be an object keyed by a field id.');
    }
    assertSafeJson(cell);
  }
  if (!Number.isInteger(request.height) || request.height < 1 || request.height > 10000) invalid('height is invalid.');
  if (typeof request.visibility !== 'boolean') invalid('visibility must be a boolean.');
  if (!isRecord(request.presentation)) invalid('presentation must be an object.');
  if (request.presentation.icon_url != null &&
      (typeof request.presentation.icon_url !== 'string' || request.presentation.icon_url.length > 4096)) {
    invalid('presentation.icon_url is invalid.');
  }
  const cover = request.presentation.cover;
  if (cover != null && (!isRecord(cover) || typeof cover.data !== 'string' || cover.data.length > 500000 ||
      !Number.isInteger(cover.upload_type) || cover.upload_type < 0 || cover.upload_type > 16 ||
      !Number.isInteger(cover.cover_type) || cover.cover_type < 0 || cover.cover_type > 32 ||
      !Number.isFinite(cover.offset) || cover.offset < -100000 || cover.offset > 100000)) {
    invalid('presentation.cover is invalid.');
  }
  const position = request.position;
  if (!isRecord(position) || !['start', 'end', 'before', 'after'].includes(position.kind)) {
    invalid('position is invalid.');
  }
  if (position.kind === 'before' || position.kind === 'after') {
    assertUuid(position.row_id, 'position.row_id');
    position.row_id = position.row_id.toLowerCase();
  }
  if ((position.kind === 'start' || position.kind === 'end') && Object.hasOwn(position, 'row_id')) {
    invalid('position.row_id is only valid for before or after.');
  }
  if (Buffer.byteLength(JSON.stringify(request), 'utf8') > MAX_REQUEST_BYTES) {
    throw new DatabaseRowCreationError(413, 'REQUEST_TOO_LARGE', 'The row creation request is too large.');
  }
  return request;
}

function rowOrderIndex(orders, position, sourceView) {
  const entries = orders.toArray();
  if (position.kind === 'start') return 0;
  if (position.kind === 'end') return entries.length;
  const anchorIndex = entries.findIndex((entry) => entry?.id === position.row_id && entry?.is_deleted !== true);
  if (sourceView && anchorIndex < 0) conflict('The selected row position is no longer available.');
  if (anchorIndex < 0) return entries.length;
  return anchorIndex + (position.kind === 'after' ? 1 : 0);
}

/** Mutate an already-loaded database Y.Doc with the web's default-row Yjs shape. */
export function appendDefaultRowToDatabase(databaseDoc, request, databaseId) {
  const root = databaseDoc.getMap('data');
  const database = root.get('database');
  if (!(database instanceof Y.Map) || database.get('id') !== databaseId) {
    throw new DatabaseRowCreationError(409, 'DATABASE_STATE_CHANGED', 'The database state is unavailable.');
  }
  const fields = database.get('fields');
  if (!(fields instanceof Y.Map)) conflict('The database fields are not available.');
  for (const fieldId of Object.keys(request.cells)) {
    if (!fields.has(fieldId)) conflict('A row cell refers to a field that is not in this database.');
  }
  const views = database.get('views');
  if (!(views instanceof Y.Map)) conflict('The database views are not available.');
  const source = views.get(request.source_view_id);
  const sourceOrders = source instanceof Y.Map ? source.get('row_orders') : undefined;
  if (!(sourceOrders instanceof Y.Array)) conflict('The selected database view is not available.');

  for (const view of views.values()) {
    const orders = view instanceof Y.Map ? view.get('row_orders') : undefined;
    if (!(orders instanceof Y.Array)) continue;
    if (orders.toArray().some((entry) => entry?.id === request.row_id)) {
      conflict('This row id already exists in the database.');
    }
  }
  if (request.position.row_id === request.row_id) conflict('A row cannot be positioned relative to itself.');

  let insertedSource = false;
  views.forEach((view, viewId) => {
    const orders = view instanceof Y.Map ? view.get('row_orders') : undefined;
    if (!(orders instanceof Y.Array)) {
      if (viewId === request.source_view_id) conflict('The selected database view is not available.');
      return;
    }
    const sourceView = viewId === request.source_view_id;
    const index = sourceView
      ? rowOrderIndex(orders, request.position, true)
      : request.position.kind === 'before' || request.position.kind === 'after'
        ? rowOrderIndex(orders, request.position, false)
        : orders.length;
    orders.insert(index, [{ id: request.row_id, height: request.height }]);
    if (sourceView) insertedSource = true;
  });
  if (!insertedSource) conflict('The selected database view is not available.');
}

export function createDefaultRowCollaboration(request, databaseId) {
  const doc = new Y.Doc({ guid: request.row_id });
  const row = new Y.Map();
  const cells = new Y.Map();
  const meta = new Y.Map();
  const now = String(Math.floor(Date.now() / 1000));
  for (const [fieldId, cell] of Object.entries(request.cells)) {
    cells.set(fieldId, new Y.Map(Object.entries(cell)));
  }
  row.set('id', request.row_id);
  row.set('database_id', databaseId);
  row.set('visibility', request.visibility);
  row.set('height', request.height);
  row.set('created_at', now);
  row.set('last_modified', now);
  row.set('cells', cells);
  meta.set(databaseRowMetaId(request.row_id, META_NAMESPACE_KEYS.documentEmpty), true);
  if (request.presentation.icon_url) meta.set(databaseRowMetaId(request.row_id, META_NAMESPACE_KEYS.icon), request.presentation.icon_url);
  if (request.presentation.cover) meta.set(databaseRowMetaId(request.row_id, META_NAMESPACE_KEYS.cover), JSON.stringify(request.presentation.cover));
  doc.getMap('data').set('data', row);
  doc.getMap('data').set('meta', meta);
  return doc;
}

export function encodeCreatedRowCollaboration(doc) {
  const stateVector = Y.encodeStateVector(doc);
  const state = Y.encodeStateAsUpdate(doc);
  const encoded = Buffer.allocUnsafe(17 + stateVector.byteLength + state.byteLength);
  let offset = 0;
  encoded.writeBigUInt64LE(BigInt(stateVector.byteLength), offset);
  offset += 8;
  Buffer.from(stateVector).copy(encoded, offset);
  offset += stateVector.byteLength;
  encoded.writeBigUInt64LE(BigInt(state.byteLength), offset);
  offset += 8;
  Buffer.from(state).copy(encoded, offset);
  offset += state.byteLength;
  encoded[offset] = 0;
  return encoded.toString('base64');
}

export function emptyRestoreId() {
  return NIL_UUID;
}
