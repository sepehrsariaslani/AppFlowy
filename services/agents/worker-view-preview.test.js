import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

test('a live read-only view can be previewed without granting write access',async()=>{
  const p={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
  const database='55555555-5555-4555-8555-555555555555';
  const pkg={manifest:{name:'View',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'}},
    files:{'index.tsx':"import {useDatabase} from '@hambaft/workers/react'; export default function View(){return useDatabase('source').loading;}" }};
  let saved,builds=0;
  const pool={async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return {rows:[]};
    if (sql.includes('DELETE FROM hambaft_workers.previews')) return {rows:[]};
    if (sql.includes('INSERT INTO hambaft_workers.previews')) {saved=params[0];return {rows:[]};}
    throw new Error('Unexpected query');
  }};
  const auth={workspace:async()=> 'token',cloud:async path=>{
    assert.match(path,/permission\?collab_type=1$/);
    return {object_id:database,collab_type:1,can_read:true,can_write:false};
  }};
  const service=makeWorkers({pool,auth,vault:{},budgets:{reserve:async()=>{}},
    env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async()=>{builds++;return new Response(JSON.stringify({bundle:'bundle'}));}});
  const result=await service.handle(p,['previews'],'POST',{package:pkg,targetType:'database',
    targetId:database,placement:'view',bindings:{source:database},configuration:{pages:{},properties:{}}});
  assert.equal(result.id,saved);
  assert.equal(builds,1);
  await assert.rejects(service.handle(p,['previews'],'POST',{package:{...pkg,files:{'index.tsx':'export default function View(){return null;}'}},
    targetType:'database',targetId:database,placement:'view',bindings:{source:database},configuration:{pages:{},properties:{}}}),
    {code:'worker_build_failed'});
  assert.equal(builds,1);
});
