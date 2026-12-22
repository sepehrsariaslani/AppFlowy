import assert from 'node:assert/strict';
import test from 'node:test';

import { makeWorkers } from './workers.js';

const workspace = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';
const job = '33333333-3333-4333-8333-333333333333';
const principal = { workspace, user };

test('workspace administration requires the current owner before reading or changing data', async () => {
  let queries = 0;
  const auth = { token: async () => 'token', cloud: async () => [{ workspace_id: workspace, role: 'Member' }] };
  const service = makeWorkers({ pool: { query: async () => { queries++; } }, auth, vault: {}, env: {} });
  for (const [route, method] of [[[], 'GET'], [['access'], 'GET'], [['jobs'], 'GET'], [['jobs', job, 'pause'], 'POST']])
    await assert.rejects(service.handle(principal, ['workspace-admin', ...route], method, { confirm: true }), { code: 'access_denied' });
  auth.cloud = async () => [{ workspace_id: 'other', role: 'Owner' }];
  await assert.rejects(service.handle(principal, ['workspace-admin'], 'GET'), { code: 'access_denied' });
  auth.cloud = async () => { throw new Error('Cloud unavailable'); };
  await assert.rejects(service.handle(principal, ['workspace-admin'], 'GET'), /Cloud unavailable/);
  assert.equal(queries, 0);
});

test('reports scoped usage and pages job metadata without exposing inputs or credentials', async () => {
  const queries = [];
  const jobs = Array.from({ length: 51 }, (_, n) => ({ id: String(n), worker_name: null }));
  const pool = { query: async (sql, params) => {
    queries.push({ sql, params });
    assert.equal(params[0], workspace);
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('GROUP BY kind')) return { rows: [{ kind: 'sync', count: '3', shared: '1' }] };
    if (sql.includes('GROUP BY status')) return { rows: [{ status: 'completed', count: '4', calls: '7' }] };
    if (sql.includes('FILTER (WHERE enabled)')) return { rows: [{ enabled: '2', paused: '1' }] };
    if (sql.includes('JOIN hambaft_workers.definitions')) return { rows: jobs };
    throw new Error('Unexpected query');
  } };
  const auth = { token: async () => 'token', cloud: async (path, token) => {
    assert.equal(path, '/api/workspace?include_role=true'); assert.equal(token, 'token');
    return [{ workspace_id: workspace, role: 1 }];
  } };
  const service = makeWorkers({ pool, auth, vault: {}, env: {} });
  assert.deepEqual(await service.handle(principal, ['workspace-admin', 'access'], 'GET'), { allowed: true });
  assert.deepEqual(await service.handle(principal, ['workspace-admin'], 'GET'), {
    enabled: true,
    definitions: [{ kind: 'sync', count: 3, shared: 1 }], runs: [{ status: 'completed', count: 4, calls: 7 }],
    jobs: { enabled: 2, paused: 1 },
  });
  const page = await service.handle(principal, ['workspace-admin', 'jobs'], 'GET', { before: job });
  assert.equal(page.jobs.length, 50); assert.equal(page.next, '49');
  assert.deepEqual(queries.at(-1).params, [workspace, user, job]);
  assert.match(queries.at(-1).sql, /CASE WHEN d.shared OR d.owner_id=\$2/);
  assert.doesNotMatch(queries.at(-1).sql, /\b(principal|input|hook_hash|bindings|sealed)\b/);
  await assert.rejects(service.handle(principal, ['workspace-admin', 'jobs'], 'GET', { before: 'bad' }), { code: 'invalid_id' });
});

test('owner pauses persist and release leaves jobs stopped until their owner consents again', async () => {
  let enabled = true, blocked = false;
  const pool = { query: async (sql, params) => {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('SET enabled=false,admin_paused=')) {
      assert.deepEqual(params.slice(0, 2), [workspace, job]);
      if (!params[2] && !blocked) return { rowCount: 0 };
      enabled = false; blocked = params[2]; return { rowCount: 1 };
    }
    if (sql.includes('SET enabled=$4')) {
      assert.match(sql, /NOT \$4 OR \(NOT admin_paused AND kind<>'sync_run'\)/);
      if (params[3] && blocked) return { rowCount: 0 };
      enabled = params[3]; return { rowCount: 1 };
    }
    if (sql.includes('SELECT kind,admin_paused FROM hambaft_workers.jobs'))
      return { rows: [{ kind:'schedule',admin_paused:blocked }] };
    throw new Error('Unexpected query');
  } };
  const auth = { token: async () => 'token', workspace: async () => 'token',
    cloud: async () => [{ workspace_id: workspace, role: 'Owner' }] };
  const service = makeWorkers({ pool, auth, vault: {}, env: {} });
  const admin = ['workspace-admin', 'jobs', job];
  await assert.rejects(service.handle(principal, [...admin, 'pause'], 'POST', {}), { code: 'invalid_worker' });
  await service.handle(principal, [...admin, 'pause'], 'POST', { confirm: true });
  assert.equal(enabled, false); assert.equal(blocked, true);
  await assert.rejects(service.handle(principal, ['jobs', job], 'POST', { enabled: true, consent: true }), { code: 'worker_admin_paused' });
  await service.handle(principal, [...admin, 'release'], 'POST', { confirm: true });
  assert.equal(enabled, false); assert.equal(blocked, false);
  await assert.rejects(service.handle(principal, ['jobs', job], 'POST', { enabled: true }), { code: 'invalid_worker' });
  await service.handle(principal, ['jobs', job], 'POST', { enabled: true, consent: true });
  assert.equal(enabled, true);
});
