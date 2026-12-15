import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { readNativeRow } from './native-row.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const rowId = '12345678-1234-4234-8234-123456789bbb';
const view = '12345678-1234-4234-8234-123456789ccc';
const user = '12345678-1234-4234-8234-123456789ddd';

test('uploads row media only after validating membership, field, revision and permissions', async () => {
  const database = new Y.Doc(), row = new Y.Doc(), root = new Y.Map(), fields = new Y.Map(), field = new Y.Map();
  database.getMap('data').set('database', root); root.set('id', db); root.set('fields', fields);
  root.set('views', new Y.Map()); field.set('id', 'files'); field.set('ty', 14); fields.set('files', field);
  const r = new Y.Map(); row.getMap('data').set('data', r); r.set('id', rowId); r.set('database_id', db); r.set('cells', new Y.Map());
  let uploads = 0, writes = 0, allowed = true;
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?collab_type=1')) return { object_id: db, collab_type: 1, can_read: true, can_write: true, governing_view_id: view };
    if (path.includes('/folder?')) return { view_id: view, access_level: allowed ? 50 : 10 };
    if (path.includes('/permission?collab_type=4')) return { object_id: rowId, collab_type: 4, can_read: true, can_write: true };
    if (path.endsWith('/database/' + db + '/row')) return [{ id: rowId }];
    if (path.endsWith('/database')) return [{ id: db, views: [{ view_id: view }] }];
    if (path === '/api/user/profile') return { uuid: user, uid_string: '42' };
    if (path.includes('/v1/blob/')) { uploads++; return { file_id: 'file123' }; }
    if (path.endsWith('/web-update')) { writes++; Y.applyUpdate(row, Uint8Array.from(options.body.doc_state)); return null; }
    if (path.includes('/collab/' + db + '?')) return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(database)) };
    if (path.includes('/collab/' + rowId + '?')) return { object_id: rowId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(row)) };
    throw Error('Unexpected request ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws, userId: user, origin: 'https://app.hambaft.ir' };
  try {
    const state = await readNativeRow({ ...ctx, databaseId: db, rowId });
    const revision = state.revision; state.doc.destroy();
    const args = { database_id: db, view_id: view, row_id: rowId, field_id: 'files', name: 'فاکتور.pdf',
      content_base64: Buffer.from('test').toString('base64'), expected_revision: revision, idempotency_key: 'attach-test-1' };
    await assert.rejects(executeExtended('attach_file_to_row', { ...args, field_id: 'wrong' }, ctx), e => e.code === 'INVALID_FIELD_TYPE');
    await assert.rejects(executeExtended('attach_file_to_row', { ...args, expected_revision: '0'.repeat(64) }, ctx), e => e.code === 'VERSION_CONFLICT');
    allowed = false;
    await assert.rejects(executeExtended('attach_file_to_row', args, ctx), e => e.code === 'PERMISSION_DENIED');
    assert.equal(uploads, 0); allowed = true;
    const result = await executeExtended('attach_file_to_row', args, ctx);
    assert.equal(result.attachment.file_type, 3); assert.equal(uploads, 1); assert.equal(writes, 1);
    const list = await executeExtended('list_row_attachments', { database_id: db, row_id: rowId, field_id: 'files' }, ctx);
    assert.deepEqual(list.attachments, [result.attachment]);
    const searchArgs = { query: 'فاکتور', rows: [{ database_id: db, row_id: rowId, field_id: 'files' }] };
    const search = await executeExtended('search_attachments', searchArgs, ctx);
    assert.deepEqual(search.matches, [{ ...searchArgs.rows[0], attachment_id: result.attachment.id, name: 'فاکتور.pdf' }]);
    assert.equal(search.has_more, false);
    assert.equal((await executeExtended('search_attachments', { ...searchArgs, query: 'دیگر' }, ctx)).matches.length, 0);
  } finally { database.destroy(); row.destroy(); }
});
