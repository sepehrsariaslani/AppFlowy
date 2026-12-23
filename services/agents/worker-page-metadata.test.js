import test from 'node:test';
import assert from 'node:assert/strict';
import { pageSnapshot, updateWorkerPageMetadata } from './worker-page-metadata.js';
import { makeWorkerPageActions } from './worker-page-actions.js';
import { validatePackage } from '../workers/sdk/contract.js';
import { pages } from '../workers/sdk/index.js';

const id='11111111-1111-4111-8111-111111111111';
const p={workspace:'22222222-2222-4222-8222-222222222222'};
function fixture({legacy=false,failIcon=false,changeOnLegacy=false}={}) {
  let view={view_id:id,name:'Guide',parent_view_id:'parent',icon:{ty:0,value:'🌱'},is_locked:false,
    extra:JSON.stringify({other:'keep',cover:{type:'none',value:''}}),version:1};
  const calls=[],checks=[],charges=[];
  const cloud=async(path,_token,options={})=>{
    if (path.endsWith('/page-view/'+id)) return {view:{...view}};
    calls.push({path,body:options.body});
    if (path.endsWith('/update-extra-if-unchanged')) {
      if (legacy) {
        if (changeOnLegacy) view={...view,version:view.version+1};
        throw Object.assign(Error('route missing'),{code:'worker_metadata_route_unavailable'});
      }
      assert.deepEqual(options.body.expected_extra,JSON.parse(view.extra));
      view={...view,extra:JSON.stringify(options.body.extra),version:view.version+1};return;
    }
    if (path.endsWith('/update-extra')) {
      view={...view,extra:options.body.extra,version:view.version+1};return;
    }
    if (path.endsWith('/update-icon')) {
      if (failIcon) throw Error('timeout');
      view={...view,icon:options.body.icon,version:view.version+1};return;
    }
    throw Error('unexpected path');
  };
  const target=async(_p,type,page,write)=>{checks.push({type,page,write});};
  const budgets={reserve:async(_workspace,requests)=>{charges.push(...requests);}};
  const update=(changes,revision=pageSnapshot(view).revision)=>updateWorkerPageMetadata({
    p,id,changes,revision,token:'token',cloud,target,budgets});
  return {update,cloud,target,budgets,calls,checks,charges,get view(){return view;}};
}

test('metadata updates preserve other settings and return a verified revision',async()=>{
  const f=fixture(), before=pageSnapshot(f.view);
  const saved=await f.update({icon:{type:'emoji',value:'🧭'},
    cover:{type:'image',url:'https://example.com/cover.jpg',position:0.75}},before.revision);
  assert.deepEqual(saved.icon,{ty:0,value:'🧭'});
  assert.deepEqual(saved.cover,{type:'custom',value:'https://example.com/cover.jpg',offset:0.5});
  assert.equal(JSON.parse(f.view.extra).other,'keep');
  assert.notEqual(saved.revision,before.revision);
  assert.equal(f.charges.length,2);
  assert.ok(f.checks.every(c=>c.type==='page' && c.page===id && c.write));
  await assert.rejects(f.update({icon:null},before.revision),{code:'worker_conflict'});
  await f.update({icon:null,cover:null});
  assert.deepEqual(f.view.icon,{ty:0,value:''});
  assert.deepEqual(JSON.parse(f.view.extra).cover,{type:'none',value:''});
});

test('invalid input, permissions and stale revisions fail before writing',async()=>{
  const f=fixture();
  for (const changes of [{},{icon:{type:'image',url:'http://example.com/i'}},{cover:{type:'image',url:'https://u:p@example.com/i'}},
    {icon:{type:'emoji',value:'not an emoji'}},{cover:null,unknown:true},{icon:{type:'icon',value:'unknown/no-icon'}}])
    await assert.rejects(f.update(changes),{code:'invalid_worker'});
  await assert.rejects(f.update({icon:null},'0'.repeat(64)),{code:'worker_conflict'});
  const args={p,id,changes:{icon:null},revision:pageSnapshot(f.view).revision,token:'token',cloud:f.cloud,
    target:async()=>{throw Error('revoked');},budgets:f.budgets};
  await assert.rejects(updateWorkerPageMetadata(args),/revoked/);
  assert.equal(f.calls.length,0);
});

test('legacy fallback rechecks the revision and partial writes report uncertainty',async()=>{
  const old=fixture({legacy:true});
  await old.update({cover:{type:'image',url:'https://example.com/a'}});
  assert.equal(old.calls.filter(c=>c.path.endsWith('/update-extra')).length,1);
  const changed=fixture({legacy:true,changeOnLegacy:true});
  await assert.rejects(changed.update({cover:{type:'image',url:'https://example.com/a'}}),{code:'worker_conflict'});
  assert.equal(changed.calls.filter(c=>c.path.endsWith('/update-extra')).length,0);
  const partial=fixture({failIcon:true});
  await assert.rejects(partial.update({cover:{type:'image',url:'https://example.com/a'},
    icon:{type:'emoji',value:'🌍'}}),{code:'worker_operation_uncertain'});
});

test('metadata requires a distinct grant and the SDK preserves scope',async()=>{
  const f=fixture(),configuration={pages:{guide:id}},manifest={pages:{guide:'write'},pageActions:{guide:['metadata']}};
  const run=makeWorkerPageActions({access:async()=> 'token',cloud:f.cloud,target:f.target,budgets:f.budgets});
  const args={binding:'guide',changes:{icon:null},revision:pageSnapshot(f.view).revision};
  await assert.rejects(run(p,{pages:{guide:'write'}},configuration,'page.metadata',args),{code:'worker_denied'});
  assert.equal((await run(p,manifest,configuration,'page.metadata',args)).id,id);
  const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.ts',databases:{},...manifest},files:{'index.ts':'export default () => null'}};
  assert.deepEqual(validatePackage(pkg).manifest.pageActions,manifest.pageActions);
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pages:{guide:'read'}}}));
  const calls=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{calls.push({method,args});return {};};
  try {
    await pages.updateMetadata('guide',{icon:null},args.revision);
    await pages.byId('guide',id).updateMetadata({cover:null},args.revision);
    assert.deepEqual(calls.map(c=>c.method),['page.metadata','page.metadata']);
    assert.equal(calls[1].args.pageId,id);
  } finally {delete globalThis.__hambaftWorkerBridge;}
});
