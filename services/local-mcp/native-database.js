import { createHash, randomBytes } from 'node:crypto';
import * as Y from 'yjs';
import { compileSimpleViewFilters, ToolError } from './tool-query.js';
import { formulaDependencies } from './formula-validator.js';
import { nativeRevision, requireRevision, withNativeWriteLock } from './native-revision.js';


export async function readNativeDatabase({ cloud, token, workspaceId, databaseId, includeRevision = true }) {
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
    // Schema-only reads can avoid walking and hashing every view and row order.
    // Write paths retain the revision used to detect conflicting changes.
    return { doc, database, revision: includeRevision ? nativeRevision(doc) : undefined };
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

function nativeRowStatuses(state) {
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
  return statuses;
}
export function listDeletedRowIds(state) {
  return [...nativeRowStatuses(state)].filter(([, deleted]) => deleted).map(([id]) => id);
}
export function listNativeRowIds(state) { return [...nativeRowStatuses(state).keys()]; }

export async function updateRowOrders(context, ids, deleted, expectedRevision) {
  return mutateNativeDatabase(context, expectedRevision, (state) => changeRowOrders(state, ids, deleted));
}

export async function mutateNativeDatabase(context, expectedRevision, mutate) {
  return withNativeWriteLock(JSON.stringify([context.workspaceId, 'database', context.databaseId]), async () => {
    const state = await readNativeDatabase(context);
    try {
      requireRevision(state.revision, expectedRevision, 'پایگاه داده پس از پیش‌نمایش تغییر کرده است.');
      const originalViews = new Map([...state.database.get('views').entries()].map(([id, view]) =>
        [id, view instanceof Y.Map ? view.get('id') : null]));
      const before = Y.encodeStateVector(state.doc);
      await mutate(state);
      const views = state.database.get('views');
      if (!(views instanceof Y.Map) || [...originalViews].some(([id, identity]) =>
        id !== context.allowedRemovedViewId && (!(views.get(id) instanceof Y.Map) || views.get(id).get('id') !== identity))) {
        throw new ToolError('VERSION_CONFLICT', 'تغییر ساختار یکی از نماهای موجود را حذف می‌کند. عملیات متوقف شد.');
      }
      const expectedViews = [...views.keys()];
      const afterRevision = nativeRevision(state.doc);
      const update = Y.encodeStateAsUpdate(state.doc, before);
      const current = await readNativeDatabase(context);
      try {
        requireRevision(current.revision, expectedRevision, 'پایگاه داده هنگام تغییر ردیف‌ها تغییر کرده است.');
      } finally { current.doc.destroy(); }
      await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.databaseId + '/web-update', context.token, {
        method: 'POST', body: { collab_type: 1, doc_state: Array.from(update) },
      });
      if (context.verifyViews !== false) {
        const saved = await readNativeDatabase(context);
        try {
          const actual = saved.database.get('views');
          const missing = expectedViews.filter((id) => !actual.has(id));
          if (missing.length) throw new ToolError('PARTIAL_FAILURE', 'پس از نوشتن، وجود همه نماها تأیید نشد.', false,
            { database_id: context.databaseId, missing_view_ids: missing, stage: 'verify_views' });
        } finally { saved.doc.destroy(); }
      }
      return afterRevision;
    } finally { state.doc.destroy(); }
  });
}

export function renameNativeField(state, fieldId, name) {
  const field = state.database.get('fields')?.get(fieldId);
  if (!(field instanceof Y.Map)) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
  state.doc.transact(() => {
    field.set('name', name);
    field.set('last_modified', String(Math.floor(Date.now() / 1000)));
  }, 'hambaft-mcp');
}

// The caller checks rows before switching, or supplies a separate conversion journal.
export function switchNativeEmptyField(state, fieldId, type, { structured = false } = {}) {
  const fields = state.database.get('fields'), views = state.database.get('views');
  const field = fields instanceof Y.Map && fields.get(fieldId);
  if (!(field instanceof Y.Map) || !(views instanceof Y.Map)) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
  const targets = structured ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 5, 6];
  if (field.get('is_primary') === true || ![0, 1, 2, 3, 4, 5, 6].includes(Number(field.get('ty'))) || !targets.includes(type)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'تغییر این نوع فیلد پشتیبانی نمی‌شود.');
  }
  const types = field.get('type_option');
  if (!(types instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات نوع فیلد معتبر نیست.');
  if (types.has(String(type)) && !(types.get(String(type)) instanceof Y.Map)) {
    throw new ToolError('VERSION_CONFLICT', 'تنظیمات نوع مقصد معتبر نیست.');
  }
  for (const [id, other] of fields.entries()) {
    if (id !== fieldId && JSON.stringify(jsonValue(other)).includes(fieldId)) {
      throw new ToolError('VALIDATION_ERROR', 'فیلد در تنظیمات فیلد دیگری استفاده شده است.');
    }
  }
  for (const view of views.values()) {
    if (!(view instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار نما معتبر نیست.');
    for (const key of ['filters', 'sorts', 'groups', 'layout_settings']) {
      const value = view.get(key);
      if (value !== undefined && JSON.stringify(jsonValue(value)).includes(fieldId)) {
        throw new ToolError('VALIDATION_ERROR', 'ابتدا ارجاع فیلد را از تنظیمات نما بردارید.');
      }
    }
  }
  state.doc.transact(() => {
    if (!types.has(String(type))) {
      const option = new Y.Map();
      if (type === 1) option.set('format', 0);
      if (type === 2) { option.set('date_format', 3); option.set('time_format', 1); option.set('include_time', true); }
      if (type === 3 || type === 4) option.set('content', JSON.stringify({ disable_color: false, options: [] }));
      if (type === 6) { option.set('url', ''); option.set('content', ''); }
      types.set(String(type), option);
    }
    field.set('ty', type);
    field.set('last_modified', String(Math.floor(Date.now() / 1000)));
  }, 'hambaft-mcp');
}

export function updateNativeFieldOptions(state, fieldId, type, options) {
  const field = state.database.get('fields')?.get(fieldId);
  const types = field instanceof Y.Map && field.get('type_option');
  const current = types instanceof Y.Map && types.get(String(type));
  if (!(current instanceof Y.Map) || Number(field.get('ty')) !== type) {
    throw new ToolError('INVALID_FIELD_TYPE', 'نوع فیلد با تنظیمات درخواستی سازگار نیست.');
  }
  state.doc.transact(() => {
    for (const [key, value] of Object.entries(options)) current.set(key, value);
    field.set('last_modified', String(Math.floor(Date.now() / 1000)));
  }, 'hambaft-mcp');
}

const selectColors = ['Purple', 'Pink', 'LightPink', 'Orange', 'Yellow', 'Lime', 'Green', 'Aqua', 'Blue', 'Cream',
  'Mint', 'Sky', 'Lilac', 'Pearl', 'Sunset', 'Coral', 'Sapphire', 'Moss', 'Sand', 'Charcoal'];
export const selectOptionColors = selectColors;

export function setNativeSelectOptions(state, fieldId, requested) {
  const field = state.database.get('fields')?.get(fieldId);
  const type = field instanceof Y.Map && Number(field.get('ty'));
  if (![3, 4].includes(type)) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد باید انتخاب تکی یا چندگانه باشد.');
  const option = field.get('type_option')?.get?.(String(type));
  if (!(option instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد انتخاب معتبر نیست.');
  let content;
  try { content = JSON.parse(option.get('content') ?? '{"disable_color":false,"options":[]}'); } catch { /* rejected below */ }
  if (!Array.isArray(content?.options) || content.options.some((o) => !o || typeof o.id !== 'string' || typeof o.name !== 'string')) {
    throw new ToolError('VERSION_CONFLICT', 'گزینه‌های انتخاب معتبر نیستند.');
  }
  const old = new Map(content.options.map((o) => [o.id, o]));
  if (old.size !== content.options.length) throw new ToolError('VERSION_CONFLICT', 'شناسه گزینه‌ها تکراری است.');
  const seen = new Set(), names = new Set(), added = [], newOptions = [];
  const next = requested.map((item) => {
    if (item.id && (!old.has(item.id) || seen.has(item.id))) throw new ToolError('VALIDATION_ERROR', 'شناسه گزینه معتبر نیست.');
    const name = item.name.trim(), normalized = name.toLocaleLowerCase();
    if (!name || names.has(normalized) || item.color && !selectColors.includes(item.color)) {
      throw new ToolError('VALIDATION_ERROR', 'نام یا رنگ گزینه معتبر نیست.');
    }
    names.add(normalized);
    if (item.id) { seen.add(item.id); return { ...old.get(item.id), name, ...(item.color ? { color: item.color } : {}) }; }
    let id;
    do { id = randomBytes(6).toString('base64url'); } while (old.has(id) || added.includes(id));
    added.push(id);
    const palette = selectColors.slice(0, 10);
    const frequency = (color) => [...content.options, ...newOptions].filter((o) => o.color === color).length;
    const color = item.color ?? palette.reduce((best, c) => frequency(c) < frequency(best) ? c : best);
    const result = { id, name, color };
    newOptions.push(result);
    return result;
  });
  if (seen.size !== old.size) throw new ToolError('VALIDATION_ERROR', 'حذف گزینه با این ابزار مجاز نیست. همه شناسه‌های موجود را بفرستید.');
  const groupColumns = [];
  for (const view of state.database.get('views').values()) {
    const groups = view instanceof Y.Map && view.get('groups');
    if (!groups) continue;
    if (!(groups instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'گروه‌های نما معتبر نیستند.');
    for (const group of groups.toArray()) {
      if (!(group instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار گروه نما معتبر نیست.');
      if (group.get('field_id') !== fieldId) continue;
      const columns = group.get('groups');
      if (!(columns instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ستون‌های گروه معتبر نیستند.');
      groupColumns.push(columns);
    }
  }
  updateNativeFieldOptions(state, fieldId, type, { content: JSON.stringify({ ...content, options: next }) });
  state.doc.transact(() => {
    for (const columns of groupColumns) for (const id of added) {
      const column = new Y.Map();
      column.set('id', id); column.set('visible', true); columns.push([column]);
    }
  }, 'hambaft-mcp');
  return next;
}

// Match the web editor: remove the option and its group/filter references.
// Existing row cells retain their IDs, which the editor ignores when absent.
export function deleteNativeSelectOption(state, fieldId, optionId) {
  const field = state.database.get('fields')?.get(fieldId);
  const type = field instanceof Y.Map && Number(field.get('ty'));
  if (![3, 4].includes(type)) throw new ToolError('INVALID_FIELD_TYPE', 'فیلد باید انتخاب تکی یا چندگانه باشد.');
  const option = field.get('type_option')?.get?.(String(type));
  if (!(option instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد انتخاب معتبر نیست.');
  let content;
  try { content = JSON.parse(option.get('content')); } catch { /* rejected below */ }
  if (!Array.isArray(content?.options)) throw new ToolError('VERSION_CONFLICT', 'گزینه‌های انتخاب معتبر نیستند.');
  const matches = content.options.filter((item) => item?.id === optionId);
  if (matches.length !== 1) throw new ToolError('RESOURCE_NOT_FOUND', 'گزینه انتخاب پیدا نشد یا شناسه آن تکراری است.');
  const changes = [];
  function visitFilter(node, depth) {
    if (depth > 20 || !(node instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار فیلترهای نما معتبر نیست.');
    if (node.get('field_id') === fieldId) {
      const value = node.get('content');
      if (value !== undefined && typeof value !== 'string') throw new ToolError('VERSION_CONFLICT', 'مقدار فیلتر نما معتبر نیست.');
      if (typeof value === 'string') {
        const ids = value.split(',');
        if (ids.includes(optionId)) changes.push(() => node.set('content', ids.filter((id) => id !== optionId).join(',')));
      }
    }
    const children = node.get('children');
    if (children !== undefined) {
      if (!(children instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'گروه فیلتر نما معتبر نیست.');
      for (const child of children.toArray()) visitFilter(child, depth + 1);
    }
  }
  for (const view of state.database.get('views').values()) {
    if (!(view instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار نما معتبر نیست.');
    const groups = view.get('groups'), filters = view.get('filters');
    if (groups !== undefined && !(groups instanceof Y.Array) || filters !== undefined && !(filters instanceof Y.Array)) {
      throw new ToolError('VERSION_CONFLICT', 'تنظیمات نما معتبر نیست.');
    }
    for (const group of groups?.toArray() ?? []) {
      if (!(group instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار گروه نما معتبر نیست.');
      if (group.get('field_id') !== fieldId) continue;
      const columns = group.get('groups');
      if (!(columns instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ستون‌های گروه معتبر نیستند.');
      for (let i = columns.length - 1; i >= 0; i--) {
        const column = columns.get(i);
        const id = column instanceof Y.Map ? column.get('id') : column?.id;
        if (id === optionId) changes.push(() => columns.delete(i, 1));
      }
    }
    for (const filter of filters?.toArray() ?? []) visitFilter(filter, 0);
  }
  updateNativeFieldOptions(state, fieldId, type, {
    content: JSON.stringify({ ...content, options: content.options.filter((item) => item.id !== optionId) }),
  });
  state.doc.transact(() => { for (const change of changes) change(); }, 'hambaft-mcp');
  return matches[0];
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

export function duplicateNativeField(state, fieldId, newId, name) {
  const fields = state.database.get('fields'), views = state.database.get('views');
  const source = fields instanceof Y.Map && fields.get(fieldId);
  if (!(source instanceof Y.Map) || !(views instanceof Y.Map) || fields.has(newId)) {
    throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مبدأ پیدا نشد یا شناسه تازه معتبر نیست.');
  }
  const type = Number(source.get('ty'));
  if (![0, 1, 2, 3, 4, 5, 6].includes(type)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'کپی این نوع فیلد هنوز پشتیبانی نمی‌شود.');
  }
  const projections = [];
  for (const view of views.values()) {
    const orders = view instanceof Y.Map && view.get('field_orders');
    const settings = view instanceof Y.Map && view.get('field_settings');
    if (!(orders instanceof Y.Array) || !(settings instanceof Y.Map) || settings.has(newId)) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار فیلدهای نما معتبر نیست.');
    }
    const entries = orders.toArray(), index = entries.findIndex((entry) => entry?.id === fieldId);
    if (index < 0 || entries.some((entry) => entry?.id === newId)) {
      throw new ToolError('VERSION_CONFLICT', 'ترتیب فیلدهای نما معتبر نیست.');
    }
    const setting = settings.get(fieldId);
    if (setting !== undefined && !(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد نما معتبر نیست.');
    projections.push({ orders, settings, index, setting });
  }
  const copy = source.clone(), now = String(Math.floor(Date.now() / 1000));
  copy.set('id', newId); copy.set('name', name); copy.set('is_primary', false);
  copy.set('created_at', now); copy.set('last_modified', now);
  state.doc.transact(() => {
    fields.set(newId, copy);
    for (const { orders, settings, index, setting } of projections) {
      if (setting) settings.set(newId, setting.clone());
      orders.insert(index + 1, [{ id: newId }]);
    }
  }, 'hambaft-mcp');
}

export function deleteNativeSimpleField(state, fieldId, reciprocalId, pairedDatabaseId = state.database.get('id')) {
  const fields = state.database.get('fields'), views = state.database.get('views');
  const field = fields instanceof Y.Map && fields.get(fieldId);
  if (!(field instanceof Y.Map) || !(views instanceof Y.Map)) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد پیدا نشد.');
  const type = Number(field.get('ty'));
  const relationOptions = type === 10 && field.get('type_option')?.get?.('10');
  const paired = type === 10 && reciprocalId && relationOptions instanceof Y.Map &&
    relationOptions.get('is_two_way') === true && relationOptions.get('database_id') === pairedDatabaseId &&
    relationOptions.get('reciprocal_field_id') === reciprocalId;
  if (field.get('is_primary') === true || ![0, 1, 2, 3, 4, 5, 6, 10].includes(type) ||
      type === 10 && (!(relationOptions instanceof Y.Map) || !paired &&
        (relationOptions.get('is_two_way') === true || relationOptions.get('reciprocal_field_id')))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'حذف فیلد اصلی یا نوع پیچیده پشتیبانی نمی‌شود.');
  }
  const descriptors = describeNativeFields(state);
  for (const [id, other] of fields.entries()) {
    if (paired && pairedDatabaseId === state.database.get('id') && id === reciprocalId) continue;
    if (id !== fieldId && JSON.stringify(jsonValue(other)).includes(fieldId)) {
      throw new ToolError('VALIDATION_ERROR', 'فیلد در تنظیمات فیلد دیگری استفاده شده است.');
    }
    if (id !== fieldId && Number(other.get('ty')) === 19) {
      const expression = descriptors.find((item) => item.id === id)?.options?.expression;
      let dependencies;
      try { dependencies = formulaDependencies(expression, descriptors); } catch {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'وابستگی‌های فرمول برای حذف فیلد قابل بررسی نیستند.');
      }
      if (dependencies.includes(fieldId)) throw new ToolError('VALIDATION_ERROR', 'فیلد در فرمول دیگری استفاده شده است.');
    }
  }
  const projections = [];
  for (const [viewId, view] of views.entries()) {
    if (!(view instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار نما معتبر نیست.');
    for (const key of ['filters', 'sorts', 'groups', 'layout_settings']) {
      const value = view.get(key);
      if (value !== undefined && JSON.stringify(jsonValue(value)).includes(fieldId)) {
        throw new ToolError('VALIDATION_ERROR', 'ابتدا ارجاع فیلد را از تنظیمات نما بردارید.');
      }
    }
    const orders = view.get('field_orders'), settings = view.get('field_settings');
    if (!(orders instanceof Y.Array) || !(settings instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات فیلد نما معتبر نیست.');
    const entries = orders.toArray(), indices = entries.map((entry, index) => entry?.id === fieldId ? index : -1).filter((i) => i >= 0);
    const setting = settings.get(fieldId);
    if (indices.length !== 1 || setting !== undefined && !(setting instanceof Y.Map)) {
      throw new ToolError('VERSION_CONFLICT', 'ترتیب یا تنظیمات فیلد نما معتبر نیست.');
    }
    projections.push({ viewId, orders, settings, index: indices[0], entry: entries[indices[0]], setting });
  }
  const backup = new Y.Doc();
  let encoded;
  try {
    const root = backup.getMap('snapshot');
    root.set('field', cloneViewValue(field));
    const settings = new Y.Map(); root.set('settings', settings);
    root.set('orders', projections.map(({ viewId, index, entry }) => ({ viewId, index, entry: cloneViewValue(entry) })));
    for (const { viewId, setting } of projections) if (setting) settings.set(viewId, cloneViewValue(setting));
    encoded = Buffer.from(Y.encodeStateAsUpdate(backup)).toString('base64');
    if (encoded.length > 65536) throw new ToolError('LIMIT_EXCEEDED', 'پشتیبان فیلد بیش از حد مجاز است.');
  } finally { backup.destroy(); }
  state.doc.transact(() => {
    fields.delete(fieldId);
    for (const { orders, settings, index } of projections) { orders.delete(index, 1); settings.delete(fieldId); }
  }, 'hambaft-mcp');
  return encoded;
}

// A self-relation's two fields share one collab, so both can be changed in one update.
export function deleteNativeSelfRelation(state, fieldId, reciprocalId) {
  const fields = describeNativeFields(state);
  const forward = fields.find((field) => field.id === fieldId), reverse = fields.find((field) => field.id === reciprocalId);
  const databaseId = state.database.get('id');
  if (!reciprocalId || reciprocalId === fieldId || forward?.type !== 10 || reverse?.type !== 10 ||
      forward.options.is_two_way !== true || reverse.options.is_two_way !== true ||
      forward.options.database_id !== databaseId || reverse.options.database_id !== databaseId ||
      forward.options.reciprocal_field_id !== reciprocalId || reverse.options.reciprocal_field_id !== fieldId) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار ارتباط دوطرفه هم‌پایگاه سازگار نیست.');
  }
  const first = deleteNativeSimpleField(state, fieldId, reciprocalId);
  const second = deleteNativeSimpleField(state, reciprocalId, fieldId);
  return [{ field_id: fieldId, snapshot: first }, { field_id: reciprocalId, snapshot: second }];
}

export function restoreNativeSimpleField(state, fieldId, encoded) {
  if (typeof encoded !== 'string' || encoded.length > 65536) throw new ToolError('VALIDATION_ERROR', 'پشتیبان فیلد معتبر نیست.');
  const backup = new Y.Doc();
  try {
    Y.applyUpdate(backup, Buffer.from(encoded, 'base64'));
    const root = backup.getMap('snapshot'), field = root.get('field'), settings = root.get('settings'), orders = root.get('orders');
    const fields = state.database.get('fields'), views = state.database.get('views');
    if (!(field instanceof Y.Map) || field.get('id') !== fieldId || !(settings instanceof Y.Map) ||
        !Array.isArray(orders) || fields.has(fieldId) || orders.length !== views.size) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار فیلد برای بازیابی تغییر کرده است.');
    }
    const projections = orders.map(({ viewId, index, entry }) => {
      const view = views.get(viewId), targetOrders = view instanceof Y.Map && view.get('field_orders');
      const targetSettings = view instanceof Y.Map && view.get('field_settings'), setting = settings.get(viewId);
      if (!(targetOrders instanceof Y.Array) || !(targetSettings instanceof Y.Map) || targetSettings.has(fieldId) ||
          !Number.isInteger(index) || index < 0 || index > targetOrders.length || entry?.id !== fieldId ||
          setting !== undefined && !(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'نمای فیلد برای بازیابی معتبر نیست.');
      return { targetOrders, targetSettings, index, entry, setting };
    });
    state.doc.transact(() => {
      fields.set(fieldId, cloneViewValue(field));
      for (const p of projections) {
        p.targetOrders.insert(p.index, [p.entry]);
        if (p.setting) p.targetSettings.set(fieldId, cloneViewValue(p.setting));
      }
    }, 'hambaft-mcp');
  } finally { backup.destroy(); }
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

const viewConfigurationKeys = ['field_orders', 'field_settings', 'form_field_settings', 'filters', 'groups',
  'layout_settings', 'sorts', 'calculations', 'open_pages_in'];

function cloneViewValue(value) {
  if (value instanceof Y.Map) {
    const copy = new Y.Map();
    for (const [key, child] of value.entries()) copy.set(key, cloneViewValue(child));
    return copy;
  }
  if (value instanceof Y.Array) {
    const copy = new Y.Array();
    copy.push(value.toArray().map(cloneViewValue));
    return copy;
  }
  if (value instanceof Uint8Array) return Uint8Array.from(value);
  if (value instanceof Y.AbstractType) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع تنظیمات نما برای کپی پشتیبانی نمی‌شود.');
  if (Array.isArray(value)) return value.map(cloneViewValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cloneViewValue(v)]));
  if (typeof value === 'bigint') {
    if (!Number.isSafeInteger(Number(value))) throw new ToolError('UNSUPPORTED_CAPABILITY', 'عدد تنظیمات نما برای کپی دقیق بیش از حد بزرگ است.');
    return Number(value);
  }
  return value;
}

export function nativeViewCopyFingerprint(state, viewId) {
  const view = nativeView(state, viewId);
  return createHash('sha256').update(JSON.stringify(Object.fromEntries(
    ['layout', ...viewConfigurationKeys, 'row_orders'].filter((key) => view.has(key)).map((key) => [key, jsonValue(view.get(key))])
  ))).digest('hex');
}

export function copyNativeViewConfiguration(state, sourceId, targetId, expectedFingerprint, expectedTargetFingerprint) {
  if (sourceId === targetId) throw new ToolError('VALIDATION_ERROR', 'نمای مبدأ و مقصد باید متفاوت باشند.');
  const source = nativeView(state, sourceId), target = nativeView(state, targetId);
  if (![0, 1, 2, 4, 5, 6, 8].includes(Number(source.get('layout'))) || Number(source.get('layout')) !== Number(target.get('layout')) ||
      nativeViewCopyFingerprint(state, sourceId) !== expectedFingerprint ||
      expectedTargetFingerprint !== undefined && nativeViewCopyFingerprint(state, targetId) !== expectedTargetFingerprint) {
    throw new ToolError('VERSION_CONFLICT', 'نما پس از درخواست کپی تغییر کرده یا چیدمان آن سازگار نیست.');
  }
  const values = viewConfigurationKeys.map((key) => [key, source.has(key) ? cloneViewValue(source.get(key)) : undefined]);
  const sourceRows = source.get('row_orders');
  if (sourceRows !== undefined && !(sourceRows instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  const views = state.database.get('views'), metas = state.database.get('metas');
  const inlineId = metas instanceof Y.Map ? metas.get('iid') : null;
  let canonical = inlineId && views.get(inlineId)?.get?.('row_orders');
  if (!(canonical instanceof Y.Array)) {
    for (const view of views.values()) if (view instanceof Y.Map && view.get('is_inline') === true) { canonical = view.get('row_orders'); break; }
  }
  const canonicalDeleted = new Map((canonical instanceof Y.Array ? jsonValue(canonical) : []).map((r) => [r.id, Boolean(r.is_deleted)]));
  let rows;
  if (sourceRows) {
    const visible = new Map();
    for (const row of jsonValue(sourceRows)) {
      if (!row || typeof row.id !== 'string') throw new ToolError('VERSION_CONFLICT', 'ردیف نمای مبدأ معتبر نیست.');
      const deleted = canonicalDeleted.has(row.id) ? canonicalDeleted.get(row.id) : Boolean(row.is_deleted);
      if (!deleted) visible.set(row.id, { ...row, ...(row.is_deleted ? { is_deleted: false } : {}) });
    }
    rows = new Y.Array(); rows.push([...visible.values()]);
  }
  state.doc.transact(() => {
    for (const [key, value] of values) { if (value === undefined) target.delete(key); else target.set(key, value); }
    if (rows) target.set('row_orders', rows); else target.delete('row_orders');
  }, 'hambaft-mcp');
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

// Only independently linked views can be removed. The inline view anchors
// the database and dashboard-owned views are managed by their dashboard.
export function snapshotNativeLinkedView(state, viewId) {
  const views = state.database.get('views'), view = nativeView(state, viewId);
  const metas = state.database.get('metas'), inlineId = metas instanceof Y.Map ? metas.get('iid') : null;
  const hasInline = typeof inlineId === 'string' && views.has(inlineId) ||
    [...views.values()].some((item) => item instanceof Y.Map && item.get('is_inline') === true);
  if (!hasInline || view.get('database_id') !== state.database.get('id') || inlineId === viewId || view.get('is_inline') === true || view.get('embedded') === true ||
      views.size < 2 || ![0, 1, 2, 4, 5, 6, 8].includes(Number(view.get('layout')))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'حذف این نما پشتیبانی نمی‌شود. نمای اصلی و نمای درون سند حفظ می‌شوند.');
  }
  const doc = new Y.Doc();
  try {
    doc.getMap('saved').set(viewId, cloneViewValue(view));
    const bytes = Y.encodeStateAsUpdate(doc);
    if (bytes.length > 512 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'نسخه پشتیبان نما از سقف مجاز بزرگ‌تر است.');
    return Buffer.from(bytes).toString('base64');
  } finally { doc.destroy(); }
}

export function removeNativeLinkedView(state, viewId) {
  snapshotNativeLinkedView(state, viewId);
  state.doc.transact(() => state.database.get('views').delete(viewId), 'hambaft-mcp');
}

export function restoreNativeLinkedView(state, viewId, snapshot) {
  const views = state.database.get('views'), doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(snapshot, 'base64'));
    const view = doc.getMap('saved').get(viewId);
    if (doc.store.pendingStructs || doc.store.pendingDs || !(view instanceof Y.Map) ||
        view.get('id') !== viewId || view.get('database_id') !== state.database.get('id') || views.has(viewId)) {
      throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان نما یا مقصد بازیابی معتبر نیست.');
    }
    state.doc.transact(() => views.set(viewId, cloneViewValue(view)), 'hambaft-mcp');
  } finally { doc.destroy(); }
}

const nativeViewLayouts = { grid: 0, board: 1, calendar: 2, list: 4, gallery: 5, feed: 6, timeline: 8 };

export function validateNativeViewLayout(state, viewId, layout, fieldId) {
  const view = nativeView(state, viewId), current = Number(view.get('layout'));
  const next = nativeViewLayouts[layout];
  const fields = state.database.get('fields'), orders = view.get('field_orders');
  const layouts = view.get('layout_settings'), groups = view.get('groups');
  if (![0, 1, 2, 4, 5, 6, 8].includes(current) || next === undefined || !(fields instanceof Y.Map) ||
      !(orders instanceof Y.Array) || layouts !== undefined && !(layouts instanceof Y.Map) ||
      groups !== undefined && !(groups instanceof Y.Array)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'تغییر این چیدمان پشتیبانی نمی‌شود.');
  }
  const needsField = [1, 2, 8].includes(next);
  if (!needsField && fieldId !== undefined || needsField && !fieldId) {
    throw new ToolError('VALIDATION_ERROR', 'برای برد، تقویم و خط زمان فیلد لازم است. چیدمان‌های دیگر فیلد نمی‌پذیرند.');
  }
  if (needsField) {
    const field = fields.get(fieldId), type = field instanceof Y.Map && Number(field.get('ty'));
    if (!orders.toArray().some((entry) => entry?.id === fieldId) ||
        !(next === 1 ? [3, 4, 5] : [2, 8, 9]).includes(type)) {
      throw new ToolError('INVALID_FIELD_TYPE', 'فیلد انتخاب‌شده برای چیدمان مناسب نیست.');
    }
  }
  const setting = layouts?.get(String(next));
  if (setting !== undefined && !(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات چیدمان معتبر نیست.');
  return { view, current, next, layouts, groups };
}

// Initialize the same settings used by the web editor. Preserve existing layout preferences.
export function setNativeViewLayout(state, viewId, layout, fieldId, creating = false) {
  const { view, current, next, layouts, groups } = validateNativeViewLayout(state, viewId, layout, fieldId);
  const fields = state.database.get('fields'), sorts = view.get('sorts');
  if (next === 6 && creating && (sorts !== undefined && !(sorts instanceof Y.Array) ||
      !(view.get('field_orders') instanceof Y.Array) || [...fields.values()].some((field) => !(field instanceof Y.Map)))) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار نمای خوراک معتبر نیست.');
  }
  state.doc.transact(() => {
    if ((next === 4 || next === 6 || current === 1 && next === 0 || current === 4 && next !== 4 && next !== 1) && groups?.length) {
      groups.delete(0, groups.length);
    }
    view.set('layout', next);
    if (next === 6 && creating) {
      // New Feed views show the primary field only and sort by creation time when available.
      const fieldSettings = new Y.Map();
      for (const [id, field] of fields.entries()) {
        const setting = new Y.Map();
        setting.set('visibility', field.get('is_primary') === true ? 0 : 2);
        setting.set('wrap', false);
        fieldSettings.set(id, setting);
      }
      view.set('field_settings', fieldSettings);
      const ordered = view.get('field_orders').toArray().map((entry) => entry?.id);
      const created = [...new Set([...ordered, ...fields.keys()])].find((id) => Number(fields.get(id)?.get?.('ty')) === 9);
      if (created && !sorts?.length) {
        if (!sorts) view.set('sorts', new Y.Array());
        setNativeViewSorts(state, viewId, [{ field_id: created, direction: 'desc' }]);
      }
    }
    if (next === 0 || next === 6) return;
    let settings = layouts;
    if (!settings) { settings = new Y.Map(); view.set('layout_settings', settings); }
    let setting = settings.get(String(next));
    if (!setting) { setting = new Y.Map(); settings.set(String(next), setting); }
    const defaults = {
      1: { hide_ungrouped_column: false, hide_empty_groups: false, collapse_hidden_groups: true },
      2: { layout_ty: 0, show_week_numbers: true, show_weekends: true },
      4: { display_mode: 1, visible_field_ids: [], show_cover: true, show_icon: true, card_width: 0, show_field_names: true },
      5: { show_cover: true, fit_image: false, card_size: 1, card_width: 0, card_preview: 0 },
      8: { layout_ty: 4, show_table: true },
    }[next];
    for (const [key, value] of Object.entries(defaults)) if (!setting.has(key)) setting.set(key, value);
    if (next === 1) setNativeViewGroup(state, viewId, fieldId);
    else if (next === 2 || next === 8) setting.set('field_id', fieldId);
  }, 'hambaft-mcp');
}

export function readNativeGridQuery(state, viewId) {
  const view = nativeView(state, viewId);
  const orders = view.get('row_orders');
  if (!(orders instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  return { ...describeNativeView(state, viewId), row_orders: jsonValue(orders) };
}

export function moveNativeViewRow(state, viewId, rowId, afterId = null) {
  const view = nativeView(state, viewId), orders = view.get('row_orders');
  if (Number(view.get('layout')) !== 0 || ['sorts', 'filters', 'groups'].some((key) => {
    const list = view.get(key);
    return list !== undefined && (!(list instanceof Y.Array) || list.length > 0);
  }) || !(orders instanceof Y.Array) || rowId === afterId) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'جابجایی فقط در جدول بدون فیلتر، گروه و مرتب‌سازی پشتیبانی می‌شود.');
  }
  const entries = orders.toArray();
  if (entries.some((entry) => typeof entry?.id !== 'string') || new Set(entries.map((e) => e.id)).size !== entries.length) {
    throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  }
  const from = entries.findIndex((e) => e.id === rowId && !e.is_deleted);
  const after = afterId === null ? -1 : entries.findIndex((e) => e.id === afterId && !e.is_deleted);
  if (from < 0 || afterId !== null && after < 0) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف یا مقصد در نما پیدا نشد.');
  const target = afterId === null ? 0 : after + 1;
  state.doc.transact(() => {
    orders.delete(from, 1);
    orders.insert(target > from ? target - 1 : target, [entries[from]]);
  }, 'hambaft-mcp');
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

export function setNativeViewGroup(state, viewId, fieldId = null) {
  const view = nativeView(state, viewId), layout = Number(view.get('layout'));
  const fields = state.database.get('fields'), groups = view.get('groups');
  if (![0, 1, 4, 5, 8].includes(layout) || !(fields instanceof Y.Map) ||
      groups !== undefined && !(groups instanceof Y.Array) || fieldId === null && layout === 1) {
    throw new ToolError('VALIDATION_ERROR', 'گروه‌بندی برای این نما معتبر نیست.');
  }
  if (fieldId === null) {
    if (groups?.length) state.doc.transact(() => groups.delete(0, groups.length), 'hambaft-mcp');
    return;
  }
  const field = fields.get(fieldId), type = field instanceof Y.Map && Number(field.get('ty'));
  // Select and checkbox grouping is shared by the web and desktop editors.
  if (![3, 4, 5].includes(type)) throw new ToolError('INVALID_FIELD_TYPE', 'گروه‌بندی به فیلد انتخاب یا تیک نیاز دارد.');
  const current = groups?.length ? groups.get(0) : undefined;
  if (current instanceof Y.Map && current.get('field_id') === fieldId) return;
  let columnIds = ['Yes', 'No'];
  if (type !== 5) {
    const option = field.get('type_option')?.get?.(String(type));
    let content;
    try { content = JSON.parse(option?.get?.('content') ?? '{"options":[]}'); } catch { /* rejected below */ }
    if (!Array.isArray(content?.options) || content.options.some((o) => typeof o?.id !== 'string' || !o.id)) {
      throw new ToolError('VERSION_CONFLICT', 'گزینه‌های فیلد گروه‌بندی معتبر نیستند.');
    }
    columnIds = [fieldId, ...content.options.map((o) => o.id)];
    if (new Set(columnIds).size !== columnIds.length) throw new ToolError('VERSION_CONFLICT', 'شناسه گروه‌ها تکراری است.');
  }
  let layouts = view.get('layout_settings');
  if (layouts !== undefined && !(layouts instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات چیدمان معتبر نیست.');
  const layoutSetting = layouts?.get(String(layout));
  if (layoutSetting !== undefined && !(layoutSetting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات گروه نما معتبر نیست.');
  state.doc.transact(() => {
    let list = groups;
    if (!list) { list = new Y.Array(); view.set('groups', list); }
    if (list.length) list.delete(0, list.length);
    const group = new Y.Map(), columns = new Y.Array();
    group.set('id', 'g:' + randomBytes(6).toString('base64url'));
    group.set('field_id', fieldId); group.set('ty', type); group.set('content', '');
    group.set('collapsed_group_ids', new Y.Array());
    for (const id of columnIds) { const column = new Y.Map(); column.set('id', id); column.set('visible', true); columns.push([column]); }
    group.set('groups', columns); list.push([group]);
    if (layout !== 1) {
      if (!layouts) { layouts = new Y.Map(); view.set('layout_settings', layouts); }
      let setting = layouts.get(String(layout));
      if (!setting) { setting = new Y.Map(); layouts.set(String(layout), setting); }
      if (!setting.has('hide_empty_groups')) setting.set('hide_empty_groups', true);
    }
  }, 'hambaft-mcp');
}

export function setNativeViewFilters(state, viewId, operator, rules) {
  const view = nativeView(state, viewId);
  if (![0, 1, 5].includes(Number(view.get('layout'))) || !['and', 'or'].includes(operator)) {
    throw new ToolError('VALIDATION_ERROR', 'فیلتر برای این نمای پایگاه پشتیبانی نمی‌شود.');
  }
  const current = view.get('filters');
  if (current !== undefined && !(current instanceof Y.Array)) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار فیلترهای نما معتبر نیست.');
  }
  const compiled = compileSimpleViewFilters(describeNativeFields(state), rules);
  const makeNode = (values) => {
    const node = new Y.Map();
    node.set('id', randomBytes(6).toString('base64url'));
    for (const [key, value] of Object.entries(values)) node.set(key, value);
    return node;
  };
  state.doc.transact(() => {
    let filters = current;
    if (!filters) { filters = new Y.Array(); view.set('filters', filters); }
    if (filters.length) filters.delete(0, filters.length);
    const leaves = compiled.map((rule) => makeNode({ ...rule, filter_type: 2 }));
    if (leaves.length === 1) filters.push(leaves);
    else if (leaves.length > 1) {
      const group = makeNode({ filter_type: operator === 'and' ? 0 : 1 });
      const children = new Y.Array();
      group.set('children', children);
      children.push(leaves);
      filters.push([group]);
    }
  }, 'hambaft-mcp');
}

export function setNativeViewFilterTree(state, viewId, tree) {
  const view = nativeView(state, viewId), current = view.get('filters');
  if (Number(view.get('layout')) !== 0 || current !== undefined && !(current instanceof Y.Array)) {
    throw new ToolError('VALIDATION_ERROR', 'ساختار فیلتر این نما پشتیبانی نمی‌شود.');
  }
  const fields = describeNativeFields(state);
  let leaves = 0, groups = 0;
  const makeNode = (values) => {
    const node = new Y.Map();
    node.set('id', randomBytes(6).toString('base64url'));
    for (const [key, value] of Object.entries(values)) node.set(key, value);
    return node;
  };
  function compile(group, depth) {
    if (!group || !['and', 'or'].includes(group.operator) || !Array.isArray(group.rules) ||
        !Array.isArray(group.groups ?? []) || depth > 3 || ++groups > 20) {
      throw new ToolError('VALIDATION_ERROR', 'ساختار گروه فیلتر معتبر نیست.');
    }
    leaves += group.rules.length;
    if (leaves > 20 || depth && !group.rules.length && !group.groups?.length) {
      throw new ToolError('LIMIT_EXCEEDED', 'تعداد قواعد یا گروه‌های فیلتر معتبر نیست.');
    }
    const children = compileSimpleViewFilters(fields, group.rules).map((rule) => makeNode({ ...rule, filter_type: 2 }));
    for (const child of group.groups ?? []) children.push(compile(child, depth + 1));
    if (!children.length) return null;
    if (children.length === 1) return children[0];
    const node = makeNode({ filter_type: group.operator === 'and' ? 0 : 1 }), list = new Y.Array();
    list.push(children); node.set('children', list);
    return node;
  }
  const root = compile(tree, 0);
  state.doc.transact(() => {
    let filters = current;
    if (!filters) { filters = new Y.Array(); view.set('filters', filters); }
    if (filters.length) filters.delete(0, filters.length);
    if (root) filters.push([root]);
  }, 'hambaft-mcp');
}

export function describeNativeFields(state) {
  const fields = state.database.get('fields');
  if (!(fields instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار فیلدها معتبر نیست.');
  return [...fields.entries()].map(([id, field]) => {
    if (!(field instanceof Y.Map) || field.get('id') !== id || !Number.isInteger(Number(field.get('ty')))) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار فیلد معتبر نیست.');
    }
    const type = Number(field.get('ty'));
    const options = field.get('type_option')?.get?.(String(type));
    return { id, name: String(field.get('name') ?? ''), type, options: options instanceof Y.Map ? jsonValue(options) : {},
      is_primary: field.get('is_primary') === true };
  });
}

// Match the web editor's new-property transaction, including each view's projection.
export function addNativeField(state, { id, name, type, options }) {
  const fields = state.database.get('fields');
  const views = state.database.get('views');
  if (!(fields instanceof Y.Map) || !(views instanceof Y.Map) || fields.has(id) || ![10, 16, 17, 18, 19].includes(type)) {
    throw new ToolError('VALIDATION_ERROR', 'ساخت فیلد معتبر نیست.');
  }
  const projections = [...views.values()].map((view) => {
    const orders = view instanceof Y.Map && view.get('field_orders');
    const settings = view instanceof Y.Map && view.get('field_settings');
    if (!(orders instanceof Y.Array) || !(settings instanceof Y.Map) || settings.has(id) ||
        orders.toArray().some((entry) => entry?.id === id)) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار فیلدهای نما سازگار نیست.');
    }
    return { orders, settings };
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  state.doc.transact(() => {
    const field = new Y.Map();
    for (const [key, value] of Object.entries({ id, name, ty: type, created_at: timestamp, last_modified: timestamp,
      is_primary: false, icon: '' })) field.set(key, value);
    const types = new Y.Map();
    const option = new Y.Map();
    types.set(String(type), option);
    for (const [key, value] of Object.entries(options)) option.set(key, value);
    field.set('type_option', types);
    fields.set(id, field);
    for (const { orders, settings } of projections) {
      const setting = new Y.Map();
      setting.set('visibility', 0);
      setting.set('wrap', false);
      settings.set(id, setting);
      orders.push([{ id }]);
    }
  }, 'hambaft-mcp');
}

// Cloud's legacy field DTO can omit types introduced by the web editor.
export function mergeNativeFieldDescriptors(fields, state) {
  const result = [...fields];
  const names = { 3: 'SingleSelect', 4: 'MultiSelect', 10: 'Relation', 16: 'Rollup', 17: 'CreatedBy', 18: 'LastEditedBy', 19: 'Formula' };
  for (const field of describeNativeFields(state).filter((item) => names[item.type])) {
    const value = { id: field.id, name: field.name, field_type: names[field.type],
      type_option: field.options, is_primary: field.is_primary };
    const index = result.findIndex((item) => item.id === field.id);
    if (index < 0) result.push(value); else result[index] = value;
  }
  return result;
}

export function renameNativeView(state, viewId, name) {
  const view = nativeView(state, viewId);
  state.doc.transact(() => view.set('name', name), 'hambaft-mcp');
}

export function configureNativeDashboard(state, viewId, widgets) {
  const view = nativeView(state, viewId);
  const databaseId = state.database.get('id');
  if (Number(view.get('layout')) !== 0 || !widgets.length || widgets.length > 12 ||
      new Set(widgets.map((w) => w.view_id)).size !== widgets.length || widgets.some((w) => w.view_id === viewId)) {
    throw new ToolError('VALIDATION_ERROR', 'نمای مبدأ یا ویجت‌های داشبورد معتبر نیستند.');
  }
  // Other databases have already been checked for read access and view identity by the caller.
  for (const widget of widgets) {
    if (widget.database_id === databaseId && Number(nativeView(state, widget.view_id).get('layout')) === 9) {
      throw new ToolError('VALIDATION_ERROR', 'داشبورد نمی‌تواند ویجت داشبورد دیگری باشد.');
    }
  }
  let layouts = view.get('layout_settings');
  if (layouts !== undefined && !(layouts instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'چیدمان نما معتبر نیست.');
  if (layouts?.has('9')) throw new ToolError('VERSION_CONFLICT', 'تنظیمات داشبورد از قبل وجود دارد.');
  const rows = widgets.map((widget) => ({
    id: 'r:' + randomBytes(6).toString('base64url'), height: 360,
    widgets: [{ id: 'w:' + randomBytes(6).toString('base64url'), view_id: widget.view_id, database_id: widget.database_id, width: 12 }],
  }));
  state.doc.transact(() => {
    if (!layouts) { layouts = new Y.Map(); view.set('layout_settings', layouts); }
    const setting = new Y.Map();
    setting.set('rows', rows);
    setting.set('global_filters', []);
    layouts.set('9', setting);
    view.set('layout', 9);
  }, 'hambaft-mcp');
}

export function readNativeDashboard(state, viewId) {
  const view = nativeView(state, viewId);
  if (Number(view.get('layout')) !== 9) throw new ToolError('VALIDATION_ERROR', 'این نما داشبورد نیست.');
  const setting = view.get('layout_settings')?.get?.('9');
  const rows = setting?.get?.('rows');
  if (!(setting instanceof Y.Map) || !Array.isArray(rows) || rows.some((row) =>
    !row || !Array.isArray(row.widgets) || row.widgets.some((w) =>
      !w || typeof w.id !== 'string' || typeof w.view_id !== 'string' || typeof w.database_id !== 'string'))) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار داشبورد معتبر نیست.');
  }
  const ids = rows.flatMap((r) => r.widgets.map((w) => w.id));
  if (new Set(ids).size !== ids.length) throw new ToolError('VERSION_CONFLICT', 'شناسه ویجت‌ها تکراری است.');
  const filters = setting.get('global_filters') ?? [];
  if (!Array.isArray(filters)) throw new ToolError('VERSION_CONFLICT', 'فیلترهای داشبورد معتبر نیستند.');
  return { view, setting, rows: structuredClone(rows), filters: structuredClone(filters), revision: state.revision };
}

export function writeNativeDashboardRows(state, viewId, rows) {
  const { setting } = readNativeDashboard(state, viewId);
  state.doc.transact(() => setting.set('rows', rows), 'hambaft-mcp');
}

export function writeNativeDashboardFilters(state, viewId, filters) {
  const { setting } = readNativeDashboard(state, viewId);
  state.doc.transact(() => setting.set('global_filters', filters), 'hambaft-mcp');
}

export function newDashboardRow(widget) {
  return { id: 'r:' + randomBytes(6).toString('base64url'), height: 360,
    widgets: [{ id: 'w:' + randomBytes(6).toString('base64url'), ...widget, width: 12 }] };
}

// The web editor writes chart enum values as yrs BigInt, with legacy numeric mirrors.
function setNativeBigInt(map, key, value) {
  const doc = map.doc;
  const left = map._map.get(key) ?? null;
  new Y.Item(Y.createID(doc.clientID, Y.getState(doc.store, doc.clientID)), left, left && left.lastId,
    null, null, map, key, new Y.ContentAny([BigInt(value)])).integrate(doc._transaction, 0);
}

export function validateNativeChartConfig(state, config) {
  const fields = describeNativeFields(state);
  const x = fields.find((field) => field.id === config.x_field_id);
  const y = fields.find((field) => field.id === config.y_field_id);
  const types = { bar: 0, line: 1, horizontal_bar: 2, donut: 3, number: 4 };
  const aggregations = { count: 0, sum: 1, average: 2, min: 3, max: 4 };
  if (!Object.hasOwn(types, config.chart_type) || !Object.hasOwn(aggregations, config.aggregation) ||
      config.chart_type !== 'number' && (!x || ![0, 3, 5].includes(x.type)) ||
      config.chart_type === 'number' && config.x_field_id ||
      config.aggregation !== 'count' && (!y || y.type !== 1) ||
      config.aggregation === 'count' && config.y_field_id) {
    throw new ToolError('VALIDATION_ERROR', 'فیلدهای نمودار یا نوع محاسبه معتبر نیستند.');
  }
  return { types, aggregations };
}

export function configureNativeChart(state, viewId, config, creating = false) {
  const view = nativeView(state, viewId);
  if (Number(view.get('layout')) !== (creating ? 0 : 3)) {
    throw new ToolError('VALIDATION_ERROR', 'نوع نمای نمودار معتبر نیست.');
  }
  const { types, aggregations } = validateNativeChartConfig(state, config);
  state.doc.transact(() => {
    let layouts = view.get('layout_settings');
    if (!layouts) { layouts = new Y.Map(); view.set('layout_settings', layouts); }
    if (!(layouts instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات نمای نمودار معتبر نیست.');
    let setting = layouts.get('3');
    if (!setting) { setting = new Y.Map(); layouts.set('3', setting); }
    if (!(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات نمودار معتبر نیست.');
    const type = types[config.chart_type], aggregation = aggregations[config.aggregation];
    for (const [key, value] of Object.entries({ chart_type: type, aggregation_type: aggregation,
      aggregation_type_pb: aggregation, date_condition: 3 })) setNativeBigInt(setting, key, value);
    for (const [key, value] of Object.entries({ x_field_id: config.x_field_id ?? '', y_field_id: config.y_field_id ?? '',
      show_empty_values: false, chartType: type, aggregationType: aggregation, dateCondition: 3,
      xFieldId: config.x_field_id ?? '', yFieldId: config.y_field_id ?? '', showEmptyValues: true })) setting.set(key, value);
    view.set('layout', 3);
  }, 'hambaft-mcp');
}

const chartColors = new Set(['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']);
const colorOperators = new Set(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']);

function nativeNumberChartSetting(state, viewId) {
  const view = nativeView(state, viewId);
  const setting = view.get('layout_settings')?.get?.('3');
  if (Number(view.get('layout')) !== 3 || !(setting instanceof Y.Map) ||
      Number(setting.get('chart_type') ?? setting.get('chartType')) !== 4) {
    throw new ToolError('INVALID_FIELD_TYPE', 'نما باید نمودار عددی باشد.');
  }
  return setting;
}

export function readNativeChartNumberColors(state, viewId) {
  const setting = nativeNumberChartSetting(state, viewId);
  return { color: setting.get('number_color') ?? 'default',
    conditional: jsonValue(setting.get('number_conditional_color') ?? null), revision: state.revision };
}

// Match the web editor's plain persisted object and retain unknown keys on matching rules.
export function setNativeChartNumberColors(state, viewId, config) {
  const setting = nativeNumberChartSetting(state, viewId);
  if (!chartColors.has(config.color) || typeof config.enabled !== 'boolean' || !Array.isArray(config.rules) ||
      config.rules.length > 20 || config.else_color !== undefined && !chartColors.has(config.else_color) ||
      config.rules.some((rule) => !rule || !colorOperators.has(rule.operator) || !Number.isFinite(rule.value) ||
        !chartColors.has(rule.color) || rule.id !== undefined && !/^ncr:[A-Za-z0-9_-]{1,100}$/.test(rule.id)) ||
      new Set(config.rules.filter((rule) => rule.id !== undefined).map((rule) => rule.id)).size !==
        config.rules.filter((rule) => rule.id !== undefined).length) {
    throw new ToolError('VALIDATION_ERROR', 'قواعد رنگ نمودار معتبر نیستند.');
  }
  const previous = jsonValue(setting.get('number_conditional_color') ?? null);
  const old = previous && !Array.isArray(previous) && typeof previous === 'object' ? previous : {};
  const oldRules = Array.isArray(old.rules) ? old.rules : [];
  const { enabled: ignoredEnabled, rules: ignoredRules, else_color: ignoredElse, ...extra } = old;
  const rules = config.rules.map((rule) => {
    const id = rule.id ?? 'ncr:' + randomBytes(6).toString('base64url');
    const prior = oldRules.find((candidate) => candidate && candidate.id === id);
    return { ...(prior ?? {}), id, operator: rule.operator, value: rule.value, color: rule.color };
  });
  const conditional = { ...extra, enabled: config.enabled, rules,
    ...(config.else_color === undefined ? {} : { else_color: config.else_color }) };
  state.doc.transact(() => {
    setting.set('number_color', config.color);
    setting.set('number_conditional_color', conditional);
  }, 'hambaft-mcp');
  return { color: config.color, conditional };
}

export function readNativeChart(state, viewId) {
  const view = nativeView(state, viewId);
  if (Number(view.get('layout')) !== 3) throw new ToolError('VALIDATION_ERROR', 'این نما نمودار نیست.');
  const setting = view.get('layout_settings')?.get?.('3');
  if (!(setting instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'تنظیمات نمودار موجود نیست.');
  const raw = jsonValue(setting);
  const chartType = Number(raw.chart_type ?? raw.chartType ?? 0);
  const aggregation = Number(raw.aggregation_type_pb ?? raw.aggregation_type ?? raw.aggregationType ?? 0);
  const chart_type = ['bar', 'line', 'horizontal_bar', 'donut', 'number'][chartType];
  const aggregationName = ['count', 'sum', 'average', 'min', 'max'][aggregation];
  if (!chart_type || !aggregationName || raw.show_empty_values ||
      raw.show_empty_values === undefined && raw.showEmptyValues === false || raw.group_by_field_id || raw.hidden_groups?.length ||
      raw.cumulative || raw.x_sort && raw.x_sort !== 'auto' ||
      raw.x_text_grouping && raw.x_text_grouping !== 'exact' ||
      raw.x_number_bucket_size || raw.x_number_bucket_min || raw.x_number_bucket_max ||
      (view.get('filters')?.length ?? 0) > 0 || (view.get('filters')?.size ?? 0) > 0) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'تنظیمات پیشرفته این نمودار برای خواندن پشتیبانی نمی‌شود.');
  }
  return { chart_type, aggregation: aggregationName, x_field_id: raw.x_field_id ?? raw.xFieldId ?? '',
    y_field_id: raw.y_field_id ?? raw.yFieldId ?? '', revision: state.revision };
}
