import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { readNativeRow, readNativeScalarValues } from './native-row.js';
import { describeNativeFields, mutateNativeDatabase, readNativeDatabase, readNativeGridQuery, setNativeViewVisibility } from './native-database.js';
import { readNativeDocument, validateNativeBlocks } from './native-document.js';
import { describeRowDocument, resolveRowDocument } from './row-document.js';
import { runRowDocumentOperations } from './row-document-operations.js';
import { digest, ToolError } from './tool-query.js';

// Keep plain text intact and recognize list markers used in text properties.
export function fieldTextBlocks(text) {
  const blocks = []; let paragraph = [];
  const flush = () => { if (paragraph.length) { blocks.push({ type: 'paragraph', text: paragraph.join('\n') }); paragraph = []; } };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    let match;
    if (!line.trim()) { flush(); continue; }
    if ((match = line.match(/^[-*+] \[([ xX])\] (.*)$/))) {
      flush(); blocks.push({ type: 'todo_list', text: match[2], checked: match[1].toLowerCase() === 'x' });
    } else if ((match = line.match(/^[-*+] (.*)$/))) {
      flush(); blocks.push({ type: 'bulleted_list', text: match[1] });
    } else if ((match = line.match(/^\d+\. (.*)$/))) {
      flush(); blocks.push({ type: 'numbered_list', text: match[1] });
    } else paragraph.push(line);
  }
  flush(); return blocks;
}

// Rich Text cells keep a plain fallback beside a versioned delta. Reject
// stale or unknown formatting rather than silently dropping it in the copy.
export function richFieldTextBlocks(raw, text) {
  let envelope;
  try { envelope = JSON.parse(raw); } catch { /* Report the invalid envelope below. */ }
  if (!envelope || !Number.isInteger(envelope.v) || envelope.v < 1 ||
      envelope.min_v != null && (!Number.isInteger(envelope.min_v) || envelope.min_v > 1 || envelope.min_v < 1) ||
      envelope.text !== text || typeof text !== 'string' || !Array.isArray(envelope.delta) ||
      envelope.delta.length > 1000 || envelope.delta.some((op) => !op || typeof op.insert !== 'string' ||
        op.preserved && Object.keys(op.preserved).length) || envelope.delta.map((op) => op.insert).join('') !== text) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب متن ستون برای انتقال معتبر یا پشتیبانی‌شده نیست.');
  }
  const runs = envelope.delta.map((op) => ({ text: op.insert, attributes: op.attributes ?? {} }));
  validateNativeBlocks([{ type: 'paragraph', text, runs }]);
  let position = 0;
  return fieldTextBlocks(text).map((block) => {
    const start = text.indexOf(block.text, position);
    if (start < 0) throw new ToolError('VERSION_CONFLICT', 'ساختار متن ستون تغییر کرده است.');
    const end = start + block.text.length, parts = [];
    let offset = 0;
    for (const run of runs) {
      const next = offset + run.text.length;
      if (next > start && offset < end) parts.push({ ...run, text: run.text.slice(Math.max(0, start - offset), Math.min(run.text.length, end - offset)) });
      offset = next;
    }
    position = end;
    return { ...block, runs: parts };
  });
}

function readFieldSections(row, fields) {
  const cells = row.row.get('cells'), result = {};
  for (const field of fields) {
    const cell = cells.get(field.id);
    if (cell instanceof Y.Map && cell.has('rich_text') && cell.get('rich_text')) {
      if (Number(cell.get('field_type')) !== 0 || cell.has('source_field_type') && Number(cell.get('source_field_type')) !== 0) {
        throw new ToolError('VERSION_CONFLICT', 'نوع متن ستون تغییر کرده است.');
      }
      result[field.id] = richFieldTextBlocks(cell.get('rich_text'), cell.get('data'));
    } else {
      const value = cell instanceof Y.Map && cell.has('rich_text') ? cell.get('data') : readNativeScalarValues(row, [field])[field.id];
      if (value != null && typeof value !== 'string') throw new ToolError('VERSION_CONFLICT', 'متن ستون معتبر نیست.');
      result[field.id] = value ? fieldTextBlocks(value) : [];
    }
  }
  return result;
}

function containsSection(existing, section) {
  const roots = existing.filter((block) => !block.parent_id || !existing.some((other) => other.id === block.parent_id));
  return roots.some((_, offset) => section.every((block, index) => {
    const found = roots[offset + index];
    return found?.type === block.type && found.text === block.text &&
      (block.level === undefined || found.data?.level === block.level) &&
      (block.checked === undefined || Boolean(found.data?.checked) === block.checked) && !found.children?.length;
  }));
}

export async function convertRowFields(context, args, authorizeDatabase, listDatabases) {
  const { cloud, token, workspaceId, userId, store } = context;
  const databaseId = args.database_id;
  if (args.row_ids && (args.offset !== undefined || args.limit !== undefined) ||
      args.row_id && (args.row_ids || args.offset !== undefined || args.limit !== undefined) ||
      new Set(args.field_ids).size !== args.field_ids.length) {
    throw new ToolError('VALIDATION_ERROR', 'شناسه‌های ردیف و فیلد باید یکتا باشند.');
  }
  const base = '/api/workspace/' + workspaceId;
  await authorizeDatabase(cloud, token, base, databaseId, true);
  const nativeDb = { cloud, token, workspaceId, databaseId };
  const db = await readNativeDatabase(nativeDb);
  let fields, schemaRevision, rowIds = args.row_ids ?? (args.row_id ? [args.row_id] : null), nextOffset;
  try {
    schemaRevision = db.revision;
    if (args.expected_database_revision && args.expected_database_revision !== schemaRevision) {
      throw new ToolError('VERSION_CONFLICT', 'پایگاه هنگام صفحه‌بندی تغییر کرده است.');
    }
    if (!rowIds) {
      if (args.offset && !args.expected_database_revision) throw new ToolError('VALIDATION_ERROR', 'نسخه پایگاه برای ادامه صفحه‌بندی لازم است.');
      const permission = await cloud(base + '/collab/' + databaseId + '/permission?collab_type=1', token);
      const orders = readNativeGridQuery(db, permission.governing_view_id).row_orders.filter((row) => !row.is_deleted);
      const offset = args.offset ?? 0, limit = args.limit ?? 20;
      if (offset > orders.length) throw new ToolError('VALIDATION_ERROR', 'جایگاه صفحه‌بندی معتبر نیست.');
      rowIds = orders.slice(offset, offset + limit).map((row) => row.id);
      nextOffset = offset + limit < orders.length ? offset + limit : null;
    }
    if (new Set(rowIds).size !== rowIds.length) throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف‌ها باید یکتا باشد.');
    if (args.hide_view_id) {
      const permission = await cloud(base + '/collab/' + databaseId + '/permission?collab_type=1', token);
      const all = readNativeGridQuery(db, permission.governing_view_id).row_orders.filter((row) => !row.is_deleted).map((row) => row.id);
      if (all.length !== rowIds.length || all.some((id) => !rowIds.includes(id))) {
        throw new ToolError('VALIDATION_ERROR', 'پنهان‌سازی فیلد پس از انتقال همه ردیف‌های پایگاه مجاز است.');
      }
    }
    const all = describeNativeFields(db);
    fields = args.field_ids.map((id) => all.find((field) => field.id === id));
    if (fields.some((field) => !field || field.type !== 0 || !field.name)) {
      throw new ToolError('INVALID_FIELD_TYPE', 'فقط فیلدهای متنی معتبر قابل انتقال‌اند.');
    }
    if (args.hide_view_id) {
      for (const field of fields) setNativeViewVisibility(db, args.hide_view_id, field.id, 'always_hidden');
    }
  } finally { db.doc.destroy(); }
  const plans = [];
  for (const rowId of rowIds) {
    const info = await resolveRowDocument(context, databaseId, rowId, authorizeDatabase, listDatabases, true);
    const row = await readNativeRow({ ...nativeDb, rowId });
    let values;
    try {
      if (row.revision !== info.rowRevision) throw new ToolError('VERSION_CONFLICT', 'ردیف هنگام خواندن تغییر کرد.');
      values = readFieldSections(row, fields);
    } finally { row.doc.destroy(); }
    let existing = [], documentRevision = null;
    if (info.exists) {
      const doc = await readNativeDocument(info.native);
      try {
        const content = describeRowDocument(doc);
        if (content.truncated) throw new ToolError('LIMIT_EXCEEDED', 'سند برای بررسی تکرار بیش از حد بزرگ است.');
        existing = content.blocks; documentRevision = doc.revision;
      } finally { doc.doc.destroy(); }
    }
    const blocks = [], skipped = [];
    for (const field of fields) {
      const value = values[field.id];
      if (!value.length) { skipped.push(field.id); continue; }
      const section = [...(args.include_field_names === false ? [] : [{ type: 'heading', level: 2, text: field.name }]), ...value];
      if (containsSection([...existing, ...blocks], section)) { skipped.push(field.id); continue; }
      blocks.push(...section);
    }
    if (blocks.length) validateNativeBlocks(blocks);
    plans.push({ rowId, rowRevision: info.rowRevision, documentRevision, documentId: info.documentId, blocks, skipped });
  }
  if (Buffer.byteLength(JSON.stringify(plans)) > 1024 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'حجم انتقال از یک مگابایت بیشتر است.');
  const fingerprint = digest([databaseId, args.field_ids, args.hide_view_id ?? null, args.include_field_names ?? true, schemaRevision, plans]);
  if (!args.confirm) {
    if (args.preview_id) throw new ToolError('VALIDATION_ERROR', 'شناسه پیش‌نمایش فقط برای تأیید معتبر است.');
    const previewId = randomUUID();
    await store.update((s) => { s.previews ??= {}; s.previews[previewId] = { userId, workspaceId, operation: 'convert_row_fields',
      fingerprint, expires: Date.now() + 300000 }; });
    return { preview_id: previewId, requires_confirmation: true, rows: plans, hide_view_id: args.hide_view_id ?? null,
      database_revision: schemaRevision, ...(nextOffset !== undefined ? { next_offset: nextOffset } : {}),
      original_values_preserved: true };
  }
  if (!args.preview_id) throw new ToolError('VALIDATION_ERROR', 'شناسه پیش‌نمایش برای تأیید لازم است.');
  await store.update((s) => {
    const preview = s.previews?.[args.preview_id];
    if (!preview || preview.userId !== userId || preview.workspaceId !== workspaceId || preview.operation !== 'convert_row_fields' ||
        preview.used || preview.expires < Date.now() || preview.fingerprint !== fingerprint) {
      throw new ToolError('VERSION_CONFLICT', 'پیش‌نمایش تغییر کرده یا معتبر نیست.');
    }
    preview.used = true;
  });
  const completed = [], failed = [];
  for (const plan of plans) {
    try {
      if (!plan.blocks.length) { completed.push({ row_id: plan.rowId, skipped: true }); continue; }
      const current = await readNativeRow({ ...nativeDb, rowId: plan.rowId, write: true });
      try {
        if (current.revision !== plan.rowRevision) throw new ToolError('VERSION_CONFLICT', 'ردیف پس از پیش‌نمایش تغییر کرد.');
      } finally { current.doc.destroy(); }
      const result = await runRowDocumentOperations(context, { database_id: databaseId, row_id: plan.rowId,
        expected_revision: plan.documentRevision ?? plan.rowRevision, idempotency_key: args.idempotency_key + '-' + plan.rowId },
      [{ action: 'append', blocks: plan.blocks }], authorizeDatabase, listDatabases, context.attachmentPrefix);
      completed.push({ row_id: plan.rowId, block_ids: result.results[0].block_ids, revision: result.revision });
    } catch (error) {
      failed.push({ row_id: plan.rowId, code: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (failed.length) throw new ToolError('PARTIAL_FAILURE', 'انتقال برخی ردیف‌ها تأیید نشد. مقدار اصلی حفظ شد.', false,
    { completed, failed });
  try {
    if (args.hide_view_id) {
      await mutateNativeDatabase(nativeDb, schemaRevision, (state) => {
        for (const field of fields) setNativeViewVisibility(state, args.hide_view_id, field.id, 'always_hidden');
      });
    }
  } catch (error) {
    throw new ToolError('PARTIAL_FAILURE', 'انتقال همه ردیف‌ها یا پنهان‌سازی تأیید نشد. نتیجه را بررسی کنید.', false,
      { completed, cause: error.code ?? 'UPSTREAM_ERROR' });
  }
  return { rows: completed, original_values_preserved: true, hidden_in_view_id: args.hide_view_id ?? null,
    database_revision: schemaRevision, ...(nextOffset !== undefined ? { next_offset: nextOffset } : {}) };
}
