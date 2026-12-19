import * as Y from 'yjs';
import { describeNativeFields, mutateNativeDatabase, readNativeDatabase, renameNativeField } from './native-database.js';
import { readNativeRow, readNativeRelationIds, readNativeScalarValues } from './native-row.js';
import { digest, ToolError } from './tool-query.js';

const marker = 'hambaftRelatedSubtableV1';
const settingsKey = 'hambaftRelatedSubtableViewSettingsV1';
const layoutKey = 'appflowy_row_page_layout_v1';
const emptyLayout = () => ({ version: 1, structure: 'simple', pinned: [], details: [], groups: [],
  linked_databases: [], discussions: true, full_width: false });
const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
const fail = (message) => { throw new ToolError('VALIDATION_ERROR', message); };

export function validateRowLayout(layout, fields) {
  if (!record(layout) || layout.version !== 1 || !['simple', 'tabbed'].includes(layout.structure) ||
      !Array.isArray(layout.pinned) || layout.pinned.length > 15 || !Array.isArray(layout.details) ||
      !Array.isArray(layout.groups) || layout.groups.length > 50 || !Array.isArray(layout.linked_databases) ||
      typeof layout.discussions !== 'boolean' || typeof layout.full_width !== 'boolean' ||
      Object.keys(layout).some((key) => !Object.hasOwn(emptyLayout(), key))) fail('چیدمان جزئیات معتبر نیست.');
  const available = new Set(fields.filter((f) => !f.is_primary).map((f) => f.id));
  const used = new Set(), groups = new Set();
  const use = (ids) => {
    if (!Array.isArray(ids) || ids.some((id) => !available.has(id) || used.has(id) || !used.add(id))) fail('فیلد تکراری یا نامعتبر در چیدمان.');
  };
  use(layout.pinned); use(layout.details);
  for (const group of layout.groups) {
    if (!record(group) || typeof group.id !== 'string' || !group.id || groups.has(group.id) ||
        typeof group.name !== 'string' || !group.name.trim() || group.name.length > 64) fail('گروه جزئیات معتبر نیست.');
    groups.add(group.id); use(group.fields);
  }
  const linked = new Set();
  for (const id of layout.linked_databases) {
    const field = fields.find((f) => f.id === id);
    if (!field || field.type !== 10 || !field.subtable || linked.has(id)) fail('زیرجدول چیدمان معتبر نیست.');
    linked.add(id);
  }
  return layout;
}

export function describeRowFields(state) {
  return describeNativeFields(state).map((field) => {
    const source = state.database.get('fields').get(field.id);
    return { ...field, subtable: source?.get(marker) === field.options?.database_id && field.type === 10,
      independent: source?.get('hambaftRelatedSubtableIndependentV1') === 'v1' ||
        source?.get('hambaftRelatedSubtableLineItemsV1') === 'v1' };
  });
}

export function markNativeSubtable(state, fieldId) {
  const field = state.database.get('fields')?.get(fieldId);
  const target = describeRowFields(state).find((f) => f.id === fieldId);
  if (!(field instanceof Y.Map) || target?.type !== 10 || typeof target.options.database_id !== 'string') {
    fail('فیلد ارتباط معتبر لازم است.');
  }
  field.set(marker, target.options.database_id);
}

// The web editor stores these settings on the source view, per Relation.
export function readSubtableSettings(state, viewId, fieldId) {
  const view = state.database.get('views')?.get(viewId);
  if (!(view instanceof Y.Map)) fail('نمای زیرجدول متعلق به پایگاه نیست.');
  const setting = view.get('field_settings')?.get?.(fieldId);
  if (setting !== undefined && !(setting instanceof Y.Map)) fail('تنظیم فیلد نما معتبر نیست.');
  const raw = setting?.get(settingsKey);
  if (raw === undefined) return { version: 1 };
  let parsed;
  try { parsed = JSON.parse(raw); } catch { fail('تنظیم ذخیره‌شده زیرجدول معتبر نیست.'); }
  if (!record(parsed) || parsed.version !== 1) fail('نسخه تنظیم زیرجدول پشتیبانی نمی‌شود.');
  return parsed;
}

export function writeSubtableSettings(state, viewId, fieldId, value) {
  const view = state.database.get('views')?.get(viewId);
  if (!(view instanceof Y.Map)) fail('ساختار نمای زیرجدول معتبر نیست.');
  let fields = view.get('field_settings');
  // The web creates this map lazily for views without field settings.
  if (fields === undefined) { fields = new Y.Map(); view.set('field_settings', fields); }
  if (!(fields instanceof Y.Map)) fail('ساختار نمای زیرجدول معتبر نیست.');
  let setting = fields.get(fieldId);
  if (setting === undefined) { setting = new Y.Map(); fields.set(fieldId, setting); }
  if (!(setting instanceof Y.Map)) fail('تنظیم فیلد نما معتبر نیست.');
  if (Object.keys(value).length === 1) setting.delete(settingsKey);
  else setting.set(settingsKey, JSON.stringify(value));
}

const displayable = new Set([0, 1, 2, 3, 4, 5, 6, 10, 16, 19]);
function targetColumns(state, preferredViewId) {
  const fields = describeNativeFields(state);
  const primary = fields.find((field) => field.is_primary);
  const views = state.database.get('views');
  const named = views?.get(preferredViewId);
  const grids = [...(views?.values() ?? [])].filter((v) => v instanceof Y.Map &&
    !v.get('is_inline') && Number(v.get('layout')) === 0);
  const view = named instanceof Y.Map && !named.get('is_inline') ? named : grids.length === 1 ? grids[0] : undefined;
  const orders = view?.get('field_orders')?.toArray?.() ?? [];
  const settings = view?.get('field_settings');
  const ids = new Set([primary?.id, ...orders.filter(({ id }) =>
    Number(settings?.get(id)?.get?.('visibility')) !== 2).map(({ id }) => id)]);
  const byId = new Map(fields.map((f) => [f.id, f]));
  return [...new Set([primary?.id, ...orders.map(({ id }) => id)])].map((id) => byId.get(id))
    .filter((f) => f && ids.has(f.id) && (f.is_primary || displayable.has(f.type)));
}

export function validateSubtableSettings(settings, columns) {
  const byId = new Map(columns.map((field) => [field.id, field]));
  const selected = settings.columns ?? columns.slice(0, 5).map((field) => field.id);
  if (!Array.isArray(selected) || selected.length < 1 || selected.length > 20 ||
      new Set(selected).size !== selected.length || selected.some((id) => !byId.has(id))) fail('ستون‌های زیرجدول معتبر نیستند.');
  const primary = columns.find((field) => field.is_primary);
  if (primary && selected[0] !== primary.id) fail('ستون اصلی باید نخستین ستون زیرجدول باشد.');
  const types = { sort: [0, 1, 2, 3], range: [1], checkbox: [5], date: [2], select: [3, 4] };
  for (const [key, allowed] of Object.entries(types)) {
    if (!settings[key]) continue;
    const value = settings[key];
    if (!selected.includes(value.id) || !allowed.includes(byId.get(value.id)?.type)) fail('نوع ستون تنظیم زیرجدول معتبر نیست.');
  }
  const range = settings.range;
  if (range && (!range.emptyOnly && range.minimum === null && range.maximum === null ||
      range.minimum !== null && range.maximum !== null && range.minimum > range.maximum ||
      range.emptyOnly && (range.minimum !== null || range.maximum !== null))) fail('بازه عددی معتبر نیست.');
  const date = settings.date;
  if (date?.presence === 'between' && (!(date.from || date.to) ||
      date.start == null && date.end == null || date.start != null && date.end != null && date.start >= date.end)) {
    fail('بازه تاریخ معتبر نیست.');
  }
  if (settings.sort && !['ascending', 'descending'].includes(settings.sort.direction)) fail('مرتب‌سازی معتبر نیست.');
  return settings;
}

// Decode only the cell types supported by the web's saved subtable projection.
export function projectSubtableRows(entries, fields, settings) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const raw = (cells, id) => {
    const cell = cells?.get(id);
    if (!cell) return undefined;
    if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== byId.get(id)?.type) {
      throw new ToolError('VERSION_CONFLICT', 'نوع سلول زیرجدول تغییر کرده است.');
    }
    return cell.get('data');
  };
  const numeric = (value) => {
    if (value == null || typeof value === 'string' && !value.trim()) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  const checkbox = (value) => {
    if (value == null) return 'unknown';
    const v = String(value).trim().toLowerCase();
    if (['true', 'yes', '1', 'checked', 'x', '[x]', 'on'].includes(v)) return 'checked';
    if (['false', 'no', '0', 'unchecked', 'off', '[ ]'].includes(v)) return 'unchecked';
    return 'unknown';
  };
  const date = (value) => {
    if (value == null || typeof value === 'string' && !value.trim()) return { presence: 'missing' };
    if (!/^-?\d+$/u.test(String(value).trim())) return { presence: 'invalid' };
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) && Math.abs(seconds) <= 8640000000000
      ? { presence: 'recorded', ms: seconds * 1000 } : { presence: 'invalid' };
  };
  const matched = entries.filter(({ cells }) => {
    if (settings.checkbox && checkbox(raw(cells, settings.checkbox.id)) !== settings.checkbox.state) return false;
    if (settings.select && !String(raw(cells, settings.select.id) ?? '').split(',').includes(settings.select.optionId)) return false;
    if (settings.date) {
      const d = date(raw(cells, settings.date.id)), f = settings.date;
      if (f.presence === 'between') {
        if (d.presence !== 'recorded' || f.start != null && d.ms < f.start || f.end != null && d.ms >= f.end) return false;
      } else if (d.presence !== f.presence) return false;
    }
    if (settings.range) {
      const f = settings.range, value = numeric(raw(cells, f.id));
      const stored = raw(cells, f.id);
      const empty = stored == null || typeof stored === 'string' && !stored.trim();
      if (f.emptyOnly ? !empty : value === null || f.minimum != null && value < f.minimum || f.maximum != null && value > f.maximum) return false;
    }
    return true;
  });
  if (!settings.sort) return matched.map(({ row }) => row);
  const { id, direction } = settings.sort, field = byId.get(id);
  let options = field?.options?.options;
  if (!Array.isArray(options) && typeof field?.options?.content === 'string') {
    try { options = JSON.parse(field.options.content).options; } catch { /* Invalid option metadata is rejected below. */ }
  }
  const ranks = new Map((Array.isArray(options) ? options : []).map((o, i) => [o.id, i]));
  if (field?.type === 3 && !ranks.size) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ترتیب گزینه‌های فیلد قابل خواندن نیست.');
  const key = (cells) => {
    const v = raw(cells, id);
    if (field.type === 1) return numeric(v);
    if (field.type === 2) return date(v).ms ?? null;
    if (field.type === 3) return ranks.get(v) ?? null;
    return typeof v === 'string' && v.trim() ? v.trim().normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک') : null;
  };
  const collator = new Intl.Collator('fa', { numeric: true, sensitivity: 'base' });
  return matched.map((entry) => ({ ...entry, key: key(entry.cells) })).sort((a, b) => {
    if (a.key === null || b.key === null) return a.key === b.key ? 0 : a.key === null ? 1 : -1;
    const order = typeof a.key === 'number' && typeof b.key === 'number' ? a.key - b.key : collator.compare(String(a.key), String(b.key));
    return direction === 'ascending' ? order : -order;
  }).map(({ row }) => row);
}

export async function rowDetailsTool(name, args, context, helpers) {
  const { cloud, token, workspaceId, userId } = context;
  const { databaseAccess, executeExtended, assertPageWritable, pageInfo } = helpers;
  const base = '/api/workspace/' + workspaceId;
  const native = { cloud, token, workspaceId, databaseId: args.database_id };
  const writes = !['list_subtables', 'get_subtable_field', 'query_subtable_rows', 'list_subtable_rows', 'get_row_detail_layout'].includes(name);
  await databaseAccess(cloud, token, base, args.database_id, writes);
  const state = await readNativeDatabase(native);
  let fields, revision;
  let subtableSettings;
  try {
    fields = describeRowFields(state); revision = state.revision;
    if (name === 'list_subtables' && args.view_id) {
      subtableSettings = new Map(fields.filter((field) => field.subtable)
        .map((field) => [field.id, readSubtableSettings(state, args.view_id, field.id)]));
    }
  } finally { state.doc.destroy(); }

  if (name === 'list_subtables') {
    const subtables = [];
    for (const field of fields.filter((item) => item.subtable)) {
      try { await databaseAccess(cloud, token, base, field.options.database_id, false); }
      catch (error) {
        if (error.code === 'PERMISSION_DENIED' || error.code === 'RESOURCE_NOT_FOUND' || error.upstreamStatus === 403 || error.upstreamStatus === 404) continue;
        throw error;
      }
      subtables.push({ field_id: field.id, name: field.name, target_database_id: field.options.database_id,
        mode: field.independent ? 'child' : 'related', ...(subtableSettings ? { settings: subtableSettings.get(field.id) } : {}) });
    }
    return { database_id: args.database_id, revision, subtables };
  }

  if (name === 'set_subtable_visibility' || name === 'delete_subtable') {
    const field = fields.find((item) => item.id === args.field_id);
    if (field?.type !== 10 || !field.options?.database_id) fail('فیلد ارتباط معتبر لازم است.');
    await databaseAccess(cloud, token, base, field.options.database_id, false);
    const visible = name === 'set_subtable_visibility' && args.visible;
    const nextRevision = await mutateNativeDatabase(native, args.expected_revision, (current) => {
      const currentField = describeRowFields(current).find((item) => item.id === args.field_id);
      if (currentField?.type !== 10 || currentField.options?.database_id !== field.options.database_id) {
        throw new ToolError('VERSION_CONFLICT', 'ارتباط زیرجدول تغییر کرده است.');
      }
      if (visible) markNativeSubtable(current, args.field_id);
      else current.database.get('fields').get(args.field_id).delete(marker);
    });
    return { database_id: args.database_id, field_id: args.field_id, visible, revision: nextRevision };
  }

  if (name === 'create_subtable_field' || name === 'set_subtable_relation' || name === 'update_subtable_field' || name === 'get_subtable_field') {
    let id = args.relation_field_id ?? args.field_id;
    let expected = args.expected_revision;
    if (name === 'create_subtable_field' && !id) {
      if (!args.name?.trim() || !args.target_database_id) fail('نام و پایگاه مقصد زیرجدول لازم است.');
      const created = await executeExtended('create_relation_field', { database_id: args.database_id,
        target_database_id: args.target_database_id, name: args.name, two_way: true,
        ...(args.reciprocal_name ? { reciprocal_name: args.reciprocal_name } :
          args.database_id === args.target_database_id ? { reciprocal_name: args.name + ' (معکوس)' } : {}),
        ...(args.hierarchical ? { hierarchical: true } : {}),
        expected_revision: expected, idempotency_key: 'subtable-field-' + digest(args.idempotency_key) }, context);
      id = created.field_id;
      expected = created.revision;
    }
    const field = fields.find((f) => f.id === id);
    if (args.hierarchical && field) {
      const options = field.options ?? {};
      const reverse = fields.find((candidate) => candidate.id === options.reciprocal_field_id);
      if (options.database_id !== args.database_id || options.is_two_way !== true ||
          !['parent', 'children'].includes(options.hambaft_hierarchy_role) || reverse?.type !== 10 ||
          reverse.options?.database_id !== args.database_id || reverse.options?.is_two_way !== true ||
          reverse.options?.reciprocal_field_id !== field.id ||
          reverse.options?.hambaft_hierarchy_role !== (options.hambaft_hierarchy_role === 'parent' ? 'children' : 'parent')) {
        fail('ارتباط سلسله‌مراتبی موجود معتبر نیست؛ ابتدا آن را بررسی و در صورت نیاز بازسازی کنید.');
      }
    }
    // A newly created relation was not in the original schema snapshot.
    const targetId = field?.options?.database_id ?? (name === 'create_subtable_field' && !args.relation_field_id && !args.field_id ? args.target_database_id : undefined);
    if ((field && field.type !== 10) || !targetId) fail('فیلد ارتباط معتبر لازم است.');
    await databaseAccess(cloud, token, base, targetId);
    if (name === 'get_subtable_field') {
      let settings;
      if (args.view_id) {
        const current = await readNativeDatabase(native);
        try { settings = readSubtableSettings(current, args.view_id, id); } finally { current.doc.destroy(); }
      }
      return { database_id: args.database_id, field_id: id, name: field.name,
        target_database_id: field.options.database_id, enabled: field.subtable, revision, ...(settings ? { settings } : {}) };
    }
    if (args.target_database_id && args.target_database_id !== targetId) fail('پایگاه مقصد با ارتباط یکسان نیست.');
    let next;
    try {
      next = await mutateNativeDatabase(native, expected, (current) => {
        markNativeSubtable(current, id);
        if (name === 'update_subtable_field' && args.name !== undefined && field) renameNativeField(current, id, args.name);
      });
    } catch (error) {
      if (!field) throw new ToolError('PARTIAL_FAILURE', 'ارتباط ساخته شد اما نمایش زیرجدول تأیید نشد.', false,
        { database_id: args.database_id, field_id: id, target_database_id: targetId, cause: error.code ?? 'UPSTREAM_ERROR' });
      throw error;
    }
    return { database_id: args.database_id, field_id: id, target_database_id: targetId, revision: next };
  }

  if (['set_subtable_columns', 'set_subtable_filters', 'set_subtable_sorts'].includes(name)) {
    const field = fields.find((f) => f.id === args.field_id);
    if (field?.type !== 10 || !field.subtable) fail('فیلد زیرجدول معتبر لازم است.');
    const targetId = field.options.database_id;
    await assertPageWritable(cloud, token, base, args.view_id);
    await databaseAccess(cloud, token, base, targetId);
    const permission = await cloud(base + '/collab/' + targetId + '/permission?collab_type=1', token);
    const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId });
    let columns;
    try { columns = targetColumns(target, permission?.governing_view_id); } finally { target.doc.destroy(); }
    let next;
    const updatedRevision = await mutateNativeDatabase(native, args.expected_revision, (current) => {
      const currentField = describeRowFields(current).find((f) => f.id === args.field_id);
      if (!currentField?.subtable || currentField.options.database_id !== targetId) fail('ارتباط زیرجدول تغییر کرده است.');
      next = readSubtableSettings(current, args.view_id, args.field_id);
      if (name === 'set_subtable_columns') next.columns = args.columns;
      if (name === 'set_subtable_sorts') {
        if (args.sorts.length) next.sort = args.sorts[0]; else delete next.sort;
      }
      if (name === 'set_subtable_filters') {
        for (const key of ['range', 'checkbox', 'date', 'select']) delete next[key];
        Object.assign(next, args.filters);
      }
      validateSubtableSettings(next, columns);
      writeSubtableSettings(current, args.view_id, args.field_id, next);
    });
    const saved = await readNativeDatabase(native);
    try {
      if (digest(readSubtableSettings(saved, args.view_id, args.field_id)) !== digest(next)) {
        throw new ToolError('PARTIAL_FAILURE', 'ذخیره تنظیم زیرجدول تأیید نشد.', false, { view_id: args.view_id });
      }
    } finally { saved.doc.destroy(); }
    return { database_id: args.database_id, view_id: args.view_id, field_id: args.field_id,
      settings: next, revision: updatedRevision };
  }

  if (name === 'list_subtable_rows') name = 'query_subtable_rows';
  if (name.endsWith('_row') || name === 'query_subtable_rows') {
    const field = fields.find((f) => f.id === args.field_id);
    if (field?.type !== 10 || !field.subtable) fail('فیلد زیرجدول معتبر لازم است.');
    if (field.independent && writes) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوشتن در جدول فرزند به قرارداد مالکیت سمت سرور نیاز دارد.');
    const target = field.options.database_id;
    await databaseAccess(cloud, token, base, target, ['create_subtable_row', 'update_subtable_row', 'delete_subtable_row'].includes(name));
    const parent = await readNativeRow({ ...native, rowId: args.row_id, write: writes });
    let linked, parentRevision;
    try { linked = readNativeRelationIds(parent, args.field_id); parentRevision = parent.revision; }
    finally { parent.doc.destroy(); }
    if (name === 'query_subtable_rows') {
      const baseArgs = { database_id: args.database_id, row_id: args.row_id, field_id: args.field_id };
      if (!args.view_id) return executeExtended('list_related_rows', { ...baseArgs,
        ...(args.offset !== undefined ? { offset: args.offset } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}) }, context);
      const source = await readNativeDatabase(native);
      let settings;
      try { settings = readSubtableSettings(source, args.view_id, args.field_id); } finally { source.doc.destroy(); }
      if (!settings.sort && !settings.range && !settings.checkbox && !settings.date && !settings.select) {
        return { ...await executeExtended('list_related_rows', { ...baseArgs, offset: args.offset ?? 0, limit: args.limit ?? 50 }, context),
          ...(settings.columns ? { columns: settings.columns } : {}) };
      }
      if (linked.length > 200) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نمای فیلترشده زیرجدول حداکثر ۲۰۰ ردیف مرتبط را بررسی می‌کند.');
      const targetState = await readNativeDatabase({ cloud, token, workspaceId, databaseId: target });
      let targetFields;
      try { targetFields = describeNativeFields(targetState); } finally { targetState.doc.destroy(); }
      const entries = [];
      for (let offset = 0; offset < linked.length; offset += 50) {
        const page = await executeExtended('list_related_rows', { ...baseArgs, offset, limit: 50 }, context);
        for (const row of page.rows) {
          const doc = await readNativeRow({ ...native, databaseId: target, rowId: row.id });
          try {
            // Copy scalar values before destroying the Yjs document.
            const cells = new Y.Map();
            for (const [id, cell] of doc.row.get('cells').entries()) {
              if (cell instanceof Y.Map) {
                const copy = new Y.Map();
                for (const key of ['field_type', 'data']) {
                  const value = cell.get(key);
                  if (value !== undefined && !(value instanceof Y.AbstractType)) copy.set(key, value);
                }
                cells.set(id, copy);
              }
            }
            const holder = new Y.Doc(); holder.getMap('projection').set('cells', cells);
            entries.push({ row, cells, holder });
          } finally { doc.doc.destroy(); }
        }
        if (!page.next_offset) break;
      }
      try {
        const rows = projectSubtableRows(entries, targetFields, settings);
        const offset = args.offset ?? 0, limit = args.limit ?? 50;
        if (offset > rows.length) fail('جایگاه صفحه‌بندی معتبر نیست.');
        return { rows: rows.slice(offset, offset + limit), total: rows.length,
          next_offset: offset + limit < rows.length ? offset + limit : null,
          ...(settings.columns ? { columns: settings.columns } : {}) };
      } finally { entries.forEach(({ holder }) => holder.destroy()); }
    }
    if (args.expected_revision !== parentRevision) throw new ToolError('VERSION_CONFLICT', 'نسخه ردیف والد تغییر کرده است.', false,
      { expected_revision: args.expected_revision, current_revision: parentRevision });
    const key = (step) => 'subtable-' + digest([args.idempotency_key, step]);
    if (name === 'create_subtable_row') {
      const created = await executeExtended('create_database_row', { database_id: target, cells: args.cells,
        idempotency_key: key('create') }, context);
      try {
        await executeExtended('add_row_relation', { database_id: args.database_id, row_id: args.row_id,
          field_id: args.field_id, target_row_id: created.row_id, expected_revision: parentRevision,
          idempotency_key: key('link') }, context);
      } catch (error) {
        throw new ToolError('PARTIAL_FAILURE', 'ردیف ساخته شد اما پیوند آن تأیید نشد.', false,
          { target_database_id: target, created_row_id: created.row_id, cause: error.code ?? 'UPSTREAM_ERROR' });
      }
      return { row_id: created.row_id, target_database_id: target, linked: true };
    }
    if (name === 'link_subtable_row' || name === 'unlink_subtable_row') {
      return executeExtended(name === 'link_subtable_row' ? 'add_row_relation' : 'remove_row_relation',
        { database_id: args.database_id, row_id: args.row_id, field_id: args.field_id,
          target_row_id: args.target_row_id, expected_revision: parentRevision, idempotency_key: key('link') }, context);
    }
    if (!linked.includes(args.target_row_id)) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف در زیرجدول والد نیست.');
    if (name === 'update_subtable_row') return executeExtended('update_database_row', {
      database_id: target, row_id: args.target_row_id, cells: args.cells, expected_revision: args.target_expected_revision,
      idempotency_key: key('update') }, context);
    if (name === 'delete_subtable_row') {
      if (args.confirm !== true) fail('تأیید صریح حذف ردیف اصلی لازم است.');
      const preview = await executeExtended('preview_changes', { operation: 'delete_database_rows',
        database_id: target, row_ids: [args.target_row_id] }, context);
      return executeExtended('delete_database_row', { preview_id: preview.preview_id, confirm: true,
        idempotency_key: key('delete') }, context);
    }
  }

  if (name === 'get_row_detail_layout' || name === 'set_row_detail_layout' ||
      ['set_row_detail_width', 'set_row_property_pinned', 'set_row_property_order', 'set_row_detail_tabs', 'reset_row_detail_layout', 'reorder_subtables'].includes(name)) {
    const permission = await cloud(base + '/collab/' + args.database_id + '/permission?collab_type=1', token);
    const owner = args.view_id ?? permission?.governing_view_id;
    if (!owner || !fields.length) fail('نمای مالک چیدمان مشخص نیست.');
    const current = await pageInfo(cloud, token, base, owner);
    if (current?.view_id !== owner) throw new ToolError('RESOURCE_NOT_FOUND', 'نمای مالک چیدمان پیدا نشد.');
    const inventory = await readNativeDatabase(native);
    try {
      if (!inventory.database.get('views').has(owner) && !(current.extra?.is_database_container && current.extra?.database_id === args.database_id)) {
        fail('نمای انتخاب‌شده متعلق به پایگاه نیست.');
      }
    } finally { inventory.doc.destroy(); }
    const extra = record(current.extra) ? current.extra : {};
    const layout = extra[layoutKey] ?? emptyLayout();
    const layoutRevision = digest([owner, extra]);
    if (name === 'get_row_detail_layout') return { view_id: owner, layout, revision: layoutRevision };
    await assertPageWritable(cloud, token, base, owner);
    if (layoutRevision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'چیدمان تغییر کرده است.', false,
      { expected_revision: args.expected_revision, current_revision: layoutRevision });
    let next = structuredClone(layout);
    if (name === 'set_row_detail_layout') next = args.layout;
    if (name === 'reset_row_detail_layout') next = emptyLayout();
    if (name === 'set_row_detail_width') next.full_width = args.width === 'full';
    if (name === 'set_row_property_pinned') {
      const selected = new Set(args.field_ids);
      next.pinned = args.field_ids;
      next.details = next.details.filter((id) => !selected.has(id));
      next.groups = next.groups.map((group) => ({ ...group, fields: group.fields.filter((id) => !selected.has(id)) }));
    }
    if (name === 'set_row_property_order') {
      const reserved = new Set([...next.pinned, ...next.groups.flatMap((group) => group.fields)]);
      if (args.field_ids.some((id) => reserved.has(id))) fail('فیلد در بخش دیگری از چیدمان قرار دارد.');
      next.details = args.field_ids;
    }
    if (name === 'set_row_detail_tabs') { next.structure = 'tabbed'; next.groups = args.groups; next.linked_databases = args.linked_databases ?? []; }
    if (name === 'reorder_subtables') {
      const existing = new Set(next.linked_databases);
      if (args.field_ids.length !== existing.size || new Set(args.field_ids).size !== existing.size ||
          args.field_ids.some((id) => !existing.has(id))) fail('ترتیب باید همه زیرجدول‌های فعلی را دقیقاً یک بار داشته باشد.');
      next.linked_databases = args.field_ids;
    }
    validateRowLayout(next, fields);
    const updated = { ...extra, [layoutKey]: next };
    // Use the web editor's conditional metadata route. Legacy servers require
    // a fresh read before their ACL-checked update.
    try {
      await cloud(base + '/page-view/' + owner + '/update-extra-if-unchanged', token, {
        method: 'POST', body: { expected_extra: extra, extra: updated } });
    } catch (error) {
      if (![404, 405, 501].includes(error.upstreamStatus)) throw error;
      const fresh = await pageInfo(cloud, token, base, owner);
      if (digest([owner, fresh?.extra ?? {}]) !== layoutRevision) throw new ToolError('VERSION_CONFLICT', 'چیدمان هم‌زمان تغییر کرده است.');
      await cloud(base + '/page-view/' + owner + '/update-extra', token, { method: 'POST', body: { extra: JSON.stringify(updated) } });
    }
    const saved = await pageInfo(cloud, token, base, owner);
    if (digest(saved?.extra?.[layoutKey]) !== digest(next)) throw new ToolError('PARTIAL_FAILURE', 'ذخیره چیدمان تأیید نشد.', false, { view_id: owner });
    return { view_id: owner, layout: next, revision: digest([owner, saved.extra]) };
  }
  throw new ToolError('UNSUPPORTED_CAPABILITY', 'این عملیات زیرجدول پشتیبانی نمی‌شود.');
}
