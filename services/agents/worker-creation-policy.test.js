import assert from 'node:assert/strict';
import test from 'node:test';

import { makeWorkers } from './workers.js';

const workspace = '11111111-1111-4111-8111-111111111111';
const otherWorkspace = '22222222-2222-4222-8222-222222222222';
const owner = '33333333-3333-4333-8333-333333333333';
const member = '44444444-4444-4444-8444-444444444444';
const outsider = '55555555-5555-4555-8555-555555555555';
const principal = { workspace, user:owner };
const pkg = { manifest:{ name:'Page',kind:'customPage',entry:'index.tsx',databases:{} },
  files:{ 'index.tsx':'export default function Page() {}' } };

function fixture() {
  const policies = new Map(), grants = new Map(), queries = [];
  let cloudAvailable = true, restrictOnLock = false, builds = 0;
  async function query(sql, params = []) {
    queries.push({ sql, params });
    const [space, value, actor, revision] = params;
    if (sql.includes('pg_advisory_xact_lock')) {
      if (restrictOnLock) policies.set(workspace, { restricted:true, revision:1 });
      return { rows:[] };
    }
    if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return { rows:[] };
    if (sql.includes('AS restricted')) return { rows:[{
      restricted:policies.get(space)?.restricted ?? false, allowed:grants.get(space)?.has(value) ?? false,
    }] };
    if (sql.startsWith('SELECT enabled')) return { rows:[] };
    if (sql.startsWith('SELECT creation_restricted')) {
      const policy = policies.get(space);
      return { rows:policy ? [{ creation_restricted:policy.restricted, creation_revision:String(policy.revision),
        user_ids:[...(grants.get(space) ?? [])] }] : [] };
    }
    if (sql.includes('INSERT INTO hambaft_workers.workspace_policy')) {
      if (!policies.has(space)) policies.set(space, { restricted:false, revision:0 });
      return { rows:[], rowCount:1 };
    }
    if (sql.includes('SET creation_restricted=')) {
      const policy = policies.get(space);
      if (!policy || policy.revision !== revision) return { rows:[], rowCount:0 };
      policy.restricted = value; policy.revision++; assert.equal(actor, owner);
      return { rows:[{ creation_revision:String(policy.revision) }], rowCount:1 };
    }
    if (sql.startsWith('DELETE FROM hambaft_workers.creation_grants')) { grants.set(space,new Set()); return { rows:[] }; }
    if (sql.includes('INSERT INTO hambaft_workers.creation_grants')) { grants.set(space,new Set(value)); return { rows:[] }; }
    if (sql.includes('INSERT INTO hambaft_workers.definitions') || sql.includes('INSERT INTO hambaft_workers.versions') ||
        sql.includes('INSERT INTO hambaft_workers.secret_scopes') || sql.includes('INSERT INTO hambaft_workers.worker_publication_events'))
      return { rows:[], rowCount:1 };
    throw new Error('Unexpected query: ' + sql);
  }
  const client = { query, release() {} };
  const pool = { query, connect:async () => client };
  const auth = { token:async p => p.user, cloud:async (path, token) => {
    if (!cloudAvailable) throw new Error('Cloud unavailable');
    if (path === '/api/workspace?include_role=true') return [{ workspace_id:workspace, role:token === owner ? 'Owner' : 'Member' }];
    assert.equal(path, '/api/workspace/' + workspace + '/member');
    return [
      { uid:owner, name:'Owner', role:1 }, { uid:member, name:'Member', role:'Member' },
      { uid:outsider, name:'Pending', role:'Member', is_pending_invitation:true },
      { uid:'invalid', name:'Invalid', role:'Member' },
    ];
  } };
  const service = makeWorkers({ pool, auth, vault:{}, budgets:{reserve:async()=>{}}, env:{ WORKER_RUNNER_URL:'https://runner.example',
    WORKER_RUNNER_SECRET:'s'.repeat(40) }, fetchImpl:async () => {
    builds++; return new Response(JSON.stringify({ bundle:'compiled' }));
  } });
  return { service, policies, grants, queries, builds:() => builds,
    cloud:value => { cloudAvailable = value; }, race:() => { restrictOnLock = true; } };
}

test('only the current owner can configure creation, using active workspace members and revisions', async () => {
  const f = fixture(), route = ['workspace-admin','creation-access'];
  await assert.rejects(f.service.handle({ workspace,user:member },route,'GET'), { code:'access_denied' });
  const initial = await f.service.handle(principal,route,'GET');
  assert.deepEqual(initial, { restricted:false, revision:0, userIds:[], members:[
    { id:owner,name:'Owner',owner:true }, { id:member,name:'Member',owner:false },
  ] });
  const change = { restricted:true, revision:0, userIds:[member], confirm:true };
  await assert.rejects(f.service.handle(principal,route,'POST',{ ...change,confirm:false }), { code:'invalid_worker' });
  await assert.rejects(f.service.handle(principal,route,'POST',{ ...change,userIds:[outsider] }), { code:'access_denied' });
  assert.deepEqual(await f.service.handle(principal,route,'POST',change), { restricted:true,revision:1,userIds:[member] });
  await assert.rejects(f.service.handle(principal,route,'POST',change), { code:'worker_conflict' });
  assert.equal((await f.service.handle({ workspace,user:member },['creation-access'],'GET')).canCreate, true);
  assert.equal((await f.service.handle({ workspace:otherWorkspace,user:member },['creation-access'],'GET')).canCreate, true);
});

test('publication enforces creation permissions and rechecks after acquiring the policy lock', async () => {
  const f = fixture();
  f.race();
  await assert.rejects(f.service.handle({ workspace,user:member },['definitions'],'POST',pkg), { code:'worker_creation_denied' });
  assert.equal(f.builds(), 0);
  assert.ok(f.queries.some(query => query.sql === 'ROLLBACK'));
  assert.equal((await f.service.handle(principal,['creation-access'],'GET')).canCreate, true);
  await f.service.handle(principal,['definitions'],'POST',pkg);
  assert.equal(f.builds(), 1);
  assert.equal(f.queries.filter(({sql})=>sql.includes('INSERT INTO hambaft_workers.worker_publication_events')).length,1);
  f.cloud(false);
  await assert.rejects(f.service.handle({ workspace,user:member },['definitions'],'POST',pkg), /Cloud unavailable/);
  assert.equal(f.builds(), 1);
});

test('storage failures and malformed policy results deny creation', async () => {
  for (const query of [async () => { throw new Error('storage unavailable'); }, async () => ({ rows:[] })]) {
    const service = makeWorkers({ pool:{ query }, auth:{}, vault:{}, env:{} });
    await assert.rejects(service.handle(principal,['creation-access'],'GET'));
    await assert.rejects(service.handle(principal,['definitions'],'POST',pkg));
  }
});
