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
    const workerRestore={version:1,expectedVersion:2,idempotencyKey:randomUUID()};
    const workerRestored=await call(manager,[...path,'rollback'],'POST',workerRestore);
    assert.deepEqual(workerRestored,{id:first.id,version:1});
    assert.deepEqual(await call(manager,[...path,'rollback'],'POST',workerRestore),workerRestored);
    await assert.rejects(call(manager,[...path,'rollback'],'POST',{...workerRestore,version:2}),
      {code:'worker_conflict'});
    await assert.rejects(call(manager,[...path,'rollback'],'POST',{...workerRestore,idempotencyKey:randomUUID()}),
      {code:'worker_conflict'});
    const events=await call(owner,[...path,'publications'],'GET');
    assert.deepEqual(events.map(e=>[e.action,e.version,e.previous_version,e.actor_id]),[
      ['restore',1,2,manager.user],['publish',2,1,manager.user],['publish',1,null,owner.user],
    ]);
    assert.equal(events[0].digest,first.digest);
    assert.equal(events[1].digest,second.digest);
    await pool.query('DELETE FROM hambaft_workers.worker_member_grants WHERE worker_id=$1 AND user_id=$2',
      [first.id,manager.user]);
    await assert.rejects(call(manager,[...path,'publications'],'GET'));
    await assert.rejects(call(manager,[...path,'rollback'],'POST',workerRestore));
    await assert.rejects(call(manager,[...path,'rollback'],'POST',{version:2,expectedVersion:1}));
    assert.equal((await call(owner,[...path,'publications'],'GET')).length,3);
    await pool.query(`INSERT INTO hambaft_workers.worker_publication_events
      (workspace_id,worker_id,actor_id,action,version,previous_version,digest)
      SELECT $1,$2,$3,'restore',1,1,$4 FROM generate_series(1,52)`,
    [owner.workspace,first.id,owner.user,first.digest]);
    const firstPage=await call(owner,[...path,'publications'],'GET',{page:'1'});
    assert.equal(firstPage.events.length,50);
    assert.equal(firstPage.nextCursor,firstPage.events.at(-1).id);
    const lastPage=await call(owner,[...path,'publications'],'GET',{page:'1',before:firstPage.nextCursor});
    assert.equal(lastPage.events.length,5);
    assert.equal(lastPage.nextCursor,null);
    const ids=[...firstPage.events,...lastPage.events].map(e=>BigInt(e.id));
    assert.equal(new Set(ids).size,55);
    assert.ok(ids.every((value,index)=>!index || ids[index-1]>value));
    await assert.rejects(call(owner,[...path,'publications'],'GET',{page:'1',before:'9223372036854775808'}),
      {code:'invalid_worker'});
    await assert.rejects(call(owner,[...path,'publications'],'GET',{page:'invalid'}),{code:'invalid_worker'});
    await assert.rejects(call(manager,[...path,'publications'],'GET',{page:'1',before:firstPage.nextCursor}));
    assert.equal((await call(owner,[...path,'publications'],'GET')).length,50);
    const projectInput={
      manifest:{schemaVersion:2,name:'Project',capabilities:{lookup:{kind:'tool',entry:'index.ts'}}},
      files,idempotencyKey:randomUUID(),
    };
    const project=await call(owner,['projects'],'POST',projectInput);
    // Existing events from before action metadata remain unknown after repeated migration.
    await pool.query(`UPDATE hambaft_workers.project_publish_events SET action=NULL,restored_from_version=NULL
      WHERE project_id=$1`,[project.id]);
    await pool.query(schema);await pool.query(schema);
    const legacy=await call(owner,['projects',project.id,'publish-credentials'],'GET');
    assert.equal(legacy.events[0].action,null);
    assert.equal(legacy.events[0].restored_from_version,null);
    await assert.rejects(call(owner,['definitions',project.capabilities.lookup.id,'publications'],'GET'),
      {code:'worker_conflict'});
    await call(owner,['projects',project.id],'PUT',{...projectInput,manifest:{...projectInput.manifest,name:'Project 2'},
      expectedVersion:1,idempotencyKey:randomUUID()});
    const restore={version:1,expectedVersion:2,idempotencyKey:randomUUID()};
    const restored=await call(owner,['projects',project.id,'restore'],'POST',restore);
    assert.equal(restored.version,3);
    assert.deepEqual(await call(owner,['projects',project.id,'restore'],'POST',restore),restored);
    await assert.rejects(call(viewer,['projects',project.id,'restore'],'POST',restore));
    await assert.rejects(call(owner,['projects',project.id,'restore'],'POST',{...restore,version:2}),
      {code:'worker_conflict'});
    // Version 3 contains the same package as version 1, but has a different restore source.
    await assert.rejects(call(owner,['projects',project.id,'restore'],'POST',{...restore,version:3}),
      {code:'worker_conflict'});
    await assert.rejects(call(owner,['projects',project.id],'PUT',{
      ...projectInput,expectedVersion:2,idempotencyKey:restore.idempotencyKey,
    }),{code:'worker_conflict'});
    await assert.rejects(call(owner,['projects',project.id,'restore'],'POST',{...restore,idempotencyKey:randomUUID()}),
      {code:'worker_conflict'});
    assert.equal((await call(owner,['projects',project.id],'GET')).manifest.name,'Project');
    await pool.query(`INSERT INTO hambaft_workers.project_versions(project_id,version,manifest,files,capabilities)
      SELECT project_id,n,manifest,files,capabilities FROM hambaft_workers.project_versions
      CROSS JOIN generate_series(4,53) n WHERE project_id=$1 AND version=1`,[project.id]);
    await pool.query(`INSERT INTO hambaft_workers.project_publish_events
      (workspace_id,project_id,credential_id,actor_id,channel,version,digest)
      SELECT $1,$2,NULL,$3,'session',n,$4 FROM generate_series(4,53) n`,
    [owner.workspace,project.id,owner.user,first.digest]);
    const projectPath=['projects',project.id,'publish-credentials'];
    const projectPage=await call(owner,projectPath,'GET');
    assert.equal(projectPage.events.length,50);
    const projectLast=await call(owner,projectPath,'GET',{before:projectPage.nextCursor});
    assert.equal(projectLast.events.length,3);
    assert.equal(projectLast.nextCursor,null);
    assert.deepEqual([...projectPage.events,...projectLast.events].map(e=>e.version),
      Array.from({length:53},(_,index)=>53-index));
    assert.deepEqual(projectLast.events.map(e=>[e.version,e.action,e.restored_from_version]),[
      [3,'restore',1],[2,'publish',null],[1,null,null],
    ]);
    await assert.rejects(pool.query(`UPDATE hambaft_workers.project_publish_events SET action='unknown'
      WHERE project_id=$1 AND version=3`,[project.id]),{code:'23514'});
    await pool.query(`INSERT INTO hambaft_workers.project_versions(project_id,version,manifest,files,capabilities)
      SELECT project_id,99,manifest,files,capabilities FROM hambaft_workers.project_versions
      WHERE project_id=$1 AND version=1`,[project.id]);
    await assert.rejects(pool.query(`INSERT INTO hambaft_workers.project_publish_events
      (workspace_id,project_id,actor_id,channel,version,digest,action,restored_from_version)
      VALUES($1,$2,$3,'session',99,$4,'restore',98)`,[owner.workspace,project.id,owner.user,first.digest]),
    {code:'23503'});
    await assert.rejects(call(owner,projectPath,'GET',{before:'2147483648'}),{code:'invalid_worker'});
    await assert.rejects(call(viewer,projectPath,'GET',{before:projectPage.nextCursor}));
    await pool.query(`INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by)
      VALUES($1,false,$2)`,[owner.workspace,owner.user]);
    assert.equal((await call(owner,[...path,'publications'],'GET',{page:'1'})).events.length,50);
    await assert.rejects(call(owner,path,'PUT',{...input,expectedVersion:1,idempotencyKey:randomUUID()}),
      {code:'worker_workspace_disabled'});
  } finally {await pool.end();}
});
