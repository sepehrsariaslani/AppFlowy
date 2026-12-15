import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { executeExtended, validateSchema, extendedSpec } from './workspace-tools.js';
import { appendNativeBlocks } from './native-document.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const page = '12345678-1234-4234-8234-123456789ccc';
const group = '12345678-1234-4234-8234-123456789ddd';
const notification = '12345678-1234-4234-8234-123456789eee';
function fixture() {
  const calls = [];
  let canShare = true, role = 'Owner', share = [], malformed = false;
  const cloud = async (path, token, options = {}) => {
    assert.equal(token, 'test');
    const url = new URL(path, 'http://cloud');
    const p = url.pathname;
    calls.push({ path, method: options.method ?? 'GET', body: options.body });
    if (p === '/api/workspace') return [{ workspace_id: ws, role }];
    if (p.endsWith('/page-view/' + page)) return { view: { view_id: page, layout: 0 } };
    if (p.endsWith('/collab/' + page + '/permission')) return {
      object_id: page, collab_type: 0, can_read: true, can_share: canShare,
    };
    if (p.endsWith('/access-details/v2')) {
      assert.equal(url.searchParams.get('page_id'), page);
      return malformed ? { view_id: group, shared_with: [] } : {
        view_id: page, current_user_permission: { access_level: 50 }, shared_with: share, groups: [],
      };
    }
    if (p.endsWith('/groups')) return { groups: [{ group_id: group }] };
    if (p.endsWith('/groups/' + group + '/members')) return { members: [{ uid: '123' }] };
    if (p.endsWith('/notifications')) return { notifications: [{ id: notification }], has_more: false };
    if (p.endsWith('/notifications/read') || p.endsWith('/view') || p.endsWith('/revoke-access')) return null;
    throw new Error('Unexpected cloud path: ' + path);
  };
  return { context: { cloud, token: 'test', workspaceId: ws, userId: 'user' }, calls,
    setShare: (v) => { canShare = v; }, setRole: (v) => { role = v; },
    changeAccess: () => { share = [{ email: 'member@example.com' }]; },
    malformed: () => { malformed = true; } };
}
const code = (expected) => (error) => error.code === expected;

test('groups and notifications use the selected workspace and current account', async () => {
  const f = fixture();
  assert.equal((await executeExtended('list_groups', {}, f.context)).groups[0].group_id, group);
  assert.equal((await executeExtended('list_group_members', { group_id: group }, f.context)).members[0].uid, '123');
  assert.equal((await executeExtended('list_notifications', { unread_only: true, offset: 2, limit: 3 }, f.context)).has_more, false);
  assert.match(f.calls.at(-1).path, /unread_only=true/);
  const result = await executeExtended('mark_notification_read', { ids: [notification], idempotency_key: 'read-key-1' }, f.context);
  assert.equal(result.read, true);
  assert.deepEqual(f.calls.at(-1).body, { ids: [notification] });
  await assert.rejects(executeExtended('mark_notification_read', { ids: [notification, notification], idempotency_key: 'read-key-2' }, f.context), code('VALIDATION_ERROR'));
  f.setRole('Guest');
  await assert.rejects(executeExtended('list_groups', {}, f.context), code('PERMISSION_DENIED'));
});

test('sharing requires confirmation, permission and an unchanged access revision', async () => {
  const f = fixture();
  const { revision } = await executeExtended('get_page_permissions', { page_id: page }, f.context);
  const args = { page_id: page, emails: ['member@example.com'], access_level: 20,
    expected_revision: revision, confirm: true, idempotency_key: 'share-key-1' };
  validateSchema(extendedSpec('share_page').inputSchema, args);
  assert.throws(() => validateSchema(extendedSpec('share_page').inputSchema, { ...args, emails: ['bad'] }), code('VALIDATION_ERROR'));
  await assert.rejects(executeExtended('share_page', { ...args, confirm: false }, f.context), code('VALIDATION_ERROR'));
  f.setShare(false);
  await assert.rejects(executeExtended('share_page', args, f.context), code('PERMISSION_DENIED'));
  f.setShare(true);
  f.changeAccess();
  await assert.rejects(executeExtended('share_page', args, f.context), code('VERSION_CONFLICT'));
  assert.equal(f.calls.filter((call) => call.method !== 'GET').length, 0);
  const current = await executeExtended('get_page_permissions', { page_id: page }, f.context);
  await executeExtended('share_page', { ...args, expected_revision: current.revision }, f.context);
  assert.deepEqual(f.calls.at(-1).body, { view_id: page, emails: ['member@example.com'], access_level: 20 });
  await executeExtended('revoke_page_access', { page_id: page, emails: ['member@example.com'],
    expected_revision: current.revision, confirm: true, idempotency_key: 'revoke-key-1' }, f.context);
  assert.match(f.calls.at(-1).path, /\/revoke-access$/);
  assert.deepEqual(f.calls.at(-1).body, { emails: ['member@example.com'] });
});

test('invalid upstream sharing data is rejected', async () => {
  const f = fixture();
  f.malformed();
  await assert.rejects(executeExtended('get_page_permissions', { page_id: page }, f.context), code('UPSTREAM_ERROR'));
});

test('uploads and downloads bounded files with page permissions and no external URLs', async () => {
  let allowed = true, uploads = 0;
  const data = Buffer.from('پیوست آزمایشی');
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: page, access_level: allowed ? 50 : 10, is_locked: !allowed };
    if (path === '/api/file_storage/' + ws + '/v1/blob/' + page && options.method === 'PUT') {
      uploads++;
      assert.deepEqual(options.rawBody, data);
      assert.equal(options.contentType, 'text/plain');
      return { file_id: 'file-123' };
    }
    if (path === '/api/file_storage/' + ws + '/v1/blob/' + page + '/file-123' && options.binary) return data;
    throw new Error('Unexpected cloud path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws };
  const args = { page_id: page, content_base64: data.toString('base64'), content_type: 'text/plain', idempotency_key: 'upload-key-1' };
  assert.equal((await executeExtended('upload_attachment', args, ctx)).file_id, 'file-123');
  const result = await executeExtended('download_attachment', { page_id: page, file_id: 'file-123' }, ctx);
  assert.equal(result.content_base64, data.toString('base64'));
  assert.equal((await executeExtended('get_attachment_preview', { page_id: page, file_id: 'file-123' }, ctx)).preview, data.toString());
  assert.equal((await executeExtended('get_attachment', { page_id: page, file_id: 'file-123' }, ctx)).sha256, result.sha256);
  await assert.rejects(executeExtended('upload_attachment', { ...args, content_base64: 'invalid!' }, ctx), code('VALIDATION_ERROR'));
  await assert.rejects(executeExtended('download_attachment', { page_id: page, file_id: '../secret' }, ctx), code('VALIDATION_ERROR'));
  allowed = false;
  await assert.rejects(executeExtended('upload_attachment', args, ctx), code('PERMISSION_DENIED'));
  assert.equal(uploads, 1);
});

test('group sharing only changes direct grants on a permitted document', async () => {
  const f = fixture();
  const cloud = async (path, token, options = {}) => {
    if (path.endsWith('/group')) return { groups: [] };
    if (path.includes('/group/' + group)) { f.calls.push({ path, ...options }); return null; }
    return f.context.cloud(path, token, options);
  };
  const ctx = { ...f.context, cloud };
  const { revision } = await executeExtended('get_page_permissions', { page_id: page }, ctx);
  const args = { page_id: page, group_id: group, access_level: 30, expected_revision: revision,
    confirm: true, idempotency_key: 'group-share-1' };
  await executeExtended('share_page_with_group', args, ctx);
  assert.equal(f.calls.at(-1).method, 'POST');
  await assert.rejects(executeExtended('revoke_page_group_access', {
    page_id: page, group_id: group, expected_revision: revision, confirm: true, idempotency_key: 'group-revoke-1',
  }, ctx), code('RESOURCE_NOT_FOUND'));
  f.setShare(false);
  await assert.rejects(executeExtended('share_page_with_group', args, ctx), code('PERMISSION_DENIED'));
});

test('comments require a reachable block and deletion previews the current comment', async () => {
  const doc = new Y.Doc(), document = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
  const children = new Y.Map(), texts = new Y.Map(), root = new Y.Map();
  doc.getMap('data').set('document', document);
  document.set('page_id', 'root'); document.set('blocks', blocks); document.set('meta', meta);
  meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set('root', root); root.set('id', 'root'); root.set('ty', 'page'); root.set('children', 'root');
  const rootChildren = new Y.Array(); children.set('root', rootChildren);
  const [block] = appendNativeBlocks({ doc, blocks, children, texts, rootId: 'root', rootChildren }, [{ type: 'paragraph', text: 'متن' }]);
  let canComment = true, content = 'نظر اول';
  const writes = [];
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.endsWith('/page-view/' + page)) return { view: { view_id: page, layout: 0 } };
    if (path.includes('/permission?')) return { object_id: page, collab_type: 0, can_read: true, can_comment: canComment };
    if (path.includes('/collab/' + page + '?')) return { object_id: page, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    if (path.includes('/inline-comment?')) return { comments: [{ comment_id: notification, content }], has_more: false };
    if (path.includes('/inline-comment')) { writes.push(options); return { comment_id: notification }; }
    throw new Error('Unexpected cloud path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws };
  try {
    const args = { page_id: page, block_id: block, content: 'نظر', idempotency_key: 'comment-create-1' };
    await assert.rejects(executeExtended('create_inline_comment', { ...args, block_id: 'missing' }, ctx), code('RESOURCE_NOT_FOUND'));
    await executeExtended('create_inline_comment', args, ctx);
    assert.equal(writes[0].body.block_id, block);
    const { revision } = await executeExtended('preview_inline_comment_delete', { page_id: page, comment_id: notification }, ctx);
    const del = { page_id: page, comment_id: notification, expected_revision: revision, confirm: true, idempotency_key: 'comment-delete-1' };
    content = 'نظر تغییرکرده';
    await assert.rejects(executeExtended('delete_inline_comment', del, ctx), code('VERSION_CONFLICT'));
    canComment = false;
    await assert.rejects(executeExtended('create_inline_comment', args, ctx), code('PERMISSION_DENIED'));
    canComment = true;
    const fresh = await executeExtended('preview_inline_comment_delete', { page_id: page, comment_id: notification }, ctx);
    await executeExtended('delete_inline_comment', { ...del, expected_revision: fresh.revision }, ctx);
    assert.equal(writes.at(-1).method, 'DELETE');
  } finally { doc.destroy(); }
});

test('membership changes require owner consent and do not duplicate invitations', async () => {
  let role = 'Owner';
  const writes = [], members = [{ email: 'guest@example.com', role: 'Guest' }];
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role }];
    if (path.endsWith('/member?include_pending=true')) return members;
    if (path.endsWith('/invite') || path.endsWith('/member')) { writes.push(options); return null; }
    throw Error('Unexpected cloud path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws, scope: 'read write delete admin' };
  const invite = { email: 'new@example.com', confirm_send: true, idempotency_key: 'invite-key-1' };
  await assert.rejects(executeExtended('invite_member', { ...invite, confirm_send: false }, ctx), code('VALIDATION_ERROR'));
  await assert.rejects(executeExtended('invite_member', { ...invite, email: 'GUEST@example.com' }, ctx), code('VERSION_CONFLICT'));
  role = 'Member';
  await assert.rejects(executeExtended('invite_member', invite, ctx), code('PERMISSION_DENIED'));
  role = 'Owner';
  assert.equal((await executeExtended('get_workspace_member', { email: 'guest@example.com' }, ctx)).role, 'Guest');
  await executeExtended('invite_member', invite, ctx);
  assert.deepEqual(writes[0].body, [{ email: 'new@example.com', role: 'Member' }]);
  await executeExtended('promote_guest_to_member', { email: 'guest@example.com', confirm: true, idempotency_key: 'promote-key-1' }, ctx);
  assert.deepEqual(writes[1].body, { email: 'guest@example.com', role: 'Member' });
  const preview = await executeExtended('preview_remove_workspace_member', { email: 'guest@example.com' }, ctx);
  const removal = { email: 'guest@example.com', expected_revision: preview.revision, confirm: true, idempotency_key: 'remove-key-1' };
  await assert.rejects(executeExtended('remove_workspace_member', removal, { ...ctx, scope: 'read admin' }), code('PERMISSION_DENIED'));
  members[0].role = 'Owner';
  await assert.rejects(executeExtended('remove_workspace_member', removal, ctx), code('PERMISSION_DENIED'));
  members[0].role = 'Guest';
  await executeExtended('remove_workspace_member', removal, ctx);
  assert.deepEqual(writes[2].body, ['guest@example.com']);
});

test('role changes require owner, delete scope, current revision and preserve owners', async () => {
  const member = { email: 'member@example.com', role: 'Member' };
  let owner = true, writes = 0;
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: owner ? 'Owner' : 'Member' }];
    if (path.endsWith('/member?include_pending=true')) return [member];
    if (path.endsWith('/member') && options.method === 'PUT') {
      writes++; member.role = options.body.role; return null;
    }
    throw Error('unexpected path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws, userId: 'user', scope: 'read admin delete' };
  const preview = await executeExtended('preview_update_member_role', { email: member.email, role: 'Guest' }, ctx);
  const args = { email: member.email, role: 'Guest', expected_revision: preview.revision, confirm: true, idempotency_key: 'role-change-1' };
  await assert.rejects(executeExtended('update_member_role', args, { ...ctx, scope: 'read admin' }), code('PERMISSION_DENIED'));
  owner = false;
  await assert.rejects(executeExtended('update_member_role', args, ctx), code('PERMISSION_DENIED'));
  owner = true; member.role = 'Owner';
  await assert.rejects(executeExtended('update_member_role', args, ctx), code('PERMISSION_DENIED'));
  member.role = 'Member';
  await assert.rejects(executeExtended('update_member_role', { ...args, expected_revision: 'a'.repeat(64) }, ctx), code('VERSION_CONFLICT'));
  assert.equal(writes, 0);
  assert.equal((await executeExtended('update_member_role', args, ctx)).role, 'Guest');
  assert.equal(writes, 1);
});
