import { createHash, randomBytes } from 'node:crypto';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const revisionOf = (doc) => createHash('sha256').update(Y.encodeStateAsUpdate(doc)).digest('hex');

export async function readNativeDatabase({ cloud, token, workspaceId, databaseId }) {
  const state = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + databaseId + '?collab_type=1', token);
  if (state?.object_id !== databaseId || ![0, 1].includes(state.version) ||
      !Array.isArray(state.doc_state) || !state.doc_state.length ||
      state.doc_state.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) {
    throw new ToolError('UPSTREAM_ERROR', 'وضعیت همگام‌سازی پایگاه داده معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    (state.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(state.doc_state));
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('incomplete');
    const database = doc.getMap('data').get('database');
    if (!(database instanceof Y.Map) || database.get('id') !== databaseId || !(database.get('views') instanceof Y.Map)) {
      throw new Error('invalid database');
    }
    return { doc, database, revision: revisionOf(doc) };
  } catch {
    doc.destroy();
    throw new ToolError('VERSION_CONFLICT', 'ساختار همگام‌سازی پایگاه داده سازگار نیست.', true);
  }
}

export function changeRowOrders(state, ids, deleted) {
  const requested = new Set(ids);
  const seen = new Set();
  const views = state.database.get('views');
  const changes = [];
  for (const view of views.values()) {
    const orders = view instanceof Y.Map && view.get('row_orders');
    if (!(orders instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های یکی از نماها معتبر نیست.');
    for (let index = 0; index < orders.length; index++) {
      const entry = orders.get(index);
      if (!requested.has(entry?.id)) continue;
      seen.add(entry.id);
      if (Boolean(entry.is_deleted) === deleted) throw new ToolError('VERSION_CONFLICT', 'وضعیت سطل زباله ردیف تغییر کرده است.');
      const next = { ...entry };
      if (deleted) next.is_deleted = true;
      else delete next.is_deleted;
      changes.push({ orders, index, next });
    }
  }
  if (seen.size !== requested.size) throw new ToolError('RESOURCE_NOT_FOUND', 'برخی ردیف‌ها در پایگاه داده پیدا نشدند.');
  state.doc.transact(() => {
    for (const { orders, index, next } of changes) {
      orders.delete(index, 1);
      orders.insert(index, [next]);
    }
  }, 'hambaft-mcp');
}

export function listDeletedRowIds(state) {
  const statuses = new Map();
  for (const view of state.database.get('views').values()) {
    const orders = view instanceof Y.Map && view.get('row_orders');
    if (!(orders instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
    for (const row of orders.toArray()) {
      if (typeof row?.id !== 'string') throw new ToolError('VERSION_CONFLICT', 'شناسه ردیف معتبر نیست.');
      const deleted = Boolean(row.is_deleted);
      if (statuses.has(row.id) && statuses.get(row.id) !== deleted) throw new ToolError('VERSION_CONFLICT', 'وضعیت ردیف بین نماها یکسان نیست.');
      statuses.set(row.id, deleted);
    }
  }
  return [...statuses].filter(([, deleted]) => deleted).map(([id]) => id);
}

export async function updateRowOrders(context, ids, deleted, expectedRevision) {
  return mutateNativeDatabase(context, expectedRevision, (state) => changeRowOrders(state, ids, deleted));
}

export async function mutateNativeDatabase(context, expectedRevision, mutate) {
  const state = await readNativeDatabase(context);
  try {
    if (state.revision !== expectedRevision) throw new ToolError('VERSION_CONFLICT', 'پایگاه داده پس از پیش‌نمایش تغییر کرده است.');
    const before = Y.encodeStateVector(state.doc);
    mutate(state);
    const afterRevision = revisionOf(state.doc);
    const update = Y.encodeStateAsUpdate(state.doc, before);
    const current = await readNativeDatabase(context);
    try {
      if (current.revision !== expectedRevision) throw new ToolError('VERSION_CONFLICT', 'پایگاه داده هنگام تغییر ردیف‌ها تغییر کرده است.');
    } finally { current.doc.destroy(); }
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.databaseId + '/web-update', context.token, {
      method: 'POST', body: { collab_type: 1, doc_state: Array.from(update) },
    });
    return afterRevision;
  } finally { state.doc.destroy(); }
}

export function renameNativeField(state, fieldId, name) {
  const field = state.database.get('fields')?.get(fieldId);
  if (!(field instanceof Y.Map)) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
  state.doc.transact(() => {
    field.set('name', name);
    field.set('last_modified', String(Math.floor(Date.now() / 1000)));
  }, 'hambaft-mcp');
}

export function reorderNativeFields(state, ids) {
  const fields = state.database.get('fields');
  if (!(fields instanceof Y.Map) || new Set(ids).size !== ids.length || fields.size !== ids.length ||
      ids.some((id) => !fields.has(id))) throw new ToolError('VALIDATION_ERROR', 'ترتیب باید شامل همه فیلدهای پایگاه داده باشد.');
  const views = state.database.get('views');
  const replacements = [];
  for (const view of views.values()) {
    const orders = view instanceof Y.Map && view.get('field_orders');
    if (!(orders instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب فیلدهای نما معتبر نیست.');
    const entries = new Map(orders.toArray().map((entry) => [entry?.id, entry]));
    if (entries.size !== ids.length || ids.some((id) => !entries.has(id))) {
      throw new ToolError('VERSION_CONFLICT', 'فیلدهای نما با ساختار پایگاه داده یکسان نیستند.');
    }
    replacements.push({ orders, entries });
  }
  state.doc.transact(() => {
    for (const { orders, entries } of replacements) {
      orders.delete(0, orders.length);
      orders.insert(0, ids.map((id) => entries.get(id)));
    }
  }, 'hambaft-mcp');
}

function nativeView(state, viewId) {
  const view = state.database.get('views').get(viewId);
  if (!(view instanceof Y.Map) || view.get('id') !== viewId || view.get('database_id') !== state.database.get('id')) {
    throw new ToolError('RESOURCE_NOT_FOUND', 'نمای پایگاه داده پیدا نشد.');
  }
  return view;
}

function jsonValue(value) {
  if (value instanceof Y.Map) return Object.fromEntries([...value.entries()].map(([key, item]) => [key, jsonValue(item)]));
  if (value instanceof Y.Array) return value.toArray().map(jsonValue);
  if (typeof value === 'bigint') return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
  if (Array.isArray(value)) return value.map(jsonValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonValue(v)]));
  return value;
}

export function describeNativeView(state, viewId) {
  const view = nativeView(state, viewId);
  const result = {};
  for (const key of ['id', 'database_id', 'name', 'layout', 'embedded', 'field_orders', 'field_settings', 'filters', 'sorts', 'groups', 'layout_settings']) {
    if (view.has(key)) result[key] = jsonValue(view.get(key));
  }
  const rows = view.get('row_orders');
  result.row_count = rows instanceof Y.Array ? rows.toArray().filter((r) => !r?.is_deleted).length : null;
  result.revision = state.revision;
  return result;
}

export function readNativeGridQuery(state, viewId) {
  const view = nativeView(state, viewId);
  const orders = view.get('row_orders');
  if (!(orders instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  return { ...describeNativeView(state, viewId), row_orders: jsonValue(orders) };
}

export function setNativeViewVisibility(state, viewId, fieldId, visibility) {
  const view = nativeView(state, viewId);
  const field = state.database.get('fields')?.get(fieldId);
  const settings = view.get('field_settings');
  const value = { always_shown: 0, hide_when_empty: 1, always_hidden: 2 }[visibility];
  if (!(field instanceof Y.Map) || !(settings instanceof Y.Map) || value === undefined || field.get('is_primary') === true && value !== 0) {
    throw new ToolError('VALIDATION_ERROR', 'نمایش فیلد در این نما قابل تغییر نیست.');
  }
  state.doc.transact(() => {
    let setting = settings.get(fieldId);
    if (!setting) { setting = new Y.Map(); settings.set(fieldId, setting); }
    if (!(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد سازگار نیست.');
    setting.set('visibility', value);
  }, 'hambaft-mcp');
}

export function setNativeViewSorts(state, viewId, sorts) {
  const view = nativeView(state, viewId);
  const fields = state.database.get('fields');
  const current = view.get('sorts');
  if (!(fields instanceof Y.Map) || !(current instanceof Y.Array) || new Set(sorts.map((s) => s.field_id)).size !== sorts.length ||
      sorts.some((s) => !fields.has(s.field_id) || !['asc', 'desc'].includes(s.direction))) {
    throw new ToolError('VALIDATION_ERROR', 'مرتب‌سازی نما معتبر نیست.');
  }
  state.doc.transact(() => {
    if (current.length) current.delete(0, current.length);
    for (const sort of sorts) {
      const entry = new Y.Map();
      entry.set('id', randomBytes(6).toString('base64url'));
      entry.set('field_id', sort.field_id);
      entry.set('condition', sort.direction === 'asc' ? 0 : 1);
      current.push([entry]);
    }
  }, 'hambaft-mcp');
}
