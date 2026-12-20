import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { makeSearchConsole, fieldTypes } from './search-console.js';
import { Problem } from './security.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn) {
  const end=Date.now()+20000;
  do { const value=await fn(); if (value) return value; await sleep(50); } while (Date.now()<end);
  throw new Error('Timed out waiting for sync');
}

test('Search Console sync preserves rows, relations and edits', {skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5});
  const db=(await pool.query('SELECT current_database() AS name')).rows[0].name;
  assert.match(db,/^hambaft_agents_test_/,'Use a dedicated test database');
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID(),role:'authenticated',audience:'authenticated'};
  const connection=randomUUID(), space=randomUUID(), ids={query:randomUUID(),page:randomUUID(),pair:randomUUID()};
  const tables=Object.fromEntries(Object.entries(ids).map(([k,id])=>[k,{databaseId:id,
    fields:Object.fromEntries([...Object.keys(fieldTypes),...(k==='pair' ? ['queryRelation','pageRelation'] : [])].map(f=>[f,f]))}]));
  const rows=new Map(Object.values(ids).map(id=>[id,new Map()]));
  const createdSchemas=new Map();
  let clicks=2, keyword='shoes', privateTables=true, lockedSpace=false, sharedUser=false, shareDetailsAvailable=true,
    failAfterCreate=false, creates=0, updates=0, validSession=true;
  const revision=n=>String(n).padStart(64,'0');
  const fields=id=>[
    ...Object.entries(fieldTypes).map(([key,type])=>({id:key,name:key,field_type:type==='number' ? 'Number' : 'RichText',is_primary:key==='title'})),
    ...(id===ids.pair ? [['queryRelation',ids.query],['pageRelation',ids.page]].map(([key,target])=>({
      id:key,name:key,field_type:'Relation',type_option:{database_id:target,is_two_way:false}
    })) : [])
  ];
  const workspaceTools={
    databaseAccess:async()=>{},
    readManaged:async(_p,table,rowId,_token,fieldIds)=>{
      const row=rows.get(table.databaseId).get(rowId);
      return {revision:revision(row.version),values:Object.fromEntries(fieldIds.map(id=>[id,row.cells[id]]))};
    },
    executeExtended:async(name,args)=>{
      if (name==='create_space') return {space:{view_id:space}};
      if (name==='create_database') {
        const id=randomUUID(), definitions=[{...args.primary_field,primary:true},...args.fields];
        createdSchemas.set(id,definitions.map(f=>({id:'f'+randomUUID().replaceAll('-',''),name:f.name,
          field_type:f.type==='number' ? 'Number' : 'RichText',is_primary:f.primary===true})));
        rows.set(id,new Map());
        return {database_id:id,view_id:randomUUID()};
      }
      if (name==='create_relation_field') {
        const id='f'+randomUUID().replaceAll('-','');
        createdSchemas.get(args.database_id).push({id,name:args.name,field_type:'Relation',
          type_option:{database_id:args.target_database_id,is_two_way:false}});
        return {field_id:id};
      }
      const table=rows.get(args.database_id);
      if (name==='get_database_schema') return {fields:createdSchemas.get(args.database_id) ?? fields(args.database_id),revision:revision(1)};
      if (name==='query_database') return {rows:[...table.values()].map(r=>({id:r.id,cells:r.cells})),next_cursor:null};
      if (name==='get_database_row') {
        const r=table.get(args.row_id);
        return {...r,revision:revision(r.version),relations:Object.fromEntries(Object.entries(r.cells).filter(([,v])=>Array.isArray(v)))};
      }
      if (name==='create_database_row') {
        const id=randomUUID(); table.set(id,{id,cells:{...args.cells},version:1}); creates++;
        if (failAfterCreate) { failAfterCreate=false; throw new Error('connection lost after write'); }
        return {row_id:id};
      }
      if (name==='update_database_row') {
        const r=table.get(args.row_id);
        assert.equal(args.expected_revision,revision(r.version));
        Object.assign(r.cells,args.cells); r.version++; updates++;
        return {row_id:r.id};
      }
      throw new Error('Unexpected operation '+name);
    }
  };
  const auth={workspace:async()=> 'cloud-token',token:async()=> 'cloud-token',session:async()=>{
    if (!validSession) throw new Problem(401,'session_expired');
    return 'me@example.test';
  },cloud:async(path)=>{
    const url=new URL(path,'http://cloud');
    if (url.pathname.endsWith('/permission') && url.pathname.includes('/collab/')) {
      const id=url.pathname.split('/').at(-2);
      return {object_id:id,collab_type:1,governing_view_id:id,can_read:true,can_write:true};
    }
    if (url.pathname.endsWith('/folder')) {
      const id=url.searchParams.get('root_view_id');
      return id===space ? {view_id:id,parent_view_id:p.workspace,is_space:true,is_locked:lockedSpace} :
        {view_id:id,parent_view_id:space,is_locked:false};
    }
    if (url.pathname.includes('/spaces/')) return {space_id:space,permission:{visibility:privateTables ? 'private' : 'public'},explicit_member_count:1};
    if (url.pathname.endsWith('/access-details/v2')) {
      if (!shareDetailsAvailable) throw new Problem(403,'access_denied');
      return {view_id:url.searchParams.get('page_id'),shared_with:sharedUser ? [{email:'other@example.test'}] : [],groups:[]};
    }
    throw new Error('Unexpected Cloud request '+path);
  }};
  const oauth={credentials:async()=>({token:'google-token'})};
  const fetchImpl=async(url,options)=>{
    if (url.endsWith('/sites')) return Response.json({siteEntry:[{siteUrl:'sc-domain:example.test',permissionLevel:'siteOwner'}]});
    const body=JSON.parse(options.body), dims=body.dimensions;
    const keys=dims.join(',')==='query,page' ? [keyword,'https://example.test/shoes'] :
      dims[0]==='query' ? [keyword] : ['https://example.test/shoes'];
    return Response.json({rows:[{keys,clicks,impressions:4,ctr:clicks/4,position:2}]});
  };
  let service;
  try {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false);
      CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz DEFAULT now(),not_after timestamptz)`);
    await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",
      [connection,p.workspace,p.user,{provider:'google-search-console',name:'test'}]);
    service=makeSearchConsole({pool,auth,oauth,fetchImpl,workspaceTools});
    const input={connectionId:connection,property:'sc-domain:example.test',confirm:true,daily:false,locale:'en',
      report:{window:'fixed',start:'2025-01-01',end:'2025-01-31'},destination:{mode:'existing',tables}};
    privateTables=false;
    await assert.rejects(service.createJob(p,input),e=>e.code==='shared_confirmation_required');
    privateTables=true;
    sharedUser=true;
    assert.equal((await service.getSchema(p,ids.query)).isPrivate,false);
    await assert.rejects(service.createJob(p,input),e=>e.code==='shared_confirmation_required');
    sharedUser=false; shareDetailsAvailable=false;
    assert.equal((await service.getSchema(p,ids.query)).isPrivate,false);
    shareDetailsAvailable=true;
    lockedSpace=true;
    await assert.rejects(service.createJob(p,input),e=>e.code==='access_denied');
    lockedSpace=false;
    const job=await service.createJob(p,input);
    service.start();
    const run=async(exclude)=>until(async()=>{
      const list=await service.listJobs(p), item=list.find(j=>j.id===job.id);
      return item?.run && item.run.id!==exclude && item.run.status!=='running' ? item : null;
    });
    let current=await run();
    assert.equal(current.run.status,'completed'); assert.equal(creates,3);
    const pair=[...rows.get(ids.pair).values()][0];
    assert.deepEqual(pair.cells.queryRelation,[ [...rows.get(ids.query).keys()][0] ]);
    assert.deepEqual(pair.cells.pageRelation,[ [...rows.get(ids.page).keys()][0] ]);
    let last=current.run.id;
    await service.changeJob(p,job.id,{confirm:true,run:true});
    current=await run(last);
    assert.equal(current.run.status,'completed'); assert.equal(creates,3); assert.equal(updates,0);
    // A create whose response was lost is recovered by its key and verified values.
    keyword='boots'; failAfterCreate=true; last=current.run.id;
    await service.changeJob(p,job.id,{confirm:true,run:true});
    current=await run(last);
    assert.equal(current.run.status,'failed'); assert.equal(creates,4);
    last=current.run.id;
    await service.changeJob(p,job.id,{confirm:true,run:true});
    current=await run(last);
    assert.equal(current.run.status,'completed'); assert.equal(creates,5);
    // A user edit must prevent a later sync from overwriting the row.
    [...rows.get(ids.query).values()].find(r=>r.cells.title==='boots').version++;
    clicks=3; last=current.run.id;
    const beforeUpdates=updates;
    await service.changeJob(p,job.id,{confirm:true,run:true});
    current=await run(last);
    assert.equal(current.pausedReason,'search_console_row_changed'); assert.equal(updates,beforeUpdates);
    await assert.rejects(service.changeJob({...p,user:randomUUID()},job.id,{confirm:true,run:true}),e=>e.code==='sync_missing');
    // Expired sessions pause scheduled work.
    validSession=false; last=current.run.id;
    await assert.rejects(service.changeJob(p,job.id,{confirm:true,run:true}),e=>e.code==='session_expired');
    validSession=true;
    await service.stop();
    await service.changeJob(p,job.id,{confirm:true,run:true});
    validSession=false;
    service.start();
    current=await run(last);
    assert.equal(current.pausedReason,'session_expired');
    validSession=true;
    await service.deleteJob(p,job.id,{confirm:true});
    assert.equal(rows.get(ids.query).size,2);
    // New destinations are provisioned as three tables with real relation fields.
    const fresh=await service.createJob(p,{...input,destination:{mode:'new'}});
    const pairTable=fresh.config.tables.pair, queryTable=fresh.config.tables.query, pageTable=fresh.config.tables.page;
    assert.equal(createdSchemas.size,3);
    assert.equal(createdSchemas.get(pairTable.databaseId).find(f=>f.id===pairTable.fields.queryRelation).type_option.database_id,queryTable.databaseId);
    assert.equal(createdSchemas.get(pairTable.databaseId).find(f=>f.id===pairTable.fields.pageRelation).type_option.database_id,pageTable.databaseId);
    await until(async()=> (await service.listJobs(p)).find(j=>j.id===fresh.id)?.run?.status==='completed');
    await service.deleteJob(p,fresh.id,{confirm:true});
  } finally {
    await service?.stop();
    await pool.query('DELETE FROM hambaft_agents.search_console_jobs WHERE workspace_id=$1',[p.workspace]).catch(()=>{});
    await pool.query('DELETE FROM hambaft_agents.objects WHERE id=$1',[connection]).catch(()=>{});
    await pool.end();
  }
});
