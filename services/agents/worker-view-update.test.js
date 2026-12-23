import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

const p={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const db='33333333-3333-4333-8333-333333333333', worker='44444444-4444-4444-8444-444444444444';
const instance='55555555-5555-4555-8555-555555555555';
function fixture({owner=p.user,version=1,write=true}={}) {
  const config={pages:{},properties:{}};
  const row={id:instance,worker_id:worker,version,target_type:'database',target_id:db,placement:'view',
    bindings:{source:db},configuration:config,follow_latest:true};
  const manifest={name:'SWOT',kind:'customView',entry:'index.tsx',databases:{source:'read'},placements:['view']};
  const queries=[];
  const pool={async query(sql,params) {
    queries.push(sql);
    if (sql.includes('workspace_policy')) return {rows:[]};
    if (sql.includes('SELECT d.*,v.version')) return {rows:[{id:worker,owner_id:owner,current_version:2,version:2,
      kind:'customView',manifest}]};
    if (sql.includes('SELECT * FROM hambaft_workers.instances')) return {rows:[{...row}]};
    if (sql==='BEGIN' || sql==='COMMIT' || sql==='ROLLBACK') return {rows:[]};
    if (sql.includes('UPDATE hambaft_workers.instances SET version=')) {
      row.version=params[2];row.bindings=params[3];row.configuration=params[4];return {rowCount:1};
    }
    if (sql.includes('INSERT INTO hambaft_workers.instance_grants')) return {rowCount:1};
    throw new Error(sql);
  },async connect(){return {...this,release(){}};}};
  const auth={workspace:async()=> 'token',token:async()=> 'token',cloud:async path=>path.includes('/folder?') ? {view_id:db,is_locked:false} : ({
    object_id:db,governing_view_id:db,collab_type:1,can_read:true,can_write:write})};
  return {service:makeWorkers({pool,auth,vault:{},env:{}}),row,queries};
}
const input={workerId:worker,version:2,expectedVersion:1,targetId:db,bindings:{source:db},
  configuration:{pages:{},properties:{}},expectedBindings:{source:db},
  expectedConfiguration:{pages:{},properties:{}},confirm:true};
test('a view revision updates the same placement and retries idempotently',async()=>{
  const f=fixture();
  assert.deepEqual(await f.service.handle(p,['instances',instance],'PUT',input),{id:instance});
  assert.equal(f.row.version,2);
  assert.deepEqual(await f.service.handle(p,['instances',instance],'PUT',input),{id:instance});
  assert.equal(f.queries.filter(sql=>sql.includes('UPDATE hambaft_workers.instances SET version=')).length,1);
  assert.equal(f.queries.some(sql=>sql.includes('INSERT INTO hambaft_workers.instances')),false);
});
test('a stale placement or missing permission never changes the view',async()=>{
  const stale=fixture({version:3});
  await assert.rejects(stale.service.handle(p,['instances',instance],'PUT',input),{code:'worker_conflict'});
  assert.equal(stale.row.version,3);
  const readonly=fixture({write:false});
  await assert.rejects(readonly.service.handle(p,['instances',instance],'PUT',input),{code:'PERMISSION_DENIED'});
  const other=fixture({owner:'another-owner'});
  await assert.rejects(other.service.handle(p,['instances',instance],'PUT',input),{code:'worker_denied'});
  await assert.rejects(fixture().service.handle(p,['instances',instance],'PUT',{...input,confirm:false}),{code:'invalid_worker'});
});
