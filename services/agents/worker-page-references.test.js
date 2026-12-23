import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkerPageReferences } from './worker-page-references.js';
import { makeWorkerPageActions } from './worker-page-actions.js';
import { validatePackage } from '../workers/sdk/contract.js';
import { pages } from '../workers/sdk/index.js';

const root='11111111-1111-4111-8111-111111111111', child='22222222-2222-4222-8222-222222222222';
const leaf='33333333-3333-4333-8333-333333333333', other='44444444-4444-4444-8444-444444444444';
const p={workspace:'55555555-5555-4555-8555-555555555555'};
const configuration={pages:{guide:root}};
const manifest={pages:{guide:'write'},pageActions:{guide:['descendants','editDescendants']}};

function fixture() {
  const views=new Map([[root,{view_id:root}],[child,{view_id:child,parent_view_id:root}],
    [leaf,{view_id:leaf,parent_view_id:child}],[other,{view_id:other}]]);
  const denied=new Set(), calls=[];
  const target=async (_p,_type,id,write)=>{calls.push({id,write}); if (denied.has(id)) throw Error('revoked');};
  const cloud=async path=>views.get(new URLSearchParams(path.split('?')[1]).get('root_view_id'));
  const resolve=makeWorkerPageReferences({access:async()=> 'token',cloud,target});
  return {resolve:(id,write=false,m=manifest)=>resolve(p,m,configuration,'guide',id,write),views,denied,calls};
}

test('references require explicit grants and access to every ancestor',async()=>{
  const f=fixture();
  assert.equal(await f.resolve(leaf,true),leaf);
  assert.deepEqual(f.calls,[{id:leaf,write:true},{id:child,write:false},{id:root,write:true}]);
  await assert.rejects(f.resolve(other),{code:'worker_denied'});
  await assert.rejects(f.resolve(leaf,true,{pages:{guide:'write'},pageActions:{guide:['descendants']}}),{code:'worker_denied'});
  await assert.rejects(f.resolve(leaf,false,{pages:{guide:'read'}}),{code:'worker_denied'});
  f.denied.add(child);
  await assert.rejects(f.resolve(leaf),/revoked/);
});

test('cycles, locked ancestors and malformed IDs fail closed',async()=>{
  const f=fixture();
  f.views.get(child).is_locked=true;
  await assert.rejects(f.resolve(leaf,true),{code:'worker_denied'});
  assert.equal(await f.resolve(leaf),leaf);
  f.views.get(child).parent_view_id=leaf;
  await assert.rejects(f.resolve(leaf),{code:'worker_denied'});
  await assert.rejects(f.resolve('invalid'),{code:'worker_denied'});
});

test('read bindings cannot grant edits and edit grants require descendant reads',()=>{
  const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.ts',databases:{},...manifest},files:{'index.ts':'export default () => null'}};
  assert.deepEqual(validatePackage(pkg).manifest.pageActions,manifest.pageActions);
  assert.doesNotThrow(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pages:{guide:'read'},pageActions:{guide:['descendants']}}}));
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pages:{guide:'read'}}}));
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,pageActions:{guide:['editDescendants']}}}));
});

test('SDK references preserve the binding and page ID for every operation',async()=>{
  const calls=[];
  globalThis.__hambaftWorkerBridge=async (method,args)=>{calls.push({method,args});return {};};
  try {
    const ref=pages.byId('guide',leaf);
    await ref.get(); await ref.content(); await ref.rename('Title'); await ref.updateBlock('block','text','rev');
    await ref.createChild('Child',other);
    await ref.archive(); await ref.restore();
    assert.deepEqual(calls.map(c=>c.method),['page.get','page.content','page.rename','page.updateBlock','page.create',
      'page.archive','page.restore']);
    assert.ok(calls.every(c=>c.args.binding==='guide' && c.args.pageId===leaf));
  } finally { delete globalThis.__hambaftWorkerBridge; }
});

test('nested archive and restore verify the current trash entry and every ancestor',async()=>{
  const views=new Map([[root,{view_id:root}],[child,{view_id:child,parent_view_id:root}],
    [leaf,{view_id:leaf,parent_view_id:child,name:'Leaf'}],[other,{view_id:other}]]);
  let trashed=false,canWrite=true;
  const writes=[];
  const cloud=async(path,_token,options={})=>{
    if (path.includes('/folder?')) {
      const id=new URLSearchParams(path.split('?')[1]).get('root_view_id');
      if (trashed && id===leaf) throw Error('trashed view is absent from folder');
      return views.get(id);
    }
    if (path.endsWith('/trash')) return {views:trashed?[views.get(leaf)]:[]};
    if (path.includes('/permission?')) return {object_id:leaf,collab_type:0,can_read:true,can_write:canWrite};
    if (path.endsWith('/move-to-trash')) {writes.push(path);trashed=true;return;}
    if (path.endsWith('/restore-from-trash')) {writes.push(path);trashed=false;return;}
    throw Error('unexpected request');
  };
  const access=async()=> 'token', target=async (_p,_type,id,write)=>{
    if (write && views.get(id)?.is_locked) throw Error('locked');
  };
  const references=makeWorkerPageReferences({access,cloud,target});
  const run=makeWorkerPageActions({access,cloud,target,references,budgets:{reserve:async()=>{}}});
  const scope={pages:{guide:'write'},pageActions:{guide:['archive','descendants','editDescendants']}};
  const args={binding:'guide',pageId:leaf};
  let preview=await run(p,scope,configuration,'page.archivePreview',args);
  await run(p,scope,configuration,'page.archive',{...args,revision:preview.revision},true);
  preview=await run(p,scope,configuration,'page.restorePreview',args);
  canWrite=false;
  await assert.rejects(run(p,scope,configuration,'page.restore',{...args,revision:preview.revision},true),
    {code:'worker_denied'});
  canWrite=true;views.get(child).is_locked=true;
  await assert.rejects(run(p,scope,configuration,'page.restore',{...args,revision:preview.revision},true),
    /locked|worker_denied/);
  views.get(child).is_locked=false;
  await run(p,scope,configuration,'page.restore',{...args,revision:preview.revision},true);
  assert.equal(writes.length,2);
  await assert.rejects(run(p,scope,configuration,'page.archivePreview',{...args,pageId:other}),{code:'worker_denied'});
  await assert.rejects(run(p,{...scope,pageActions:{guide:['archive','descendants']}},configuration,
    'page.archivePreview',args),{code:'worker_denied'});
});

test('creating under a reference checks the parent scope before sending a write',async()=>{
  const views=new Map([[root,{view_id:root}],[child,{view_id:child,parent_view_id:root}],[other,{view_id:other}]]);
  const writes=[];
  const cloud=async (path,_token,options={})=>{
    if (path.includes('/folder?')) return views.get(new URLSearchParams(path.split('?')[1]).get('root_view_id'));
    if (path.endsWith('/page-view')) {writes.push(options.body); return {view_id:leaf};}
    throw Error('unexpected request');
  };
  const access=async()=> 'token', target=async()=>{};
  const references=makeWorkerPageReferences({access,cloud,target});
  const pool={query:async sql=>({rowCount:1})};
  const run=makeWorkerPageActions({pool,access,cloud,target,references,budgets:{reserve:async()=>{}}});
  const scope={pages:{guide:'write'},pageActions:{guide:['insert','descendants','editDescendants']}};
  const args={binding:'guide',pageId:child,title:'New',requestId:leaf};
  assert.equal((await run(p,scope,configuration,'page.create',args)).id,leaf);
  assert.equal(writes[0].parent_view_id,child);
  await assert.rejects(run(p,scope,configuration,'page.create',{...args,pageId:other}),{code:'worker_denied'});
  assert.equal(writes.length,1);
});
