import test from 'node:test';
import assert from 'node:assert/strict';
import { externalWorkerUrl, workerUsers } from './worker-users.js';
import { placementScope } from './worker-placement.js';
import { makeWorkers } from './workers.js';
import { workerAvatar } from './worker-http.js';
import { validatePackage } from '../workers/sdk/contract.js';

const viewer='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const p={user:viewer,workspace:'33333333-3333-4333-8333-333333333333'};
const people=[{person_id:viewer,name:'مریم',email:'m@example.com',invited:false},
  {person_id:other,name:'علی',email:'a@example.com',avatar_url:'https://example.com/a.png',invited:false},
  {person_id:'44444444-4444-4444-8444-444444444444',name:'Invited',invited:true}];
const cloud=async path=>path==='/api/user/profile' ? {uuid:viewer,name:'مریم',email:'m@example.com'} : {persons:people};
const access=async()=> 'token';
const run=(manifest,method,args)=>workerUsers(p,access,cloud,manifest,method,args);

test('user profiles require explicit scope and email consent',async()=>{
  await assert.rejects(run({},'user.get',{userId:'current'}),{code:'worker_denied'});
  const viewerGrant={users:{scope:'viewer'}};
  assert.deepEqual(await run(viewerGrant,'user.get',{userId:'current'}),{id:viewer,name:'مریم',avatarUrl:null});
  await assert.rejects(run(viewerGrant,'user.get',{userId:other}),{code:'worker_denied'});
  await assert.rejects(run(viewerGrant,'user.get',{userId:viewer,includeEmail:true}),{code:'worker_denied'});
  await assert.rejects(run(viewerGrant,'user.list',{}),{code:'worker_denied'});
  const grant={users:{scope:'workspace',email:true}};
  assert.equal((await run(grant,'user.get',{userId:other,includeEmail:true})).email,'a@example.com');
  await assert.rejects(run(grant,'user.get',{userId:people[2].person_id}),{code:'worker_denied'});
  const first=await run(grant,'user.list',{limit:1});
  assert.equal(first.hasMore,true);assert.equal(first.users[0].email,undefined);
  const last=await run(grant,'user.list',{limit:1,cursor:first.nextCursor,includeEmail:true});
  assert.equal(last.hasMore,false);assert.equal(last.users[0].id,other);
  await assert.rejects(run(grant,'user.list',{cursor:'invalid'}),{code:'invalid_worker'});
});

test('external links require an exact declared HTTPS origin',()=>{
  const origins=['https://example.com'];
  assert.deepEqual(externalWorkerUrl('https://example.com/a',origins),{type:'external',url:'https://example.com/a'});
  for (const url of ['http://example.com','https://user@example.com','javascript:alert(1)','x'.repeat(2049)])
    assert.equal(externalWorkerUrl(url,origins).error.code,'invalid_url');
  for (const url of ['https://example.com.evil.test/','https://example.com:8443/'])
    assert.equal(externalWorkerUrl(url,origins).error.code,'grant_required');
});

test('workspace membership is checked before reading any profile',async()=>{
  const noMembership=async()=>{throw new Error('not a member');};
  const noCloud=async()=>{throw new Error('cloud must not be called');};
  for (const [method,args] of [['user.get',{userId:'current'}],['user.list',{}]])
    await assert.rejects(workerUsers({...p,placementOnly:true},noMembership,noCloud,
      {users:{scope:'workspace'}},method,args),/not a member/);
  const withAvatar=async()=>({uuid:viewer,name:'مریم',metadata:{icon_url:'https://example.com/avatar.png'}});
  assert.equal((await workerUsers(p,access,withAvatar,{users:{scope:'viewer'}},'user.get',{userId:'current'})).avatarUrl,
    'https://example.com/avatar.png');
});

test('declared profile and navigation grants change the placement consent scope',()=>{
  const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.ts'},files:{'index.ts':'export default () => null'}};
  const base=validatePackage(pkg).manifest;
  const extended=validatePackage({...pkg,manifest:{...pkg.manifest,users:{scope:'workspace',email:true},
    navigationOrigins:['https://example.com']}}).manifest;
  assert.notEqual(placementScope(base,'page',{},{}),placementScope(extended,'page',{},{}));
  for (const patch of [{users:{scope:'all'}},{navigationOrigins:['http://example.com']},
    {navigationOrigins:['https://example.com','https://example.com']},{kind:'tool',users:{scope:'viewer'}}])
    assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,...patch}}));
});

test('draft previews require explicit profile consent before accessing resources',async()=>{
  const service=makeWorkers({pool:{query:async()=>({rows:[]})},auth:{},vault:{},env:{}});
  const packageValue={manifest:{name:'Page',kind:'customPage',entry:'index.ts',users:{scope:'viewer'}},
    files:{'index.ts':'export default () => null'}};
  await assert.rejects(service.handle(p,['previews'],'POST',{package:packageValue}),{code:'worker_denied'});
});

test('avatar images are bounded, checked and never fetched from local addresses',async()=>{
  const png=Buffer.from('89504e470d0a1a0a00000000','hex');
  const image=(body,mime)=>new Response(body,{headers:{'content-type':mime}});
  const fetchImage=async()=>image(png,'image/png');
  assert.equal(await workerAvatar('https://example.com/avatar',{fetchImpl:fetchImage}),'data:image/png;base64,'+png.toString('base64'));
  assert.equal(await workerAvatar('https://example.com/avatar',{fetchImpl:async()=>image('<svg/>','image/svg+xml')}),null);
  assert.equal(await workerAvatar('https://example.com/avatar',{fetchImpl:async()=>image(Buffer.alloc(300000),'image/png')}),null);
  let fetched=false;
  assert.equal(await workerAvatar('https://127.0.0.1/avatar',{fetchImpl:async()=>{fetched=true;}}),null);
  assert.equal(fetched,false);
});
