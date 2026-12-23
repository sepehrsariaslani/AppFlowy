// Opt-in integration test. Creates and deletes two synthetic users and their workspaces.
// Supply local URLs, a GoTrue service-role JWT, and the matching JWT secret in the environment.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createLocalMcpServer } from './server.js';

if (process.env.HBF_LIVE_ACCEPTANCE !== '1') {
  throw new Error('Set HBF_LIVE_ACCEPTANCE=1 to allow creation and cleanup of synthetic accounts.');
}
const { HBF_LIVE_CLOUD_URL: cloud, HBF_LIVE_GOTRUE_URL: auth,
  HBF_LIVE_GOTRUE_ADMIN_TOKEN: admin, HBF_LIVE_JWT_SECRET: secret } = process.env;
for (const value of [cloud, auth]) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !/^(127\.0\.0\.1|localhost|172\.(1[6-9]|2[0-9]|3[01])\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/.test(url.hostname)) {
    throw new Error('Live acceptance endpoints must be local HTTP addresses.');
  }
}
if (!admin || !secret || secret.length < 32) throw new Error('Local GoTrue credentials are required.');

async function json(url, { method = 'GET', token, body, form } = {}) {
  const response = await fetch(url, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), ...(form ? { body: new URLSearchParams(form) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error('HTTP ' + response.status + ' on ' + new URL(url).pathname.replace(/\/verify\/.*/, '/verify/[redacted]'));
  return result;
}
async function cloudCall(path, options) {
  const result = await json(new URL(path, cloud), options);
  assert.ok(['Ok', 'OK', 0].includes(result?.code), 'Cloud rejected ' + path.replace(/\/verify\/.*/, '/verify/[redacted]') + ' code=' + result?.code);
  return result.data;
}

const state = { version: 1, clients: {}, codes: {}, sessions: {}, workspaces: {}, requests: [] };
let queue = Promise.resolve();
const store = {
  async read(fn) { await queue; return fn(structuredClone(state)); },
  async update(fn) {
    const next = queue.then(() => fn(state));
    queue = next.catch(() => {});
    return next;
  },
};
const origin = 'https://app.hambaft.ir';
const server = createLocalMcpServer({ config: { origin, jwtSecret: secret, cloudBaseUrl: new URL(cloud) }, store });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const local = 'http://127.0.0.1:' + server.address().port;
const users = [];
const run = randomUUID();
let clientId;
const redirect = 'http://127.0.0.1/callback';
async function createUser(label) {
  const email = 'hbf-mcp-test-' + label + '-' + run + '@example.invalid';
  const password = randomBytes(32).toString('base64url');
  const created = await json(auth + '/admin/users', { method: 'POST', token: admin,
    body: { email, password, email_confirm: true, user_metadata: { name: 'آزمون MCP ' + label } } });
  assert.ok(created.id && created.email === email, 'Unexpected test user');
  const user = { id: created.id, email };
  users.push(user);
  const session = await json(auth + '/token?grant_type=password', { method: 'POST', body: { email, password } });
  user.token = session.access_token;
  assert.ok(user.token, 'GoTrue did not return a session');
  await cloudCall('/api/user/verify/' + user.token);
  return user;
}
async function authorize(user, workspaceId, scope) {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const resource = origin + '/mcp/manage';
  const result = await json(local + '/api/mcp/authorize/code', { method: 'POST', token: user.token,
    body: { client_id: clientId, redirect_uri: redirect, workspace_id: workspaceId,
      code_challenge: challenge, code_challenge_method: 'S256', resource, scope } });
  const code = new URL(result.redirect_url).searchParams.get('code');
  assert.ok(code);
  const tokens = await json(local + '/api/mcp/oauth/token', { method: 'POST', form: {
    grant_type: 'authorization_code', client_id: clientId, redirect_uri: redirect,
    code, code_verifier: verifier, resource,
  } });
  return tokens.access_token;
}
let sequence = 0;
async function call(token, name, args = {}, expectError, includeMeta = false) {
  const result = await json(local + '/mcp/manage', { method: 'POST', token,
    body: { jsonrpc: '2.0', id: ++sequence, method: 'tools/call', params: { name, arguments: args } } });
  const data = result.result?.structuredContent;
  assert.ok(data, 'Missing structured response for ' + name);
  if (expectError) {
    assert.equal(data.success, false, name + ' should fail');
    assert.equal(data.error.code, expectError, name + ' returned unexpected error');
    return;
  }
  assert.equal(data.success, true, name + ' failed: ' + JSON.stringify(data.error));
  return includeMeta ? { data: data.data, meta: data.meta } : data.data;
}
let primaryError;
try {
  const owner = await createUser('owner');
  const member = await createUser('member');
  const workspace = await cloudCall('/api/workspace', { method: 'POST', token: owner.token,
    body: { workspace_name: 'آزمون موقت MCP ' + run } });
  assert.ok(workspace.workspace_id, 'Missing workspace id');
  await cloudCall('/api/workspace/' + workspace.workspace_id + '/invite', { method: 'POST', token: owner.token,
    body: [{ email: member.email, role: 'Member', skip_email_send: true }] });
  const invites = await cloudCall('/api/workspace/invite', { token: member.token });
  const invite = invites.find((item) => item.workspace_id === workspace.workspace_id);
  assert.ok(invite, 'Missing test invitation');
  await cloudCall('/api/workspace/accept-invite/' + invite.invite_id, { method: 'POST', token: member.token });
  const registration = await json(local + '/api/mcp/oauth/register', { method: 'POST',
    body: { client_name: 'Local acceptance test', redirect_uris: [redirect] } });
  clientId = registration.client_id;
  await json(local + '/api/mcp/admin/workspaces/' + workspace.workspace_id + '/approvals?client_id=' + clientId,
    { method: 'PUT', token: owner.token });
  const ownerToken = await authorize(owner, workspace.workspace_id, 'read write delete admin offline_access');
  const memberToken = await authorize(member, workspace.workspace_id, 'read offline_access');
  const info = await call(ownerToken, 'get_workspace');
  assert.equal(info.workspace_id ?? info.id, workspace.workspace_id);
  const tree = await call(ownerToken, 'get_workspace_tree', { depth: 2 });
  const root = tree.view_id ?? tree[0]?.view_id;
  assert.ok(root, 'Missing workspace root');
  const page = await call(ownerToken, 'create_page', { parent_id: root, name: 'صفحه آزمون', idempotency_key: 'live-page-' + run });
  const pageId = page.view_id;
  assert.ok(pageId, 'Missing page id');
  await call(memberToken, 'get_page', { page_id: pageId });
  await call(memberToken, 'create_page', { parent_id: root, name: 'نباید ساخته شود', idempotency_key: 'live-denied-' + run }, 'PERMISSION_DENIED');
  const database = await call(ownerToken, 'create_database', { parent_id: pageId, name: 'کالاهای آزمایشی',
    fields: [{ name: 'تعداد', type: 'number' }, { name: 'انجام شد', type: 'checkbox' }], idempotency_key: 'live-db-' + run });
  const schema = await call(ownerToken, 'get_database_schema', { database_id: database.database_id });
  const fields = schema.fields ?? schema;
  const primary = fields.find((field) => field.is_primary);
  const count = fields.find((field) => field.name === 'تعداد');
  assert.ok(primary && count, 'Missing database fields');
  const cells = { [primary.id]: 'صندلی', [count.id]: 3 };
  const row = await call(ownerToken, 'create_database_row', { database_id: database.database_id, cells, idempotency_key: 'live-row-' + run });
  const replay = await call(ownerToken, 'create_database_row', { database_id: database.database_id, cells, idempotency_key: 'live-row-' + run });
  assert.equal(replay.row_id, row.row_id);
  const bulkArgs = { database_id: database.database_id, rows: [
    { cells: { [primary.id]: 'ردیف گروهی اول', [count.id]: 1 } },
    { cells: { [primary.id]: 'ردیف گروهی دوم', [count.id]: 2 } },
  ], idempotency_key: 'live-bulk-' + run };
  const bulk = await call(ownerToken, 'bulk_create_database_rows', bulkArgs, undefined, true);
  assert.equal(bulk.data.row_ids.length, 2);
  const bulkReplay = await call(ownerToken, 'bulk_create_database_rows', bulkArgs);
  assert.deepEqual(bulkReplay.row_ids, bulk.data.row_ids);
  const reconciled = await call(ownerToken, 'reconcile_operation', { operation_id: bulk.meta.operation_id });
  assert.equal(reconciled.reconciliation, 'applied');
  assert.deepEqual(reconciled.confirmed_row_ids, bulk.data.row_ids);
  const read = await call(ownerToken, 'get_database_row', { database_id: database.database_id, row_id: row.row_id, include_revision: true });
  assert.ok(read.revision);
  await call(ownerToken, 'update_database_row', { database_id: database.database_id, row_id: row.row_id,
    cells: { [count.id]: 4 }, expected_revision: read.revision, idempotency_key: 'live-update-' + run });
  const query = await call(memberToken, 'query_database', { database_id: database.database_id, limit: 10 });
  assert.ok(JSON.stringify(query).includes('صندلی'), 'Member cannot read the created row');
  await call(ownerToken, 'update_database_row', { database_id: database.database_id, row_id: row.row_id,
    cells: { [count.id]: 5 }, expected_revision: read.revision, idempotency_key: 'live-stale-' + run }, 'VERSION_CONFLICT');
  console.log('Live acceptance passed for local OAuth, roles, pages, database, rows, idempotency and conflicts.');
} catch (error) {
  primaryError = error;
  throw error;
} finally {
  const cleanupErrors = [];
  for (const user of users.reverse()) {
    try {
      const profile = user.token && await fetch(cloud + '/api/user/profile', {
        headers: { authorization: 'Bearer ' + user.token }, signal: AbortSignal.timeout(30000),
      }).then((response) => response.json().catch(() => null));
      if (profile?.data?.uuid === user.id) {
        await cloudCall('/api/user', { method: 'DELETE', token: user.token });
      } else {
        // Verification can reject a new user and remove it in GoTrue itself.
        const lookup = await fetch(auth + '/admin/users/' + user.id, {
          headers: { authorization: 'Bearer ' + admin }, signal: AbortSignal.timeout(30000),
        });
        if (lookup.status === 404) continue;
        const record = await lookup.json();
        if (!lookup.ok || record.id !== user.id || record.email !== user.email ||
            !user.email.startsWith('hbf-mcp-test-') || !user.email.endsWith('@example.invalid')) {
          throw new Error('Cannot verify synthetic user for cleanup');
        }
        await json(auth + '/admin/users/' + user.id, { method: 'DELETE', token: admin });
      }
    } catch { cleanupErrors.push(user.id); }
  }
  await new Promise((resolve) => server.close(resolve));
  if (cleanupErrors.length) {
    const message = 'Synthetic account cleanup failed. Review IDs: ' + cleanupErrors.join(', ');
    if (primaryError) console.error(message);
    else throw new Error(message);
  }
}
