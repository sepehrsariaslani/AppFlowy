import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalMcpServer } from './server.js';
import { JsonStore } from './store.js';

const enabled = process.env.HBF_ISOLATED_CLOUD_TEST === '1';

// This test creates data. It requires a separately provisioned, explicitly
// pinned test workspace and a private Cloud address. It never uses defaults.
test('isolated Cloud row documents, templates and migration through OAuth MCP', {
  skip: !enabled, timeout: 240_000,
}, async () => {
  const { HBF_TEST_CLOUD_URL, HBF_TEST_SESSION_FILE, HBF_TEST_SECRETS_FILE, HBF_TEST_WORKSPACE_ID } = process.env;
  assert.ok(HBF_TEST_CLOUD_URL && HBF_TEST_SESSION_FILE && HBF_TEST_SECRETS_FILE && HBF_TEST_WORKSPACE_ID);
  const cloud = new URL(HBF_TEST_CLOUD_URL);
  assert.equal(cloud.protocol, 'http:');
  assert.match(cloud.hostname, /^(127\.0\.0\.1|localhost|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)$/);
  const session = JSON.parse(await readFile(HBF_TEST_SESSION_FILE, 'utf8'));
  const secret = JSON.parse(await readFile(HBF_TEST_SECRETS_FILE, 'utf8')).jwt;
  const workspace = HBF_TEST_WORKSPACE_ID;
  assert.ok(session.workspaces.some((item) => item.workspace_id === workspace && ['Owner', 'owner', 1].includes(item.role)));
  assert.ok(typeof secret === 'string' && session.token);
  const directory = await mkdtemp(join(tmpdir(), 'hbf-row-document-test-'));
  const store = await new JsonStore(join(directory, 'store.json')).open();
  const origin = 'https://isolated.invalid';
  const server = createLocalMcpServer({ config: { origin, jwtSecret: secret, cloudBaseUrl: cloud }, store });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const local = 'http://127.0.0.1:' + server.address().port;
  const key = () => 'test-' + randomUUID();
  let sequence = 0;
  async function request(path, body, bearer, method = 'POST', form = false) {
    const response = await fetch(local + path, { method, headers: {
      ...(bearer ? { authorization: 'Bearer ' + bearer } : {}),
      'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json',
    }, body: form ? new URLSearchParams(body) : JSON.stringify(body) });
    assert.ok(response.ok, path + ' HTTP ' + response.status);
    return response.json();
  }
  async function authorize(scope) {
    const redirect = 'http://127.0.0.1/callback', verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const client = await request('/api/mcp/oauth/register', { client_name: 'Isolated row test', redirect_uris: [redirect] });
    await request('/api/mcp/admin/workspaces/' + workspace + '/approvals?client_id=' + client.client_id, {}, session.token, 'PUT');
    const grant = await request('/api/mcp/authorize/code', { client_id: client.client_id, redirect_uri: redirect,
      workspace_id: workspace, code_challenge: challenge, code_challenge_method: 'S256', scope, resource: origin + '/mcp/manage' }, session.token);
    return (await request('/api/mcp/oauth/token', { grant_type: 'authorization_code', client_id: client.client_id,
      redirect_uri: redirect, code: new URL(grant.redirect_url).searchParams.get('code'), code_verifier: verifier,
      resource: origin + '/mcp/manage' }, null, 'POST', true)).access_token;
  }
  try {
    const token = await authorize('read write delete admin offline_access');
    async function call(name, args = {}, bearer = token, expectedError) {
      const result = await request('/mcp/manage', { jsonrpc: '2.0', id: ++sequence, method: 'tools/call',
        params: { name, arguments: args } }, bearer);
      const item = result.result?.structuredContent;
      if (expectedError) {
        assert.equal(item?.success, false, name);
        assert.equal(item.error.code, expectedError, name + ' ' + JSON.stringify(item.error));
        assert.ok(item.error.request_id && item.error.stage && item.error.resource_type);
        return item.error;
      }
      assert.equal(item?.success, true, name + ' ' + JSON.stringify(item?.error));
      return item.data;
    }
    const folderResponse = await fetch(new URL('/api/workspace/' + workspace + '/folder?depth=2', cloud),
      { headers: { authorization: 'Bearer ' + session.token } });
    const folder = await folderResponse.json();
    assert.equal(folder.code, 0);
    const page = await call('create_page', { parent_id: folder.data.view_id, name: 'آزمون مستقل سند', idempotency_key: key() });
    const db = await call('create_database', { parent_id: page.view_id, name: 'محصولات آزمایشی', idempotency_key: key() });
    const schema = await call('get_database_schema', { database_id: db.database_id, include_revision: true });
    const primary = schema.fields.find((field) => field.is_primary);
    assert.ok(primary);
    const description = await call('create_database_field', { database_id: db.database_id, name: 'توضیحات',
      type: 'text', idempotency_key: key() });
    const rows = [];
    for (const name of ['محصول یک', 'محصول دو']) rows.push(await call('create_database_row', { database_id: db.database_id,
      cells: { [primary.id]: name, [description.field_id]: 'شرح فارسی\n\n- مورد اول\n- مورد دوم' }, idempotency_key: key() }));
    const target = { workspace_id: workspace, database_id: db.database_id, row_id: rows[0].row_id };
    const row = await call('get_database_row', { ...target, include_revision: true });
    assert.equal(row.document_status, 'missing'); assert.equal(row.has_doc, false); assert.ok(row.row_revision);
    assert.equal((await call('get_row_document', target)).has_doc, false);
    await call('ensure_row_document', { ...target, expected_revision: '0'.repeat(64), idempotency_key: key() }, token, 'VERSION_CONFLICT');
    const ensureArgs = { ...target, expected_revision: row.row_revision, idempotency_key: key() };
    const document = await call('ensure_row_document', ensureArgs);
    assert.equal(document.created, true); assert.notEqual(document.document_id, target.row_id);
    assert.deepEqual(await call('ensure_row_document', ensureArgs), document);
    const blocks = [{ type: 'heading', level: 1, text: 'عنوان فارسی' },
      { type: 'paragraph', runs: [{ text: 'توضیح فارسی', attributes: { bold: true } }] },
      { type: 'toggle_list', text: 'بازشو', children: [{ type: 'bulleted_list', text: 'مورد' }] },
      { type: 'table', rows: [['نام', 'مقدار'], ['الف', 'ب']], header_row: true }];
    const appendArgs = { ...target, expected_revision: document.document_revision, blocks, idempotency_key: key() };
    const appended = await call('append_row_document_blocks', appendArgs);
    assert.deepEqual(await call('append_row_document_blocks', appendArgs), appended);
    const content = await call('get_row_document', { ...target, include_revision: true });
    assert.match(content.markdown, /عنوان فارسی/); assert.ok(content.blocks.some((b) => b.type === 'simple_table'));
    assert.ok(content.blocks.some((b) => b.text === 'مورد' && b.parent_id === appended.block_ids[2]));
    const edited = await call('update_row_document_block', { ...target, block_id: appended.block_ids[1], text: 'ویرایش فارسی',
      expected_revision: content.revision, idempotency_key: key() });
    await call('update_row_document_block', { ...target, block_id: appended.block_ids[1], text: 'تعارض',
      expected_revision: content.revision, idempotency_key: key() }, token, 'VERSION_CONFLICT');
    const moved = await call('move_row_document_block', { ...target, block_id: appended.block_ids[1],
      after_block_id: appended.block_ids[2], expected_revision: edited.revision, idempotency_key: key() });
    const afterMove = await call('get_row_document_blocks', { ...target, include_revision: true, limit: 100 });
    const order = afterMove.blocks.filter((b) => b.parent_id === afterMove.blocks[0].parent_id).map((b) => b.id);
    assert.equal(order[order.indexOf(appended.block_ids[2]) + 1], appended.block_ids[1]);
    await call('delete_row_document_block', { ...target, block_id: appended.block_ids[1], confirm: true,
      expected_revision: moved.revision, idempotency_key: key() });
    const current = await call('get_row_document', { ...target, include_revision: true });
    const replace = { ...target, expected_revision: current.revision };
    const preview = await call('replace_row_document_blocks', { ...replace, blocks: [{ type: 'paragraph', text: 'جایگزین' }],
      confirm: false, idempotency_key: key() });
    await call('replace_row_document_blocks', { ...replace, preview_id: preview.preview_id, confirm: true, idempotency_key: key() });
    const replaced = await call('get_row_document', { ...target, include_revision: true });
    assert.match(replaced.markdown, /جایگزین/);
    const batch = await call('batch_update_row_documents', { database_id: db.database_id, rows: [
      { row_id: rows[0].row_id, expected_revision: replaced.revision, operations: [{ action: 'append', blocks: [{ type: 'paragraph', text: 'گروهی' }] }] },
      { row_id: rows[1].row_id, expected_revision: '0'.repeat(64), operations: [{ action: 'append', blocks: [{ type: 'paragraph', text: 'تعارض' }] }] },
    ], idempotency_key: key() });
    assert.equal(batch.succeeded, 1, JSON.stringify(batch)); assert.equal(batch.failed, 1); assert.equal(batch.results[1].error.code, 'VERSION_CONFLICT');
    const migrationArgs = { database_id: db.database_id, row_ids: rows.map((r) => r.row_id), field_ids: [description.field_id] };
    const dry = await call('bulk_convert_row_fields_to_blocks', { ...migrationArgs, confirm: false, idempotency_key: key() });
    assert.ok(dry.rows.every((r) => r.blocks.length > 0));
    await call('bulk_convert_row_fields_to_blocks', { ...migrationArgs, confirm: true, preview_id: dry.preview_id, idempotency_key: key() });
    const again = await call('bulk_convert_row_fields_to_blocks', { database_id: db.database_id, offset: 0, limit: 1,
      field_ids: [description.field_id], confirm: false, idempotency_key: key() });
    assert.equal(again.rows[0].blocks.length, 0); assert.equal(again.next_offset, 1);
    const continued = await call('bulk_convert_row_fields_to_blocks', { database_id: db.database_id, offset: 1, limit: 1,
      expected_database_revision: again.database_revision, field_ids: [description.field_id], confirm: false, idempotency_key: key() });
    assert.equal(continued.rows[0].blocks.length, 0);
    let offset = continued.next_offset;
    for (let pages = 0; offset !== null && pages < 10; pages++) {
      const page = await call('bulk_convert_row_fields_to_blocks', { database_id: db.database_id, offset, limit: 1,
        expected_database_revision: again.database_revision, field_ids: [description.field_id], confirm: false, idempotency_key: key() });
      assert.equal(page.rows[0].blocks.length, 0); offset = page.next_offset;
    }
    assert.equal(offset, null);
    const dbSchema = await call('get_database_schema', { database_id: db.database_id, include_revision: true });
    const template = await call('create_database_row_template', { database_id: db.database_id, name: 'قالب آزمایشی',
      blocks: [{ type: 'heading', level: 2, text: 'مشخصات' }, { type: 'todo_list', text: 'بررسی', checked: false }],
      expected_revision: dbSchema.revision, idempotency_key: key() });
    const templates = await call('list_database_row_templates', { database_id: db.database_id });
    assert.ok(templates.templates.some((t) => t.template_id === template.template_id));
    await call('set_default_database_row_template', { database_id: db.database_id, template_id: template.template_id,
      expected_revision: templates.revision, idempotency_key: key() });
    const newRow = await call('create_database_row', { database_id: db.database_id, cells: { [primary.id]: 'ردیف قالب' }, idempotency_key: key() });
    const newTarget = { database_id: db.database_id, row_id: newRow.row_id };
    const before = await call('get_database_row', { ...newTarget, include_revision: true });
    const latest = await call('list_database_row_templates', { database_id: db.database_id });
    await call('apply_database_row_template', { ...newTarget, template_id: template.template_id, expected_revision: before.row_revision,
      expected_database_revision: latest.revision, idempotency_key: key() });
    assert.match((await call('get_row_document', newTarget)).markdown, /مشخصات/);
    await call('delete_database_row_template', { database_id: db.database_id, template_id: template.template_id,
      expected_revision: (await call('list_database_row_templates', { database_id: db.database_id })).revision,
      confirm: true, idempotency_key: key() });
    const sourceTemplate = await call('create_database_row_template', { database_id: db.database_id, name: 'رونوشت سند',
      source_row_id: rows[0].row_id, expected_revision: (await call('get_database_schema', {
        database_id: db.database_id, include_revision: true })).revision, idempotency_key: key() });
    const renamed = await call('update_database_row_template', { database_id: db.database_id,
      template_id: sourceTemplate.template_id, name: 'قالب ویرایش‌شده', expected_revision: sourceTemplate.revision, idempotency_key: key() });
    assert.equal((await call('get_database_row_template', { database_id: db.database_id,
      template_id: renamed.template_id })).template.name, 'قالب ویرایش‌شده');
    const currentSchema = await call('get_database_schema', { database_id: db.database_id, include_revision: true });
    const unusedField = currentSchema.fields.find((field) => !field.is_primary && field.id !== description.field_id &&
      ['Type', 'Done'].includes(field.name));
    assert.ok(unusedField);
    const deletion = await call('preview_changes', { operation: 'delete_database_field', database_id: db.database_id, field_id: unusedField.id });
    await call('delete_database_field', { preview_id: deletion.preview_id, confirm: true, idempotency_key: key() });
    const afterDelete = await call('get_database_schema', { database_id: db.database_id });
    assert.ok(!afterDelete.fields.some((field) => field.id === unusedField.id));
    assert.ok(afterDelete.fields.some((field) => field.id === description.field_id));
    const subtable = await call('create_subtable_field', { database_id: db.database_id, target_database_id: db.database_id,
      name: 'زیرمحصول', reciprocal_name: 'محصول والد', hierarchical: true,
      expected_revision: (await call('get_database_schema', { database_id: db.database_id, include_revision: true })).revision,
      idempotency_key: key() });
    const sourceRow = await call('get_database_row', { ...target, include_revision: true });
    await call('set_row_relations', { database_id: db.database_id, row_id: rows[0].row_id, field_id: subtable.field_id,
      row_ids: [rows[1].row_id], expected_revision: sourceRow.row_revision, idempotency_key: key() });
    const beforeDocumentEdit = await call('get_row_document', { ...target, include_revision: true });
    await call('append_row_document_blocks', { ...target, expected_revision: beforeDocumentEdit.revision,
      blocks: [{ type: 'paragraph', text: 'حفظ زیرجدول' }], idempotency_key: key() });
    const preserved = await call('list_subtable_rows', { database_id: db.database_id, row_id: rows[0].row_id, field_id: subtable.field_id });
    assert.ok(JSON.stringify(preserved).includes(rows[1].row_id), 'related row must survive document edits');
    assert.equal((await call('get_subtable_field', { database_id: db.database_id, field_id: subtable.field_id })).enabled, true);
    const readonly = await authorize('read offline_access');
    await call('ensure_row_document', ensureArgs, readonly, 'PERMISSION_DENIED');
    if (process.env.HBF_TEST_OTHER_SESSION_FILE) {
      // The second account must be synthetic and outside the pinned test workspace.
      const other = JSON.parse(await readFile(process.env.HBF_TEST_OTHER_SESSION_FILE, 'utf8'));
      assert.ok(other.token && other.token !== session.token);
      const denied = await fetch(new URL(`/api/workspace/${workspace}/collab/${document.document_id}/permission?collab_type=0`, cloud),
        { headers: { authorization: 'Bearer ' + other.token } });
      const proof = await denied.json();
      assert.ok(!denied.ok || proof.code !== 0 || proof.data?.can_read !== true, 'foreign account must not read the document');
      const redirect = 'http://127.0.0.1/callback', verifier = randomBytes(48).toString('base64url');
      const client = await request('/api/mcp/oauth/register', { client_name: 'Isolated denied test', redirect_uris: [redirect] });
      await request('/api/mcp/admin/workspaces/' + workspace + '/approvals?client_id=' + client.client_id, {}, session.token, 'PUT');
      const grant = await fetch(local + '/api/mcp/authorize/code', { method: 'POST', headers: {
        authorization: 'Bearer ' + other.token, 'content-type': 'application/json',
      }, body: JSON.stringify({ client_id: client.client_id, redirect_uri: redirect, workspace_id: workspace,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        scope: 'read offline_access', resource: origin + '/mcp/manage' }) });
      assert.ok([401, 403, 404].includes(grant.status), 'foreign account must not authorize this workspace');
    }
    assert.equal((await call('get_database_row', target)).cells['توضیحات'], 'شرح فارسی\n\n- مورد اول\n- مورد دوم');
  } finally {
    await new Promise((resolve) => server.close(resolve)); await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
