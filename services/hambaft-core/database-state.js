import * as Y from 'yjs';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function valueAt(value, key) {
  if (value instanceof Y.Map) return value.get(key);
  if (value && typeof value === 'object' && !Array.isArray(value)) return value[key];
  return undefined;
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
        if (typeof rowId !== 'string' || !UUID_PATTERN.test(rowId)) {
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
