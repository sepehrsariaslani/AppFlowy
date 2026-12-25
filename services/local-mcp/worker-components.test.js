import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { componentDefinitions, executeComponentTool, isComponentTool } from './worker-components.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';
import { compactToolDefinitions } from './compact-tools.js';
import { validateSchema } from './workspace-tools.js';

const ws='12345678-1234-4234-8234-123456789abc';
const page='12345678-1234-4234-8234-123456789aaa';
const db='12345678-1234-4234-8234-123456789bbb';
const view='12345678-1234-4234-8234-123456789ccc';
const worker='12345678-1234-4234-8234-123456789ddd';
const instance='12345678-1234-4234-8234-123456789eee';
const preview='12345678-1234-4234-8234-123456789fff';
const key='12345678-1234-4234-8234-123456789001';
const pkg={manifest:{name:'ماتریس',kind:'customView',placements:['view'],databases:{source:'write'},pages:{},properties:{}},
  files:{'index.tsx':'export default function View() {}'}};

function fixture() {
  const doc=new Y.Doc(), document=new Y.Map(), blocks=new Y.Map(), meta=new Y.Map(), children=new Y.Map(), texts=new Y.Map();
  doc.getMap('data').set('document',document);
  document.set('page_id','root'); document.set('blocks',blocks); document.set('meta',meta);
  meta.set('children_map',children); meta.set('text_map',texts);
  const root=new Y.Map();
  root.set('id','root'); root.set('ty','page'); root.set('children','root');
  blocks.set('root',root); children.set('root',new Y.Array());
  let instanceId=instance, writable=true, locked=false, legacy=false, extra={keep:'value'}, writes=0, calls=[];
  const cloud=async (path,token,options={})=>{
    assert.equal(token,'access-token');
    if (path.includes('/folder?')) {
      const id=new URLSearchParams(path.split('?')[1]).get('root_view_id');
      return {view_id:id,is_locked:locked};
    }
    const permission=path.match(/\/collab\/([^/]+)\/permission\?collab_type=(\d)/);
    if (permission) return {object_id:permission[1],collab_type:Number(permission[2]),can_read:true,can_write:writable,governing_view_id:view};
    if (path.endsWith('/database')) return [{id:db,views:[{view_id:view}]}];
    if (path.endsWith('/update-extra-if-unchanged')) {
      if (legacy) throw Object.assign(new Error('missing'),{upstreamStatus:404});
      assert.deepEqual(options.body.expected_extra,extra);
      extra=options.body.extra; writes++; return {};
    }
    if (path.endsWith('/update-extra')) { extra=JSON.parse(options.body.extra); writes++; return {}; }
    if (path.includes('/page-view/')) return {view_id:view,extra:structuredClone(extra),is_locked:locked};
    if (path.endsWith('/web-update')) { Y.applyUpdate(doc,Uint8Array.from(options.body.doc_state)); writes++; return {}; }
    if (path.includes('/collab/' + page + '?')) return {object_id:page,version:0,doc_state:Array.from(Y.encodeStateAsUpdate(doc))};
    throw new Error('Unexpected cloud request ' + path);
  };
  const fetchImpl=async (url,options)=>{
    const path=new URL(url).pathname.split('/').slice(4).join('/');
    const body=options.body ? JSON.parse(options.body) : undefined;
    calls.push({path,method:options.method,body});
    assert.equal(options.headers.authorization,'Bearer access-token');
    let value;
    if (path==='models') value=[{id:'model',isDefault:true}];
    else if (path==='worker-generation') value=pkg;
    else if (path==='workers/previews' && options.method==='POST') value={id:preview};
    else if (path==='workers/previews/' + preview) value={name:'ماتریس',kind:'customView',bundle:'secret source',
      context:{placement:'view',target:{type:'database',id:db}}};
    else if (path==='workers/previews/' + preview + '/call') value=[{id:'row'}];
    else if (path==='workers/definitions' && options.method==='GET') value=[
      {id:worker,current_version:1,kind:'customView',manifest:pkg.manifest}];
    else if (path==='workers/definitions/' + worker && options.method==='GET') value={...pkg,id:worker,version:1,canManage:true,projectId:null};
    else if (path==='workers/definitions' || path==='workers/definitions/' + worker) value={id:worker,version:options.method==='PUT' ? 2 : 1,digest:'abc'};
    else if (path==='workers/instances') value={id:instanceId};
    else if (path==='workers/instances/' + instance + '/grants') value={approved:true};
    else if (path==='workers/instances/' + instance + '/call') value={ok:true};
    else throw new Error('Unexpected agent request ' + path);
    return new Response(JSON.stringify(value),{status:200});
  };
  const context={workspaceId:ws,userId:'owner',token:'access-token',cloud,origin:'https://app.hambaft.ir',agentsUrl:'http://hambaft_agents:8030'};
  return {context,fetchImpl,doc,blocks,children,calls,writes:()=>writes,extra:()=>extra,
    setInstance:value=>{instanceId=value;},deny:()=>{writable=false;},lock:()=>{locked=true;},legacy:()=>{legacy=true;},
    run:(name,args,ctx=context)=>executeComponentTool(name,args,ctx,fetchImpl)};
}

test('component tools have discoverable schemas in both MCP profiles',()=>{
  const compact=compactToolDefinitions(componentDefinitions);
  for (const spec of componentDefinitions) {
    assert.ok(isComponentTool(spec.name));
    assert.ok(MANAGEMENT_TOOLS.includes(spec.name));
    assert.ok(compact.operations.has(spec.name));
  }
  assert.throws(()=>validateSchema(componentDefinitions[0].inputSchema,{prompt:'x',kind:'customView',placement:'view',package:{}}));
});

test('generates private drafts, previews without exposing source, and publishes revisions in place',async()=>{
  const f=fixture();
  try {
    const draft=await f.run('generate_worker_component',{prompt:'ماتریس',kind:'customView',placement:'view',database_id:db});
    assert.equal(draft.name,'ماتریس'); assert.equal(draft.files,undefined); assert.equal(draft.package,undefined);
    await assert.rejects(f.run('get_worker_draft',{id:draft.draft_id},{...f.context,userId:'other'}),{code:'RESOURCE_NOT_FOUND'});
    const storedDraft=await f.run('get_worker_draft',{id:draft.draft_id});
    const {expires_in_seconds:initialExpiry,...initialMetadata}=Object.fromEntries(Object.entries(draft).filter(([k])=>k!=='model'));
    const {expires_in_seconds:storedExpiry,...storedMetadata}=storedDraft;
    assert.ok(initialExpiry>0 && initialExpiry<=1800);
    assert.ok(storedExpiry>0 && storedExpiry<=initialExpiry && storedExpiry>=initialExpiry-2);
    assert.deepEqual(storedMetadata,initialMetadata);
    const result=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    assert.equal(new URL(result.preview_url).searchParams.get('workerPreview'),preview);
    assert.equal(result.read_only,true);
    assert.equal((await f.run('get_worker_preview',{id:preview})).bundle,undefined);
    await assert.rejects(f.run('call_worker_preview',{id:preview,method:'database.update',arguments:{}}),{code:'VALIDATION_ERROR'});
    assert.deepEqual(await f.run('call_worker_preview',{id:preview,method:'database.query',arguments:{}}),[{id:'row'}]);
    const edit=await f.run('generate_worker_component',{prompt:'رنگ را تغییر بده',kind:'customView',placement:'view',worker_id:worker});
    assert.equal(edit.worker_id,worker); assert.equal(edit.version,1);
    await assert.rejects(f.run('publish_worker_component',{draft_id:edit.draft_id,idempotency_key:key,confirm:false}),{code:'VALIDATION_ERROR'});
    assert.equal((await f.run('publish_worker_component',{draft_id:edit.draft_id,idempotency_key:key,confirm:true})).version,2);
    assert.equal(f.calls.at(-1).method,'PUT'); assert.equal(f.calls.at(-1).body.expectedVersion,1);
    assert.deepEqual(f.calls.find(c=>c.path==='worker-generation' && c.body.package)?.body.package,pkg);
  } finally {f.doc.destroy();}
});

test('installs, replaces and removes native blocks using revision and permission checks',async()=>{
  const f=fixture(), loc={placement:'block',target_id:page};
  try {
    const initial=await f.run('get_worker_component_location',loc);
    const args={...loc,worker_id:worker,version:1,bindings:{},expected_revision:initial.revision,idempotency_key:key,confirm:true};
    await assert.rejects(f.run('install_worker_component',{...args,confirm:false}),{code:'VALIDATION_ERROR'});
    const installed=await f.run('install_worker_component',args);
    assert.equal(f.blocks.get(installed.block_id).get('ty'),'html_embed');
    assert.equal(JSON.parse(f.blocks.get(installed.block_id).get('data')).hambaftWorkerBlock.instanceId,instance);
    await assert.rejects(f.run('install_worker_component',args),{code:'VERSION_CONFLICT'});
    const next=await f.run('get_worker_component_location',loc);
    assert.deepEqual(next.blocks,[{block_id:installed.block_id,instance_id:instance}]);
    f.setInstance(preview);
    await f.run('install_worker_component',{...args,expected_revision:next.revision,block_id:installed.block_id,replace:true});
    assert.equal(JSON.parse(f.blocks.get(installed.block_id).get('data')).hambaftWorkerBlock.instanceId,preview);
    const current=await f.run('get_worker_component_location',loc);
    await f.run('remove_worker_component',{...loc,block_id:installed.block_id,expected_revision:current.revision,confirm:true});
    assert.deepEqual(f.children.get('root').toArray(),[]);
    f.deny();
    await assert.rejects(f.run('install_worker_component',args),{code:'PERMISSION_DENIED'});
    assert.equal(f.writes(),3);
  } finally {f.doc.destroy();}
});

test('view installation preserves metadata and checks host ownership, locks and legacy conflicts',async()=>{
  const f=fixture(), loc={placement:'view',target_id:db,view_id:view};
  try {
    const initial=await f.run('get_worker_component_location',loc);
    const args={...loc,worker_id:worker,version:1,bindings:{source:db},expected_revision:initial.revision,idempotency_key:key,confirm:true};
    await assert.rejects(f.run('get_worker_component_location',{...loc,view_id:page}),{code:'PERMISSION_DENIED'});
    f.legacy();
    await f.run('install_worker_component',args);
    assert.deepEqual(f.extra(),{keep:'value',hambaft_worker_view_v1:{instanceId:instance}});
    const current=await f.run('get_worker_component_location',loc);
    await assert.rejects(f.run('install_worker_component',{...args,expected_revision:current.revision}),{code:'VALIDATION_ERROR'});
    await f.run('remove_worker_component',{...loc,expected_revision:current.revision,confirm:true});
    assert.deepEqual(f.extra(),{keep:'value'});
    f.lock();
    await assert.rejects(f.run('install_worker_component',args),{code:'PERMISSION_DENIED'});
  } finally {f.doc.destroy();}
});

test('reports only safe build diagnostics for revising a draft',async()=>{
  const f=fixture();
  const fetchWithFailure=diagnostic=>async (url,options)=>{
    if (new URL(url).pathname.endsWith('/workers/previews'))
      return new Response(JSON.stringify({error:'worker_build_failed',diagnostic}),{status:422});
    return f.fetchImpl(url,options);
  };
  try {
    const draft=await f.run('generate_worker_component',{prompt:'ماتریس',kind:'customView',placement:'view'});
    const args={draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}};
    await assert.rejects(executeComponentTool('preview_worker_component',args,f.context,fetchWithFailure('Syntax error at index.tsx:12')),
      error=>error.code==='BUILD_FAILED' && error.details.diagnostic==='Syntax error at index.tsx:12');
    await assert.rejects(executeComponentTool('preview_worker_component',args,f.context,fetchWithFailure('private source code')),
      {code:'UPSTREAM_ERROR'});
  } finally {f.doc.destroy();}
});
