import assert from 'node:assert/strict';
import test from 'node:test';

import { makeWorkers } from './workers.js';

const workspace = '12345678-1234-4234-8234-123456789abc';
const user = '12345678-1234-4234-8234-123456789def';
const run = '12345678-1234-4234-8234-123456789aaa';

test('run history requests scope summaries and details to the current workspace and user', async () => {
  const queries = [];
  const pool = { async query(sql, params) {
    queries.push({ sql, params });
    assert.match(sql, /WHERE workspace_id=\$1 AND user_id=\$2/);
    if (params[0] !== workspace || params[1] !== user) return { rows: [] };
    if (params.length === 3 && params[2] !== run) return { rows: [] };
    return { rows: [{ id: run, status: 'completed' }] };
  } };
  const service = makeWorkers({ pool, auth: {}, vault: {}, env: {} });
  const principal = { workspace, user };
  assert.equal((await service.handle(principal, ['runs', 'summary'], 'GET'))[0].id, run);
  assert.doesNotMatch(queries[0].sql, /\b(result|logs|broker_hash|principal)\b/);
  assert.equal((await service.handle(principal, ['runs', run], 'GET')).id, run);
  assert.deepEqual(queries[1].params, [workspace, user, run]);
  await assert.rejects(service.handle({ ...principal, user: 'other' }, ['runs', run], 'GET'), { code: 'worker_missing' });
  await assert.rejects(service.handle(principal, ['runs', 'invalid'], 'GET'), { code: 'invalid_id' });
});
