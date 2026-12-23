import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkerPageActions } from './worker-page-actions.js';
import { validatePackage } from '../workers/sdk/contract.js';
import { placementScope } from './worker-placement.js';

const id='11111111-1111-4111-8111-111111111111';
const child='22222222-2222-4222-8222-222222222222';
const key='33333333-3333-4333-8333-333333333333';
const p={workspace:'44444444-4444-4444-8444-444444444444',user:'55555555-5555-4555-8555-555555555555'};
const manifest={pages:{guide:'write'},pageActions:{guide:['insert','archive']}};
const configuration={pages:{guide:id}};
function fixture(reserve=async()=>{}) {
  const rows=new Map(), calls=[];
  let view={view_id:id,name:'Guide',is_locked:false,access_level:30,version:1};
  let trashed=false, allowed=true, failCreate=false;
  const pool={async query(sql,params) {
    if (sql.includes('INSERT INTO')) {
      const k=params.slice(0,3).join(':');
      if (rows.has(k)) return {rowCount:0,rows:[]};
      rows.set(k,{request_hash:params[3],result:{state:'pending'}}); return {rowCount:1};
    }
    const row=rows.get(params.slice(0,3).join(':'));
    if (sql.includes('SELECT request_hash')) return {rows:row?[row]:[]};
    if (sql.includes('DELETE FROM')) {
      if (row?.request_hash===params[3] && row.result.state==='pending') rows.delete(params.slice(0,3).join(':'));
      return {rowCount:1};
    }
    if (sql.includes('UPDATE')) {
      if (!row || row.request_hash!==params[3]) return {rowCount:0};
      row.result=JSON.parse(params[4]); return {rowCount:1};
    }
    throw new Error('unexpected query');
  }};
  const access=async()=>{if (!allowed) throw new Error('denied'); return 'token';};
  const target=async(_p,type,page,write)=>{assert.equal(type,'page');assert.equal(page,id);assert.equal(write,true);
    if (!allowed || view.is_locked) throw new Error('denied');};
  const cloud=async(path,_token,options={})=>{
    calls.push({path,options});
    if (path.includes('/folder?')) return {...view};
    if (path.endsWith('/trash')) return {views:trashed?[{...view}]:[]};
    if (path.includes('/permission?')) return {object_id:id,collab_type:0,can_read:allowed,can_write:allowed};
    if (path.endsWith('/page-view')) { if (failCreate) throw new Error('timeout'); return {view_id:child}; }
    if (path.endsWith('/move-to-trash')) {trashed=true;return;}
    if (path.endsWith('/restore-from-trash')) {trashed=false;return;}
    throw new Error('unexpected cloud request');
  };
  const run=makeWorkerPageActions({pool,access,cloud,target,budgets:{reserve}});
  return {run:(method,args,confirmed=false,scope=manifest)=>run(p,scope,configuration,method,args,confirmed),calls,
    change:()=>{view={...view,version:view.version+1};},lock:()=>{view.is_locked=true;},
    revoke:()=>{allowed=false;},failCreate:()=>{failCreate=true;},isTrashed:()=>trashed};
}

test('create requires the separate grant and replays only the same durable request',async()=>{
  const f=fixture(), args={binding:'guide',title:' Child ',requestId:key};
  await assert.rejects(f.run('page.create',args,false,{pages:manifest.pages}),{code:'worker_denied'});
  const page=await f.run('page.create',args);
  assert.deepEqual(page,{id:child,name:'Child',icon:null});
  assert.deepEqual(await f.run('page.create',args),page);
  await assert.rejects(f.run('page.create',{...args,title:'Other'}),{code:'worker_conflict'});
  assert.equal(f.calls.filter(c=>c.path.endsWith('/page-view')).length,1);
});

test('an ambiguous create is never retried and locked or revoked pages cannot be changed',async()=>{
  const f=fixture(),args={binding:'guide',title:'Child',requestId:key};
  f.failCreate();
  await assert.rejects(f.run('page.create',args),{code:'worker_operation_uncertain'});
  await assert.rejects(f.run('page.create',args),{code:'worker_operation_uncertain'});
  assert.equal(f.calls.filter(c=>c.path.endsWith('/page-view')).length,1);
  f.lock(); await assert.rejects(f.run('page.archivePreview',{binding:'guide'}));
  f.revoke(); await assert.rejects(f.run('page.create',args));
});

test('archive and restore require a fresh preview and confirmation',async()=>{
  const f=fixture(), binding='guide';
  let preview=await f.run('page.archivePreview',{binding});
  await assert.rejects(f.run('page.archive',{binding,revision:preview.revision}),{code:'worker_conflict'});
  f.change();
  await assert.rejects(f.run('page.archive',{binding,revision:preview.revision},true),{code:'worker_conflict'});
  preview=await f.run('page.archivePreview',{binding});
  assert.deepEqual(await f.run('page.archive',{binding,revision:preview.revision},true),{id,archived:true});
  assert.equal(f.isTrashed(),true);
  preview=await f.run('page.restorePreview',{binding});
  assert.deepEqual(await f.run('page.restore',{binding,revision:preview.revision},true),{id,archived:false});
  assert.equal(f.isTrashed(),false);
  await assert.rejects(f.run('page.restorePreview',{binding}),{code:'worker_denied'});
});

test('exhausted mutation budgets never send a Cloud write',async()=>{
  let limited=true;
  const f=fixture(async()=>{if (limited) throw new Error('rate_limited');});
  await assert.rejects(f.run('page.create',{binding:'guide',title:'Child',requestId:key}),/rate_limited/);
  const preview=await f.run('page.archivePreview',{binding:'guide'});
  await assert.rejects(f.run('page.archive',{binding:'guide',revision:preview.revision},true),/rate_limited/);
  assert.ok(f.calls.every(c=>c.options.method!=='POST'));
  limited=false;
  const args={binding:'guide',title:'Child',requestId:key};
  const created=await f.run('page.create',args);
  limited=true;
  assert.deepEqual(await f.run('page.create',args),created);
});

test('page action declarations are validated and change the consent scope',()=>{
  const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.ts',databases:{},...manifest},files:{'index.ts':'export default () => null'}};
  const validated=validatePackage(pkg).manifest;
  assert.deepEqual(validated.pageActions,manifest.pageActions);
  assert.notEqual(placementScope(validated,'page',{},configuration),placementScope({...validated,pageActions:undefined},'page',{},configuration));
  for (const actions of [['insert','insert'],['unknown'],[]])
    assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pageActions:{guide:actions}}}));
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pages:{guide:'read'}}}));
});
