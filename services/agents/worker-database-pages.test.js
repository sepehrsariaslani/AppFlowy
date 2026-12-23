import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkerDatabasePages } from './worker-database-pages.js';
import { placementScope } from './worker-placement.js';
import { validatePackage } from '../workers/sdk/contract.js';
import { databases } from '../workers/sdk/index.js';

const db='11111111-1111-4111-8111-111111111111', row='22222222-2222-4222-8222-222222222222';
const key='33333333-3333-4333-8333-333333333333', revision='a'.repeat(64);
const p={workspace:'44444444-4444-4444-8444-444444444444',user:key};
const manifest={databases:{tasks:'write'},databasePages:{tasks:'write'}};
const bindings={tasks:db};
function fixture({exists=true,fail}={}) {
  const calls=[];
  const auth={cloud:async()=>{}},access=async()=> 'token';
  const target=async(_p,type,id,write)=>{calls.push(['target',type,id,write]); if (fail==='access') throw Error('revoked');};
  const budgets={reserve:async(_ws,charges)=>calls.push(['budget',charges])};
  const run=makeWorkerDatabasePages({auth,access,target,budgets},{
    resolve:async(_ctx,d,r)=>{calls.push(['resolve',d,r]);return {exists,rowRevision:revision,native:{pageId:key}};},
    read:async native=>{calls.push(['read',native]);return {doc:{destroy:()=>calls.push(['destroy'])},revision};},
    blocks:()=>({blocks:[{id:'block',parent_id:'root',type:'paragraph',text:'Task',data:{}}],truncated:false}),
    mutate:async(_ctx,args,ops)=>{calls.push(['mutate',args,ops]);if (fail==='conflict') throw {code:'VERSION_CONFLICT'};
      return {document_id:key,revision};},
  });
  return {run,calls};
}

test('row page reads require a separate binding grant and check the row before opening its document',async()=>{
  const f=fixture(), args={binding:'tasks',rowId:row};
  await assert.rejects(f.run(p,{databases:manifest.databases},bindings,'database.pageContent',args),{code:'worker_denied'});
  const data=await f.run(p,manifest,bindings,'database.pageContent',args);
  assert.equal(data.revision,revision);
  assert.deepEqual(f.calls.map(c=>c[0]),['target','resolve','read','destroy']);
  assert.deepEqual(f.calls[1],['resolve',db,row]);
  const missing=fixture({exists:false});
  assert.deepEqual(await missing.run(p,manifest,bindings,'database.pageContent',args),{blocks:[],revision,truncated:false});
  assert.equal(missing.calls.some(c=>c[0]==='read'),false);
  await assert.rejects(fixture({fail:'access'}).run(p,manifest,bindings,'database.pageContent',args),/revoked/);
});

test('row document edits require write grants, revisions and a valid creation key',async()=>{
  const f=fixture(), args={binding:'tasks',rowId:row,text:'New task',revision,requestId:key};
  await assert.rejects(f.run(p,{...manifest,databasePages:{tasks:'read'}},bindings,'database.pageAppend',args),{code:'worker_denied'});
  await assert.rejects(f.run(p,manifest,bindings,'database.pageAppend',{...args,revision:'old'}),{code:'invalid_worker'});
  await f.run(p,manifest,bindings,'database.pageAppend',args);
  assert.deepEqual(f.calls.at(-1),['mutate',{database_id:db,row_id:row,expected_revision:revision,idempotency_key:key},
    [{action:'append',blocks:[{type:'paragraph',text:'New task'}]}]]);
  await f.run(p,manifest,bindings,'database.pageUpdateBlock',{binding:'tasks',rowId:row,blockId:'block',text:'',revision});
  assert.deepEqual(f.calls.at(-1)[2],[{action:'update',block_id:'block',text:''}]);
  await assert.rejects(fixture({fail:'conflict'}).run(p,manifest,bindings,'database.pageAppend',args),{code:'worker_conflict'});
});

test('declarations are validated and change consent, and SDK references preserve row scope',async()=>{
  const pkg={manifest:{name:'Page',kind:'customPage',entry:'index.ts',...manifest},files:{'index.ts':'export default () => null'}};
  assert.deepEqual(validatePackage(pkg).manifest.databasePages,manifest.databasePages);
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,databases:{tasks:'read'}}}));
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,databasePages:{other:'read'}}}));
  assert.notEqual(placementScope(manifest,'page',bindings,{}),placementScope({...manifest,databasePages:{}},'page',bindings,{}));
  const calls=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{calls.push({method,args});return {};};
  try {
    const page=databases.page('tasks',row);
    await page.get();await page.content();await page.appendText('Text',revision,key);await page.updateBlock('block','New',revision);
    assert.deepEqual(calls.map(c=>c.method),['database.get','database.pageContent','database.pageAppend','database.pageUpdateBlock']);
    assert.ok(calls.every(c=>c.args.binding==='tasks' && c.args.rowId===row));
  } finally {delete globalThis.__hambaftWorkerBridge;}
});

test('native Yjs row document reads, appends and edits with Cloud permission checks',async()=>{
  const Y=await import('yjs');
  const {rowDocumentId}=await import('../local-mcp/row-document.js');
  const docId=rowDocumentId(row), view=key;
  const dbDoc=new Y.Doc(), rowDoc=new Y.Doc(), pageDoc=new Y.Doc();
  const database=new Y.Map(), views=new Y.Map(), dbView=new Y.Map(), orders=new Y.Array();
  dbDoc.getMap('data').set('database',database);database.set('id',db);database.set('views',views);
  views.set(view,dbView);dbView.set('row_orders',orders);orders.push([{id:row}]);
  const nativeRow=new Y.Map();rowDoc.getMap('data').set('data',nativeRow);
  nativeRow.set('id',row);nativeRow.set('database_id',db);nativeRow.set('cells',new Y.Map());
  const document=new Y.Map(),blocks=new Y.Map(),meta=new Y.Map(),children=new Y.Map(),texts=new Y.Map(),root=new Y.Map();
  pageDoc.getMap('data').set('document',document);document.set('page_id',docId);document.set('blocks',blocks);document.set('meta',meta);
  meta.set('children_map',children);meta.set('text_map',texts);blocks.set(docId,root);
  root.set('id',docId);root.set('ty','page');root.set('children',docId);children.set(docId,new Y.Array());
  let writable=true,updates=0;
  const state=(id,doc)=>({object_id:id,version:0,doc_state:Array.from(Y.encodeStateAsUpdate(doc))});
  const cloud=async(path,_token,options={})=>{
    if (path.includes('/permission?')) {
      const id=path.split('/collab/')[1].split('/')[0], type=id===db ? 1 : id===row ? 4 : 0;
      return {object_id:id,collab_type:type,can_read:true,can_write:writable,governing_view_id:view};
    }
    if (path.endsWith('/database')) return [{id:db,views:[{view_id:view}]}];
    if (path.includes('/folder?')) return {view_id:view};
    if (path.endsWith('/collab-exists')) return {exists:true};
    const id=path.split('/collab/')[1]?.split(/[/?]/)[0], doc=id===db ? dbDoc : id===row ? rowDoc : id===docId ? pageDoc : null;
    if (!doc) throw Error('unexpected '+path);
    if (path.endsWith('/web-update')) {updates++;Y.applyUpdate(doc,Uint8Array.from(options.body.doc_state));return null;}
    return state(id,doc);
  };
  const run=makeWorkerDatabasePages({auth:{cloud},access:async()=> 'token',
    target:async(_p,_type,_id,write)=>{if (write && !writable) throw {code:'PERMISSION_DENIED'};},
    budgets:{reserve:async()=>{}}});
  try {
    const read=()=>run(p,manifest,bindings,'database.pageContent',{binding:'tasks',rowId:row});
    const empty=await read();
    const result=await run(p,manifest,bindings,'database.pageAppend',
      {binding:'tasks',rowId:row,text:'کار تازه',revision:empty.revision,requestId:key});
    const content=await read();
    assert.equal(content.blocks[0].text,'کار تازه');
    assert.equal(content.revision,result.revision);
    await run(p,manifest,bindings,'database.pageUpdateBlock',
      {binding:'tasks',rowId:row,blockId:content.blocks[0].id,text:'کار ویرایش‌شده',revision:content.revision});
    assert.equal((await read()).blocks[0].text,'کار ویرایش‌شده');
    await assert.rejects(run(p,manifest,bindings,'database.pageUpdateBlock',
      {binding:'tasks',rowId:row,blockId:content.blocks[0].id,text:'late',revision:content.revision}),{code:'worker_conflict'});
    writable=false;
    await assert.rejects(run(p,manifest,bindings,'database.pageUpdateBlock',
      {binding:'tasks',rowId:row,blockId:content.blocks[0].id,text:'denied',revision:result.revision}));
    assert.equal(updates,3); // document and row metadata on append, then the document on edit
  } finally {dbDoc.destroy();rowDoc.destroy();pageDoc.destroy();}
});
