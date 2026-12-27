import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers, workerDatabaseCreateRequestId, workerDatabaseQueryInput } from './workers.js';
import { redactWorkerValue } from './worker-values.js';
import { publicWorkerUrl, workerFetch } from './worker-http.js';
import { makeWorkerOAuth } from './worker-oauth.js';
import { hash, vault } from './security.js';

const p={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222',
  session:'33333333-3333-4333-8333-333333333333'};
const worker='44444444-4444-4444-8444-444444444444', db='55555555-5555-4555-8555-555555555555';
const token='a'.repeat(43);
const manifest={name:'test',kind:'tool',entry:'index.ts',databases:{source:'read'},secrets:[],origins:[],oauth:[]};
function fixture() {
  const calls=[];
  const pool={async query(sql,params) {
    calls.push([sql,params]);
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('UPDATE hambaft_workers.runs SET call_count'))
      return {rows:params[0]===hash(token) ? [{id:'run',principal:p,worker_id:worker,version:1,bindings:{source:db}}] : []};
    if (sql.includes('FROM hambaft_workers.definitions d JOIN'))
      return {rows:[{id:worker,owner_id:p.user,kind:'tool',manifest,version:1}]};
    throw new Error('Unexpected query');
  }};
  let checked=0;
  const auth={async workspace(){checked++;return 'cloud';},cloud(){throw new Error('Unexpected cloud access');}};
  return {service:makeWorkers({pool,auth,vault:{},env:{}}),calls,checked:()=>checked};
}
test('single component build dispatches a validated package to the private runner',async()=>{
  const {workerExample}=await import('./worker-generation.js');
  const pkg=await workerExample('movie-carousel');
  const pool={async query(sql) {
    if (sql.includes('workspace_policy')) return {rows:[]};
    if (sql.includes('reserve_budget')) return {rows:[{delay:0}]};
    if (sql.includes('DELETE FROM hambaft_workers.budget_seconds')) return {rows:[]};
    throw new Error('Unexpected query');
  }};
  let received;
  const service=makeWorkers({pool,auth:{},vault:{},env:{WORKER_RUNNER_URL:'http://127.0.0.1:8041',WORKER_RUNNER_SECRET:'x'.repeat(32)},
    fetchImpl:async(url,options)=>{received={url,body:JSON.parse(options.body)};return Response.json({bundle:'compiled'});}});
  assert.deepEqual(await service.handle(p,['build'],'POST',pkg),{bundle:'compiled'});
  assert.equal(new URL(received.url).pathname,'/build');
  assert.equal(received.body.manifest.kind,pkg.manifest.kind);
  await assert.rejects(service.handle(p,['build'],'POST',{}),{code:'invalid_worker'});
});
test('broker rejects unknown tokens and writes outside the declared binding',async()=>{
  const f=fixture();
  await assert.rejects(f.service.broker('b'.repeat(43),{method:'database.query',args:{binding:'source'}}),{code:'worker_denied'});
  await assert.rejects(f.service.broker(token,{method:'database.create',args:{binding:'source',cells:{}}}),{code:'worker_denied'});
  await assert.rejects(f.service.broker(token,{method:'database.query',args:{binding:'other'}}),{code:'worker_denied'});
  await assert.rejects(f.service.broker(token,{method:'secret.get',args:{name:'private'}}),{code:'worker_denied'});
  assert.equal(f.checked(),3);
  assert.match(f.calls[0][0],/call_count<200/);
});
test('definition reads accept a bounded version from the URL query',async()=>{
  const f=fixture();
  await f.service.handle(p,['definitions',worker],'GET',{version:'2'});
  assert.equal(f.calls[0][1][3],2);
  await assert.rejects(f.service.handle(p,['definitions',worker],'GET',{version:'2.5'}),{code:'invalid_worker'});
});
test('redacts known secret values and sensitive fields recursively',()=>{
  assert.deepEqual(redactWorkerValue({message:'hello abcdef',token:'abc',nested:[{password:'x'}]},['abcdef']),
    {message:'hello [redacted]',token:'[redacted]',nested:[{password:'[redacted]'}]});
});
test('network broker rejects private addresses and restricts redirects and headers',async()=>{
  for (const url of ['http://example.com','https://127.0.0.1','https://[::1]','https://example.com:8443',
    'https://user@example.com','https://other.example.com'])
    assert.throws(()=>publicWorkerUrl(url,['https://example.com']));
  await assert.rejects(workerFetch('https://example.com',{headers:{cookie:'x'}},['https://example.com']),{code:'worker_denied'});
  const result=await workerFetch('https://example.com/path',{},['https://example.com'],{
    fetchImpl:async (url,options)=>{
      assert.equal(url,'https://example.com/path');assert.equal(options.redirect,'error');
      assert.ok(options.dispatcher);return new Response('ok');
    }});
  assert.deepEqual(result,{status:200,body:'ok'});
  await assert.rejects(workerFetch('https://example.com',{},['https://example.com'],{
    lookup:async()=>[{address:'127.0.0.1',family:4}]
  }),{code:'worker_network_failed'});
});
test('OAuth binds a one-use PKCE state to the initiating browser',async()=>{
  let saved;
  const pool={async query(sql,values) {
    if (sql.includes('INSERT INTO hambaft_workers.oauth_states')) {saved=values;return {rows:[]};}
    if (sql.includes('DELETE FROM hambaft_workers.oauth_states'))
      return {rows:saved[0]===values[0] && saved[6]===values[1] ? [{principal:p,provider:'example',verifier:saved[5]}] : []};
    throw new Error('Unexpected query');
  }};
  const box=vault(Buffer.alloc(32,7).toString('base64'));
  const config={example:{clientId:'client',clientSecret:'secret',scopes:['read'],
    authorizationUrl:'https://example.com/authorize',tokenUrl:'https://example.com/token',resourceOrigins:['https://example.com']}};
  const oauth=makeWorkerOAuth({pool,vault:box,auth:{workspace:async()=>{}},env:{
    WORKER_OAUTH_PROVIDERS:JSON.stringify(config),WORKER_OAUTH_CALLBACK_URL:'https://app.example.com/agent-api/worker-oauth/callback'
  }});
  const browser='b'.repeat(43);
  const url=new URL((await oauth.connect(p,'example',browser)).url);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(saved[0],hash(url.searchParams.get('state')));
  assert.equal(saved[6],hash(browser));
  await assert.rejects(oauth.callback(url.searchParams.get('state'),'code','c'.repeat(43)),{code:'worker_oauth_denied'});
});

test('row cells are exposed using stable field IDs, including duplicate names',async()=>{
  const {workerRowCells}=await import('./worker-values.js');
  const keys=new Map([['field1','Title'],['field2','Title-field2'],['field3','Done']]);
  assert.deepEqual(workerRowCells({id:'row',cells:{Title:'A','Title-field2':'B',Done:true}},keys),
    {id:'row',cells:{field1:'A',field2:'B',field3:true}});
  assert.deepEqual(workerRowCells({cells:{field1:'A'}},keys),{cells:{field1:'A'}});
});

test('database runtime forwards relation reads and preserves safe idempotency keys',()=>{
  assert.deepEqual(workerDatabaseQueryInput(db,{limit:100,include_relations:true,sorts:[{field_id:'relation',direction:'asc'}]}),
    {database_id:db,limit:100,sorts:[{field_id:'relation',direction:'asc'}],include_relations:true});
  assert.deepEqual(workerDatabaseQueryInput(db,{include_relations:false}),{database_id:db,include_relations:false});
  assert.equal(workerDatabaseCreateRequestId('create-task-2026-12-27'), 'create-task-2026-12-27');
  assert.match(workerDatabaseCreateRequestId(), /^[0-9a-f-]{36}$/i);
  assert.throws(()=>workerDatabaseQueryInput(db,{include_relations:'yes'}),{code:'invalid_worker'});
  assert.throws(()=>workerDatabaseCreateRequestId('bad'),{code:'invalid_worker'});
});

test('each viewer must approve an instance before its bundle or calls are available',async()=>{
  const instance='66666666-6666-4666-8666-666666666666';
  let approved=false;
  const pool={async query(sql) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('FROM hambaft_workers.instances')) return {rows:[{id:instance,worker_id:worker,version:1,
      target_type:'database',target_id:db,bindings:{source:db}}]};
    if (sql.includes('FROM hambaft_workers.definitions d JOIN')) return {rows:[{id:worker,owner_id:p.user,
      kind:'customView',version:1,bundle:'bundle',manifest:{...manifest,kind:'customView'}}]};
    if (sql.includes('SELECT 1 FROM hambaft_workers.instance_grants')) return {rowCount:approved ? 1 : 0};
    if (sql.includes('INSERT INTO hambaft_workers.instance_grants')) { approved=true;return {rowCount:1}; }
    if (sql.includes('DELETE FROM hambaft_workers.instance_grants')) { approved=false;return {rowCount:1}; }
    throw new Error('Unexpected query');
  }};
  const auth={workspace:async()=> 'cloud',cloud:async()=>({object_id:db,collab_type:1,can_read:true})};
  const service=makeWorkers({pool,auth,vault:{},env:{}});
  await assert.rejects(service.handle(p,['instances',instance],'GET'),{code:'worker_grant_required'});
  assert.equal((await service.handle(p,['instances',instance,'grants'],'GET')).approved,false);
  await assert.rejects(service.handle(p,['instances',instance,'grants'],'POST',{}),{code:'worker_denied'});
  await service.handle(p,['instances',instance,'grants'],'POST',{confirm:true});
  assert.equal((await service.handle(p,['instances',instance],'GET')).bundle,'bundle');
  await service.handle(p,['instances',instance,'grants'],'DELETE');
  await assert.rejects(service.handle(p,['instances',instance,'call'],'POST',{method:'database.query',args:{binding:'source'}}),
    {code:'worker_grant_required'});
});

test('draft previews accept read-only access and deny database, page, and row mutations',async()=>{
  const preview='77777777-7777-4777-8777-777777777777';
  const page='88888888-8888-4888-8888-888888888888';
  const database='99999999-9999-4999-8999-999999999999';
  const pkg={manifest:{name:'Draft',kind:'customBlock',entry:'index.tsx',placements:['block'],
    databases:{tasks:'write'},pages:{brief:'write'},properties:{}},files:{'index.tsx':'export default function Draft(){return null;}'}};
  const previewRow={id:preview,workspace_id:p.workspace,owner_id:p.user,manifest:pkg.manifest,bundle:'bundle',
    target_type:'page',target_id:page,bindings:{tasks:database},placement:'block',
    configuration:{pages:{brief:page},properties:{}},expires_at:new Date(Date.now()+60000)};
  let savedPreview;
  const pool={async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('DELETE FROM hambaft_workers.previews')) return {rowCount:0,rows:[]};
    if (sql.includes('INSERT INTO hambaft_workers.previews')) {
      savedPreview={...previewRow,id:params[0]};
      return {rowCount:1,rows:[]};
    }
    if (sql.includes('SELECT * FROM hambaft_workers.previews')) return {rows:[savedPreview]};
    throw new Error('Unexpected query: ' + sql);
  }};
  const permissionCalls=[];
  const auth={workspace:async()=> 'cloud-token',cloud:async(path) => {
    permissionCalls.push(path);
    if (path.includes('/permission?collab_type=0')) return {object_id:page,collab_type:0,can_read:true,can_write:false};
    if (path.includes('/permission?collab_type=1')) return {object_id:database,collab_type:1,can_read:true,can_write:false};
    throw new Error('Unexpected cloud request: ' + path);
  }};
  let builds=0;
  const service=makeWorkers({pool,auth,vault:{},budgets:{reserve:async()=>{}},env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async()=>{builds++;return new Response(JSON.stringify({bundle:'bundle'}),{status:200});}});

  const created=await service.handle(p,['previews'],'POST',{package:pkg,targetType:'page',targetId:page,placement:'block',
    bindings:{tasks:database},configuration:{pages:{brief:page},properties:{}}});
  assert.notEqual(created.id,preview);
  assert.equal((await service.handle(p,['previews',created.id],'GET')).kind,'customBlock');
  assert.equal(builds,1);
  assert.ok(permissionCalls.length >= 2);
  assert.ok(permissionCalls.every(path=>path.includes('/permission?collab_type=')));

  for (const method of ['database.create','database.update','page.rename','page.updateBlock','row.update']) {
    await assert.rejects(service.handle(p,['previews',created.id,'call'],'POST',{
      method,args:{binding:'tasks',cells:{},rowId:page,revision:'1',title:'Changed',text:'Changed',blockId:'block'},
    }),{code:'worker_denied'});
  }
});

test('outbound pacers reject concurrent reservations and undeclared names',async()=>{
  const {makeWorkerPacer}=await import('./worker-pacer.js');
  let reserved=false;
  const pool={async query(sql,params) {
    if (sql.includes('INSERT INTO hambaft_workers.pacers')) {
      assert.equal(params[3],500);const rowCount=reserved ? 0 : 1;reserved=true;return {rowCount};
    }
    return {rows:[{ms:500}]};
  }};
  const pacer=makeWorkerPacer({pool}), def={id:worker,manifest:{pacers:{api:{origin:'https://example.com',intervalMs:500}}}};
  await pacer.reserve(p,def,'https://other.example.com');
  await pacer.reserve(p,def,'https://example.com');
  await assert.rejects(pacer.reserve(p,def,'https://example.com'),{code:'worker_rate_limited'});
  assert.deepEqual(await pacer.status(p,def,'api'),{retryAfterMs:500});
  await assert.rejects(pacer.status(p,def,'other'),{code:'worker_denied'});
});
