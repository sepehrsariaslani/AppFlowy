import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createLocalMcpServer } from './server.js';
import { JsonStore, StoreUnavailableError } from './store.js';

test('health checks the storage directory without writing to it', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hambaft-mcp-directory-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const data = join(dir, 'data');
  const store = await new JsonStore(join(data, 'store.json')).open();
  assert.equal(await store.checkHealth(), true);
  await rename(data, join(dir, 'moved'));
  assert.equal(await store.checkHealth(), false);
  await rename(join(dir, 'moved'), data);
  assert.equal(await store.checkHealth(), true);
  await store.close();
});

test('a failed durable write makes MCP unhealthy until the store is reopened', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hambaft-mcp-health-'));
  const path = join(dir, 'store.json');
  const store = await new JsonStore(path).open();
  const server = createLocalMcpServer({
    config: { origin: 'https://app.example.test', jwtSecret: 'test-secret', cloudBaseUrl: 'http://cloud' }, store,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/api/mcp/clients?client_id=missing`)).status, 404);

  // A directory in place of the journal causes a deterministic write failure.
  await mkdir(`${path}.journal`);
  await assert.rejects(store.updateCollections(['clients'], (state) => {
    state.clients.example = { client_id: 'example' };
  }), StoreUnavailableError);
  assert.equal(store.healthy, false);
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), {
    status: 'unavailable', service: 'hambaft-local-mcp', reason: 'storage_unavailable',
  });
  const response = await fetch(`${base}/api/mcp/clients?client_id=example`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'storage_unavailable');

  await rm(`${path}.journal`, { recursive: true });
  const recovered = await new JsonStore(path).open();
  assert.equal(recovered.healthy, true);
  assert.equal(await recovered.readEntry('clients', 'example'), undefined);
  await recovered.close();
});
