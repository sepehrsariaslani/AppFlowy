import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { libraryCatalogEntries, makeNativeDatabaseLibrary } from './native-database-library.js';

function fixture() {
  const p={workspace:randomUUID(),user:randomUUID()}, space=randomUUID(), database=randomUUID(), view=randomUUID();
  const source=randomUUID(), sourceView=randomUUID(), records=new Map(), seen=new Set(), rowBindings=new Map(), calls=[], moves=[];
  let binding, createdSpace, createdDatabase, privateSpace=true, shared=false, interrupted=false, embeddedView, sourceDetails, fieldInterrupted=false, rowRevision='b'.repeat(64);
  const trashed=[];
  const denied=new Set();
  const fields=[
    {id:'name',name:'نام',field_type:'RichText',is_primary:true},
    {id:'link',name:'پیوند',field_type:'URL'},
    {id:'marker',name:'شناسهٔ دیتابیس',field_type:'RichText'},
  ];
  const pool={connect:async()=>({
    release() {},
    async query(sql,args) {
      if (sql.includes('pg_try_advisory_lock')) return {rows:[{locked:true}]};
      if (sql.includes('pg_advisory_unlock')) return {rows:[]};
      if (sql.includes('SELECT * FROM')) return {rows:binding ? [structuredClone(binding)] : []};
      if (sql.includes('INSERT INTO hambaft_agents.native_database_libraries')) {
        binding={space_id:args[2],database_id:null,view_id:null,fields:null,state:structuredClone(args[3])};
      } else if (sql.includes('UPDATE hambaft_agents.native_database_libraries')) {
        Object.assign(binding,{database_id:args[2],view_id:args[3],fields:structuredClone(args[4]),state:structuredClone(args[5])});
      } else if (sql.includes('INSERT INTO hambaft_agents.native_database_library_entries')) {
        seen.add(args[2]); if (args[3] && !rowBindings.has(args[2])) rowBindings.set(args[2],args[3]);
      } else if (sql.includes('SELECT database_id,row_id') && sql.includes('ANY'))
        return {rows:[...rowBindings].filter(([,row_id])=>args[2].includes(row_id)).map(([database_id,row_id])=>({database_id,row_id}))};
      else if (sql.includes('SELECT row_id FROM hambaft_agents.native_database_library_entries'))
        return {rows:rowBindings.has(args[2]) ? [{row_id:rowBindings.get(args[2])}] : []};
      else if (sql.includes('SELECT database_id,row_id FROM'))
        return {rows:[...seen].map(database_id=>({database_id,row_id:rowBindings.get(database_id) ?? null}))};
      else if (sql.includes('UPDATE hambaft_agents.native_database_library_entries SET row_id')) {
        if (!rowBindings.has(args[2])) rowBindings.set(args[2],args[3]);
      } else if (sql.includes('SELECT database_id FROM')) return {rows:[...seen].map(database_id=>({database_id}))};
      else throw new Error('unexpected SQL '+sql);
      return {rows:[]};
    },
  })};
  const sourceDb={id:source,views:[{view_id:sourceView,name:'صفحات سایت'}]};
  const auth={workspace:async()=> 'token',session:async()=> 'owner@example.test',
    cloud:async(path,_token,options={})=>{
      const url=new URL(path,'http://cloud'), id=url.searchParams.get('root_view_id');
      if (url.pathname.endsWith('/space') && options.method==='POST') { createdSpace=options.body.view_id; return {}; }
      if (url.pathname.endsWith('/folder')) {
        if (!id) return {children:createdSpace ? [{view_id:createdSpace}] : []};
        if (id===createdSpace) return {view_id:id,is_space:true,parent_view_id:p.workspace,is_private:privateSpace,is_published:false,
          children:createdDatabase ? [{view_id:database,parent_view_id:id,name:'کتابخانه',extra:{is_database_container:true,database_id:database},
            children:[{view_id:view,parent_view_id:database}]}] : []};
        if (id===view) return {view_id:id,parent_view_id:database,is_published:false};
        if (id===database) return {view_id:id,parent_view_id:createdSpace,is_published:false};
      }
      if (url.pathname.includes('/spaces/') && url.pathname.endsWith('/permission'))
        return {space_id:createdSpace,permission:{visibility:privateSpace ? 'private':'public',invite_link_enabled:false},
          can_manage_space:true,current_user_access_level:50,explicit_member_count:0};
      if (url.pathname.endsWith('/access-details/v2'))
        return {view_id:url.searchParams.get('page_id'),shared_with:shared ? [{email:'other@example.test'}] : [],groups:[]};
      if (embeddedView && url.pathname.endsWith('/view/'+embeddedView))
        return {view_id:embeddedView,name:'نمای جاسازی‌شده',extra:{database_id:source,embedded:true}};
      if (url.pathname.endsWith('/view/'+sourceView))
        return {view_id:sourceView,name:'نمای جدول',parent_view_id:source,extra:{database_id:source}};
      if (url.pathname.endsWith('/collab/'+source+'/permission')) return {governing_view_id:sourceView};
      if (url.pathname.endsWith('/page-view/'+sourceView+'/move-to-trash') && options.method==='POST') { trashed.push(sourceView); return {}; }
      if (url.pathname.endsWith('/view/'+source))
        return {view_id:source,name:'صفحات سایت',last_edited_time:'2026-12-20T12:00:00Z',
          extra:{database_id:source,is_database_container:true,...(sourceDetails ? {hambaft_library:sourceDetails} : {})}};
      if (url.pathname.endsWith('/fields')) return fields;
      throw new Error('unexpected cloud '+path);
    }};
  const dependencies={
    listDatabases:async()=>[sourceDb,...(createdDatabase ? [{id:database,views:[{view_id:view,name:'کتابخانه'}]}] : [])],
    access:async(_cloud,_token,_base,id)=>{ if (denied.has(id)) throw Object.assign(new Error('denied'),{code:'PERMISSION_DENIED'}); },
    query:async()=>({total:records.size,has_more:false,next_cursor:null,rows:[...records].map(([id,cells])=>({id,
      cells:Object.fromEntries(fields.filter(f=>Object.hasOwn(cells,f.id)).map(f=>[f.name,cells[f.id]])),
    }))}),
    execute:async(name,args)=>{
      calls.push(name);
      if (name==='create_database') { createdDatabase=true; return {database_id:database,view_id:view}; }
      if (name==='create_database_field') {
        const id=randomUUID();
        const fieldType={text:'RichText',number:'Number',date:'DateTime',checkbox:'Checkbox'}[args.type] ?? 'RichText';
        fields.push({id,name:args.name,field_type:fieldType});
        if (fieldInterrupted) { fieldInterrupted=false; throw new Error('field response lost'); }
        return {field_id:id};
      }
      if (name==='get_database_schema') return {revision:'a'.repeat(64)};
      if (name==='move_database_row') {
        assert.equal(args.after_row_id,undefined);
        moves.push(args);
        return {view_id:args.view_id,row_id:args.row_id};
      }
      if (name==='reorder_database_fields') {
        assert.equal(args.expected_revision,'a'.repeat(64));
        assert.equal(args.field_ids.length,fields.length);
        fields.sort((a,b)=>args.field_ids.indexOf(a.id)-args.field_ids.indexOf(b.id));
        return {};
      }
      if (name==='set_view_field_visibility') return {};
      if (name==='get_database_row') return {row_revision:rowRevision,
        cells:Object.fromEntries(fields.filter(f=>Object.hasOwn(records.get(args.row_id),f.id) || f.field_type==='DateTime')
          .map(f=>[f.name,records.get(args.row_id)[f.id] ?? {start:null,end:null,timezone:'UTC'}]))};
      if (name==='update_database_row') {
        assert.equal(args.expected_revision,rowRevision);
        for (const [fieldId,value] of Object.entries(args.cells)) {
          const field=fields.find(item=>item.id===fieldId || item.name===fieldId);
          if (field) records.get(args.row_id)[field.id]=value;
        }
        rowRevision='c'.repeat(64); return {row_revision:rowRevision};
      }
      if (name==='create_database_row') {
        const id=randomUUID(); records.set(id,args.cells);
        if (interrupted) { interrupted=false; throw new Error('interrupted'); }
        return {row_id:id};
      }
      throw new Error('unexpected operation '+name);
    },
  };
  return {p,records,seen,rowBindings,calls,moves,sourceDb,library:makeNativeDatabaseLibrary({pool,auth,origin:'https://app.hambaft.ir',dependencies}),
    setPrivate:v=>{privateSpace=v;},setShared:v=>{shared=v;},interrupt:()=>{interrupted=true;},
    deny:id=>denied.add(id),embed:id=>{embeddedView=id;},
    setDetails:v=>{sourceDetails=v;},interruptField:()=>{fieldInterrupted=true;},
    legacy:()=>{delete binding.state.detailsVersion; delete binding.state.detailFields; delete binding.state.detailsBackfill;
      fields.splice(0,fields.length,...fields.filter(field=>['name','link','marker'].includes(field.id)));},
    addField:(name,type='RichText')=>{ const field={id:randomUUID(),name,field_type:type}; fields.push(field); return field; },
    trashed,
    fields,space,database,view,source,sourceView};
}

test('catalog selects a usable view, deduplicates and omits the library',()=>{
  const f=fixture(), container=randomUUID();
  const rows=libraryCatalogEntries([{id:f.source,views:[{view_id:f.sourceView,name:'نمای جدول'}]},
    {id:f.source,views:[{view_id:container,is_container:true,name:'عنوان'}]},
    {id:f.source,views:[{view_id:f.sourceView,name:'نمای جدول'}]},{id:f.database,views:[]}],
  f.database,f.p.workspace,'https://app.hambaft.ir');
  assert.deepEqual(rows,[{id:f.source,viewId:f.sourceView,name:'عنوان',url:'https://app.hambaft.ir/app/'+f.p.workspace+'/'+f.sourceView}]);
});

test('explicit setup creates a private native grid and preserves edits and deletions',async()=>{
  const f=fixture();
  assert.deepEqual(await f.library.open(f.p),{viewId:null,more:false});
  assert.deepEqual(await f.library.open(f.p,{syncIndex:false}),{viewId:null,more:false});
  assert.deepEqual(f.calls,[]);
  assert.deepEqual(await f.library.open(f.p,{create:true}),{viewId:f.view,more:false});
  assert.equal(f.records.size,1);
  assert.ok(f.seen.has(f.source));
  const [id,cells]=[...f.records][0];
  assert.equal(f.rowBindings.get(f.source),id);
  f.rowBindings.delete(f.source);
  await f.library.open(f.p);
  assert.equal(f.rowBindings.get(f.source),id);
  cells.name='نام دلخواه';
  await f.library.open(f.p);
  assert.equal(f.records.get(id).name,'نام دلخواه');
  f.records.delete(id);
  await f.library.open(f.p);
  assert.equal(f.records.size,0);
  assert.equal(f.calls.filter(c=>c==='create_database').length,1);
});

test('supplies the required idempotency key when moving a Library row',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  assert.equal(f.moves.length,1);
  assert.match(f.moves[0].idempotency_key,/^[A-Za-z0-9_.:-]{8,128}$/);
});

test('selects a usable view when another view is embedded',async()=>{
  const f=fixture(), embedded=randomUUID();
  f.embed(embedded);
  f.sourceDb.views.unshift({view_id:embedded,name:'نمای جاسازی‌شده'});
  await f.library.open(f.p,{create:true});
  assert.equal([...f.records.values()][0].link,'https://app.hambaft.ir/app/'+f.p.workspace+'/'+f.sourceView);
});

test('recovers a committed row after a lost response without creating a duplicate',async()=>{
  const f=fixture(); f.interrupt();
  await assert.rejects(f.library.open(f.p,{create:true}),/interrupted/);
  assert.equal(f.records.size,1);
  await f.library.open(f.p);
  assert.equal(f.records.size,1);
  assert.ok(f.seen.has(f.source));
});

test('does not copy inaccessible databases or write into a shared library',async()=>{
  const f=fixture(); f.deny(f.source);
  await f.library.open(f.p,{create:true});
  assert.equal(f.records.size,0);
  f.setShared(true);
  await assert.rejects(f.library.open(f.p),{code:'database_library_private'});
  assert.equal(f.records.size,0);
  f.setShared(false); f.setPrivate(false);
  await assert.rejects(f.library.open(f.p),{code:'database_library_private'});
});

test('creates native metadata columns and copies only verified source details',async()=>{
  const f=fixture();
  f.setDetails({version:1,owner:'مریم',status:'فعال',description:'توضیح'});
  await f.library.open(f.p,{create:true});
  const cells=[...f.records.values()][0];
  const value=name=>cells[f.fields.find(field=>field.name===name).id];
  assert.equal(value('مالک'),'مریم');
  assert.equal(value('وضعیت'),'فعال');
  assert.equal(value('توضیحات'),'توضیح');
  assert.equal(value('آخرین ویرایش'),'2026-12-20T12:00:00.000Z');
  assert.deepEqual(f.fields.map(field=>field.name),['نام','مالک','وضعیت','توضیحات','آخرین ویرایش','پیوند','شناسهٔ دیتابیس']);
});

test('reads the live Library row schema and values, including columns added after indexing',async()=>{
  const f=fixture();
  f.setDetails({version:1,owner:'مریم',status:'فعال',description:'توضیح'});
  await f.library.open(f.p,{create:true});
  const rowId=f.rowBindings.get(f.source);
  const extra={id:randomUUID(),name:'اولویت',field_type:'Number'};
  f.fields.push(extra);
  f.records.get(rowId)[extra.id]=3;

  const result=await f.library.details(f.p,{databaseId:f.source});

  assert.deepEqual(result.properties.map(({name})=>name),['مالک','وضعیت','توضیحات','آخرین ویرایش','اولویت']);
  assert.equal(result.properties.find(property=>property.name==='اولویت').value,3);
  assert.equal(result.properties.find(property=>property.name==='مالک').value,'مریم');
  assert.equal(result.properties.some(property=>['نام','پیوند','شناسهٔ دیتابیس'].includes(property.name)),false);
  assert.equal(result.canEdit,true);
  assert.equal(result.rowRevision,'b'.repeat(64));
});

test('updates only an editable bound-row property with the row revision and rejects a stale edit',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  const field=f.addField('اولویت','Number');
  const rowId=f.rowBindings.get(f.source);
  f.records.get(rowId)[field.id]=3;

  await f.library.updateProperty(f.p,{databaseId:f.source,fieldId:field.id,value:5,expectedRevision:'b'.repeat(64)});

  assert.equal(f.records.get(rowId)[field.id],5);
  assert.equal((await f.library.updateProperty(f.p,{databaseId:f.source,fieldId:field.id,value:5,
    expectedRevision:'b'.repeat(64)})).replayed,true);
  await assert.rejects(f.library.updateProperty(f.p,{databaseId:f.source,fieldId:field.id,value:6,
    expectedRevision:'b'.repeat(64)}),{code:'database_library_conflict'});
  await assert.rejects(f.library.updateProperty(f.p,{databaseId:f.source,fieldId:'marker',value:'changed',
    expectedRevision:'c'.repeat(64)}),{code:'database_library_field_readonly'});
});

test('adds a supported Library field and safely reuses an existing matching field on retry',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  const input={name:'اولویت',type:'number',idempotencyKey:'library-property-attempt-01'};

  const first=await f.library.addProperty(f.p,input);
  const retry=await f.library.addProperty(f.p,input);

  assert.equal(first.property.id,retry.property.id);
  assert.equal(retry.existing,true);
  assert.equal(f.fields.filter(field=>field.name==='اولویت').length,1);
  assert.equal(f.fields.find(field=>field.id===first.property.id).field_type,'Number');
});

test('does not expose Library properties without the verified row binding',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  f.rowBindings.delete(f.source);

  assert.deepEqual(await f.library.details(f.p,{databaseId:f.source}),{properties:[]});
});

test('upgrades an existing grid without overwriting user columns or edits',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  f.legacy(); f.addField('وضعیت');
  f.setDetails({version:1,owner:'مریم',status:'فعال',description:'توضیح'});
  await f.library.open(f.p,{syncIndex:false});
  const owner=f.fields.find(field=>field.name==='مالک');
  const status=f.fields.find(field=>field.name==='وضعیت');
  const cells=[...f.records.values()][0];
  cells[owner.id]='ویرایش کاربر'; cells[status.id]='وضعیت کاربر';
  await f.library.open(f.p);
  assert.equal(cells[owner.id],'ویرایش کاربر');
  assert.equal(cells[status.id],'وضعیت کاربر');
  assert.equal(cells[f.fields.find(field=>field.name==='توضیحات').id],'توضیح');
  assert.equal(cells[f.fields.find(field=>field.name==='آخرین ویرایش').id],'2026-12-20T12:00:00.000Z');
});

test('preserves a user-entered date when backfilling an existing grid',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  f.legacy();
  await f.library.open(f.p,{syncIndex:false});
  const date=f.fields.find(field=>field.name==='آخرین ویرایش');
  const cells=[...f.records.values()][0];
  cells[date.id]={start:'2025-01-01T00:00:00Z',end:null};
  await f.library.open(f.p);
  assert.deepEqual(cells[date.id],{start:'2025-01-01T00:00:00Z',end:null});
});

test('recovers a created column after a lost response without duplicating it',async()=>{
  const f=fixture(); f.interruptField();
  await assert.rejects(f.library.open(f.p,{create:true}),/field response lost/);
  await f.library.open(f.p,{create:true});
  assert.equal(f.fields.filter(field=>field.name==='مالک').length,1);
});


test('removing a native library row trashes its verified source database before removing the row',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  const rowId=[...f.records.keys()][0];
  assert.deepEqual(await f.library.trashRows(f.p,{rowIds:[rowId]}),{trashedRowIds:[rowId],failedRowIds:[]});
  assert.deepEqual(f.trashed,[f.sourceView]);
});

test('native library deletion fails closed when the source database is not writable',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  const rowId=[...f.records.keys()][0];
  f.deny(f.source);
  assert.deepEqual(await f.library.trashRows(f.p,{rowIds:[rowId]}),{trashedRowIds:[],failedRowIds:[rowId]});
  assert.deepEqual(f.trashed,[]);
});


test('a copied library row cannot trash a source database unless it has the persisted row binding',async()=>{
  const f=fixture();
  await f.library.open(f.p,{create:true});
  const [originalId,cells]=[...f.records][0], duplicateId=randomUUID();
  f.records.set(duplicateId,structuredClone(cells));
  assert.deepEqual(await f.library.trashRows(f.p,{rowIds:[duplicateId]}),{trashedRowIds:[],failedRowIds:[duplicateId]});
  assert.deepEqual(f.trashed,[]);
  assert.deepEqual(await f.library.trashRows(f.p,{rowIds:[originalId]}),{trashedRowIds:[originalId],failedRowIds:[]});
});
