import assert from 'node:assert/strict';
import test from 'node:test';

import { makeWorkers } from './workers.js';

const workspace = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const user = '33333333-3333-4333-8333-333333333333';
const job = '44444444-4444-4444-8444-444444444444';
const p = { workspace, user };

function fixture() {
  const policies = new Map(), queries = [];
  let owner = true, claim = false;
  const pool = { async query(sql, params = []) {
    queries.push({ sql, params });
    if (sql.includes('FROM hambaft_workers.workspace_policy') && sql.trimStart().startsWith('SELECT enabled'))
      return { rows: policies.has(params[0]) ? [{ enabled:policies.get(params[0]) }] : [] };
    if (sql.includes('INSERT INTO hambaft_workers.workspace_policy')) {
      policies.set(params[0],params[1]); assert.equal(params[2],user); return { rowCount:1 };
    }
    if (sql.includes("j.kind IN ('schedule','sync_run')")) return { rows:claim ? [{ id:job,principal:p,kind:'schedule' }] : [] };
    if (sql.includes("j.kind='webhook'")) return { rows:[] };
    if (sql.includes('SET lease_until=NULL')) return { rowCount:1 };
    if (sql.includes('UPDATE hambaft_workers.runs SET call_count')) return { rows:[{ principal:p,worker_id:job,version:1 }] };
    if (sql.includes('FROM hambaft_workers.definitions d JOIN')) return { rows:[{ id:job,owner_id:user,manifest:{} }] };
    if (sql.includes('UPDATE hambaft_workers.jobs SET enabled=$4')) return { rowCount:1 };
    throw new Error('Unexpected query: ' + sql);
  } };
  const auth = {
    token:async () => 'token', workspace:async () => 'token',
    cloud:async () => [{ workspace_id:workspace,role:owner ? 'Owner' : 'Member' }],
  };
  return { service:makeWorkers({ pool,auth,vault:{},env:{} }), queries, policies,
    owner:value => { owner = value; }, claim:value => { claim = value; } };
}

test('only the current owner may change the workspace policy with confirmation', async () => {
  const f = fixture(), route = ['workspace-admin','policy'];
  await assert.doesNotReject(f.service.requireEnabled(p));
  f.owner(false);
  await assert.rejects(f.service.handle(p,route,'POST',{ enabled:false,confirm:true }), { code:'access_denied' });
  assert.equal(f.policies.size,0);
  f.owner(true);
  await assert.rejects(f.service.handle(p,route,'POST',{ enabled:false }), { code:'invalid_worker' });
  await assert.rejects(f.service.handle(p,route,'POST',{ enabled:'false',confirm:true }), { code:'invalid_worker' });
  assert.deepEqual(await f.service.handle(p,route,'POST',{ enabled:false,confirm:true }), { enabled:false });
  await assert.rejects(f.service.requireEnabled(p), { code:'worker_workspace_disabled' });
  await assert.doesNotReject(f.service.requireEnabled({ ...p,workspace:other }));
  await f.service.handle(p,route,'POST',{ enabled:true,confirm:true });
  await assert.doesNotReject(f.service.requireEnabled(p));
});

test('disabled workspaces block execution and new calls but allow history and pausing', async () => {
  const f = fixture(); f.policies.set(workspace,false);
  await assert.rejects(f.service.execute(p,job), { code:'worker_workspace_disabled' });
  for (const [route,method,input] of [
    [['previews'],'POST',{}], [['instances',job],'GET',{}], [['definitions'],'POST',{}],
    [['jobs',job],'POST',{ enabled:true,consent:true }], [['page-drafts',job],'GET',{}],
  ]) await assert.rejects(f.service.handle(p,route,method,input), { code:'worker_workspace_disabled' });
  await assert.rejects(f.service.broker('a'.repeat(43),{ method:'log',args:{} }), { code:'worker_workspace_disabled' });
  assert.deepEqual(await f.service.handle(p,['jobs',job],'POST',{ enabled:false }), { ok:true });
  assert.equal(f.queries.some(q => q.sql.includes('INSERT INTO hambaft_workers.runs')),false);
});

test('claims exclude disabled workspaces and a racing claim does not revoke job consent', async () => {
  const f = fixture(); f.policies.set(workspace,false);
  await f.service.tick();
  const claim = f.queries[0].sql;
  assert.match(claim,/NOT EXISTS .*workspace_policy/);
  await assert.rejects(f.service.webhook(job,'a'.repeat(43),{}), { code:'worker_denied' });
  assert.match(f.queries.at(-1).sql,/NOT EXISTS .*workspace_policy/);
  f.claim(true);
  await f.service.tick();
  assert.match(f.queries.at(-1).sql,/SET lease_until=NULL WHERE id=\$1/);
  assert.doesNotMatch(f.queries.at(-1).sql,/enabled=false/);
});

test('policy storage failures fail closed', async () => {
  const service = makeWorkers({ pool:{ query:async () => { throw new Error('database unavailable'); } },
    auth:{},vault:{},env:{} });
  await assert.rejects(service.execute(p,job), /database unavailable/);
  await assert.rejects(service.handle(p,['previews'],'POST',{}), /database unavailable/);
});
