import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalMcpServer } from './server.js';
import { JsonStore } from './store.js';

test('isolated Cloud icons and project subtables through OAuth MCP', {
  skip: process.env.HBF_ISOLATED_CLOUD_TEST !== '1', timeout: 240_000,
}, async () => {
  const { HBF_TEST_CLOUD_URL, HBF_TEST_SESSION_FILE, HBF_TEST_SECRETS_FILE, HBF_TEST_WORKSPACE_ID: workspace } = process.env;
  assert.ok(HBF_TEST_CLOUD_URL && HBF_TEST_SESSION_FILE && HBF_TEST_SECRETS_FILE && workspace);
  const cloud = new URL(HBF_TEST_CLOUD_URL);
  assert.equal(cloud.protocol, 'http:');
  assert.match(cloud.hostname, /^(127\.0\.0\.1|localhost|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)$/);
  const session = JSON.parse(await readFile(HBF_TEST_SESSION_FILE, 'utf8'));
  const secret = JSON.parse(await readFile(HBF_TEST_SECRETS_FILE, 'utf8')).jwt;
  assert.ok(session.workspaces.some((item) => item.workspace_id === workspace && ['Owner', 'owner', 1].includes(item.role)));
  const dir = await mkdtemp(join(tmpdir(), 'hbf-icons-'));
  const store = await new JsonStore(join(dir, 'store.json')).open();
  const origin = 'https://isolated.invalid';
  const server = createLocalMcpServer({ config: { origin, jwtSecret: secret, cloudBaseUrl: cloud }, store });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const local = 'http://127.0.0.1:' + server.address().port;
  const key = () => 'icon-' + randomUUID();
  async function request(path, body, bearer, method = 'POST', form = false) {
    const response = await fetch(local + path, { method, headers: {
      ...(bearer ? { authorization: 'Bearer ' + bearer } : {}),
      'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json',
    }, body: form ? new URLSearchParams(body) : JSON.stringify(body) });
    assert.ok(response.ok, path + ' HTTP ' + response.status);
    return response.json();
  }
  try {
    const redirect = 'http://127.0.0.1/callback', verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const client = await request('/api/mcp/oauth/register', { client_name: 'Isolated icon test', redirect_uris: [redirect] });
    await request('/api/mcp/admin/workspaces/' + workspace + '/approvals?client_id=' + client.client_id, {}, session.token, 'PUT');
    const grant = await request('/api/mcp/authorize/code', { client_id: client.client_id, redirect_uri: redirect,
      workspace_id: workspace, code_challenge: challenge, code_challenge_method: 'S256', scope: 'read write', resource: origin + '/mcp/manage' }, session.token);
    const token = (await request('/api/mcp/oauth/token', { grant_type: 'authorization_code', client_id: client.client_id,
      redirect_uri: redirect, code: new URL(grant.redirect_url).searchParams.get('code'), code_verifier: verifier,
      resource: origin + '/mcp/manage' }, null, 'POST', true)).access_token;
    let sequence = 0;
    async function call(name, args = {}, expectedError) {
      const rpc = await request('/mcp/manage', { jsonrpc: '2.0', id: ++sequence, method: 'tools/call',
        params: { name, arguments: args } }, token);
      const result = rpc.result?.structuredContent;
      if (expectedError) {
        assert.equal(result?.error?.code, expectedError, name + ' ' + JSON.stringify(result?.error));
        return;
      }
      assert.equal(result?.success, true, name + ' ' + JSON.stringify(result?.error));
      return result.data;
    }
    const rootResponse = await fetch(new URL('/api/workspace/' + workspace + '/folder?depth=2', cloud), {
      headers: { authorization: 'Bearer ' + session.token },
    });
    const root = await rootResponse.json();
    assert.equal(root.code, 0);
    const page = await call('create_page', { parent_id: root.data.view_id, name: 'آزمون آیکون', idempotency_key: key() });
    const catalog = await call('list_page_icons', { query: 'تسک', limit: 1 });
    assert.equal(catalog.icons[0].id, 'work_education/task-list');
    const icon = { type: 'icon', value: catalog.icons[0].id, color: '#2AC985' };
    const pageResult = await call('set_page_icon', { page_id: page.view_id, icon, idempotency_key: key() });
    assert.equal(JSON.parse(pageResult.icon.value).color, '#2AC985');
    const pageColor = { page_id: page.view_id, color: '#409BF8', expected_revision: pageResult.revision, idempotency_key: key() };
    const changed = await call('set_page_icon_color', pageColor);
    assert.deepEqual(await call('set_page_icon_color', pageColor), changed);
    await call('set_page_icon_color', { ...pageColor, idempotency_key: key() }, 'VERSION_CONFLICT');
    const reloaded = await call('get_page', { page_id: page.view_id });
    assert.equal(JSON.parse(reloaded.icon.value).color, '#409BF8');
    const projects = await call('create_database', { parent_id: page.view_id, name: 'پروژه‌ها', idempotency_key: key() });
    const tasks = await call('create_database', { parent_id: page.view_id, name: 'تسک‌ها', idempotency_key: key() });
    const dbIcon = await call('get_database_icon', { database_id: projects.database_id });
    const databasePage = await call('get_page', { page_id: dbIcon.page_id });
    assert.equal(databasePage.extra?.is_database_container, true);
    assert.equal(databasePage.extra?.database_id, projects.database_id);
    const savedIcon = await call('set_database_icon', { database_id: projects.database_id,
      icon: { type: 'icon', value: 'work_education/strategy-tasks', color: '#409BF8' },
      expected_revision: dbIcon.revision, idempotency_key: key() });
    assert.equal((await call('get_database_icon', { database_id: projects.database_id })).revision, savedIcon.revision);
    await call('set_database_icon_color', { database_id: projects.database_id, color: '#2AC985',
      expected_revision: savedIcon.revision, idempotency_key: key() });
    let pSchema = await call('get_database_schema', { database_id: projects.database_id, include_revision: true });
    const taskSchema = await call('get_database_schema', { database_id: tasks.database_id, include_revision: true });
    const sub = await call('create_subtable_field', { database_id: projects.database_id, target_database_id: tasks.database_id,
      name: 'تسک‌های پروژه', reciprocal_name: 'پروژه', expected_revision: pSchema.revision, idempotency_key: key() });
    const updatedTasks = await call('get_database_schema', { database_id: tasks.database_id, include_revision: true });
    const reverse = updatedTasks.fields.find((field) => field.type_option?.reciprocal_field_id === sub.field_id);
    assert.ok(reverse);
    await call('set_subtable_relation', { database_id: tasks.database_id, relation_field_id: reverse.id,
      expected_revision: updatedTasks.revision, idempotency_key: key() });
    const project = await call('create_project', { database_id: projects.database_id,
      title_field_id: pSchema.fields.find((f) => f.is_primary).id, title: 'پروژه آزمایشی', idempotency_key: key() });
    await call('create_task', { database_id: tasks.database_id, title_field_id: taskSchema.fields.find((f) => f.is_primary).id,
      title: 'تسک آزمایشی', project_database_id: projects.database_id, project_row_id: project.row_id,
      project_relation_field_id: reverse.id, idempotency_key: key() });
    const rows = await call('list_subtable_rows', { database_id: projects.database_id, row_id: project.row_id, field_id: sub.field_id });
    assert.equal(rows.rows.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
