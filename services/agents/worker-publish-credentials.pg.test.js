import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeWorkerProjects } from './worker-projects.js';
import { makeWorkerSharing } from './worker-sharing.js';
import { makeWorkerPublishCredentials } from './worker-publish-credentials.js';
import { Problem, hash } from './security.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;

test('project publishing credentials are scoped, revocable and audited with the publication',
  {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:8});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID(),role:'authenticated',audience:'authenticated'};
  const other={...p,user:randomUUID(),session:randomUUID()};
  const sessions=new Set([p.session,other.session]);
  let enabled=true, beforeBuild, builds=0;
  const auth={workspace:async principal=>{
    if (!sessions.has(principal.session)) throw new Problem(401,'session_expired');
    return 'short-lived-cloud-token';
  }};
  const policy={
    requireEnabled:async()=>{if (!enabled) throw new Problem(403,'worker_workspace_disabled');},
    requireCreate:async()=>{},lockCreation:async()=>{},
  };
  const sharing=makeWorkerSharing({pool,policy});
  const build=async()=>{
    builds++;
    if (beforeBuild) {const fn=beforeBuild;beforeBuild=undefined;await fn();}
    return {bundle:'compiled'};
  };
  async function priorOperation(client,principal,operation,key,request) {
    if (!key) return null;
    const digest=hash(JSON.stringify(request));
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [[principal.workspace,principal.user,operation,key].join(':')]);
    const row=(await client.query(`SELECT request_hash,result FROM hambaft_workers.idempotency
      WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4`,
    [principal.workspace,principal.user,operation,key])).rows[0];
    if (row && row.request_hash!==digest) throw new Problem(409,'worker_conflict');
    return {digest,result:row?.result};
  }
  async function rememberOperation(client,principal,operation,key,prior,result) {
    if (prior) await client.query(`INSERT INTO hambaft_workers.idempotency
      (workspace_id,owner_id,operation,operation_key,request_hash,result) VALUES($1,$2,$3,$4,$5,$6)`,
    [principal.workspace,principal.user,operation,key,prior.digest,result]);
  }
  const projects=makeWorkerProjects({pool,policy,sharing,build,runner:build,priorOperation,rememberOperation,
    secretStore:{create:async()=>{}},oauth:{invalidate:async()=>{}}});
  const credentials=makeWorkerPublishCredentials({pool,auth,policy,sharing,projects});
  const pkg=()=>({manifest:{schemaVersion:2,name:'CRM',capabilities:{lookup:{kind:'tool',entry:'lookup.ts'}}},
    files:{'lookup.ts':'export default () => 1'}});
  const request=version=>({...pkg(),expectedVersion:version,idempotencyKey:randomUUID()});
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    const project=await projects.publish(p,{...pkg(),idempotencyKey:randomUUID()});
    const id=project.id;
    await assert.rejects(credentials.create(p,id,{name:'CI',days:7}),{code:'invalid_worker'});
    await assert.rejects(credentials.create(p,id,{name:'CI',days:31,confirm:true}),{code:'invalid_worker'});
    const issued=await credentials.create(p,id,{name:'CI',days:7,confirm:true});
    assert.match(issued.token,/^hbf_ci_/);
    const stored=(await pool.query('SELECT token_hash FROM hambaft_workers.project_publish_credentials WHERE id=$1',
      [issued.credential.id])).rows[0];
    assert.equal(stored.token_hash,hash(issued.token));
    assert.ok(!JSON.stringify(await credentials.list(p,id)).includes(issued.token));
    await assert.rejects(credentials.list(other,id));
    await assert.rejects(credentials.publish(p.workspace,randomUUID(),issued.token,request(1)),{code:'worker_denied'});
    await assert.rejects(credentials.publish(p.workspace,id,'not-a-token',request(1)),{code:'worker_denied'});
    await assert.rejects(credentials.publish(p.workspace,id,issued.token,{...request(1),workspace:'other'}),{code:'invalid_worker'});

    const first=request(1), result=await credentials.publish(p.workspace,id,issued.token,first);
    assert.equal(result.version,2);
    const built=builds;
    assert.deepEqual(await credentials.publish(p.workspace,id,issued.token,first),result);
    assert.equal(builds,built);
    const audit=await credentials.list(p,id);
    assert.equal(audit.events.length,2);
    assert.equal(audit.events[0].credential_id,issued.credential.id);
    assert.equal(audit.events[0].version,2);
    assert.equal(audit.events[0].channel,'ci');
    assert.equal(audit.events[0].actor_id,p.user);
    assert.equal(audit.events[1].channel,'session');
    assert.equal(audit.events[1].credential_id,null);

    sessions.delete(p.session);
    await assert.rejects(credentials.publish(p.workspace,id,issued.token,request(2)),{code:'session_expired'});
    sessions.add(p.session);
    enabled=false;
    await assert.rejects(credentials.publish(p.workspace,id,issued.token,request(2)),{code:'worker_workspace_disabled'});
    enabled=true;
    // Revocation during compilation is checked again inside the publication transaction.
    beforeBuild=()=>credentials.revoke(p,id,issued.credential.id,{confirm:true});
    await assert.rejects(credentials.publish(p.workspace,id,issued.token,request(2)),{code:'worker_denied'});
    assert.equal((await sharing.projectAccess(p,id)).current_version,2);
    await assert.rejects(credentials.publish(p.workspace,id,issued.token,first),{code:'worker_denied'});
    assert.equal((await credentials.list(p,id)).events.length,2);

    const expired=await credentials.create(p,id,{name:'Expired',days:1,confirm:true});
    await pool.query("UPDATE hambaft_workers.project_publish_credentials SET expires_at=now()-interval '1 second' WHERE id=$1",
      [expired.credential.id]);
    await assert.rejects(credentials.publish(p.workspace,id,expired.token,request(2)),{code:'worker_denied'});

    await pool.query(`INSERT INTO hambaft_workers.project_member_grants(project_id,user_id,level,source_access)
      VALUES($1,$2,'manage',false)`,[id,other.user]);
    const delegated=await credentials.create(other,id,{name:'Manager CI',days:1,confirm:true});
    beforeBuild=()=>pool.query('DELETE FROM hambaft_workers.project_member_grants WHERE project_id=$1 AND user_id=$2',
      [id,other.user]);
    await assert.rejects(credentials.publish(p.workspace,id,delegated.token,request(2)));
    assert.equal((await sharing.projectAccess(p,id)).current_version,2);
    // Revocation remains available while workers are disabled.
    enabled=false;
    await credentials.revoke(p,id,expired.credential.id,{confirm:true});
  } finally { await pool.end(); }
});
