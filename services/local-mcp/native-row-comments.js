import { createHash, randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { readNativeRow } from './native-row.js';
import { ToolError } from './tool-query.js';

export function readRowComments(state) {
  const comments = state.doc.getMap('data').get('comment');
  if (!comments) return [];
  if (!(comments instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار نظرات ردیف معتبر نیست.');
  return [...comments.entries()].map(([id, item]) => {
    if (!(item instanceof Y.Map) || item.get('id') !== id) throw new ToolError('VERSION_CONFLICT', 'ساختار نظر معتبر نیست.');
    return { id, parent_comment_id: item.get('parent_comment_id') || null, content: String(item.get('content') ?? ''),
      author_id: String(item.get('author_id') ?? ''), created_at: Number(item.get('created_at') ?? 0),
      updated_at: Number(item.get('updated_at') ?? 0), resolved: Boolean(item.get('is_resolved')) };
  });
}

// Match the row comment maps used by the web editor. The caller verifies the
// database/view membership and the actor's permissions before invoking this.
export async function mutateRowComment(context, action, args, actorId) {
  const state = await readNativeRow({ ...context, write: true });
  try {
    if (state.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'ردیف پس از خواندن تغییر کرده است.');
    const root = state.doc.getMap('data'), existing = readRowComments(state);
    let id = args.comment_id;
    if (action !== 'create') {
      const comment = existing.find((item) => item.id === id);
      if (!comment) throw new ToolError('RESOURCE_NOT_FOUND', 'نظر ردیف پیدا نشد.');
      if (comment.author_id !== actorId) throw new ToolError('PERMISSION_DENIED', 'فقط نویسنده می‌تواند این نظر را تغییر دهد.');
      if (action === 'delete' && existing.some((item) => item.parent_comment_id === id)) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'حذف نظر دارای پاسخ پشتیبانی نمی‌شود.');
      }
    } else {
      if (args.parent_comment_id && !existing.some((item) => item.id === args.parent_comment_id)) {
        throw new ToolError('RESOURCE_NOT_FOUND', 'نظر والد پیدا نشد.');
      }
      id = randomUUID();
    }
    const before = Y.encodeStateVector(state.doc), now = Math.floor(Date.now() / 1000);
    state.doc.transact(() => {
      let comments = root.get('comment');
      if (!comments) { comments = new Y.Map(); root.set('comment', comments); }
      if (action === 'create') {
        const item = new Y.Map();
        for (const [key, value] of Object.entries({ id, parent_comment_id: args.parent_comment_id ?? '', content: args.content,
          author_id: actorId, created_at: now, updated_at: now, is_resolved: false, resolved_by: '', resolved_at: 0,
          reactions: '{}', attachments: '[]' })) item.set(key, value);
        comments.set(id, item);
      } else if (action === 'delete') comments.delete(id);
      else {
        const item = comments.get(id);
        if (action === 'update') item.set('content', args.content);
        if (action === 'resolve') {
          item.set('is_resolved', args.resolved); item.set('resolved_by', args.resolved ? actorId : '');
          item.set('resolved_at', args.resolved ? now : 0);
        }
        item.set('updated_at', now);
      }
    }, 'hambaft-mcp');
    const update = Y.encodeStateAsUpdate(state.doc, before);
    const current = await readNativeRow({ ...context, write: true });
    try { if (current.revision !== args.expected_revision) throw new ToolError('VERSION_CONFLICT', 'ردیف هنگام تغییر نظر عوض شد.'); }
    finally { current.doc.destroy(); }
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.rowId + '/web-update',
      context.token, { method: 'POST', body: { collab_type: 4, doc_state: Array.from(update) } });
    return { comment_id: id, revision: createHash('sha256').update(Y.encodeStateAsUpdate(state.doc)).digest('hex') };
  } finally { state.doc.destroy(); }
}
