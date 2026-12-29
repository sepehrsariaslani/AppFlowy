import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import * as Y from 'yjs';
import { componentDefinitions, executeComponentTool, isComponentTool } from './worker-components.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';
import { compactToolDefinitions } from './compact-tools.js';
import { executeExtended, validateSchema } from './workspace-tools.js';

const ws='12345678-1234-4234-8234-123456789abc';
const page='12345678-1234-4234-8234-123456789aaa';
const db='12345678-1234-4234-8234-123456789bbb';
const view='12345678-1234-4234-8234-123456789ccc';
const worker='12345678-1234-4234-8234-123456789ddd';
const instance='12345678-1234-4234-8234-123456789eee';
const preview='12345678-1234-4234-8234-123456789fff';
const preview2='12345678-1234-4234-8234-123456789ff0';
const key='12345678-1234-4234-8234-123456789001';
const pkg={manifest:{name:'ماتریس',kind:'customView',placements:['view'],databases:{source:'write'},pages:{},properties:{}},
  files:{'index.tsx':'export default function View() {}'}};
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
  ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');

function fixture({kind='customView',placement='view',targetId=db,databaseBindings}={}) {
  const componentPkg={...pkg,manifest:{...pkg.manifest,kind,placements:[placement],
    databases:databaseBindings ? Object.fromEntries(Object.keys(databaseBindings).map(alias=>[alias,'read']))
      : placement==='view' || placement==='row' ? {source:'write'} : {}}};
  const doc=new Y.Doc(), document=new Y.Map(), blocks=new Y.Map(), meta=new Y.Map(), children=new Y.Map(), texts=new Y.Map();
  doc.getMap('data').set('document',document);
  document.set('page_id','root'); document.set('blocks',blocks); document.set('meta',meta);
  meta.set('children_map',children); meta.set('text_map',texts);
  const root=new Y.Map();
  root.set('id','root'); root.set('ty','page'); root.set('children','root');
  blocks.set('root',root); children.set('root',new Y.Array());
  let instanceId=instance, writable=true, locked=false, legacy=false, writes=0, calls=[];
  const views=new Map([[view,{view_id:view,parent_view_id:page,name:'Source',extra:{keep:'value'}}]]),
    draftRecords=new Map(), draftHistory=new Map(), previewRecords=new Map();
  let createdViewId='12345678-1234-4234-8234-123456789cc1', previewsMade=0, failExtraOnce=false,
    failPageCreateAfterWrite=false, failDraftSave=false, pageCreates=0, viewCreates=0;
  const storeState={operations:{}};
  const store={read:async select=>select(structuredClone(storeState)),update:async mutate=>mutate(storeState)};
  const cloud=async (path,token,options={})=>{
    assert.equal(token,'access-token');
    if (path==='/api/workspace?include_role=true') return [{workspace_id:ws,role:'Owner'}];
    if (path.includes('/folder?')) {
      const id=new URLSearchParams(path.split('?')[1]).get('root_view_id');
      return {view_id:id,is_locked:locked,children:[...views.values()]
        .filter(item=>item.parent_view_id===id)
        .map(item=>({view_id:item.view_id,parent_view_id:id,name:item.name,layout:0}))};
    }
    const permission=path.match(/\/collab\/([^/]+)\/permission\?collab_type=(\d)/);
    if (permission) return {object_id:permission[1],collab_type:Number(permission[2]),can_read:true,can_write:writable,governing_view_id:view};
    if (path.endsWith('/database')) return [{id:db,views:[...views.values()].map(item=>({view_id:item.view_id,name:item.name}))}];
    if (path.endsWith('/database-view') && options.method==='POST') {
      const item={view_id:createdViewId,parent_view_id:page,name:options.body.name,extra:{}};
      viewCreates++; views.set(createdViewId,item); writes++; return {view_id:createdViewId,database_id:db};
    }
    if (path==='/api/workspace/' + ws + '/page-view' && options.method==='POST') {
      const item={view_id:'12345678-1234-4234-8234-123456789ab1',parent_view_id:options.body.parent_view_id,
        name:options.body.name,extra:{}};
      views.set(item.view_id,item);writes++;pageCreates++;
      if (failPageCreateAfterWrite) { failPageCreateAfterWrite=false; throw Object.assign(new Error('response lost'),{upstreamStatus:503}); }
      return {view_id:item.view_id};
    }
    if (path.includes('/page-view/')) {
      const parts=path.split('/');
      const id=path.endsWith('/update-extra-if-unchanged') || path.endsWith('/update-extra') ? parts.at(-2) : parts.at(-1);
      const item=views.get(id) ?? {view_id:id,parent_view_id:page,name:'Page',extra:{}};
      views.set(id,item);
      if (path.endsWith('/update-extra-if-unchanged')) {
        if (failExtraOnce) { failExtraOnce=false; throw Object.assign(new Error('temporary'),{upstreamStatus:503}); }
        if (legacy) throw Object.assign(new Error('missing'),{upstreamStatus:404});
        assert.deepEqual(options.body.expected_extra,item.extra); item.extra=options.body.extra; writes++; return {};
      }
      if (path.endsWith('/update-extra')) { item.extra=JSON.parse(options.body.extra); writes++; return {}; }
      return {...item,extra:structuredClone(item.extra),is_locked:locked};
    }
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
    else if (path==='worker-generation') value=componentPkg;
    else if (path==='workers/mcp-component-drafts' && options.method==='POST') {
      if (failDraftSave) {
        failDraftSave=false;
        await new Promise(resolve=>setTimeout(resolve,20));
        return Response.json({error:'database_not_found',token:'must-not-escape'},{status:404});
      }
      value={id:body.id,revision:1,data:body.data,created_at:'now'}; draftRecords.set(body.id,value); draftHistory.set(body.id,[value]);
    } else if (path.startsWith('workers/mcp-component-drafts/') && options.method==='GET') {
      const parts=path.split('/').slice(1), row=draftRecords.get(parts[1]);
      if (parts[2]==='versions') value=parts[3] ? draftHistory.get(parts[1]).find(item=>item.revision===Number(parts[3]))
        : draftHistory.get(parts[1]).slice().reverse().map(item=>({revision:item.revision,created_at:'now'}));
      else value=row;
    } else if (path.startsWith('workers/mcp-component-drafts/') && options.method==='PUT') {
      const row=draftRecords.get(path.split('/')[2]);
      if (row.revision!==body.expectedRevision) return new Response(JSON.stringify({error:'worker_conflict'}),{status:409});
      value={...row,revision:row.revision+1,data:body.data}; draftRecords.set(row.id,value); draftHistory.get(row.id).push(value);
    } else if (path==='workers/previews' && options.method==='POST') {
      const config={pages:body.configuration.pages ?? {},properties:body.configuration.properties ?? {}};
      const info={sourceDraftId:body.sourceDraftId,sourceDraftRevision:body.sourceDraftRevision,packageDigest:digest(body.package),
        bindingsDigest:digest(body.bindings),configurationDigest:digest(config),
        context:{placement:body.placement,target:{type:body.targetType,id:body.targetId}}};
      const id=previewsMade++===0 ? preview : preview2;
      previewRecords.set(id,info); value={id,sourceDraftId:body.sourceDraftId,sourceDraftRevision:body.sourceDraftRevision};
    } else if (path.startsWith('workers/previews/') && options.method==='GET') {
      const id=path.split('/').at(-1); value={name:'ماتریس',kind,bundle:'secret source',...previewRecords.get(id)};
    }
    else if (path.startsWith('workers/previews/') && path.endsWith('/call')) {
      if (body.method==='database.schema') value={fields:[{id:'field',name:'نام',field_type:'RichText'}],properties:{}};
      else if (body.method==='database.query' && body.args?.binding) value={rows:[{id:'row',cells:{field:'عنوان'}}],total:319,has_more:true,next_cursor:'next'};
      else value=[{id:'row'}];
    }
    else if (path==='workers/definitions' && options.method==='GET') value=[
      {id:worker,current_version:1,kind,manifest:componentPkg.manifest}];
    else if (path==='workers/definitions/' + worker && options.method==='GET') value={...componentPkg,id:worker,version:1,canManage:true,projectId:null};
    else if (path==='workers/definitions' || path==='workers/definitions/' + worker) value={id:worker,version:options.method==='PUT' ? 2 : 1,digest:'abc'};
    else if (path==='workers/instances') value={id:instanceId};
    else if (path==='workers/instances/' + instance + '/grants') value={approved:true,workerId:worker,version:1,instanceVersion:1,
      targetId:kind==='customPage' ? '12345678-1234-4234-8234-123456789ab1' : targetId,
      targetType:placement==='view' || placement==='row' ? 'database' : 'page',placement,
      bindings:placement==='view' || placement==='row' ? {source:db} : {},configuration:{pages:{},properties:{}}};
    else if (path==='workers/instances/' + instance + '/update') value={id:instance,version:2};
    else if (path==='workers/instances/' + instance + '/call') value={ok:true};
    else throw new Error('Unexpected agent request ' + path);
    return new Response(JSON.stringify(value),{status:200});
  };
  const context={workspaceId:ws,userId:'owner',token:'access-token',cloud,store,origin:'https://app.hambaft.ir',agentsUrl:'http://hambaft_agents:8030'};
  return {context,fetchImpl,doc,blocks,children,views,calls,writes:()=>writes,viewCreates:()=>viewCreates,pageCreates:()=>pageCreates,
    failExtraOnce:()=>{failExtraOnce=true;},failPageCreateAfterWrite:()=>{failPageCreateAfterWrite=true;},
    failDraftSave:()=>{failDraftSave=true;},extra:()=>views.get(view).extra,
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
    const storedDraft=await f.run('get_worker_draft',{id:draft.draft_id});
    const initialMetadata=Object.fromEntries(Object.entries(draft).filter(([k])=>k!=='model'));
    assert.deepEqual(storedDraft,initialMetadata);
    assert.deepEqual(await f.run('list_worker_draft_versions',{id:draft.draft_id}),[{revision:1,created_at:'now'}]);
    const revised=await f.run('generate_worker_component',{prompt:'مرتب‌سازی را اضافه کن',kind:'customView',placement:'view',database_id:db,draft_id:draft.draft_id});
    assert.equal(revised.revision,2);
    assert.deepEqual((await f.run('list_worker_draft_versions',{id:draft.draft_id})).map(item=>item.revision),[2,1]);
    assert.equal((await f.run('get_worker_draft_version',{id:draft.draft_id,version:1})).revision,1);
    await assert.rejects(f.run('restore_worker_draft_version',{id:draft.draft_id,version:1,expected_revision:1,confirm:true}),{code:'VERSION_CONFLICT'});
    const restored=await f.run('restore_worker_draft_version',{id:draft.draft_id,version:1,expected_revision:2,confirm:true});
    assert.equal(restored.revision,3); assert.equal(restored.restored_from_revision,1);
    assert.deepEqual((await f.run('list_worker_draft_versions',{id:draft.draft_id})).map(item=>item.revision),[3,2,1]);
    const result=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    assert.equal(new URL(result.preview_url).searchParams.get('workerPreview'),preview);
    assert.equal(result.read_only,true);
    assert.deepEqual(result.database_checks,{source:{fields:1,total:319}});
    assert.equal(result.render_verified,false);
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

test('slow worker generation returns a pollable operation before the MCP request deadline',async()=>{
  const f=fixture();
  const slowFetch=async(url,options)=>{
    if(new URL(url).pathname.endsWith('/worker-generation')) await new Promise(resolve=>setTimeout(resolve,20));
    return f.fetchImpl(url,options);
  };
  try {
    const pending=await executeComponentTool('generate_worker_component',
      {prompt:'نمای تازه',kind:'customView',placement:'view',database_id:db},f.context,slowFetch,{generationWaitMs:0});
    assert.equal(pending.status,'running');
    assert.match(pending.operation_id,/^[a-f0-9]{64}$/);
    assert.equal((await executeExtended('get_operation_status',{operation_id:pending.operation_id},f.context)).status,'running');
    await new Promise(resolve=>setTimeout(resolve,40));
    const completed=await executeExtended('get_operation_result',{operation_id:pending.operation_id},f.context);
    assert.equal(completed.status,'succeeded');
    assert.equal(completed.result.kind,'customView');
    assert.equal(completed.result.placement,'view');
    assert.ok(completed.result.draft_id);
    assert.equal((await f.run('get_worker_draft',{id:completed.result.draft_id})).name,'ماتریس');
  } finally {f.doc.destroy();}
});

test('failed generation records a safe stage and missing binding aliases',async()=>{
  const f=fixture();
  const fetchImpl=async(url,options)=>{
    if(new URL(url).pathname.endsWith('/worker-generation')) {
      await new Promise(resolve=>setTimeout(resolve,20));
      return Response.json(pkg);
    }
    return f.fetchImpl(url,options);
  };
  try {
    const pending=await executeComponentTool('generate_worker_component',
      {prompt:'نمای تازه',kind:'customView',placement:'view',database_bindings:{source:db,tasks:db}},
      f.context,fetchImpl,{generationWaitMs:0});
    await new Promise(resolve=>setTimeout(resolve,60));
    const result=await executeExtended('get_operation_result',{operation_id:pending.operation_id},f.context);
    assert.equal(result.status,'failed');
    assert.equal(result.error_code,'VALIDATION_ERROR');
    assert.deepEqual(result.details,{stage:'manifest_validation',missing_aliases:['tasks']});
    assert.equal(result.result,null);
  } finally {f.doc.destroy();}
});

test('draft save failures expose the safe Agent error code with their generation stage',async()=>{
  const f=fixture();
  try {
    f.failDraftSave();
    const pending=await executeComponentTool('generate_worker_component',
      {prompt:'نمای تازه',kind:'customView',placement:'view',database_id:db},f.context,f.fetchImpl,{generationWaitMs:0});
    await new Promise(resolve=>setTimeout(resolve,50));
    const result=await executeExtended('get_operation_result',{operation_id:pending.operation_id},f.context);
    assert.equal(result.status,'failed');
    assert.equal(result.error_code,'RESOURCE_NOT_FOUND');
    assert.deepEqual(result.details,{stage:'save_draft',service_code:'database_not_found',service_status:404});
    assert.equal(JSON.stringify(result).includes('must-not-escape'),false);
  } finally {f.doc.destroy();}
});

test('generation service conflicts are not misreported as worker version conflicts',async()=>{
  const f=fixture();
  const fetchImpl=async(url,options)=>{
    if (new URL(url).pathname.endsWith('/worker-generation')) {
      await new Promise(resolve=>setTimeout(resolve,20));
      return Response.json({error:'agent_changed'},{status:409});
    }
    return f.fetchImpl(url,options);
  };
  try {
    await assert.rejects(executeComponentTool('generate_worker_component',
      {prompt:'ویرایش',kind:'customView',placement:'view',worker_id:worker},f.context,fetchImpl),error=>
      error.code==='UPSTREAM_ERROR' && error.details.stage==='generation' && error.details.service_code==='agent_changed');
    const pending=await executeComponentTool('generate_worker_component',
      {prompt:'ویرایش',kind:'customView',placement:'view',worker_id:worker},f.context,fetchImpl,{generationWaitMs:0});
    await new Promise(resolve=>setTimeout(resolve,80));
    const result=await executeExtended('get_operation_result',{operation_id:pending.operation_id},f.context);
    assert.equal(result.status,'failed');
    assert.equal(result.error_code,'UPSTREAM_ERROR');
    assert.deepEqual(result.details,{stage:'generation',service_code:'agent_changed'});
  } finally {f.doc.destroy();}
});

test('abandoned worker generation operations become explicitly interrupted',async()=>{
  const f=fixture(), operationId='a'.repeat(64);
  try {
    await f.context.store.update(state=>{ state.operations[operationId]={userId:'owner',workspaceId:ws,
      name:'generate_worker_component',status:'running',started:Date.now()-7*60*1000}; });
    const status=await executeExtended('get_operation_status',{operation_id:operationId},f.context);
    assert.equal(status.status,'unknown');
    assert.equal(status.error_code,'generation_interrupted');
  } finally {f.doc.destroy();}
});

test('generates custom blocks with multiple semantic internal database bindings',async()=>{
  const second='12345678-1234-4234-8234-123456789ab3';
  const databaseBindings={clients:db,followUps:second};
  const f=fixture({kind:'customBlock',placement:'block',databaseBindings});
  try {
    const draft=await f.run('generate_worker_component',{prompt:'کارت مشتری با پیگیری بعدی',kind:'customBlock',placement:'block',
      database_bindings:databaseBindings});
    assert.deepEqual(draft.database_bindings,databaseBindings);
    const generation=f.calls.find(call=>call.path==='worker-generation');
    assert.deepEqual(generation.body.databaseBindings,databaseBindings);
    assert.equal(generation.body.databaseId,undefined);
  } finally {f.doc.destroy();}
});

test('preview checks every database through the read-only bridge and reports a denied binding',async()=>{
  const second='12345678-1234-4234-8234-123456789ab3';
  const bindings={clients:db,followUps:second};
  const f=fixture({kind:'customBlock',placement:'block',databaseBindings:bindings});
  try {
    const draft=await f.run('generate_worker_component',{prompt:'مشتریان',kind:'customBlock',placement:'block',database_bindings:bindings});
    const args={draft_id:draft.draft_id,placement:'block',target_id:page,bindings};
    const checked=await f.run('preview_worker_component',args);
    assert.deepEqual(checked.database_checks,{clients:{fields:1,total:319},followUps:{fields:1,total:319}});
    assert.equal(checked.render_verified,false);
    const failingFetch=async(url,options)=>{
      const body=options.body && JSON.parse(options.body);
      if (new URL(url).pathname.endsWith('/call') && body?.method==='database.query' && body.args.binding==='followUps')
        return new Response(JSON.stringify({error:'worker_denied'}),{status:403});
      return f.fetchImpl(url,options);
    };
    await assert.rejects(executeComponentTool('preview_worker_component',args,f.context,failingFetch),error=>
      error.code==='PERMISSION_DENIED' && error.details.stage==='preview_read' && error.details.binding==='followUps');
  } finally {f.doc.destroy();}
});

test('creates and retries an approved React database view without duplicate tabs or instances',async()=>{
  const f=fixture();
  try {
    const draft=await f.run('generate_worker_component',{prompt:'نمای کارت مشتریان',kind:'customView',placement:'view',database_id:db});
    const previewResult=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    await f.run('generate_worker_component',{prompt:'اصلاح رنگ کارت',kind:'customView',placement:'view',database_id:db,draft_id:draft.draft_id});
    const stale={draft_id:draft.draft_id,preview_id:previewResult.id,database_id:db,source_view_id:view,name:'مشتریان',layout:'grid',
      bindings:{source:db},configuration:{},idempotency_key:key,confirm:true};
    await assert.rejects(f.run('create_custom_database_view',stale),{code:'VERSION_CONFLICT'});
    assert.equal(f.calls.some(call=>call.path==='workers/definitions' && call.method==='POST'),false);
    const freshPreview=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    const args={draft_id:draft.draft_id,preview_id:previewResult.id,database_id:db,source_view_id:view,name:'مشتریان',layout:'grid',
      bindings:{source:db},configuration:{},idempotency_key:key,confirm:true};
    args.preview_id=freshPreview.id;
    const parallel=await Promise.allSettled([f.run('create_custom_database_view',args),f.run('create_custom_database_view',args)]);
    const completed=parallel.filter(item=>item.status==='fulfilled').map(item=>item.value);
    assert.ok(completed.length>=1);
    const result=completed[0];
    assert.equal(result.view_id,'12345678-1234-4234-8234-123456789cc1');
    assert.equal(result.worker_id,worker); assert.equal(result.instance_id,instance);
    assert.deepEqual(f.views.get(result.view_id).extra,{hambaft_worker_view_v1:{instanceId:instance}});
    const retried=await f.run('create_custom_database_view',args);
    assert.equal(retried.already_installed,true);
    assert.equal(f.calls.filter(call=>call.path==='workers/instances' && call.method==='POST').length,1);
    assert.equal(f.viewCreates(),1);
  } finally {f.doc.destroy();}
});

test('recovers a partial install with the same tab, instance key and no duplicate view',async()=>{
  const f=fixture();
  try {
    const draft=await f.run('generate_worker_component',{prompt:'نمای مراحل',kind:'customView',placement:'view',database_id:db});
    const previewResult=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    const args={draft_id:draft.draft_id,preview_id:previewResult.id,database_id:db,source_view_id:view,name:'مراحل',layout:'board',
      bindings:{source:db},configuration:{},idempotency_key:'12345678-1234-4234-8234-123456789002',confirm:true};
    f.failExtraOnce();
    await assert.rejects(f.run('create_custom_database_view',args),{code:'PARTIAL_FAILURE'});
    const retried=await f.run('create_custom_database_view',args);
    assert.equal(retried.view_id,'12345678-1234-4234-8234-123456789cc1');
    assert.equal(retried.instance_id,instance);
    assert.equal(f.viewCreates(),1);
    const instanceCalls=f.calls.filter(call=>call.path==='workers/instances' && call.method==='POST');
    assert.equal(instanceCalls.length,2);
    assert.equal(instanceCalls[0].body.idempotencyKey,instanceCalls[1].body.idempotencyKey);
    assert.deepEqual(f.views.get(retried.view_id).extra,{hambaft_worker_view_v1:{instanceId:instance}});
  } finally {f.doc.destroy();}
});

test('creates an approved custom React block and HTML element only in the worker iframe',async t=>{
  for (const tool of ['create_custom_block','create_html_element']) await t.test(tool,async()=>{
    const f=fixture({kind:'customBlock',placement:'block'}), loc={placement:'block',target_id:page};
    try {
      const draft=await f.run('generate_worker_component',{prompt:'دکمهٔ تعاملی با دادهٔ مشتری',kind:'customBlock',placement:'block'});
      const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'block',target_id:page,bindings:{}});
      await assert.rejects(f.run(tool,{draft_id:draft.draft_id,preview_id:preview2,page_id:page,bindings:{},idempotency_key:key,confirm:true}),
        {code:'VERSION_CONFLICT'});
      assert.equal(f.calls.some(call=>call.path==='workers/definitions' && call.method==='POST'),false);
      const result=await f.run(tool,{draft_id:draft.draft_id,preview_id:reviewed.id,page_id:page,bindings:{},idempotency_key:key,confirm:true});
      assert.equal(result.worker_id,worker);assert.equal(typeof result.block_id,'string');
      assert.equal(f.children.get('root').length,1);
      assert.deepEqual(JSON.parse(f.blocks.get(result.block_id).get('data')).hambaftWorkerBlock,{version:1,instanceId:instance});
    } finally {f.doc.destroy();}
  });
});

test('creates a custom page and retries its saved page ID after install failure',async()=>{
  const f=fixture({kind:'customPage',placement:'page',targetId:page});
  try {
    const draft=await f.run('generate_worker_component',{prompt:'صفحهٔ خلاصهٔ مشتری',kind:'customPage',placement:'page'});
    const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'page',target_id:page,bindings:{}});
    const args={draft_id:draft.draft_id,preview_id:reviewed.id,parent_id:page,name:'صفحه مشتری',bindings:{},
      idempotency_key:key,confirm:true};
    f.failExtraOnce();
    await assert.rejects(f.run('create_custom_page',args),{code:'PARTIAL_FAILURE'});
    const result=await f.run('create_custom_page',args);
    assert.equal(result.page_id,'12345678-1234-4234-8234-123456789ab1');
    assert.equal(f.views.get(result.page_id).extra.hambaft_worker_page_v1.instanceId,instance);
    assert.equal(f.calls.filter(call=>call.path==='workers/instances' && call.method==='POST').length,2);
    assert.equal(f.pageCreates(),1);
    const retried=await f.run('create_custom_page',args);
    assert.equal(retried.page_id,result.page_id);assert.equal(retried.already_installed,true);
    assert.equal(f.writes(),2);
  } finally {f.doc.destroy();}
});

test('does not guess which same-named page to install after an uncertain create response',async()=>{
  const f=fixture({kind:'customPage',placement:'page',targetId:page});
  try {
    const draft=await f.run('generate_worker_component',{prompt:'صفحهٔ خلاصهٔ مشتری',kind:'customPage',placement:'page'});
    const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'page',target_id:page,bindings:{}});
    const args={draft_id:draft.draft_id,preview_id:reviewed.id,parent_id:page,name:'صفحه مشتری',bindings:{},
      idempotency_key:'12345678-1234-4234-8234-123456789004',confirm:true};
    f.failPageCreateAfterWrite();
    await assert.rejects(f.run('create_custom_page',args),{code:'PARTIAL_FAILURE'});
    await assert.rejects(f.run('create_custom_page',args),error=>error.code==='PARTIAL_FAILURE' &&
      error.details.page_id==='12345678-1234-4234-8234-123456789ab1');
    assert.equal(f.pageCreates(),1);
    assert.equal(f.calls.some(call=>call.path==='workers/instances' && call.method==='POST'),false);
  } finally {f.doc.destroy();}
});

test('installs a custom view into an existing database tab and edits that same instance',async()=>{
  const f=fixture();
  try {
    const draft=await f.run('generate_worker_component',{prompt:'نمای تازه',kind:'customView',placement:'view',database_id:db});
    const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    const created=await f.run('create_custom_view',{draft_id:draft.draft_id,preview_id:reviewed.id,database_id:db,view_id:view,
      placement:'view',bindings:{source:db},idempotency_key:key,confirm:true});
    assert.equal(created.view_id,view);assert.equal(f.views.get(view).extra.hambaft_worker_view_v1.instanceId,instance);

    // A follow-up draft is based on the installed definition and keeps its placement ID.
    f.views.get(view).extra.hambaft_worker_view_v1={instanceId:instance};
    const editDraft=await f.run('generate_worker_component',{prompt:'فیلتر فعال را اضافه کن',kind:'customView',placement:'view',worker_id:worker});
    const editPreview=await f.run('preview_worker_component',{draft_id:editDraft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    const edited=await f.run('edit_custom_component',{instance_id:instance,draft_id:editDraft.draft_id,preview_id:editPreview.id,
      view_id:view,idempotency_key:'12345678-1234-4234-8234-123456789003',confirm:true});
    assert.equal(edited.instance_id,instance);assert.equal(edited.version,2);assert.equal(edited.updated,true);
    assert.equal(f.calls.filter(call=>call.path==='workers/instances/' + instance + '/update').length,1);
  } finally {f.doc.destroy();}
});

test('editing follows the effective version when an auto-updated instance reports a stale stored version',async()=>{
  const f=fixture();
  try {
    f.views.get(view).extra.hambaft_worker_view_v1={instanceId:instance};
    const staleFetch=async(url,options)=>{
      const response=await f.fetchImpl(url,options);
      if (new URL(url).pathname.endsWith('/definitions/' + worker)) {
        const data=await response.json();
        return new Response(JSON.stringify({...data,version:options.method==='PUT' ? 3 : 2}));
      }
      if (new URL(url).pathname.endsWith('/instances/' + instance + '/grants')) {
        const data=await response.json();
        return new Response(JSON.stringify({...data,version:2,instanceVersion:1,latestVersion:2,followLatest:true}));
      }
      return response;
    };
    const draft=await executeComponentTool('generate_worker_component',
      {prompt:'ویرایش',kind:'customView',placement:'view',worker_id:worker},f.context,staleFetch);
    const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'view',target_id:db,bindings:{source:db}});
    const edited=await executeComponentTool('edit_custom_component',{instance_id:instance,draft_id:draft.draft_id,
      preview_id:reviewed.id,view_id:view,idempotency_key:'12345678-1234-4234-8234-123456789003',confirm:true},f.context,staleFetch);
    assert.equal(edited.updated,true);
    const update=f.calls.find(call=>call.path==='workers/instances/' + instance + '/update');
    assert.equal(update.body.expectedVersion,2);
  } finally {f.doc.destroy();}
});

test('editing a pinned older instance reports its actual and draft versions without publishing',async()=>{
  const f=fixture();
  try {
    f.views.get(view).extra.hambaft_worker_view_v1={instanceId:instance};
    const draft=await f.run('generate_worker_component',{prompt:'ویرایش',kind:'customView',placement:'view',worker_id:worker});
    const staleFetch=async(url,options)=>{
      const response=await f.fetchImpl(url,options);
      if (new URL(url).pathname.endsWith('/instances/' + instance + '/grants')) {
        const data=await response.json();
        return new Response(JSON.stringify({...data,version:2,instanceVersion:2,latestVersion:2,followLatest:false}));
      }
      return response;
    };
    await assert.rejects(executeComponentTool('edit_custom_component',{instance_id:instance,draft_id:draft.draft_id,
      preview_id:preview,view_id:view,idempotency_key:key,confirm:true},f.context,staleFetch),error=>
      error.code==='VERSION_CONFLICT' && error.details.draft_base_version===1 && error.details.active_version===2);
    assert.equal(f.calls.some(call=>call.path==='workers/definitions/' + worker && call.method==='PUT'),false);
  } finally {f.doc.destroy();}
});

test('creates a custom row view after previewing a real row in its governing view',async()=>{
  const f=fixture({kind:'customView',placement:'row'});
  try {
    const row='12345678-1234-4234-8234-123456789ab2';
    const draft=await f.run('generate_worker_component',{prompt:'خلاصهٔ هر ردیف',kind:'customView',placement:'row'});
    const reviewed=await f.run('preview_worker_component',{draft_id:draft.draft_id,placement:'row',target_id:db,row_id:row,bindings:{source:db}});
    const result=await f.run('create_custom_view',{draft_id:draft.draft_id,preview_id:reviewed.id,database_id:db,
      view_id:view,placement:'row',row_id:row,bindings:{source:db},idempotency_key:key,confirm:true});
    assert.equal(result.placement,'row');assert.equal(result.view_id,view);
    assert.equal(f.views.get(view).extra.hambaft_worker_row_v1.instanceId,instance);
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

test('resizes one installed custom block and resets to content with revision and permission checks',async()=>{
  const f=fixture({kind:'customBlock',placement:'block'}), loc={placement:'block',target_id:page};
  try {
    const initial=await f.run('get_worker_component_location',loc);
    const installed=await f.run('install_worker_component',{...loc,worker_id:worker,version:1,bindings:{},
      expected_revision:initial.revision,idempotency_key:key,confirm:true});
    const before=await f.run('get_worker_component_location',loc);
    assert.deepEqual(before.blocks,[{block_id:installed.block_id,instance_id:instance}]);
    const args={page_id:page,block_id:installed.block_id,instance_id:instance,expected_revision:before.revision,confirm:true};
    assert.equal(isComponentTool('set_custom_block_size'),true);
    assert.equal(MANAGEMENT_TOOLS.includes('set_custom_block_size'),true);
    await assert.rejects(f.run('set_custom_block_size',{...args,height:640,fit_content:true}),{code:'VALIDATION_ERROR'});
    const resized=await f.run('set_custom_block_size',{...args,height:640});
    assert.equal(resized.height,640);
    assert.equal(JSON.parse(f.blocks.get(installed.block_id).get('data')).hambaftWorkerBlock.height,640);
    const measured=await f.run('get_worker_component_location',loc);
    assert.deepEqual(measured.blocks,[{block_id:installed.block_id,instance_id:instance,height:640}]);
    await assert.rejects(f.run('set_custom_block_size',{...args,height:700}),{code:'VERSION_CONFLICT'});
    await assert.rejects(f.run('set_custom_block_size',{...args,instance_id:preview,height:700}),{code:'VERSION_CONFLICT'});
    const reset=await f.run('set_custom_block_size',{...args,expected_revision:measured.revision,fit_content:true});
    assert.equal(reset.height,null);
    assert.equal(Object.hasOwn(JSON.parse(f.blocks.get(installed.block_id).get('data')).hambaftWorkerBlock,'height'),false);
    const marker=JSON.parse(f.blocks.get(installed.block_id).get('data'));
    marker.hambaftWorkerBlock.height=12000;
    f.blocks.get(installed.block_id).set('data',JSON.stringify(marker));
    const invalidHeight=await f.run('get_worker_component_location',loc);
    assert.equal(invalidHeight.blocks[0].height_invalid,true);
    await f.run('set_custom_block_size',{...args,expected_revision:invalidHeight.revision,fit_content:true});
    const recovered=await f.run('get_worker_component_location',loc);
    f.deny();
    await assert.rejects(f.run('set_custom_block_size',{...args,expected_revision:recovered.revision,height:700}),{code:'PERMISSION_DENIED'});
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
