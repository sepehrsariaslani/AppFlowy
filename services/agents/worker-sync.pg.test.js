import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeWorkers } from './workers.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('sync jobs persist pages, restrict brokers and reset without removing mappings', {skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const database=randomUUID(), view=randomUUID();
  let service, fail=false, writable=true, dedicated=false;
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    dedicated=true;
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    const auth={token:async()=>p.user,workspace:async()=>p.user,cloud:async path=>{
      if (path.includes('/permission?')) return {object_id:database,collab_type:1,can_read:true,can_write:writable,governing_view_id:view};
      if (path.includes('/folder?')) return {view_id:view,is_locked:false};
      return [{workspace_id:p.workspace,role:'Owner'}];
    }};
    const fetchImpl=async(url,options)=>{
      const body=JSON.parse(options.body);
      if (url.endsWith('/build')) return new Response(JSON.stringify({bundle:'compiled'}));
      assert.ok(url.endsWith('/execute'));
      for (const request of [
        {method:'database.create',args:{binding:'target',cells:{}}},
        {method:'state.set',args:{key:'cursor',value:'x',revision:0}},
        {method:'http.fetch',args:{url:'https://example.com',method:'POST'}},
      ]) await assert.rejects(service.broker(body.brokerToken,request),{code:'worker_denied'});
      if (fail) throw new Error('offline');
      const result=body.state===null ? {changes:[],hasMore:true,nextState:{page:2}} :
        {changes:[],hasMore:false,nextState:{watermark:2}};
      return new Response(JSON.stringify({result}));
    };
    service=makeWorkers({pool,auth,vault:{},env:{WORKER_RUNNER_URL:'https://runner.example',
      WORKER_RUNNER_SECRET:'s'.repeat(40)},fetchImpl});
    const pkg={manifest:{name:'Sync',kind:'sync',entry:'index.ts',databases:{target:'write'},
      sync:{binding:'target',mode:'incremental'}},files:{'index.ts':'export default () => null'}};
    const def=await service.handle(p,['definitions'],'POST',pkg);
    const run=()=>service.handle(p,['run',def.id],'POST',{bindings:{target:database}});
    const first=await run(), duplicate=await run();
    assert.equal(first.result.jobId,duplicate.result.jobId);
    const preview=await service.handle(p,['sync',def.id,'preview'],'POST',{bindings:{target:database}});
    assert.equal(preview.result.hasMore,true);
    await service.tick();
    let cycles=await service.handle(p,['sync',def.id,'cycles'],'GET');
    assert.equal(cycles[0].phase,'pages');
    await assert.rejects(service.handle(p,['sync',def.id,'reset'],'POST',
      {binding:'target',databaseId:database,confirm:true}),{code:'worker_sync_conflict'});
    await service.tick();
    cycles=await service.handle(p,['sync',def.id,'cycles'],'GET');
    assert.equal(cycles[0].phase,'idle'); assert.equal(cycles[0].pages,'2');
    await assert.rejects(service.handle(p,['jobs',first.result.jobId],'POST',
      {enabled:true,consent:true}),{code:'worker_sync_conflict'});
    const second=await run(); fail=true; await service.tick(); fail=false;
    const jobs=await service.handle(p,['jobs'],'GET');
    assert.equal(jobs.find(job=>job.id===second.result.jobId).enabled,false);
    writable=false;
    await assert.rejects(service.handle(p,['sync',def.id,'reset'],'POST',
      {binding:'target',databaseId:database,confirm:true}));
    writable=true;
    await service.handle(p,['sync',def.id,'reset'],'POST',{binding:'target',databaseId:database,confirm:true});
    assert.deepEqual(await service.handle(p,['sync',def.id,'cycles'],'GET'),[]);
  } finally {
    // Only clean up the randomly generated test workspace.
    if (dedicated) for (const table of ['jobs','runs','sync_cycles','sync_state','definitions','workspace_policy'])
      await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[p.workspace]).catch(()=>{});
    await pool.end();
  }
});
