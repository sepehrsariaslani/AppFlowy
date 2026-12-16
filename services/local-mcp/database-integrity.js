import * as Y from 'yjs';
import { readNativeDatabase, listDeletedRowIds } from './native-database.js';
import { ToolError } from './tool-query.js';

// Folder entries and database views are separate collabs. A missing folder
// entry must never be treated as permission to delete or recreate the database.
export async function inspectDatabaseIntegrity(context) {
  const { cloud, token, workspaceId, databaseId } = context;
  const base = '/api/workspace/' + workspaceId;
  const permission = await cloud(base + '/collab/' + databaseId + '/permission?collab_type=1', token);
  if (permission?.object_id !== databaseId || permission.collab_type !== 1 || permission.can_read !== true) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز خواندن پایگاه تأیید نشد.');
  }
  const state = await readNativeDatabase(context);
  try {
    const nativeViews = [...state.database.get('views').entries()].map(([id, view]) => {
      if (!(view instanceof Y.Map) || view.get('id') !== id || view.get('database_id') !== databaseId) {
        throw new ToolError('VERSION_CONFLICT', 'هویت یکی از نماهای پایگاه معتبر نیست.');
      }
      return { view_id: id, layout: Number(view.get('layout')), is_inline: view.get('is_inline') === true };
    });
    let trash = null;
    try {
      const result = await cloud(base + '/trash', token);
      if (Array.isArray(result?.views)) trash = new Set(result.views.map((v) => v.view_id));
    } catch { /* An unavailable trash listing cannot prove absence. */ }
    const views = [];
    for (const view of nativeViews) {
      let folder = 'unknown', parent = null;
      try {
        const response = await cloud(base + '/page-view/' + view.view_id, token);
        const entry = response?.view ?? response;
        if (entry?.view_id === view.view_id) {
          folder = 'present';
          parent = entry.parent_view_id ?? null;
        }
      } catch (error) {
        if (error.upstreamStatus === 404 || error.code === 'RESOURCE_NOT_FOUND') folder = 'missing_or_inaccessible';
        else if (error.upstreamStatus === 403 || error.code === 'PERMISSION_DENIED') folder = 'inaccessible';
      }
      views.push({ ...view, folder_state: folder, parent_view_id: parent,
        in_trash: trash ? trash.has(view.view_id) : null });
    }
    const governing = permission.governing_view_id ?? null;
    return { database_id: databaseId, revision: state.revision, governing_view_id: governing,
      governing_view_in_database: nativeViews.some((v) => v.view_id === governing),
      can_write: permission.can_write === true, views,
      deleted_row_ids: listDeletedRowIds(state).slice(0, 100) };
  } finally { state.doc.destroy(); }
}

export async function restoreDatabaseView(context, args) {
  const { cloud, token, workspaceId, databaseId, store, userId } = context;
  if (args.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح بازیابی نما لازم است.');
  const report = await inspectDatabaseIntegrity(context);
  if (!report.can_write) throw new ToolError('PERMISSION_DENIED', 'مجوز ویرایش پایگاه تأیید نشد.');
  const view = report.views.find((v) => v.view_id === args.view_id);
  if (!view || view.in_trash !== true) throw new ToolError('RESOURCE_NOT_FOUND', 'نمای قابل بازیابی در سطل زباله پیدا نشد.');
  if (report.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'پایگاه پس از بررسی تغییر کرده است.', false,
    { expected_revision: args.expected_revision, current_revision: report.revision });
  if (!store) throw new ToolError('UNSUPPORTED_CAPABILITY', 'ذخیره نسخه پشتیبان در دسترس نیست.');
  const state = await readNativeDatabase(context);
  try {
    if (state.revision !== report.revision) throw new ToolError('VERSION_CONFLICT', 'پایگاه هنگام تهیه نسخه پشتیبان تغییر کرد.');
    const bytes = Y.encodeStateAsUpdate(state.doc);
    if (bytes.length > 2 * 1024 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'نسخه پشتیبان پایگاه از سقف مجاز بزرگ‌تر است.');
    await store.update((s) => {
      s.integritySnapshots ??= {};
      const id = workspaceId + ':' + databaseId + ':' + args.idempotency_key;
      s.integritySnapshots[id] = { userId, workspaceId, databaseId, viewId: args.view_id,
        revision: state.revision, created: Date.now(), data: Buffer.from(bytes).toString('base64') };
      const own = Object.entries(s.integritySnapshots).filter(([, item]) => item.userId === userId && item.workspaceId === workspaceId)
        .sort((a, b) => b[1].created - a[1].created);
      for (const [key] of own.slice(5)) delete s.integritySnapshots[key];
    });
  } finally { state.doc.destroy(); }
  await cloud('/api/workspace/' + workspaceId + '/page-view/' + args.view_id + '/restore-from-trash', token, { method: 'POST' });
  const result = await inspectDatabaseIntegrity(context);
  if (result.views.find((v) => v.view_id === args.view_id)?.folder_state !== 'present') {
    throw new ToolError('PARTIAL_FAILURE', 'درخواست بازیابی ارسال شد اما بازگشت نما تأیید نشد.', false,
      { database_id: databaseId, view_id: args.view_id, stage: 'verify_restore' });
  }
  return { database_id: databaseId, view_id: args.view_id, revision: result.revision, restored: true };
}
