import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import * as Y from 'yjs';
import { makeWorkerSync } from './worker-sync.js';
import { makeManagedSchemas } from './worker-managed-schema.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('shared sync preserves source order, ownership, tombstones and concurrent changes',
  {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5});
  const p={workspace:randomUUID(),user:randomUUID()}, database=randomUUID(),view=randomUUID(),project=randomUUID();
  const base='/api/workspace/'+p.workspace, dbDoc=new Y.Doc(), docs=new Map();
  const databaseMap=new Y.Map(),fields=new Y.Map(),views=new Y.Map(),grid=new Y.Map(),orders=new Y.Array();
  dbDoc.getMap('data').set('database',databaseMap);
  databaseMap.set('id',database);databaseMap.set('fields',fields);databaseMap.set('views',views);
  views.set(view,grid);grid.set('row_orders',orders);
  const field=new Y.Map(),options=new Y.Map();
  fields.set('title',field);field.set('id','title');field.set('name','Name');field.set('ty',0);
  field.set('type_option',options);options.set('0',new Y.Map());
  const description=new Y.Map(),descriptionOptions=new Y.Map();
  fields.set('desc',description);description.set('id','desc');description.set('name','Description');description.set('ty',0);
  description.set('type_option',descriptionOptions);descriptionOptions.set('0',new Y.Map());
  let deniedUser;
  const cloud=async(path,token,request={})=>{
    const url=new URL(path,'http://cloud'),route=url.pathname;
    if (route==='/api/user/profile') return {uuid:token,uid_string:'42'};
    if (route==='/api/workspace') return [{workspace_id:p.workspace,role:'Owner'}];
    if (route===base+'/database') return [{id:database,views:[{view_id:view}]}];
    if (route===base+'/folder') return {view_id:view,is_locked:false};
    if (route===base+'/database/'+database+'/fields') return [{id:'title',name:'Name',field_type:'RichText',is_primary:true},
      {id:'desc',name:'Description',field_type:'RichText',is_primary:false}];
    if (route===base+'/database/'+database+'/row') {
      if (request.method==='POST') {
        const id=randomUUID(),doc=new Y.Doc(),data=new Y.Map(),cells=new Y.Map(),cell=new Y.Map();
        doc.getMap('data').set('data',data);doc.getMap('data').set('meta',new Y.Map());
        data.set('id',id);data.set('database_id',database);data.set('cells',cells);
        cells.set('title',cell);cell.set('field_type',0);cell.set('data',request.body.cells.title ?? '');
        const desc=new Y.Map();cells.set('desc',desc);desc.set('field_type',0);desc.set('data',request.body.cells.desc ?? '');
        docs.set(id,doc);orders.push([{id}]);return id;
      }
      return [...docs.keys()].map(id=>({id}));
    }
    if (route===base+'/database/'+database+'/row/detail') {
      const id=url.searchParams.get('ids'),doc=docs.get(id);
      return doc ? [{id,cells:{Name:doc.getMap('data').get('data').get('cells').get('title').get('data')}}] : [];
    }
    if (route.endsWith('/collab-exists')) return {exists:false};
    if (route.endsWith('/permission')) {
      const id=route.split('/').at(-2),type=Number(url.searchParams.get('collab_type'));
      return {object_id:id,collab_type:type,governing_view_id:view,can_read:true,can_write:token!==deniedUser};
    }
    const match=route.match(/\/v1\/[^/]+\/collab\/([^/]+)(\/web-update)?$/);
    if (match) {
      const doc=match[1]===database ? dbDoc : docs.get(match[1]);
      assert.ok(doc,'unexpected collab '+match[1]);
      if (match[2]) {Y.applyUpdate(doc,Uint8Array.from(request.body.doc_state));return null;}
      return {object_id:match[1],version:0,doc_state:Array.from(Y.encodeStateAsUpdate(doc))};
    }
    throw new Error('Unexpected cloud request '+path);
  };
  const auth={workspace:async principal=>principal.user,cloud};
  const managed=makeManagedSchemas({pool,auth,read:async()=>({revision:'schema',fields:[
    {id:'title',name:'Name',field_type:'text',is_primary:true,type_option:{}},
    {id:'desc',name:'Description',field_type:'text',is_primary:false,type_option:{}},
  ]})});
  const sync=makeWorkerSync({pool,auth,managed,budgets:{reserve:async()=>{}}});
  const definition=(group='orders')=>({id:randomUUID(),project_id:project,owner_id:p.user,kind:'sync',
    manifest:{kind:'sync',databases:{source:'write'},sync:group ? {group,binding:'source',mode:'incremental'} : {}}});
  const a=definition(),b=definition(),other=definition('other'),independent=definition('');
  const bindings={source:database},time=n=>'2026-12-23T12:00:0'+n+'.000Z';
  const up=(def,title,n)=>sync.reconcile(p,def,bindings,{binding:'source',mode:'incremental',
    records:[{key:'a',cells:{title},upstreamUpdatedAt:time(n)}]});
  let dedicated=false;
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    dedicated=true;
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    for (const def of [a,b]) await pool.query(`INSERT INTO hambaft_workers.definitions
      (id,workspace_id,owner_id,name,kind) VALUES($1,$2,$3,'Sync','sync')`,[def.id,p.workspace,p.user]);
    assert.equal((await up(independent,'initial',1)).created,1);
    await assert.rejects(up(a,'cannot claim existing mapping',2),{code:'worker_sync_conflict'});
    await pool.query('DELETE FROM hambaft_workers.sync_state WHERE workspace_id=$1',[p.workspace]);
    assert.equal((await up(a,'first',1)).created,1);
    const first=(await sync.snapshot(p,a,'source',database))[0];
    assert.equal((await up(b,'second',2)).updated,1);
    assert.equal((await sync.snapshot(p,b,'source',database))[0].rowId,first.rowId);
    const member={...p,user:randomUUID()},sharedB={...b,member_level:'connect'};
    const memberUp=()=>sync.reconcile(member,sharedB,bindings,{binding:'source',mode:'incremental',
      records:[{key:'a',cells:{title:'second'},upstreamUpdatedAt:time(2)}]});
    assert.deepEqual(await memberUp(),{created:0,updated:0,removed:0});
    assert.equal((await sync.snapshot(member,sharedB,'source',database))[0].rowId,first.rowId);
    assert.equal((await sync.reconcile(member,sharedB,bindings,{binding:'source',mode:'incremental',
      records:[{key:'a',cells:{title:'member update'},upstreamUpdatedAt:time(3)}]})).updated,1);
    await assert.rejects(sync.reconcile(member,b,bindings,{binding:'source',mode:'incremental',
      records:[{key:'a',cells:{title:'denied'},upstreamUpdatedAt:time(3)}]}),{code:'worker_denied'});
    deniedUser=member.user;
    await assert.rejects(memberUp());
    deniedUser=undefined;
    assert.deepEqual(await up(a,'stale',1),{created:0,updated:0,removed:0});
    await assert.rejects(up(a,'different at same time',3),{code:'worker_sync_conflict'});
    await assert.rejects(up(other,'other group',4),{code:'worker_sync_conflict'});
    await assert.rejects(up(independent,'unshared',4),{code:'worker_sync_conflict'});
    await assert.rejects(up({...a,owner_id:randomUUID()},'denied',4),{code:'worker_denied'});
    await assert.rejects(sync.reconcile(p,a,bindings,{binding:'source',mode:'incremental',
      records:[{key:'a',cells:{title:'missing time'}}]}),{code:'invalid_worker'});
    assert.deepEqual(await sync.remove(p,a,bindings,'source',[first]),{created:0,updated:0,removed:0});
    assert.equal((await sync.remove(p,b,bindings,'source',[{key:'a',upstreamUpdatedAt:time(4)}])).removed,1);
    assert.equal((await up(a,'stale resurrection',3)).created,0);
    assert.equal((await up(b,'new',5)).created,1);
    assert.notEqual((await sync.snapshot(p,a,'source',database))[0].rowId,first.rowId);
    await assert.rejects(up({...a,manifest:{...a.manifest,sync:{...a.manifest.sync,group:'changed'}}},'redirect',6),
      {code:'worker_sync_conflict'});
    assert.equal((await sync.status(p,a.id)).length,1);
    assert.equal((await sync.status(member,b.id)).length,1);
    // A managed schema belongs to one capability; another in the same group uses it.
    await pool.query('DELETE FROM hambaft_workers.sync_links WHERE workspace_id=$1',[p.workspace]);
    await pool.query('DELETE FROM hambaft_workers.sync_state WHERE workspace_id=$1',[p.workspace]);
    await pool.query(`INSERT INTO hambaft_workers.projects(id,workspace_id,owner_id,name,current_version)
      VALUES($1,$2,$3,'CRM',1)`,[project,p.workspace,p.user]);
    const declaration={type:'attached',initialTitle:'Orders',primaryKeyProperty:'Name',
      schema:{properties:{Name:{type:'title'},Description:{type:'text'}}}};
    const managedA={...a,manifest:{...a.manifest,managedDatabases:{source:declaration}}};
    for (const [key,def] of [['a',managedA],['b',b]]) {
      await pool.query('UPDATE hambaft_workers.definitions SET current_version=1 WHERE id=$1',[def.id]);
      await pool.query(`INSERT INTO hambaft_workers.versions(worker_id,version,manifest,files,bundle,digest)
        VALUES($1,1,$2,'{}','bundle','digest')`,[def.id,def.manifest]);
      await pool.query('INSERT INTO hambaft_workers.project_capabilities(project_id,key,worker_id) VALUES($1,$2,$3)',
        [project,key,def.id]);
    }
    await pool.query(`INSERT INTO hambaft_workers.managed_databases
      (workspace_id,user_id,worker_id,binding,database_id,view_id,status,controlled,declaration,properties)
      VALUES($1,$2,$3,'source',$4,$5,'ready',true,$6,$7)`,
      [p.workspace,p.user,a.id,database,view,declaration,{Name:'title',Description:'desc'}]);
    const managedUp=(principal,def,description,n)=>sync.reconcile(principal,def,bindings,{binding:'source',mode:'incremental',
      records:[{key:'order-1',cells:{Description:description},upstreamUpdatedAt:time(n)}]});
    await managed.assertBindings({...member}, {...managedA,member_level:'connect'},bindings);
    assert.equal((await managedUp(p,managedA,'first',1)).created,1);
    assert.equal((await managedUp(member,sharedB,'second',2)).updated,1);
    await assert.rejects(managedUp(p,{...b,manifest:{...b.manifest,sync:{...b.manifest.sync,group:'other'}}},'wrong',3),
      {code:'worker_managed_conflict'});
    const job=randomUUID();
    await pool.query(`INSERT INTO hambaft_workers.jobs
      (id,workspace_id,user_id,principal,worker_id,version,bindings,input,interval_seconds,next_at,enabled,kind)
      VALUES($1,$2,$3,'{}',$4,1,$5,'null',0,now(),true,'sync_run')`,[job,p.workspace,member.user,b.id,bindings]);
    await managed.handle(p,managedA,'detach',{binding:'source',confirm:true});
    assert.equal((await pool.query('SELECT enabled FROM hambaft_workers.jobs WHERE id=$1',[job])).rows[0].enabled,false);
    await assert.rejects(managedUp(member,sharedB,'detached',3),{code:'worker_managed_conflict'});
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM hambaft_workers.sync_links WHERE workspace_id=$1',
      [p.workspace])).rows[0].n,0);
  } finally {
    if (dedicated) {
      for (const table of ['jobs','managed_databases','sync_links','sync_state'])
        await pool.query('DELETE FROM hambaft_workers.'+table+' WHERE workspace_id=$1',[p.workspace]);
      await pool.query('DELETE FROM hambaft_workers.project_capabilities WHERE project_id=$1',[project]);
      await pool.query('DELETE FROM hambaft_workers.definitions WHERE workspace_id=$1',[p.workspace]);
      await pool.query('DELETE FROM hambaft_workers.projects WHERE id=$1',[project]);
    }
    for (const doc of docs.values()) doc.destroy();
    dbDoc.destroy();await pool.end();
  }
});
