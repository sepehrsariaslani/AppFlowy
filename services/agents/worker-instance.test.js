import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';
import { placementScope } from './worker-placement.js';
import { executeExtended } from '../local-mcp/workspace-tools.js';

const p = { workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222',
  session:'33333333-3333-4333-8333-333333333333' };
const db = '44444444-4444-4444-8444-444444444444', id = '55555555-5555-4555-8555-555555555555';
const worker = '66666666-6666-4666-8666-666666666666';
function fixture(canRead = true, placement = 'view', canWrite = false) {
  const first = {name:'View',kind:'customView',entry:'index.ts',databases:{source:'read'},placements:['view','row'],rowAccess:'read'};
  const versions = [{version:1,manifest:first,bundle:'first'}];
  const row = {id,worker_id:worker,version:1,target_type:'database',target_id:db,bindings:{source:db},
    placement,configuration:{pages:{},properties:{}},follow_latest:true};
  let grant = placementScope(first,placement,row.bindings,row.configuration);
  const pool = {async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('SELECT * FROM hambaft_workers.instances')) return {rows:[{...row}]};
    if (sql.includes('SELECT d.*,v.version')) {
      const version = params[2] ?? versions.at(-1).version;
      const found = versions.find(v => v.version === version);
      return {rows:found ? [{...found,id:worker,kind:'customView',owner_id:'private-author',shared:false}] : []};
    }
    if (sql.includes('UPDATE hambaft_workers.instances SET version=')) {
      if (!row.follow_latest || row.version !== params[3]) return {rowCount:0};
      row.version = params[2]; return {rowCount:1};
    }
    if (sql.includes('SELECT 1 FROM hambaft_workers.instance_grants')) return {rowCount:grant === params[2] ? 1 : 0};
    if (sql.includes('INSERT INTO hambaft_workers.instance_grants')) { grant = params[2]; return {rowCount:1}; }
    throw new Error('Unexpected query: ' + sql);
  }};
  const auth = {workspace:async()=> 'token',token:async()=> 'token',cloud:async path => {
    if (path.startsWith('/api/workspace?')) return [{workspace_id:p.workspace,role:'Member'}];
    if (path.includes('/permission?')) return {object_id:db,collab_type:1,can_read:canRead,can_write:canWrite,governing_view_id:db};
    if (path.includes('/folder?')) return {view_id:db,is_locked:false};
    if (path.endsWith('/row')) return [];
    throw new Error('Unexpected Cloud call: ' + path);
  }};
  return { service:makeWorkers({pool,auth,vault:{},env:{}}),versions,row,first };
}
test('a reader can load a private definition through an authorized placement and follow compatible releases',async()=>{
  const f = fixture();
  f.versions.push({version:2,manifest:{...f.first,name:'Updated'},bundle:'second'});
  const asset = await f.service.handle(p,['instances',id],'GET');
  assert.equal(asset.bundle,'second');
  assert.equal(asset.context.viewer.id,p.user);
  assert.equal(f.row.version,2);
});
test('grants report the promoted instance version in the same request',async()=>{
  const f=fixture();
  f.versions.push({version:2,manifest:{...f.first,name:'Updated'},bundle:'second'});
  const grants=await f.service.handle(p,['instances',id,'grants'],'GET');
  assert.equal(f.row.version,2);
  assert.equal(grants.version,2);
  assert.equal(grants.instanceVersion,2);
  assert.equal(grants.latestVersion,2);
});
test('a scoped viewer still needs the host and bound resource permissions',async()=>{
  const f = fixture();
  const asset = await f.service.handle({...p,placementOnly:true},['instances',id],'GET');
  assert.equal(asset.bundle,'first');
  await assert.rejects(fixture(false).service.handle({...p,placementOnly:true},['instances',id],'GET'),
    {code:'PERMISSION_DENIED'});
});
test('a scoped viewer reaches the authorized database operation and cannot read missing rows',async()=>{
  const f = fixture();
  await assert.rejects(f.service.handle({...p,placementOnly:true},['instances',id,'call'],'POST',{
    method:'database.get',args:{binding:'source',rowId:'77777777-7777-4777-8777-777777777777'}
  }),{code:'RESOURCE_NOT_FOUND'});
});
test('opening a row checks that it belongs to the declared database binding',async()=>{
  const f = fixture();
  await assert.rejects(f.service.handle({...p,placementOnly:true},['instances',id,'call'],'POST',{
    method:'navigation.open',args:{resource:'row',binding:'source',rowId:'77777777-7777-4777-8777-777777777777'}
  }),{code:'RESOURCE_NOT_FOUND'});
});
test('resource-scoped execution rejects unrelated operations and denied resources',async()=>{
  const context = { workspaceId:p.workspace,userId:p.user,token:'token',workerPlacement:true,
    cloud:async () => ({object_id:db,collab_type:1,can_read:false}) };
  await assert.rejects(executeExtended('get_database_row',{
    database_id:db,row_id:'77777777-7777-4777-8777-777777777777'
  },context),{code:'PERMISSION_DENIED'});
  await assert.rejects(executeExtended('get_workspace_permissions',{},context),{code:'PERMISSION_DENIED'});
  await assert.rejects(executeExtended('get_database_row',{
    database_id:db,row_id:'77777777-7777-4777-8777-777777777777'
  },{...context,workerPlacement:false,cloud:async () => []}),{code:'PERMISSION_DENIED'});
});
test('row placements restrict operations to the current row and declared access',async()=>{
  const f = fixture(true,'row',true);
  const route = ['instances',id,'call'];
  await assert.rejects(f.service.handle(p,route,'POST',{method:'row.get',args:{}}),{code:'worker_denied'});
  await assert.rejects(f.service.handle(p,route,'POST',{
    method:'row.get',args:{},rowId:'77777777-7777-4777-8777-777777777777'
  }),{code:'RESOURCE_NOT_FOUND'});
  await assert.rejects(f.service.handle(p,route,'POST',{
    method:'row.update',args:{cells:{}},rowId:'77777777-7777-4777-8777-777777777777'
  }),{code:'worker_denied'});
  await assert.rejects(f.service.handle(p,route,'POST',{
    method:'page.rename',args:{binding:'other',title:'Changed'}
  }),{code:'worker_denied'});
});
test('increased permissions require fresh consent before code or calls are exposed',async()=>{
  const f = fixture();
  f.versions.push({version:2,manifest:{...f.first,databases:{source:'write'}},bundle:'second'});
  assert.equal((await f.service.handle(p,['instances',id,'grants'],'GET')).approved,false);
  await assert.rejects(f.service.handle(p,['instances',id],'GET'),{code:'worker_grant_required'});
  await f.service.handle(p,['instances',id,'grants'],'POST',{confirm:true});
  assert.equal((await f.service.handle(p,['instances',id],'GET')).bundle,'second');
  await assert.rejects(f.service.handle(p,['instances',id,'call'],'POST',{
    method:'database.create',args:{binding:'source',cells:{}}
  }),{code:'PERMISSION_DENIED'});
});
test('incompatible releases leave the last compatible version in place',async()=>{
  const f = fixture();
  f.versions.push({version:2,manifest:{...f.first,databases:{source:'read',other:'read'}},bundle:'second'});
  const grant = await f.service.handle(p,['instances',id,'grants'],'GET');
  assert.equal(grant.updateAvailable,true);
  assert.equal(grant.version,1);
  assert.equal((await f.service.handle(p,['instances',id],'GET')).bundle,'first');
});
test('using a shared component does not grant access to its source or management',async()=>{
  let sourceShared = false;
  const pool = {async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    if (sql.includes('SELECT d.*,v.version')) {
      const owner = 'another-author';
      if (params[4]) return {rows:[]};
      return {rows:[{id:worker,owner_id:owner,shared:true,source_shared:sourceShared,version:1,
        manifest:{name:'View'},files:{'index.ts':'source'}}]};
    }
    throw new Error('Unexpected query');
  }};
  const service = makeWorkers({pool,auth:{},vault:{},env:{}});
  await assert.rejects(service.handle(p,['definitions',worker],'GET'),{code:'worker_denied'});
  await assert.rejects(service.handle(p,['definitions',worker,'share-source'],'POST',{shared:true}),{code:'worker_missing'});
  sourceShared = true;
  const result = await service.handle(p,['definitions',worker],'GET');
  assert.equal(result.canManage,false);
  assert.equal(result.files['index.ts'],'source');
});
