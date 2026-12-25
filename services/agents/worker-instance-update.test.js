import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

const principal={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const page='33333333-3333-4333-8333-333333333333';
const worker='44444444-4444-4444-8444-444444444444';
const instance='55555555-5555-4555-8555-555555555555';

function fixture({kind='customPage',placement='page',canWrite=true,users}={}) {
  const config={pages:{},properties:{}};
  const manifest={name:'صفحه سفارشی',kind,entry:'index.tsx',databases:{},pages:{},properties:{},
    placements:[placement],...(users ? {users} : {})};
  const row={id:instance,workspace_id:principal.workspace,worker_id:worker,version:1,target_type:'page',target_id:page,
    placement,bindings:{},configuration:structuredClone(config),follow_latest:true};
  const calls=[];
  const pool={async query(sql,params) {
    calls.push([sql,params]);
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return {rows:[]};
    if (sql.includes('SELECT * FROM hambaft_workers.instances')) return {rows:[{...row,bindings:{...row.bindings},configuration:structuredClone(row.configuration)}]};
    if (sql.includes('FROM hambaft_workers.definitions d JOIN')) return {rows:[{id:worker,owner_id:principal.user,
      current_version:2,version:params[3] ?? 2,kind,project_id:null,manifest}]};
    if (sql==='BEGIN' || sql==='COMMIT' || sql==='ROLLBACK') return {rows:[]};
    if (sql.includes('SELECT * FROM hambaft_workers.instances') && sql.includes('FOR UPDATE'))
      return {rows:[{...row,bindings:{...row.bindings},configuration:structuredClone(row.configuration)}]};
    if (sql.includes('UPDATE hambaft_workers.instances SET version=')) {
      if (row.version!==params[5]) return {rowCount:0};
      row.version=params[2];row.bindings=params[3];row.configuration=params[4];row.follow_latest=true;return {rowCount:1};
    }
    if (sql.includes('INSERT INTO hambaft_workers.instance_grants')) return {rowCount:1};
    throw new Error('Unexpected query: ' + sql);
  },async connect(){return {...this,release(){}};}};
  const auth={workspace:async()=> 'token',token:async()=> 'token',cloud:async path=>{
    if (path.includes('/permission?')) return {object_id:page,collab_type:0,can_read:true,can_write:canWrite};
    if (path.includes('/folder?')) return {view_id:page,is_locked:false};
    throw new Error('Unexpected Cloud request: ' + path);
  }};
  return {service:makeWorkers({pool,auth,vault:{},env:{}}),row,calls,manifest};
}

const config={pages:{},properties:{}};
const input={workerId:worker,version:2,expectedVersion:1,expectedBindings:{},expectedConfiguration:config,
  bindings:{},configuration:config,confirm:true};

test('edits an installed custom page in place and safely replays an uncertain response',async()=>{
  const f=fixture();
  assert.deepEqual(await f.service.handle(principal,['instances',instance,'update'],'POST',input),{id:instance,version:2});
  assert.equal(f.row.version,2);
  assert.deepEqual(await f.service.handle(principal,['instances',instance,'update'],'POST',input),{id:instance,version:2});
  assert.equal(f.calls.filter(([sql])=>sql.includes('UPDATE hambaft_workers.instances SET version=')).length,1);
  assert.equal(f.calls.filter(([sql])=>sql.includes('INSERT INTO hambaft_workers.instance_grants')).length,2);
});

test('edits a custom block but rejects stale settings, missing write access, or new user-list scope without consent',async()=>{
  const block=fixture({kind:'customBlock',placement:'block'});
  await block.service.handle(principal,['instances',instance,'update'],'POST',input);
  assert.equal(block.row.version,2);

  const stale=fixture({kind:'customBlock',placement:'block'});
  await assert.rejects(stale.service.handle(principal,['instances',instance,'update'],'POST',
    {...input,expectedConfiguration:{pages:{changed:{}},properties:{}}}),{code:'worker_conflict'});
  assert.equal(stale.row.version,1);

  const readOnly=fixture({canWrite:false});
  await assert.rejects(readOnly.service.handle(principal,['instances',instance,'update'],'POST',input),{code:'worker_denied'});

  const users=fixture({users:{directory:'read'}});
  await assert.rejects(users.service.handle(principal,['instances',instance,'update'],'POST',input),{code:'worker_denied'});
});
