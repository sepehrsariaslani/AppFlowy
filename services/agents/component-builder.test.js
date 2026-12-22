import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';

import { componentDatabaseContext, scopeTool } from './runtime.js';
import { createComponentField, readDocument } from './tools.js';
import { Problem } from './security.js';

const workspace='11111111-1111-4111-8111-111111111111';
const database='22222222-2222-4222-8222-222222222222';
const page='33333333-3333-4333-8333-333333333333';
const user='44444444-4444-4444-8444-444444444444';

test('component tools are restricted to the selected database',()=>{
  const context=componentDatabaseContext({databaseId:database},[{id:'title',name:'نام',field_type:'RichText'}]);
  assert.ok(context.instructions.includes('نام'));
  assert.ok(context.tools.some(tool=>tool.name==='create_database_field' && tool.write));
  assert.ok(!context.tools.some(tool=>tool.name==='create_page'));
  const read=context.tools.find(tool=>tool.name==='database_fields');
  assert.doesNotThrow(()=>scopeTool(read,{database_id:database},context.scope));
  assert.throws(()=>scopeTool(read,{database_id:page},context.scope),{code:'source_denied'});
});

function fieldFixture({writable=true,locked=false,initial=[]}={}) {
  const fields=[...initial], writes=[], queries=[];
  const client={query:async sql=>{queries.push(sql);},release:()=>{}};
  const pool={connect:async()=>client};
  const cloud=async(path,_token,options={})=>{
    if (path.startsWith('/api/workspace?')) return [{workspace_id:workspace,role:'Owner'}];
    if (path.includes('/permission')) return {object_id:database,collab_type:1,can_read:true,
      can_write:writable,governing_view_id:page};
    if (path.includes('/folder?')) return {view_id:page,is_locked:locked};
    if (path.endsWith('/fields')) {
      if (options.method==='POST') {
        writes.push(options.body);
        fields.push({id:'new-field',name:options.body.name,field_type:'RichText'});
        return 'new-field';
      }
      return fields;
    }
    throw new Error('Unexpected cloud request '+path);
  };
  const auth={cloud,workspace:async()=> 'token'};
  return {args:{pool,auth,principal:{workspace,user},databaseId:database,name:'نقاط ضعف',type:'text'},fields,writes,queries};
}

test('adding a missing field checks permissions, reuses matching fields and rejects conflicts',async()=>{
  const f=fieldFixture();
  assert.deepEqual(await createComponentField(f.args),{id:'new-field',name:'نقاط ضعف',field_type:'RichText'});
  assert.equal(f.writes.length,1);
  assert.deepEqual(f.writes[0],{name:'نقاط ضعف',field_type:0});
  assert.ok(f.queries.includes('COMMIT'));
  await createComponentField(f.args);
  assert.equal(f.writes.length,1);
  await assert.rejects(createComponentField({...f.args,type:'number'}),{code:'field_conflict'});
  assert.ok(f.queries.includes('ROLLBACK'));
  for (const options of [{writable:false},{locked:true}]) {
    const denied=fieldFixture(options);
    await assert.rejects(createComponentField(denied.args),{code:'PERMISSION_DENIED'});
    assert.equal(denied.writes.length,0);
  }
});

test('reading a page uses permission-checked native content if JSON conversion fails',async()=>{
  const doc=new Y.Doc(), document=new Y.Map(), blocks=new Y.Map(), meta=new Y.Map(), children=new Y.Map();
  doc.getMap('data').set('document',document);
  document.set('page_id','root'); document.set('blocks',blocks); document.set('meta',meta);
  meta.set('children_map',children); meta.set('text_map',new Y.Map());
  const root=new Y.Map();
  blocks.set('root',root); root.set('ty','page'); root.set('children','root'); children.set('root',new Y.Array());
  let allowed=true;
  const cloud=async path=>{
    if (path.startsWith('/api/workspace?')) return [{workspace_id:workspace,role:'Owner'}];
    if (path.includes('/page-view/')) return {view:{view_id:page,layout:0}};
    if (path.includes('/permission')) return {object_id:page,collab_type:0,can_read:allowed};
    if (path.includes('/json?')) throw new Problem(502,'cloud_unavailable');
    if (path.includes('/collab/')) return {object_id:page,version:0,doc_state:Array.from(Y.encodeStateAsUpdate(doc))};
    throw new Error('Unexpected cloud request '+path);
  };
  try {
    const result=await readDocument({cloud},'/api/workspace/'+workspace,page,'token');
    assert.equal(result.view.view_id,page);
    assert.equal(result.collab.document.page_id,'root');
    allowed=false;
    await assert.rejects(readDocument({cloud},'/api/workspace/'+workspace,page,'token'),{code:'PERMISSION_DENIED'});
  } finally { doc.destroy(); }
});
