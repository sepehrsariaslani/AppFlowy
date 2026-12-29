import * as Y from 'yjs';
import { databaseRowMetaId } from './database-row-meta.js';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD_TYPE_NAMES = [
  'RichText', 'Number', 'DateTime', 'SingleSelect', 'MultiSelect', 'Checkbox', 'URL', 'Checklist',
  'LastEditedTime', 'CreatedTime', 'Relation', 'Summary', 'Translate', 'Time', 'Media', 'Person',
  'Rollup', 'CreatedBy', 'LastEditedBy', 'Formula',
];

function valueAt(value, key) {
  if (value instanceof Y.Map) return value.get(key);
  if (value && typeof value === 'object' && !Array.isArray(value)) return value[key];
  return undefined;
}

function jsonValue(value) {
  if (value instanceof Y.Map || value instanceof Y.Array || value instanceof Y.Text) return value.toJSON();
  return value;
}

function parseTypeOption(typeId, value) {
  const option = jsonValue(value);
  if (!option || typeof option !== 'object' || Array.isArray(option)) return {};
  if (![3, 4, 14].includes(typeId)) return option;
  return Object.fromEntries(Object.entries(option).flatMap(([key, item]) => {
    if (typeof item !== 'string') return [[key, item]];
    try { return [[key, JSON.parse(item)]]; }
    catch { return []; }
  }));
}

/** Read the authoritative row membership from an AppFlowy database Yjs update. */
export function extractDatabaseRowIds(docState) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Database state is incomplete');
    const root = doc.getMap('data');
    const database = root.get('database');
    if (!(database instanceof Y.Map)) throw new Error('Database state has no database root');
    const views = database.get('views');
    if (!(views instanceof Y.Map)) return [];

    const rowIds = new Set();
    for (const view of views.values()) {
      const rowOrders = valueAt(view, 'row_orders');
      if (!(rowOrders instanceof Y.Array)) continue;
      for (const order of rowOrders.toArray()) {
        const rowId = valueAt(order, 'id');
        if (typeof rowId !== 'string' || !UUID_SHAPE.test(rowId)) {
          throw new Error('Database row order contains an invalid row id');
        }
        rowIds.add(rowId.toLowerCase());
      }
    }
    return [...rowIds];
  } finally {
    doc.destroy();
  }
}

/** Return row ids in the inline view, matching AppFlowy Cloud's database row list. */
export function extractInlineDatabaseRowIds(docState) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Database state is incomplete');
    const database = doc.getMap('data').get('database');
    if (!(database instanceof Y.Map)) throw new Error('Database state has no database root');
    const views = database.get('views');
    if (!(views instanceof Y.Map)) throw new Error('Database state has no views');

    let inlineView;
    for (const view of views.values()) {
      if (valueAt(view, 'is_inline') !== true) continue;
      if (inlineView) throw new Error('Database state has multiple inline views');
      inlineView = view;
    }
    if (!inlineView) throw new Error('Database state has no inline view');

    const rowOrders = valueAt(inlineView, 'row_orders');
    if (!(rowOrders instanceof Y.Array)) return [];
    return rowOrders.toArray().map((order) => {
      const rowId = valueAt(order, 'id');
      if (typeof rowId !== 'string' || !UUID_SHAPE.test(rowId)) {
        throw new Error('Database row order contains an invalid row id');
      }
      return rowId.toLowerCase();
    });
  } finally {
    doc.destroy();
  }
}

/** Return the database's fields in the AppFlowy Cloud row/field read shape. */
export function extractDatabaseFields(docState) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Database state is incomplete');
    const database = doc.getMap('data').get('database');
    if (!(database instanceof Y.Map)) throw new Error('Database state has no database root');
    const fields = valueAt(database, 'fields');
    if (!(fields instanceof Y.Map)) return [];

    return [...fields.entries()].map(([fieldId, field]) => {
      const rawType = valueAt(field, 'ty');
      const numericType = Number(rawType);
      const typeId = Number.isInteger(numericType) ? numericType : -1;
      const typeOptions = valueAt(field, 'type_option');
      const activeOption = valueAt(typeOptions, String(typeId));
      return {
        id: valueAt(field, 'id') ?? fieldId,
        name: typeof valueAt(field, 'name') === 'string' ? valueAt(field, 'name') : '',
        field_type: FIELD_TYPE_NAMES[typeId] ?? (typeof rawType === 'string' ? rawType : 'Unknown'),
        type_option: parseTypeOption(typeId, activeOption),
        is_primary: valueAt(field, 'is_primary') === true,
      };
    });
  } finally {
    doc.destroy();
  }
}

/** Return a persisted row using the legacy Cloud row detail response shape. */
export function extractDatabaseRowDetail(docState, rowId, databaseId) {
  assertDatabaseRowIdentity(docState, rowId, databaseId);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    const root = doc.getMap('data');
    const row = root.get('data');
    const cells = valueAt(row, 'cells');
    const meta = root.get('meta');
    const isDocumentEmpty = valueAt(meta, databaseRowMetaId(rowId, 'is_document_empty'));
    return {
      id: rowId,
      cells: cells instanceof Y.Map ? cells.toJSON() : {},
      has_doc: isDocumentEmpty === false,
      doc: null,
    };
  } finally {
    doc.destroy();
  }
}

/** Ensure a row collaboration cannot claim a different row or database identity. */
export function assertDatabaseRowIdentity(docState, rowId, databaseId) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Database row state is incomplete');
    // AppFlowy Web's YjsEditorKey.database_row resolves to the shared key "data".
    const root = doc.getMap('data').get('data');
    if (!(root instanceof Y.Map) || root.get('id') !== rowId || root.get('database_id') !== databaseId) {
      throw new Error('Database row identity does not match its database');
    }
    return true;
  } finally {
    doc.destroy();
  }
}

/** Keep AppFlowy Web's row-document availability flag in the parent row collab. */
export function setDatabaseRowHasDocument(docState, rowId, databaseId, hasDocument) {
  const doc = new Y.Doc({ guid: rowId });
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Database row state is incomplete');
    const root = doc.getMap('data');
    const row = root.get('data');
    if (!(row instanceof Y.Map) || row.get('id') !== rowId || row.get('database_id') !== databaseId) {
      throw new Error('Database row identity does not match its database');
    }
    let meta = root.get('meta');
    if (!(meta instanceof Y.Map)) {
      meta = new Y.Map();
      root.set('meta', meta);
    }
    meta.set(databaseRowMetaId(rowId, 'is_document_empty'), !hasDocument);
    return Buffer.from(Y.encodeStateAsUpdate(doc));
  } finally {
    doc.destroy();
  }
}
