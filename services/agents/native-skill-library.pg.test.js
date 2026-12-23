import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Store } from './store.js';
import { decodeSkillRows, makeNativeSkillLibrary } from './native-skill-library.js';
import { saveSkillView } from './skill-library.js';
import { executeExtended } from '../local-mcp/workspace-tools.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
function fixture(p) {
  let space,container,containerName,db,view,fields=[],views=[],privateSpace=true,shared=false,memberCount=0,published=false,failCreate=false,grouped,partialDatabase;
  const rows=new Map(), calls=[];
  const auth={
    workspace:async()=> 'token', session:async()=> 'owner@example.test',
    cloud:async(path,_token,options={})=>{
      const u=new URL(path,'http://cloud');
      if (u.pathname.endsWith('/space') && options.method==='POST') {
        space=options.body.view_id; return null;
      }
      if (u.pathname.endsWith('/folder')) {
        const id=u.searchParams.get('root_view_id');
        if (!id) return {children:space ? [{view_id:space,is_space:true}] : []};
        const page=container && {view_id:container,parent_view_id:space,name:containerName,
          extra:{is_database_container:true,database_id:db},is_published:published,
          children:views.map(v=>({...v,parent_view_id:container}))};
        if (id===space && u.searchParams.get('depth')==='2')
          return {view_id:space,children:page ? [page] : []};
        if (id===space) return {view_id:id,is_space:true,is_private:privateSpace,is_published:published,parent_view_id:p.workspace};
        if (id===container) return page;
        if (views.some(v=>v.view_id===id)) return {view_id:id,is_published:published,parent_view_id:container};
        throw new Error('unknown view');
      }
      if (u.pathname.endsWith('/permission') && u.pathname.includes('/spaces/'))
        return {space_id:space,permission:{visibility:privateSpace ? 'private' : 'public',invite_link_enabled:false},
          explicit_member_count:memberCount,can_manage_space:true,current_user_access_level:50};
      if (u.pathname.endsWith('/access-details/v2'))
        return {view_id:u.searchParams.get('page_id'),shared_with:shared ? [{email:'other@example.test'}] : [],groups:[]};
      if (u.pathname.endsWith('/fields')) return fields;
      throw new Error('unknown cloud path '+path);
    },
  };
  const execute=async(name,args)=>{
    const validated=new Error('schema validated');
    await assert.rejects(executeExtended(name,args,{workspaceId:p.workspace,userId:p.user,
      cloud:async()=>{throw validated;}}),error=>error===validated);
    calls.push(name);
    if (name==='create_database') {
      db=randomUUID(); container=randomUUID(); containerName=args.name; view=randomUUID();
      if (partialDatabase) {
        fields=[{id:'name',name:'Name',field_type:'RichText',is_primary:true},
          {id:'type',name:'Type',field_type:'SingleSelect'}, {id:'done',name:'Done',field_type:'Checkbox'}];
        views=[{view_id:view,name:'Grid'}];
        throw Object.assign(new Error('interrupted database creation'),{code:partialDatabase});
      }
      fields=[{id:'name',name:args.primary_field.name,field_type:'RichText',is_primary:true},
        ...args.fields.map((f,i)=>({id:'f'+i,name:f.name,field_type:f.type==='select' ? 'SingleSelect' : 'RichText',
          ...(f.type==='select' ? {type_option:{content:{options:[]}}} : {}),
          ...(f.type==='last_edited_time' ? {field_type:'LastEditedTime'} : {})}))];
      views=[{view_id:view,name:args.default_view.name}];
      return {database_id:db,view_id:view};
    }
    if (name==='create_database_field') {
      const field={id:'f'+fields.filter(f=>f.id.startsWith('f')).length,name:args.name,
        field_type:args.type==='select' ? 'SingleSelect' : args.type==='last_edited_time' ? 'LastEditedTime' : 'RichText',
        ...(args.type==='select' ? {type_option:{content:{options:[]}}} : {})};
      fields.push(field); return {field_id:field.id};
    }
    if (name==='list_database_views') return views;
    if (name==='create_database_view') {
      const id=randomUUID(); views.push({view_id:id,name:args.name}); return {view_id:id,database_id:db};
    }
    if (name==='get_database_schema') return {revision:'a'.repeat(64),fields};
    if (name==='set_view_groups') { grouped=args; return {}; }
    if (name==='set_view_sorts' || name==='set_view_filters' || name==='set_view_field_visibility') return {};
    if (name==='set_database_select_options') {
      fields.find(f=>f.id===args.field_id).type_option.content.options=args.options.map(o=>({...o,id:o.id ?? randomUUID()}));
      return {};
    }
    if (name==='create_database_row') {
      const id=randomUUID(); rows.set(id,{...args.cells});
      if (failCreate) { failCreate=false; throw new Error('interrupted after create'); }
      return {row_id:id};
    }
    if (name==='get_database_row') return {revision:'b'.repeat(64)};
    if (name==='update_database_row') { Object.assign(rows.get(args.row_id),args.cells); return {}; }
    throw new Error('unknown operation '+name);
  };
  const query=async()=>({total:rows.size,has_more:false,next_cursor:null,rows:[...rows].map(([id,cells])=>({
    id,cells:Object.fromEntries(Object.entries(cells).map(([field,value])=>[fields.find(f=>f.id===field).name,value])),
  }))});
  const configure=async(_native,id,args)=>{
    assert.equal(id,view);
    assert.equal(args.create_default_fields,false);
    fields=[{id:'name',name:args.primary_field.name,field_type:'RichText',is_primary:true}];
    views[0].name=args.default_view.name;
  };
  return {auth,dependencies:{execute,query,configure,access:async()=>{},listDatabases:async()=>db ? [{id:db,views}] : []},
    rows,fields:()=>fields,calls,grouped:()=>grouped,setPrivate:v=>{privateSpace=v;},setShared:v=>{shared=v;},
    setMembers:v=>{memberCount=v;},setPublished:v=>{published=v;},
    interruptCreate:()=>{failCreate=true;},interruptDatabase:code=>{partialDatabase=code;}};
}
test('native skill database keeps IDs, synchronizes edits and protects linked rows', {skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5}), p={workspace:randomUUID(),user:randomUUID()};
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    const raw=new Store(pool), skill=await raw.save(p,'skill',{name:'پژوهش',description:'توضیح',instructions:'بررسی کن',category:'تحقیق'});
    const agent=await raw.save(p,'agent',{name:'پژوهشگر',skills:[skill.id]});
    await saveSkillView(pool,p,{name:'نمای پژوهش',layout:'gallery',sort:'updated',direction:'desc',category:'تحقیق'});
    const f=fixture(p), native=makeNativeSkillLibrary({pool,...f});
    const opened=await native.open(p,'fa');
    assert.ok(opened.viewId);
    assert.ok(f.grouped());
    assert.ok(f.calls.includes('set_view_sorts'));
    assert.ok(f.calls.includes('set_view_filters'));
    assert.ok(f.calls.filter(name=>name==='set_view_field_visibility').length>=3);
    await assert.rejects(native.legacyView(p,()=>assert.fail('legacy write ran')),{code:'skill_library_use_database'});
    assert.equal(f.rows.size,1);
    const [rowId,cells]=[...f.rows][0];
    assert.equal(cells.f3,skill.id);
    assert.equal((await raw.get(p,'agent',agent.id)).data.skills[0],skill.id);
    cells.name='نام تازه';
    await native.sync(p);
    const changed=await raw.get(p,'skill',skill.id);
    assert.equal(changed.data.name,'نام تازه');
    assert.equal(changed.version,skill.version+1);
    const saved=await native.save(p,{...changed.data,description:'توضیح تازه'},skill.id,changed.version);
    assert.equal(saved.data.description,'توضیح تازه');
    await assert.rejects(native.save(p,{...saved.data,name:'قدیمی'},skill.id,changed.version),{code:'version_conflict'});
    await Promise.all(Array.from({length:12},()=>native.sync(p)));
    const newId=randomUUID(); f.rows.set(newId,{name:'جدید',f0:'شرح',f1:'دستور'});
    await native.sync(p);
    assert.equal((await raw.get(p,'skill',newId)).data.name,'جدید');
    f.rows.delete(rowId);
    await assert.rejects(native.sync(p),{code:'skill_in_use'});
    assert.equal((await raw.get(p,'skill',skill.id)).id,skill.id);
    f.rows.set(rowId,cells);
    f.setShared(true);
    await assert.rejects(native.sync(p),{code:'skill_library_private'});
    f.setShared(false); f.setPrivate(false);
    await assert.rejects(native.open(p,'fa'),{code:'skill_library_private'});
    f.setPrivate(true);
    f.setMembers(1);
    await assert.rejects(native.open(p,'fa'),{code:'skill_library_private'});
    f.setMembers(0); f.setPublished(true);
    await assert.rejects(native.open(p,'fa'),{code:'skill_library_private'});
    f.setPublished(false);
    await raw.save(p,'agent',{...agent.data,skills:[]},agent.id,agent.version);
    f.rows.delete(rowId); await native.sync(p);
    await assert.rejects(raw.get(p,'skill',skill.id),{code:'not_found'});
    assert.equal((await raw.get(p,'skill',newId)).id,newId);
    const other={workspace:randomUUID(),user:randomUUID()}, interrupted=fixture(other);
    await raw.save(other,'skill',{name:'مهارت',instructions:'دستور'});
    interrupted.interruptCreate();
    const recovery=makeNativeSkillLibrary({pool,...interrupted});
    await assert.rejects(recovery.open(other,'fa'),/interrupted/);
    await recovery.open(other,'fa');
    assert.equal(interrupted.rows.size,1);
    for (const code of ['cloud_unavailable','PARTIAL_FAILURE']) {
      const owner={workspace:randomUUID(),user:randomUUID()}, partial=fixture(owner);
      partial.interruptDatabase(code);
      const library=makeNativeSkillLibrary({pool,...partial});
      if (code==='cloud_unavailable') await assert.rejects(library.open(owner,'fa'),/interrupted/);
      const result=await library.open(owner,'fa');
      assert.ok(result.viewId);
      assert.equal(partial.calls.filter(name=>name==='create_database').length,1);
      assert.equal(partial.fields().length,6);
      assert.equal((await library.open(owner,'fa')).viewId,result.viewId);
    }
  } finally { await pool.end(); }
});

test('native skill rows use field IDs across renamed properties and reject malformed values',()=>{
  const ids={name:'a',description:'b',instructions:'c',category:'d',marker:'e'};
  const fields=Object.entries(ids).map(([name,id])=>({id,name:'renamed '+name}));
  const row={id:randomUUID(),cells:{'renamed name':'نام','renamed instructions':'دستور',
    'renamed category':[{name:'تحقیق'}]}};
  assert.equal(decodeSkillRows([row],fields,ids)[0].data.category,'تحقیق');
  assert.throws(()=>decodeSkillRows([{...row,cells:{...row.cells,'renamed category':['a','b']}}],fields,ids));
});
