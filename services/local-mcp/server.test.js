import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as Y from 'yjs';

import { signGoTrueToken, verifyGoTrueToken } from './oauth.js';
import { createLocalMcpServer } from './server.js';
import { JsonStore } from './store.js';

const secret = 'test-secret-with-at-least-thirty-two-characters';
const workspace = '12345678-1234-4234-8234-123456789abc';
const user = '12345678-1234-4234-8234-123456789def';
const loginSession = '12345678-1234-4234-8234-123456789bbb';
const database = '12345678-1234-4234-8234-123456789aaa';
const origin = 'https://app.example.test';
const redirect = 'https://chatgpt.com/oauth/callback';

test('accepts self-hosted GoTrue user sessions and rejects service credentials', () => {
  for (const role of ['', 'authenticated', 'supabase_admin']) {
    const token = signGoTrueToken({ userId: user, email: 'user@example.test', secret, sessionId: loginSession, role, audience: '' });
    assert.equal(verifyGoTrueToken(token, secret).role, role);
  }
  for (const options of [{ role: 'service_role', sessionId: loginSession }, { role: '', sessionId: undefined }, { role: 'anon', sessionId: loginSession }]) {
    const token = signGoTrueToken({ userId: user, email: 'user@example.test', secret, ...options });
    assert.throws(() => verifyGoTrueToken(token, secret), /invalid_session/);
  }
});

test('OAuth, workspace approval, MCP calls, refresh rotation and revocation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hambaft-mcp-'));
  const store = await new JsonStore(join(dir, 'store.json')).open();
  const calls = [];
  let databaseReadFailures = 0;
  let databaseReadAttempts = 0;
  let failRowWrite = false;
  const nativeDatabase = new Y.Doc(), native = new Y.Map(), fields = new Y.Map(), creator = new Y.Map();
  nativeDatabase.getMap('data').set('database', native);
  native.set('id', database); native.set('fields', fields); native.set('views', new Y.Map());
  fields.set('creator', creator); creator.set('id', 'creator'); creator.set('name', 'سازنده'); creator.set('ty', 17);
  creator.set('type_option', new Y.Map());
  t.after(() => nativeDatabase.destroy());
  const fetchImpl = async (url, options) => {
    calls.push({ path: url.pathname, token: options.headers.authorization.slice(7) });
    if (url.pathname.endsWith('/database') && options.method === 'GET') {
      databaseReadAttempts++;
      if (databaseReadFailures > 0) {
        databaseReadFailures--;
        throw new TypeError('connection failed');
      }
    }
    if (failRowWrite && url.pathname.endsWith('/row') && options.method === 'POST') throw new TypeError('connection failed');
    if (url.pathname.includes('/history/')) {
      assert.equal(options.headers.accept, 'application/octet-stream');
      return new Response(Uint8Array.from([255]));
    }
    const data = url.pathname === '/api/workspace'
      ? [{ workspace_id: workspace, role: 'Owner' }]
      : url.pathname.endsWith('/permission') ? { object_id: database, collab_type: Number(url.searchParams.get('collab_type')), governing_view_id: database, can_read: true, can_write: true }
      : url.pathname.includes('/page-view/') ? { view: { view_id: database, layout: 0 } }
      : url.pathname.endsWith('/database') ? [{ id: database, views: [] }]
      : url.pathname.endsWith('/folder') ? { view_id: database, access_level: 50, children: [] }
      : url.pathname.endsWith('/collab/' + database) ? { object_id: database, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(nativeDatabase)) }
      : url.pathname.endsWith('/fields') ? [{ id: 'SqwRg1', name: 'Name', field_type: 'RichText' }]
      : url.pathname.endsWith('/row') && options.method === 'POST' ? database
      : null;
    return Response.json({ code: 0, data });
  };
  const server = createLocalMcpServer({ config: { origin, jwtSecret: secret, cloudBaseUrl: 'http://cloud' }, store, fetchImpl });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const json = (path, body, token, method = 'POST') => fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const form = (body) => fetch(base + '/api/mcp/oauth/token', {
    method: 'POST',
    body: new URLSearchParams(body),
  });
  const metadata = await (await fetch(base + '/.well-known/oauth-authorization-server')).json();
  assert.equal(metadata.issuer, origin);
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256']);
  const unauth = await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal((await unauth.clone().json()).result.capabilities.prompts.listChanged, false);
  for (const path of ['/mcp', '/mcp/manage', '/mcp/agent']) {
    const prompts = await (await json(path, { jsonrpc: '2.0', id: 1, method: 'prompts/list' })).json();
    assert.ok(prompts.result.prompts.some((item) => item.name === 'subtable-designer'));
    assert.ok(prompts.result.prompts.some((item) => item.name === 'workspace-icons'));
    const prompt = await (await json(path, { jsonrpc: '2.0', id: 2, method: 'prompts/get',
      params: { name: 'subtable-designer', arguments: { request: 'تسک‌های پروژه' } } })).json();
    assert.match(prompt.result.messages[0].content.text, /set_subtable_relation/);
    assert.match(prompt.result.messages[0].content.text, /تسک‌های پروژه/);
    const invalid = await (await json(path, { jsonrpc: '2.0', id: 3, method: 'prompts/get',
      params: { name: '../unknown' } })).json();
    assert.equal(invalid.error.code, -32602);
  }
  assert.equal(unauth.status, 200);
  const publicList = await (await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
  assert.ok(publicList.result.tools.length >= 90);
  const agentMetadata = await (await fetch(base + '/.well-known/oauth-protected-resource/mcp/agent')).json();
  assert.equal(agentMetadata.resource, origin + '/mcp/agent');
  const agentList = await (await json('/mcp/agent', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
  assert.ok(agentList.result.tools.length < 30);
  assert.ok(agentList.result.tools.find(t => t.name === 'database_write').inputSchema.properties.operation.enum.includes('create_database'));
  const managementMetadata = await (await fetch(base + '/.well-known/oauth-protected-resource/mcp/manage')).json();
  assert.equal(managementMetadata.resource, origin + '/mcp/manage');
  const managementList = await (await json('/mcp/manage', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
  const managementTools = managementList.result.tools;
  assert.deepEqual(publicList.result.tools.find((tool) => tool.name === 'remove_workspace_member').securitySchemes,
    [{ type: 'oauth2', scopes: ['read', 'admin', 'delete'] }]);
  assert.ok(managementTools.some((tool) => tool.name === 'apply_template'));
  for (const name of ['create_database', 'create_page', 'create_dashboard', 'create_database_field', 'create_relation_field',
    'create_formula_field', 'create_rollup_field', 'create_database_view', 'create_template']) {
    assert.ok(managementTools.some((tool) => tool.name === name));
  }
  assert.ok(managementTools.length < publicList.result.tools.length);
  const createDbTool = managementTools.find((tool) => tool.name === 'create_database');
  assert.deepEqual(createDbTool.securitySchemes, createDbTool._meta.securitySchemes);
  assert.deepEqual(createDbTool.securitySchemes, [{ type: 'oauth2', scopes: ['read', 'write'] }]);
  assert.deepEqual(publicList.result.tools.find((t) => t.name === 'create_page')._meta.securitySchemes,
    [{ type: 'oauth2', scopes: ['read', 'write'] }]);
  const unlinked = await (await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_workspace' } })).json();
  assert.equal(unlinked.result.isError, true);
  assert.match(unlinked.result._meta['mcp/www_authenticate'][0], /oauth-protected-resource\/mcp/);
  assert.equal(calls.length, 0);
  assert.equal((await json('/api/mcp/oauth/register', { client_name: 'bad', redirect_uris: ['http://evil.test/cb'] })).status, 400);
  const registration = await json('/api/mcp/oauth/register', { client_name: 'ChatGPT', redirect_uris: [redirect], token_endpoint_auth_method: 'none' });
  assert.equal(registration.status, 201);
  const { client_id: clientId } = await registration.json();
  const login = signGoTrueToken({ userId: user, email: 'admin@example.test', secret, sessionId: loginSession, role: '', audience: '' });
  const verifier = 'a'.repeat(43);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const grant = { client_id: clientId, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', workspace_id: workspace, state: 'state', scope: 'read' };
  assert.equal((await json('/api/mcp/authorize/code', grant, login)).status, 403);
  assert.equal((await fetch(base + '/api/mcp/admin/workspaces/' + workspace + '/approvals?client_id=' + clientId, {
    method: 'PUT', headers: { authorization: 'Bearer ' + login },
  })).status, 200);
  const consent = await (await json('/api/mcp/authorize/code', grant, login)).json();
  const callback = new URL(consent.redirect_url);
  assert.equal(callback.searchParams.get('state'), 'state');
  assert.equal(callback.searchParams.get('iss'), origin);
  const code = callback.searchParams.get('code');
  const exchange = { grant_type: 'authorization_code', client_id: clientId, redirect_uri: redirect, code, code_verifier: verifier };
  assert.equal((await form({ ...exchange, code_verifier: 'b'.repeat(43) })).status, 400);
  const tokenResponse = await form(exchange);
  assert.equal(tokenResponse.status, 200);
  const tokens = await tokenResponse.json();
  assert.equal((await form(exchange)).status, 400);
  const rpc = (method, params = {}) => json('/mcp', { jsonrpc: '2.0', id: 1, method, params }, tokens.access_token);
  assert.equal((await (await rpc('initialize', { protocolVersion: '2025-03-26' })).json()).result.serverInfo.name, 'hambaft-local-mcp');
  assert.equal((await (await rpc('initialize', { protocolVersion: '2099-01-01' })).json()).result.protocolVersion, '2025-11-25');
  const tools = (await (await rpc('tools/list')).json()).result.tools;
  assert.ok(tools.length >= 30);
  assert.equal(new Set(tools.map((tool) => tool.name)).size, tools.length);
  for (const name of ['list_templates', 'create_template', 'list_template_categories', 'list_template_creators',
    'update_database', 'delete_database', 'delete_database_row', 'create_linked_database_view',
    'get_capabilities', 'list_page_versions', 'get_page_version', 'get_row_history', 'search_pages', 'search_databases', 'search_rows', 'create_project', 'create_task', 'create_subtask',
    'update_project', 'update_task', 'complete_task', 'get_project_summary', 'get_project_progress', 'create_page', 'create_database', 'create_database_field', 'update_database_field',
    'create_relation_field', 'create_database_view', 'update_database_view', 'update_database_row',
    'create_rollup_field', 'create_formula_field', 'create_dashboard', 'get_dashboard', 'update_dashboard',
    'add_dashboard_widget', 'update_dashboard_widget', 'remove_dashboard_widget', 'set_dashboard_layout', 'set_dashboard_filters',
    'set_view_filters', 'set_database_select_options', 'delete_select_option', 'duplicate_database_field', 'delete_database_field', 'change_database_field_type',
    'create_chart', 'update_chart', 'query_chart_data',
    'query_database', 'create_database_row']) {
    assert.ok(tools.some((tool) => tool.name === name));
    const tool = tools.find((item) => item.name === name);
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.outputSchema.type, 'object');
  }
  const listed = await (await rpc('tools/call', { name: 'list_databases', arguments: {} })).json();
  const fieldList = await (await rpc('tools/call', { name: 'list_database_fields', arguments: { database_id: database } })).json();
  assert.ok(fieldList.result.structuredContent.data.some((field) => field.id === 'creator' && field.field_type === 'CreatedBy'));
  assert.equal(listed.result.isError, undefined);
  assert.equal(listed.result.structuredContent.success, true);
  assert.equal(listed.result.structuredContent.data[0].id, database);
  databaseReadFailures = 2;
  const attemptsBefore = databaseReadAttempts;
  const recovered = await (await rpc('tools/call', { name: 'list_databases', arguments: {} })).json();
  assert.equal(recovered.result.structuredContent.success, true);
  assert.equal(databaseReadAttempts - attemptsBefore, 3);
  databaseReadFailures = 3;
  const unavailable = await (await rpc('tools/call', { name: 'list_databases', arguments: {} })).json();
  assert.equal(unavailable.result.structuredContent.error.code, 'UPSTREAM_ERROR');
  assert.equal(unavailable.result.structuredContent.error.details.cause, 'connection_or_response');
  const preview = await (await rpc('tools/call', { name: 'get_page_version',
    arguments: { page_id: database, version_id: loginSession } })).json();
  assert.equal(preview.result.structuredContent.error.code, 'VERSION_CONFLICT');
  const write = await (await rpc('tools/call', { name: 'create_database_row', arguments: { database_id: database, cells: {} } })).json();
  assert.equal(write.result.isError, true);
  assert.equal(verifyGoTrueToken(calls.at(-1).token, secret).sub, user);
  assert.equal(verifyGoTrueToken(calls.at(-1).token, secret).session_id, loginSession);
  assert.equal(verifyGoTrueToken(calls.at(-1).token, secret).role, '');
  const consentWrite = await (await json('/api/mcp/authorize/code', { ...grant, scope: 'read write' }, login)).json();
  const writeCode = new URL(consentWrite.redirect_url).searchParams.get('code');
  const writeTokens = await (await form({ ...exchange, code: writeCode })).json();
  const managementConsent = await (await json('/api/mcp/authorize/code', {
    ...grant, scope: 'read write', resource: origin + '/mcp/manage',
  }, login)).json();
  const managementCode = new URL(managementConsent.redirect_url).searchParams.get('code');
  const managementTokens = await (await form({ ...exchange, code: managementCode, resource: origin + '/mcp/manage' })).json();
  assert.equal(managementTokens.resource, origin + '/mcp/manage');
  const managementRpc = (token, name) => json('/mcp/manage', {
    jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name, arguments: {} },
  }, token);
  assert.equal((await managementRpc(writeTokens.access_token, 'get_capabilities')).status, 401);
  assert.equal((await rpc('tools/call', { name: 'get_capabilities' })).status, 200);
  const managementCaps = await (await managementRpc(managementTokens.access_token, 'get_capabilities')).json();
  assert.equal(managementCaps.result.structuredContent.data.tools.length, managementTools.length);
  assert.deepEqual(managementCaps.result.structuredContent.data.tools.map((tool) => tool.name),
    managementTools.map((tool) => tool.name));
  assert.ok(managementCaps.result.structuredContent.data.tools.some((tool) => tool.name === 'run_worker' && tool.scope === 'write'));
  const outsideProfile = await (await managementRpc(managementTokens.access_token, 'list_activity_logs')).json();
  assert.equal(outsideProfile.result.structuredContent.error.code, 'UNSUPPORTED_CAPABILITY');
  const wrongAudience = await json('/mcp', {
    jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_capabilities', arguments: {} },
  }, managementTokens.access_token);
  assert.equal(wrongAudience.status, 401);
  const agentConsent = await (await json('/api/mcp/authorize/code', {
    ...grant, scope: 'read', resource: origin + '/mcp/agent',
  }, login)).json();
  const agentCode = new URL(agentConsent.redirect_url).searchParams.get('code');
  const agentTokens = await (await form({ ...exchange, code: agentCode, resource: origin + '/mcp/agent' })).json();
  const agentRpc = (name, args) => json('/mcp/agent', { jsonrpc: '2.0', id: 8, method: 'tools/call',
    params: { name, arguments: args } }, agentTokens.access_token);
  const agentCaps = await (await agentRpc('workspace_read', { operation: 'get_capabilities', arguments: {} })).json();
  assert.equal(agentCaps.result.structuredContent.success, true);
  const wrongGroup = await (await agentRpc('workspace_read', { operation: 'create_database', arguments: {} })).json();
  assert.equal(wrongGroup.result.structuredContent.error.code, 'VALIDATION_ERROR');
  const deniedWrite = await (await agentRpc('database_write', { operation: 'create_database', arguments: {} })).json();
  assert.equal(deniedWrite.result.isError, true);
  assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 9, method: 'tools/call',
    params: { name: 'get_capabilities', arguments: {} } }, agentTokens.access_token)).status, 401);
  const managementRefresh = await (await form({ grant_type: 'refresh_token', client_id: clientId,
    refresh_token: managementTokens.refresh_token, resource: origin + '/mcp/manage' })).json();
  assert.equal(managementRefresh.resource, origin + '/mcp/manage');
  const created = await (await json('/mcp', {
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'create_database_row', arguments: { database_id: database, cells: { SqwRg1: 'Test' }, idempotency_key: 'row-create-001' } },
  }, writeTokens.access_token)).json();
  assert.equal(created.result.structuredContent.data.row_id, database);
  const repeated = await (await json('/mcp', {
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'create_database_row', arguments: { database_id: database, cells: { SqwRg1: 'Test' }, idempotency_key: 'row-create-001' } },
  }, writeTokens.access_token)).json();
  assert.equal(repeated.result.structuredContent.meta.replayed, true);
  assert.equal(calls.filter((call) => call.path.endsWith('/row')).length, 1);
  failRowWrite = true;
  const failedWrite = await (await json('/mcp', { jsonrpc: '2.0', id: 5, method: 'tools/call',
    params: { name: 'create_database_row', arguments: { database_id: database, cells: { SqwRg1: 'Test' }, idempotency_key: 'row-create-002' } },
  }, writeTokens.access_token)).json();
  assert.equal(failedWrite.result.structuredContent.error.code, 'UPSTREAM_ERROR');
  assert.equal(calls.filter((call) => call.path.endsWith('/row')).length, 2);
  const deniedDelete = await (await json('/mcp', {
    jsonrpc: '2.0', id: 4, method: 'tools/call',
    params: { name: 'apply_changes', arguments: { preview_id: database, confirm: true, idempotency_key: 'delete-001' } },
  }, writeTokens.access_token)).json();
  assert.equal(deniedDelete.result.structuredContent.error.code, 'PERMISSION_DENIED');
  assert.match(deniedDelete.result._meta['mcp/www_authenticate'][0], /scope="read delete"/);
  const refresh = { grant_type: 'refresh_token', client_id: clientId, refresh_token: tokens.refresh_token };
  const refreshed = await (await form(refresh)).json();
  assert.ok(refreshed.access_token);
  assert.equal((await form(refresh)).status, 400);
  assert.equal((await rpc('tools/call', { name: 'get_workspace' })).status, 401);
  const revoke = await fetch(base + '/api/mcp/oauth/revoke', {
    method: 'POST', body: new URLSearchParams({ client_id: clientId, token: refreshed.refresh_token }),
  });
  assert.equal(revoke.status, 200);
  assert.equal((await form({ ...refresh, refresh_token: refreshed.refresh_token })).status, 400);
});
