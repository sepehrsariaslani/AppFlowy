import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';
import { validatePackage } from '../workers/sdk/contract.js';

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

test('a MCP preview is bound to the exact persisted draft revision and its live resources',async()=>{
  const p={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
  const database='55555555-5555-4555-8555-555555555555',draftId='66666666-6666-4666-8666-666666666666';
  const pkg=validatePackage({manifest:{name:'View',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'},pages:{},properties:{}},
    files:{'index.tsx':"import {useDatabase} from '@hambaft/workers/react'; export default function View(){return useDatabase('source').loading;}"}});
  const draft={revision:3,data:{package:pkg,placement:'view',databaseId:database}};
  let savedPreview,builds=0;
  const pool={async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return {rows:[]};
    if (sql.includes('SELECT revision,data FROM hambaft_workers.mcp_component_drafts')) return {rows:[draft]};
    if (sql.includes('DELETE FROM hambaft_workers.previews')) return {rows:[]};
    if (sql.includes('INSERT INTO hambaft_workers.previews')) {
      savedPreview={id:params[0],workspace_id:params[1],owner_id:params[2],manifest:params[3],bundle:params[4],
        target_type:params[5],target_id:params[6],bindings:params[7],placement:params[8],configuration:params[9],
        source_draft_id:params[10],source_draft_revision:params[11],package_digest:params[12],bindings_digest:params[13],
        configuration_digest:params[14],expires_at:new Date(Date.now()+60_000)};
      return {rows:[]};
    }
    if (sql.includes('SELECT * FROM hambaft_workers.previews')) return {rows:[savedPreview]};
    throw new Error('Unexpected query '+sql);
  }};
  const auth={workspace:async()=> 'token',cloud:async path=>({object_id:database,collab_type:1,can_read:true,can_write:false})};
  const service=makeWorkers({pool,auth,vault:{},budgets:{reserve:async()=>{}},
    env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async()=>{builds++;return new Response(JSON.stringify({bundle:'bundle'}));}});
  const input={package:pkg,targetType:'database',targetId:database,placement:'view',bindings:{source:database},
    sourceDraftId:draftId,sourceDraftRevision:3};
  await assert.rejects(service.handle(p,['previews'],'POST',{...input,sourceDraftRevision:2}),{code:'worker_conflict'});
  assert.equal(builds,0);
  const created=await service.handle(p,['previews'],'POST',input);
  const verified=await service.handle(p,['previews',created.id],'GET');
  assert.equal(verified.sourceDraftId,draftId);
  assert.equal(verified.sourceDraftRevision,3);
  assert.equal(verified.context.target.id,database);
  assert.ok(verified.packageDigest && verified.bindingsDigest && verified.configurationDigest);
  assert.equal(builds,1);
});
