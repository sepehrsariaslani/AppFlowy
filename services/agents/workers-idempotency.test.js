import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

const principal={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const key='33333333-3333-4333-8333-333333333333';
const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.tsx',databases:{}},
  files:{'index.tsx':'export default function Page() {}','style.css':'body {}'}};

test('publishing reuses the committed result and rejects reuse with another package',async()=>{
  let saved,builds=0,inserts=0,locks=0;
  const client={async query(sql,params) {
    if (sql.includes('pg_advisory_xact_lock')) {
      if (!String(params[0]).startsWith('worker-creation:')) locks++;
      return {rows:[]};
    }
    if (sql.includes('AS restricted')) return { rows:[{ restricted:false,allowed:false }] };
    if (sql.includes('SELECT request_hash,result')) return {rows:saved ? [saved] : []};
    if (sql.includes('INSERT INTO hambaft_workers.idempotency')) {
      saved={request_hash:params[4],result:params[5]}; return {rows:[]};
    }
    if (sql.includes('INSERT INTO hambaft_workers.definitions')) inserts++;
    if (sql.includes('INSERT INTO hambaft_workers.secret_scopes')) return {rows:[],rowCount:1};
    return {rows:[]};
  },release(){}};
  const service=makeWorkers({pool:{connect:async()=>client,query:async sql => ({
    rows:sql.includes('AS restricted') ? [{ restricted:false,allowed:false }] : [],
  })},auth:{},vault:{},budgets:{reserve:async()=>{}},
    env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async()=>{builds++;return new Response(JSON.stringify({bundle:'bundle'}),{status:200});}});
  const first=await service.handle(principal,['definitions'],'POST',{...pkg,idempotencyKey:key});
  assert.deepEqual(await service.handle(principal,['definitions'],'POST',{
    ...pkg,files:{'style.css':'body {}','index.tsx':'export default function Page() {}'},idempotencyKey:key,
  }),first);
  await assert.rejects(service.handle(principal,['definitions'],'POST',{
    ...pkg,manifest:{...pkg.manifest,name:'Changed'},idempotencyKey:key,
  }),{code:'worker_conflict'});
  assert.equal(builds,1);
  assert.equal(inserts,1);
  assert.equal(locks,4); // The first publish rechecks the key after compiling.
});

test('install retry rechecks page access and reuses the committed instance',async()=>{
  const worker='44444444-4444-4444-8444-444444444444';
  const page='55555555-5555-4555-8555-555555555555';
  let saved,created=0,allowed=true;
  const client={async query(sql,params) {
    if (sql.includes('SELECT request_hash,result')) return {rows:saved ? [saved] : []};
    if (sql.includes('INSERT INTO hambaft_workers.idempotency')) saved={request_hash:params[4],result:params[5]};
    if (sql.includes('WITH instance AS')) created++;
    return {rows:[]};
  },release(){}};
  const pool={connect:async()=>client,async query(sql) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('FROM hambaft_workers.definitions d JOIN')) return {rows:[{
      id:worker,owner_id:principal.user,kind:'customPage',version:1,manifest:{...pkg.manifest,
        placements:['page'],pages:{},properties:{},secrets:[],origins:[],oauth:[],pacers:{}},
    }]};
    throw new Error('Unexpected query: '+sql);
  }};
  const auth={workspace:async()=> 'token',cloud:async(path)=>path.includes('/permission?') ?
    {object_id:page,collab_type:0,can_read:true,can_write:allowed} : {view_id:page,is_locked:false}};
  const service=makeWorkers({pool,auth,vault:{},env:{}});
  const input={workerId:worker,version:1,targetType:'page',targetId:page,placement:'page',
    bindings:{},configuration:{pages:{},properties:{}},idempotencyKey:key};
  const first=await service.handle(principal,['instances'],'POST',input);
  assert.deepEqual(await service.handle(principal,['instances'],'POST',input),first);
  assert.equal(created,1);
  allowed=false;
  await assert.rejects(service.handle(principal,['instances'],'POST',input),{code:'worker_denied'});
});
