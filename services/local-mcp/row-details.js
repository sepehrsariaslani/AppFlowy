import * as Y from 'yjs';
import { randomUUID } from 'node:crypto';
import { describeNativeFields, mutateNativeDatabase, readNativeDatabase } from './native-database.js';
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
  return describeNativeFields(state).map((field) => ({ ...field,
    subtable: state.database.get('fields').get(field.id)?.get(marker) === field.options?.database_id && field.type === 10 }));
}

export function markNativeSubtable(state, fieldId) {
  const field = state.database.get('fields')?.get(fieldId);
  const target = describeRowFields(state).find((f) => f.id === fieldId);
  if (!(field instanceof Y.Map) || target?.type !== 10 || typeof target.options.database_id !== 'string') {
    fail('فیلد ارتباط معتبر لازم است.');
  }
  field.set(marker, target.options.database_id);
}

export async function rowDetailsTool(name, args, context, helpers) {
  const { cloud, token, workspaceId, userId } = context;
  const { databaseAccess, executeExtended, assertPageWritable, pageInfo } = helpers;
  const base = '/api/workspace/' + workspaceId;
  const native = { cloud, token, workspaceId, databaseId: args.database_id };
  const writes = !['get_subtable_field', 'query_subtable_rows', 'get_row_detail_layout'].includes(name);
  await databaseAccess(cloud, token, base, args.database_id, writes);
  const state = await readNativeDatabase(native);
  let fields, revision;
  try { fields = describeRowFields(state); revision = state.revision; } finally { state.doc.destroy(); }

  if (name === 'create_subtable_field' || name === 'set_subtable_relation' || name === 'update_subtable_field' || name === 'get_subtable_field') {
    let id = args.relation_field_id ?? args.field_id;
    let expected = args.expected_revision;
    if (name === 'create_subtable_field' && !id) {
      if (!args.name?.trim() || !args.target_database_id) fail('نام و پایگاه مقصد زیرجدول لازم است.');
      const created = await executeExtended('create_relation_field', { database_id: args.database_id,
        target_database_id: args.target_database_id, name: args.name, two_way: true,
        ...(args.reciprocal_name ? { reciprocal_name: args.reciprocal_name } : {}),
        expected_revision: expected, idempotency_key: 'subtable-field-' + digest(args.idempotency_key) }, context);
      id = created.field_id;
      expected = created.revision;
    }
    const field = fields.find((f) => f.id === id);
    // A newly created relation was not in the original schema snapshot.
    const targetId = field?.options?.database_id ?? (id && !field ? args.target_database_id : undefined);
    if ((field && field.type !== 10) || !targetId) fail('فیلد ارتباط معتبر لازم است.');
    await databaseAccess(cloud, token, base, targetId);
    if (name === 'get_subtable_field') return { database_id: args.database_id, field_id: id,
      name: field.name, target_database_id: field.options.database_id, enabled: field.subtable, revision };
    if (args.target_database_id && args.target_database_id !== targetId) fail('پایگاه مقصد با ارتباط یکسان نیست.');
    const { renameNativeField } = await import('./native-database.js');
    let next;
    try {
      next = await mutateNativeDatabase(native, expected, (current) => {
        markNativeSubtable(current, id);
        if (args.name !== undefined && field) renameNativeField(current, id, args.name);
      });
    } catch (error) {
      if (!field) throw new ToolError('PARTIAL_FAILURE', 'ارتباط ساخته شد اما نمایش زیرجدول تأیید نشد.', false,
        { database_id: args.database_id, field_id: id, target_database_id: targetId, cause: error.code ?? 'UPSTREAM_ERROR' });
      throw error;
    }
    return { database_id: args.database_id, field_id: id, target_database_id: targetId, revision: next };
  }

  if (name.endsWith('_row') || name === 'query_subtable_rows') {
    const field = fields.find((f) => f.id === args.field_id);
    if (field?.type !== 10 || !field.subtable) fail('فیلد زیرجدول معتبر لازم است.');
    const target = field.options.database_id;
    await databaseAccess(cloud, token, base, target, ['create_subtable_row', 'update_subtable_row', 'delete_subtable_row'].includes(name));
    const parent = await readNativeRow({ ...native, rowId: args.row_id, write: writes });
    let linked, parentRevision;
    try { linked = readNativeRelationIds(parent, args.field_id); parentRevision = parent.revision; }
    finally { parent.doc.destroy(); }
    if (name === 'query_subtable_rows') {
      return executeExtended('list_related_rows', { database_id: args.database_id, row_id: args.row_id,
        field_id: args.field_id, ...(args.offset !== undefined ? { offset: args.offset } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}) }, context);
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
      ['set_row_detail_width', 'set_row_property_pinned', 'set_row_property_order', 'set_row_detail_tabs', 'reset_row_detail_layout'].includes(name)) {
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
