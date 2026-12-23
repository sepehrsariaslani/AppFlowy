import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { makeWorkerSync } from './worker-sync.js';
import { nativeRowMetaKey } from '../local-mcp/native-row.js';
import { rowDocumentId } from '../local-mcp/row-document.js';
import { Builder } from '../workers/sdk/index.js';

const workspace='12345678-1234-4234-8234-123456789abc';
const user='12345678-1234-4234-8234-123456789def';
const database='12345678-1234-4234-8234-123456789aaa';
const view='12345678-1234-4234-8234-123456789ccc';
const row='12345678-1234-4234-8234-123456789bbb';
const person='12345678-1234-4234-8234-123456789ddd';

test('sync writes native metadata and page content with permission checks and preserves omitted values',async()=>{
  const db=new Y.Doc(), rowDoc=new Y.Doc(), page=new Y.Doc(), pageId=rowDocumentId(row);
  const document=new Y.Map(), blocks=new Y.Map(), documentMeta=new Y.Map(), children=new Y.Map(), texts=new Y.Map();
  const root=new Y.Map(), roots=new Y.Array();
  page.getMap('data').set('document',document);
  document.set('page_id','root'); document.set('blocks',blocks); document.set('meta',documentMeta);
  documentMeta.set('children_map',children); documentMeta.set('text_map',texts);
  blocks.set('root',root); root.set('id','root'); root.set('ty','page'); root.set('children','root'); children.set('root',roots);
  const databaseMap=new Y.Map(), fields=new Y.Map(), views=new Y.Map(), grid=new Y.Map(), orders=new Y.Array();
  db.getMap('data').set('database',databaseMap);
  databaseMap.set('id',database);databaseMap.set('fields',fields);databaseMap.set('views',views);
  views.set(view,grid);grid.set('row_orders',orders);
  const field=new Y.Map(), options=new Y.Map();
  fields.set('title',field);field.set('id','title');field.set('name','Name');field.set('ty',0);
  field.set('type_option',options);options.set('0',new Y.Map());
  const personField=new Y.Map();
  fields.set('assignees',personField);personField.set('id','assignees');personField.set('name','Assignees');personField.set('ty',15);
  const personOptions=new Y.Map(), personType=new Y.Map();
  personField.set('type_option',personOptions);personOptions.set('15',personType);personType.set('is_single_select',false);
  const data=new Y.Map();
  rowDoc.getMap('data').set('data',data);
  rowDoc.getMap('data').set('meta',new Y.Map());
  data.set('id',row);data.set('database_id',database);data.set('cells',new Y.Map());
  let exists=false,pageExists=false,canWritePage=true,saved=null,writes=0,pageWrites=0;
  const base='/api/workspace/'+workspace;
  const cloud=async(path,_token,options={})=>{
    const url=new URL(path,'http://cloud'), p=url.pathname;
    if (p==='/api/user/profile') return {uuid:user,uid_string:'42'};
    if (p==='/api/workspace') return [{workspace_id:workspace,role:'Owner'}];
    if (p===base+'/database') return [{id:database,views:[{view_id:view}]}];
    if (p===base+'/folder') return {view_id:view,is_locked:false};
    if (p===base+'/database/'+database+'/fields') return [
      {id:'title',name:'Name',field_type:'RichText',is_primary:true},
      {id:'assignees',name:'Assignees',field_type:'Person',type_option:{is_single_select:false}},
    ];
    if (p===base+'/mentionable-person') return {persons:[{person_id:person,email:'person@example.com',invited:false}]};
    if (p===base+'/database/'+database+'/row') {
      if (options.method==='POST') {exists=true;orders.push([{id:row}]);return row;}
      return exists ? [{id:row}] : [];
    }
    if (p===base+'/database/'+database+'/row/detail') return exists ? [{id:row,cells:{Name:'Name'}}] : [];
    if (p===base+'/database/'+database+'/restore-state') return {database_restore_id:null};
    if (p===base+'/v2/page-view/row-document') {
      pageExists=true;
      return {outcome:'applied',result:{document_id:pageId,row_id:row,database_id:database}};
    }
    if (p.endsWith('/collab-exists')) return {exists:p.includes(pageId) && pageExists};
    if (p.endsWith('/permission')) {
      const id=p.split('/').at(-2), type=Number(url.searchParams.get('collab_type'));
      return {object_id:id,collab_type:type,governing_view_id:view,can_read:true,can_write:id!==pageId || canWritePage};
    }
    const match=p.match(/\/v1\/[^/]+\/collab\/([^/]+)(\/web-update)?$/);
    if (match) {
      const doc=match[1]===database ? db : match[1]===row ? rowDoc : match[1]===pageId ? page : null;
      assert.ok(doc,'unexpected collab '+match[1]);
      if (match[2]) {Y.applyUpdate(doc,Uint8Array.from(options.body.doc_state));writes++;if (match[1]===pageId) pageWrites++;return null;}
      return {object_id:match[1],version:0,doc_state:Array.from(Y.encodeStateAsUpdate(doc))};
    }
    throw new Error('Unexpected cloud request '+path);
  };
  const client={query:async(sql,params)=>{
    if (sql.includes('pg_try_advisory_lock')) return {rows:[{locked:true}]};
    if (sql.includes('pg_advisory_unlock')) return {rows:[]};
    if (sql.includes('FROM hambaft_workers.sync_links')) return {rows:[],rowCount:0};
    if (sql.includes('SELECT value FROM')) return {rows:saved ? [{value:saved}] : []};
    if (sql.includes('INSERT INTO')) {saved=JSON.parse(params.at(-1));return {rows:[]};}
    throw new Error('Unexpected SQL '+sql);
  },release(){}};
  const service=makeWorkerSync({pool:{connect:async()=>client},auth:{workspace:async()=>user,cloud},
    budgets:{reserve:async()=>{}},managed:{withUnmanagedWrite:async(_p,_db,fn)=>fn(client)}});
  const principal={workspace,user}, def={id:'worker',manifest:{kind:'sync',databases:{source:'write'},sync:{allowPageContent:true}}};
  const run=record=>service.reconcile(principal,def,{source:database},{binding:'source',records:[record],mode:'incremental'});
  const meta=()=>rowDoc.getMap('data').get('meta');
  try {
    const input={key:'a',cells:{title:'Name'},icon:Builder.emojiIcon('🧩'),cover:Builder.imageCover('https://example.com/a.jpg',0.5)};
    assert.deepEqual(await run(input),{created:1,updated:0,removed:0});
    assert.equal(meta().get(nativeRowMetaKey(row,'icon_id')),'🧩');
    assert.deepEqual(JSON.parse(meta().get(nativeRowMetaKey(row,'cover_id'))),{data:'https://example.com/a.jpg',cover_type:1,offset:0});
    const previousWrites=writes;
    assert.deepEqual(await run(input),{created:0,updated:0,removed:0});
    assert.equal(writes,previousWrites);
    await run({...input,icon:Builder.imageIcon('https://example.com/icon.png')});
    assert.equal(meta().get(nativeRowMetaKey(row,'icon_id')),'https://example.com/icon.png');
    await run({...input,icon:Builder.catalogIcon('work_education/task-list','#2ac985')});
    assert.deepEqual(JSON.parse(meta().get(nativeRowMetaKey(row,'icon_id'))),
      {color:'#2AC985',groupName:'work_education',iconName:'task-list'});
    await assert.rejects(run({...input,icon:Builder.catalogIcon('work_education/not-an-icon')}),{code:'invalid_worker'});
    await assert.rejects(run({...input,icon:Builder.imageIcon('https://user:pass@example.com/icon.png')}),{code:'invalid_worker'});
    for (const [position,offset] of [[0,-1],[1,1]]) {
      await run({...input,cover:Builder.imageCover('https://example.com/a.jpg',position)});
      assert.equal(JSON.parse(meta().get(nativeRowMetaKey(row,'cover_id'))).offset,offset);
    }
    await run({key:'a',cells:{title:'Name'}});
    assert.equal(meta().get(nativeRowMetaKey(row,'icon_id')),'🧩');
    await run({key:'a',cells:{title:'Name'},icon:null,cover:null});
    assert.equal(meta().has(nativeRowMetaKey(row,'icon_id')),false);
    assert.equal(meta().has(nativeRowMetaKey(row,'cover_id')),false);
    await assert.rejects(run({...input,cover:Builder.imageCover('http://example.com')}),{code:'invalid_worker'});
    const body={key:'a',cells:{title:'Name'},pageContentMarkdown:'# عنوان\n\nمتن **مهم**'};
    await run(body);
    assert.equal(pageExists,true);
    const [heading,paragraph]=roots.toArray();
    assert.equal(blocks.get(heading).get('ty'),'heading');
    assert.equal(blocks.get(paragraph).get('ty'),'paragraph');
    await run({...body,pageContentMarkdown:'# عنوان\n\nمتن تازه'});
    assert.deepEqual(roots.toArray(),[heading,paragraph]);
    const before=pageWrites;
    await run({...body,pageContentMarkdown:'# عنوان\n\nمتن تازه'});
    assert.equal(pageWrites,before);
    const text=texts.get(blocks.get(paragraph).get('external_id'));
    text.insert(0,'ویرایش دستی ');
    await run({...body,pageContentMarkdown:'# عنوان\n\nمتن تازه'});
    assert.equal(text.toString(),'متن تازه');
    await run({...body,pageContentMarkdown:''});
    assert.equal(roots.length,1);
    const bytes=createHash('sha1').update(Buffer.from(row.replaceAll('-',''),'hex')).update('is_document_empty').digest().subarray(0,16);
    bytes[6]=(bytes[6]&15)|80; bytes[8]=(bytes[8]&63)|128;
    const hex=bytes.toString('hex'), flag=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    assert.equal(meta().get(flag),true);
    await run({key:'a',cells:{title:'Name',assignees:Builder.people('PERSON@example.com')}});
    assert.deepEqual(JSON.parse(rowDoc.getMap('data').get('data').get('cells').get('assignees').get('data')),[person]);
    await assert.rejects(run({key:'a',cells:{title:'Name',assignees:Builder.people('outsider@example.com')}}),{code:'worker_denied'});
    // A denied lookup happens before the sync journal is opened.
    canWritePage=false;
    await assert.rejects(run({...body,pageContentMarkdown:'متن تازه'}),{code:'PERMISSION_DENIED'});
  } finally {db.destroy();rowDoc.destroy();page.destroy();}
});
