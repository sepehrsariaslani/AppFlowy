import assert from 'node:assert/strict';
import test from 'node:test';
import { sendButtonWebhook, webhookHeaders, webhookOrigins } from './button-webhook.js';
import { listButtonSlackChannels, sendButtonSlack } from './button-slack.js';
import { makeOAuth, providerConfig } from './oauth.js';
import { vault } from './security.js';

const p = { workspace: '00000000-0000-4000-8000-000000000001', user: '00000000-0000-4000-8000-000000000002' };
const id = '00000000-0000-4000-8000-000000000003';
const env = { AGENTS_BUTTON_WEBHOOK_ORIGINS: 'https://hooks.example.com',
  AGENTS_BUTTON_WEBHOOK_SECRET_HEADERS: '{"https://hooks.example.com":{"Authorization":"Bearer secret"}}' };

test('webhooks use an allowlisted HTTPS origin, scoped data, and server-only secrets', async () => {
  let request;
  const result = await sendButtonWebhook({ url: 'https://hooks.example.com/receive', headers_json: '{"X-Label":"test"}' }, p, {
    env, auth: { workspace: async principal => { assert.equal(principal, p); return 'cloud'; } },
    readResource: async token => { assert.equal(token, 'cloud'); return { page_id: id, database_id: id, cells: { title: 'سلام' } }; },
    fetchImpl: async (url, options) => { request = { url, ...options }; return new Response(null, { status: 204 }); },
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(request.url, 'https://hooks.example.com/receive');
  assert.equal(request.redirect, 'error');
  assert.equal(request.headers.Authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(request.body), { workspace_id: p.workspace, triggered_by: p.user,
    page_id: id, database_id: id, cells: { title: 'سلام' } });
});

test('webhooks reject untrusted destinations, unsafe headers and redirects', async () => {
  const deps = { env, auth: { workspace: async () => { throw new Error('unexpected auth'); } } };
  for (const url of ['http://hooks.example.com', 'https://evil.example.com', 'https://user@hooks.example.com',
    'https://127.0.0.1', 'https://hooks.example.com/?token=x']) {
    await assert.rejects(sendButtonWebhook({ url }, p, deps));
  }
  assert.throws(() => webhookOrigins({ AGENTS_BUTTON_WEBHOOK_ORIGINS: 'https://127.0.0.1' }));
  for (const value of ['{"Authorization":"secret"}', '{"X-Forwarded-For":"x"}', '{"X-Test":"a\\r\\nb"}'])
    assert.throws(() => webhookHeaders(value));
  await assert.rejects(sendButtonWebhook({ url: 'https://hooks.example.com/test' }, p, {
    env, auth: { workspace: async () => 'token' }, readResource: async () => ({ page_id: id }),
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
  }), { code: 'action_uncertain' });
  await assert.rejects(sendButtonWebhook({ url: 'https://hooks.example.com/test' }, p, {
    env, auth: { workspace: async () => 'token' }, readResource: async () => ({ page_id: id }),
    fetchImpl: async () => { throw new Error('timeout'); },
  }), { code: 'action_uncertain' });
  await assert.rejects(sendButtonWebhook({ url: 'https://hooks.example.com/test' }, p, {
    env, auth: { workspace: async () => 'token' }, readResource: async () => ({ page_id: id }),
    fetchImpl: async () => new Response(null, { status: 503 }),
  }), { code: 'action_uncertain' });
});

test('Slack uses only the current user’s connection and the fixed Slack API', async () => {
  let sent;
  const input = { connection_id: id, channel: 'C12345678', message: 'سلام' };
  const oauth = { credentials: async (principal, connection) => {
    assert.equal(principal, p); assert.equal(connection, id); return { provider: 'slack', token: 'secret' };
  } };
  assert.deepEqual(await sendButtonSlack(input, p, { oauth, fetchImpl: async (url, options) => {
    sent = { url, ...options }; return Response.json({ ok: true });
  } }), { ok: true });
  assert.equal(sent.url, 'https://slack.com/api/chat.postMessage');
  assert.equal(sent.headers.authorization, 'Bearer secret');
  assert.equal(JSON.parse(sent.body).channel, input.channel);
  await assert.rejects(sendButtonSlack(input, p, { oauth: { credentials: async () => ({ provider: 'google', token: 'x' }) },
    fetchImpl: async () => { throw new Error('unexpected'); } }), { code: 'tool_denied' });
  await assert.rejects(sendButtonSlack(input, p, { oauth, fetchImpl: async () => { throw new Error('timeout'); } }),
    { code: 'action_uncertain' });
});

test('Slack OAuth verifies browser state, scope, bot token and account ownership', async () => {
  const memory = new Map(), writes = [];
  const store = { oauthPut: async (key, value) => memory.set(key, value), oauthTake: async key => {
    const value = memory.get(key); memory.delete(key); return value;
  } };
  const settings = { AGENTS_PUBLIC_ORIGIN: 'https://app.example.com', AGENTS_SLACK_CLIENT_ID: 'client', AGENTS_SLACK_CLIENT_SECRET: 'secret' };
  const oauth = makeOAuth({ store, vault: vault(Buffer.alloc(32, 1).toString('base64')), env: settings,
    pool: { query: async (...args) => { writes.push(args); } }, fetchImpl: async (url, options) => {
      assert.equal(url, 'https://slack.com/api/oauth.v2.access');
      assert.equal(options.body.get('client_secret'), 'secret');
      return Response.json({ ok: true, access_token: 'xoxb-test', token_type: 'bot', scope: 'chat:write,channels:read,groups:read',
        team: { id: 'T12345678', name: 'Team' } });
    } });
  assert.equal(providerConfig('slack', settings).redirect, 'https://app.example.com/agent-api/oauth/callback');
  const start = await oauth.begin('slack', p), url = new URL(start.url);
  assert.equal(url.searchParams.get('scope'), 'chat:write,channels:read,groups:read');
  assert.equal(url.searchParams.has('code_challenge'), false);
  await assert.rejects(oauth.finish(url.searchParams.get('state'), 'wrong', 'code', { workspace: async () => {} }),
    { code: 'invalid_oauth' });
  const next = await oauth.begin('slack', p);
  assert.deepEqual(await oauth.finish(new URL(next.url).searchParams.get('state'), next.browser, 'code',
    { workspace: async principal => assert.deepEqual(principal, p) }), { workspace: p.workspace, provider: 'slack' });
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1][3].data, undefined);
  assert.equal(writes[0][1][3].provider, 'slack');
  assert.equal(writes[0][1][2], p.user);
});


test('Slack lists only channels joined by the connected bot and follows bounded cursors', async () => {
  const calls = [];
  const result = await listButtonSlackChannels({ connection_id: id }, p, {
    oauth: { credentials: async () => ({ provider: 'slack', token: 'secret' }) },
    fetchImpl: async (url, options) => {
      calls.push(url);
      assert.equal(options.headers.authorization, 'Bearer secret');
      const cursor = new URL(url).searchParams.get('cursor');
      return Response.json(cursor ? { ok: true, channels: [{ id: 'G12345678', name: 'private', is_member: true }] }
        : { ok: true, channels: [{ id: 'C12345678', name: 'general', is_member: true },
          { id: 'C87654321', name: 'other', is_member: false }], response_metadata: { next_cursor: 'next' } });
    },
  });
  assert.deepEqual(result, { channels: [{ id: 'C12345678', label: 'general' }, { id: 'G12345678', label: 'private' }], truncated: false });
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0]).origin, 'https://slack.com');
});
