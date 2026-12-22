import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeWorkers } from './workers.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;

test('standalone publications and restores record authorized, idempotent history',
  {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:8});
  const owner={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const manager={...owner,user:randomUUID(),session:randomUUID()};
  const viewer={...owner,user:randomUUID(),session:randomUUID()};
  const manifest={name:'History',kind:'tool',entry:'index.ts'};
  const files={'index.ts':'export default () => null'};
  const service=makeWorkers({pool,auth:{},vault:{},budgets:{reserve:async()=>{}},env:{
    WORKER_RUNNER_URL:'https://runner.example.com',WORKER_RUNNER_SECRET:'s'.repeat(40),
  },fetchImpl:async()=>Response.json({bundle:'compiled'})});
  const call=(p,path,method,input)=>service.handle(p,path,method,input);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    const first=await call(owner,['definitions'],'POST',{manifest,files,idempotencyKey:randomUUID()});
    const path=['definitions',first.id];
    await pool.query(`INSERT INTO hambaft_workers.worker_member_grants(worker_id,user_id,level,source_access)
      VALUES($1,$2,'manage',false),($1,$3,'connect',false)`,[first.id,manager.user,viewer.user]);
    const input={manifest:{...manifest,name:'History 2'},files,expectedVersion:1,idempotencyKey:randomUUID()};
    const second=await call(manager,path,'PUT',input);
    assert.deepEqual(await call(manager,path,'PUT',input),second);
    await assert.rejects(call(viewer,[...path,'publications'],'GET'));
    await assert.rejects(call({...owner,workspace:randomUUID()},[...path,'publications'],'GET'));
    await assert.rejects(call(manager,path,'PUT',{...input,expectedVersion:1,idempotencyKey:randomUUID()}),
      {code:'worker_conflict'});
    // A failed audit write must roll back the version and retry record as well.
    const constraint='publication_test_'+randomUUID().replaceAll('-','');
    await pool.query(`ALTER TABLE hambaft_workers.worker_publication_events ADD CONSTRAINT ${constraint}
      CHECK (actor_id <> '${owner.user}'::uuid) NOT VALID`);
    try {
      await assert.rejects(call(owner,path,'PUT',{...input,expectedVersion:2,idempotencyKey:randomUUID()}),
        {code:'23514'});
    } finally {
      await pool.query(`ALTER TABLE hambaft_workers.worker_publication_events DROP CONSTRAINT ${constraint}`);
    }
    assert.equal((await call(owner,path,'GET')).version,2);
    await call(manager,[...path,'rollback'],'POST',{version:1,expectedVersion:2});
    const events=await call(owner,[...path,'publications'],'GET');
    assert.deepEqual(events.map(e=>[e.action,e.version,e.previous_version,e.actor_id]),[
      ['restore',1,2,manager.user],['publish',2,1,manager.user],['publish',1,null,owner.user],
    ]);
    assert.equal(events[0].digest,first.digest);
    assert.equal(events[1].digest,second.digest);
    await pool.query('DELETE FROM hambaft_workers.worker_member_grants WHERE worker_id=$1 AND user_id=$2',
      [first.id,manager.user]);
    await assert.rejects(call(manager,[...path,'publications'],'GET'));
    await assert.rejects(call(manager,[...path,'rollback'],'POST',{version:2,expectedVersion:1}));
    assert.equal((await call(owner,[...path,'publications'],'GET')).length,3);
    const project=await call(owner,['projects'],'POST',{
      manifest:{schemaVersion:2,name:'Project',capabilities:{lookup:{kind:'tool',entry:'index.ts'}}},
      files,idempotencyKey:randomUUID(),
    });
    await assert.rejects(call(owner,['definitions',project.capabilities.lookup.id,'publications'],'GET'),
      {code:'worker_conflict'});
    await pool.query(`INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by)
      VALUES($1,false,$2)`,[owner.workspace,owner.user]);
    assert.equal((await call(owner,[...path,'publications'],'GET')).length,3);
    await assert.rejects(call(owner,path,'PUT',{...input,expectedVersion:1,idempotencyKey:randomUUID()}),
      {code:'worker_workspace_disabled'});
  } finally {await pool.end();}
});
