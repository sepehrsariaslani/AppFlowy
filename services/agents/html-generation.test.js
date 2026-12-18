import assert from 'node:assert/strict';
import test from 'node:test';

import { makeRuntime } from './runtime.js';

function setup() {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.startsWith('SELECT coalesce(sum(requests)')) return { rows: [{ n: '0' }] };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const runtime = makeRuntime({
    pool: { connect: async () => client, query: async sql => { calls.push(sql); return { rowCount: 1 }; } },
    store: { activeChatgpt: async () => 'account', list: async () => [] },
    auth: { workspace: async () => { calls.push('authorized'); } },
    oauth: { credentials: async () => ({ token: 'server-only-token' }) },
    codex: { isActive: async () => false },
    integrations: {},
    fetchImpl: async (url, init) => {
      if (url.endsWith('/models')) return Response.json({ data: [{ id: 'model' }] });
      const body = JSON.parse(init.body);
      calls.push(body);
      assert.equal(init.headers.authorization, 'Bearer server-only-token');
      assert.equal(body.tools, undefined);
      assert.equal(body.store, false);
      return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: '<div>سلام</div>' }] }],
        usage: { total_tokens: 12 } });
    },
  });
  return { runtime, calls };
}

test('generates HTML with the authorized account, without granting tools', async () => {
  const { runtime, calls } = setup();
  const result = await runtime.generateHtml({ workspace: 'workspace', user: 'user' },
    { model: 'model', prompt: 'ساخت نمودار', signal: new AbortController().signal });
  assert.deepEqual(result, { html: '<div>سلام</div>' });
  assert.equal(calls[0], 'authorized');
  assert.ok(calls.some(sql => typeof sql === 'string' && sql.includes('tokens=tokens+$3')));
});

test('rejects a model absent from the connected account', async () => {
  const { runtime, calls } = setup();
  await assert.rejects(runtime.generateHtml({ workspace: 'workspace', user: 'user' },
    { model: 'unknown', prompt: 'test', signal: new AbortController().signal }), { code: 'model_required' });
  assert.deepEqual(calls, ['authorized']);
});
