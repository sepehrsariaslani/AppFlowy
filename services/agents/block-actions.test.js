import assert from 'node:assert/strict';
import test from 'node:test';

import { executeBlockAction } from './block-actions.js';

const principal = { user: '00000000-0000-4000-8000-000000000001' };
const recipient = '00000000-0000-4000-8000-000000000002';

test('rejects unsupported actions and invalid arguments before calling services', async () => {
  await assert.rejects(executeBlockAction({ type: 'propose_skill', args: {} }, principal, {}), { code: 'action_denied' });
  await assert.rejects(executeBlockAction({ type: 'create_database_row', args: {} }, principal, {}), { code: 'invalid_arguments' });
  await assert.rejects(executeBlockAction({ type: 'send_notification', args: { user_id: 'bad', message: 'hi' } }, principal, {}), { code: 'invalid_id' });
});

test('sends notifications through the authenticated messaging service', async () => {
  const calls = [];
  const messaging = {
    createDirect: async (p, id) => { calls.push([p, id]); return { conversation_id: 'conversation' }; },
    sendMessage: async (p, id, message) => { calls.push([p, id, message]); },
  };
  assert.deepEqual(await executeBlockAction({ type: 'send_notification', args: { user_id: recipient, message: 'سلام' } },
    principal, { messaging }), { ok: true });
  assert.deepEqual(calls, [[principal, recipient], [principal, 'conversation', { content: 'سلام' }]]);
});

test('member lists exclude the current user', async () => {
  const messaging = { listMembers: async () => [{ user_id: principal.user }, { user_id: recipient }] };
  assert.deepEqual(await executeBlockAction({ type: 'list_members' }, principal, { messaging }), [{ user_id: recipient }]);
});

test('renames a page only after checking workspace and page write access', async () => {
  const workspace = '00000000-0000-4000-8000-000000000003';
  const calls = [];
  const auth = {
    workspace: async () => 'token',
    cloud: async (path, token, options) => {
      assert.equal(token, 'token');
      calls.push({ path, options });
      if (path === '/api/workspace?include_role=true') return [{ workspace_id: workspace, role: 'Member' }];
      if (path.includes('/folder?')) return { view_id: recipient, access_level: 30 };
      if (path.endsWith('/update-name')) return {};
      throw new Error('unexpected request');
    },
  };
  assert.deepEqual(await executeBlockAction({ type: 'rename_page', args: { page_id: recipient, name: 'نام تازه' } },
    { ...principal, workspace }, { auth }), { page_id: recipient });
  assert.deepEqual(calls.at(-1), {
    path: `/api/workspace/${workspace}/page-view/${recipient}/update-name`,
    options: { method: 'POST', body: { name: 'نام تازه' } },
  });
});

test('only executes tools enabled on the current user’s connected MCP account', async () => {
  const calls = [];
  const tool = { connection: recipient, remoteName: 'send_webhook', parameters: { type: 'object' } };
  const dependencies = {
    store: { get: async (p, kind, id) => { assert.equal(p, principal); assert.equal(id, recipient); return { data: { provider: 'mcp' } }; } },
    integrations: {
      catalog: async (p, ids) => { assert.equal(p, principal); assert.deepEqual(ids, [recipient]); return [tool]; },
      execute: async (...args) => { calls.push(args); return { ok: true }; },
    },
  };
  const args = { integration_id: recipient, tool_name: 'send_webhook', arguments_json: '{"text":"سلام"}' };
  assert.deepEqual(await executeBlockAction({ type: 'integration_tools', args }, principal, dependencies),
    [{ name: 'send_webhook', description: undefined, parameters: { type: 'object' } }]);
  await assert.rejects(executeBlockAction({ type: 'run_integration', args: { ...args, tool_name: 'other' } }, principal, dependencies), { code: 'tool_denied' });
  await assert.rejects(executeBlockAction({ type: 'run_integration', args: { ...args, arguments_json: '[]' } }, principal, dependencies), { code: 'invalid_arguments' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await executeBlockAction({ type: 'run_integration', args }, principal, dependencies), { ok: true });
  assert.deepEqual(calls, [[principal, tool, { text: 'سلام' }]]);
});
