import { randomUUID } from 'node:crypto';
import { configureCreatedDatabase, databaseAccess, executeExtended, listDatabases } from '../local-mcp/workspace-tools.js';
import { cellKeys, queryRows } from '../local-mcp/tool-query.js';
import { Problem, uuid } from './security.js';

const labels={
  fa:{space:'فضای خصوصی کتابخانه',database:'کتابخانه',name:'نام',link:'پیوند',marker:'شناسهٔ دیتابیس',table:'دیتابیس‌ها',
    owner:'مالک',status:'وضعیت',description:'توضیحات',lastEdited:'آخرین ویرایش'},
  en:{space:'Private library space',database:'Library',name:'Name',link:'Link',marker:'Database ID',table:'Databases',
    owner:'Owner',status:'Status',description:'Description',lastEdited:'Last edited'},
};
const detailTypes={owner:'text',status:'text',description:'text',lastEdited:'date'};
const libraryFieldTypes={text:'text',number:'number',date:'date',checkbox:'checkbox'};
const editableFieldTypes=new Set(['richtext','text','number','datetime','date','checkbox']);
const fail=(code='database_library_conflict',status=409)=>{throw new Problem(status,code);};
const extra=view=>{
  if (typeof view?.extra!=='string') return view?.extra ?? {};
  try { return JSON.parse(view.extra) ?? {}; } catch { return {}; }
};
export function libraryCatalogEntries(databases, ownId, workspace, origin) {
  const grouped=new Map();
  for (const db of databases) {
    if (!uuid(db?.id) || !Array.isArray(db.views)) continue;
    let views=grouped.get(db.id);
    if (!views) { views=new Map(); grouped.set(db.id,views); }
    for (const view of db.views) {
      if (!uuid(view?.view_id)) continue;
      const previous=views.get(view.view_id);
      if (!previous) { views.set(view.view_id,view); continue; }
      views.set(view.view_id,{...previous,...view,
        is_container:Boolean(previous.is_container || view.is_container),
        embedded:Boolean(previous.embedded || view.embedded),
        dashboard_owner:view.dashboard_owner ?? previous.dashboard_owner,
        extra:{...extra(previous),...extra(view)},
      });
    }
  }
  return [...grouped].flatMap(([id,viewMap])=>{
    if (id===ownId) return [];
    const db={id,views:[...viewMap.values()]};
    const views=db.views.filter(v=>uuid(v?.view_id) && v.layout!==11 && !v.dashboard_owner && !extra(v).dashboard_owner);
    const container=views.find(v=>v.is_container || extra(v).is_database_container);
    const view=views.find(v=>!v.is_container && !extra(v).is_database_container && !v.embedded && !extra(v).embedded) ??
      views.find(v=>!v.is_container && !extra(v).is_database_container);
    if (!view || typeof (container ?? view).name!=='string') return [];
    return [{id:db.id,viewId:view.view_id,name:(container ?? view).name,url:new URL('/app/'+workspace+'/'+view.view_id,origin).href}];
  });
}

// The editable index is private to its owner. Only newly discovered databases
// are inserted. User edits and deletions in the native grid are preserved.
export function makeNativeDatabaseLibrary({pool,auth,origin,dependencies={}}) {
  const execute=dependencies.execute ?? executeExtended;
  const list=dependencies.listDatabases ?? listDatabases;
  const access=dependencies.access ?? databaseAccess;
  const query=dependencies.query ?? queryRows;
  const base=p=>'/api/workspace/'+p.workspace;
  const ctx=(p,token)=>({cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'read write delete'});
  async function binding(client,p) {
    return (await client.query('SELECT * FROM hambaft_agents.native_database_libraries WHERE workspace_id=$1 AND owner_id=$2',[p.workspace,p.user])).rows[0];
  }
  async function locked(p,fn) {
    const key=p.workspace+':'+p.user+':native_database_library', deadline=Date.now()+30000;
    let client, held=false;
    try {
      do {
        client=await pool.connect();
        held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 3)) AS locked',[key])).rows[0].locked;
        if (held) break;
        client.release(); client=null;
        await new Promise(resolve=>setTimeout(resolve,100));
      } while (Date.now()<deadline);
      if (!held) fail('database_library_busy');
      return await fn(client,await binding(client,p));
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 3))',[key]).catch(()=>{});
      client?.release();
    }
  }
  async function save(client,p,b) {
    await client.query(`UPDATE hambaft_agents.native_database_libraries SET database_id=$3,view_id=$4,fields=$5,state=$6
      WHERE workspace_id=$1 AND owner_id=$2`,[p.workspace,p.user,b.database_id,b.view_id,b.fields,b.state]);
  }
  async function privateSharing(p,id,token,email) {
    const detail=await auth.cloud('/api/sharing/workspace/'+p.workspace+'/access-details/v2?'+
      new URLSearchParams({type:'page',page_id:id}),token);
    if (!(detail?.view_id===id || detail?.target?.page_id===id) ||
        !Array.isArray(detail.shared_with) || detail.shared_with.some(person=>
          typeof person.email!=='string' || person.email.toLowerCase()!==String(email).toLowerCase()) ||
        !Array.isArray(detail.groups) || detail.groups.length) fail('database_library_private',403);
  }
  async function privateSpace(p,id,token,email) {
    const view=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:id,depth:'1'}),token);
    const info=await auth.cloud(base(p)+'/spaces/'+id+'/permission',token);
    if (view?.view_id!==id || view.is_space!==true || view.parent_view_id!==p.workspace ||
        view.is_locked || view.is_private!==true || view.is_published!==false ||
        info?.space_id!==id || info.permission?.visibility!=='private' ||
        info.permission.invite_link_enabled!==false || info.can_manage_space!==true ||
        info.current_user_access_level!==50 || info.explicit_member_count!==0) fail('database_library_private',403);
    await privateSharing(p,id,token,email);
  }
  async function privateDatabase(p,b,token,email) {
    await privateSpace(p,b.space_id,token,email);
    if (!uuid(b.database_id) || !uuid(b.view_id)) fail();
    await access(auth.cloud,token,base(p),b.database_id,true);
    const db=(await list(auth.cloud,token,base(p))).find(d=>d.id===b.database_id);
    if (!db?.views?.some(v=>v.view_id===b.view_id)) fail('database_library_private',403);
    for (const linked of db.views) {
      let id=linked.view_id; const seen=new Set();
      while (id!==b.space_id) {
        if (!uuid(id) || seen.has(id) || seen.size>=128) fail('database_library_private',403);
        seen.add(id);
        const view=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:id,depth:'1'}),token);
        if (view?.view_id!==id || view.is_locked || view.is_published!==false) fail('database_library_private',403);
        await privateSharing(p,id,token,email);
        id=view.parent_view_id;
      }
    }
  }
  async function findCreated(p,b,token,name) {
    const tree=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:b.space_id,depth:'2'}),token);
    if (tree?.view_id!==b.space_id || !Array.isArray(tree.children)) fail('database_library_pending');
    const pages=tree.children.filter(v=>v.parent_view_id===b.space_id && v.name===name);
    if (pages.length!==1) fail('database_library_pending');
    const page=pages[0], matches=(await list(auth.cloud,token,base(p))).filter(db=>
      extra(page).is_database_container ? db.id===extra(page).database_id : db.views?.some(v=>v.view_id===page.view_id));
    if (matches.length!==1 || !uuid(matches[0].id)) fail('database_library_pending');
    const views=matches[0].views.filter(v=>v.view_id===page.view_id ||
      (page.children ?? []).some(child=>child.view_id===v.view_id && child.parent_view_id===page.view_id));
    if (views.length!==1 || !uuid(views[0].view_id)) fail('database_library_pending');
    return {database_id:matches[0].id,view_id:views[0].view_id};
  }
  async function provision(client,p,b,token,email) {
    const l=labels[b.state.locale] ?? labels.fa;
    const persist=()=>save(client,p,b);
    if (b.state.stage==='space') {
      const tree=await auth.cloud(base(p)+'/folder?depth=1',token);
      if (!Array.isArray(tree?.children)) fail('database_library_pending');
      if (!tree.children.some(v=>v.view_id===b.space_id)) {
        if (b.state.requested) fail('database_library_pending');
        b.state={...b.state,requested:true}; await persist();
        await auth.cloud(base(p)+'/space',token,{method:'POST',body:{view_id:b.space_id,name:l.space,
          space_permission:1,space_icon:'',space_icon_color:''}});
      }
      await privateSpace(p,b.space_id,token,email);
      b.state={...b.state,stage:'database',requested:false}; await persist();
    }
    await privateSpace(p,b.space_id,token,email);
    if (b.state.stage==='database') {
      if (!b.database_id) {
        let created;
        if (b.state.requested) created=await findCreated(p,b,token,l.database);
        else {
          b.state={...b.state,requested:true}; await persist();
          const result=await execute('create_database',{parent_id:b.space_id,name:l.database,
            primary_field:{name:l.name,type:'text'},fields:[{name:l.link,type:'url'},{name:l.marker,type:'text'}],
            create_default_fields:false,create_sample_rows:false,default_view:{name:l.table,layout:'grid'},
            idempotency_key:randomUUID()},ctx(p,token));
          created={database_id:result.database_id,view_id:result.view_id};
        }
        if (!uuid(created.database_id) || !uuid(created.view_id)) fail('database_library_pending');
        Object.assign(b,created); await persist();
      }
      await privateDatabase(p,b,token,email);
      let fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail();
      if (fields.length===3 && fields.some(f=>f.is_primary && f.name==='Name') &&
          fields.some(f=>!f.is_primary && f.name==='Type') && fields.some(f=>!f.is_primary && f.name==='Done')) {
        await (dependencies.configure ?? configureCreatedDatabase)({cloud:auth.cloud,token,workspaceId:p.workspace,databaseId:b.database_id},
          b.view_id,{create_default_fields:false,create_sample_rows:false,primary_field:{name:l.name},default_view:{name:l.table,layout:'grid'}});
        fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      }
      for (const [key,type] of [['link','url'],['marker','text']]) {
        if (fields.some(f=>f.name===l[key])) continue;
        await execute('create_database_field',{database_id:b.database_id,name:l[key],type,idempotency_key:randomUUID()},ctx(p,token));
        fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      }
      const mapping={};
      for (const key of ['name','link','marker']) {
        const matches=fields.filter(f=>key==='name' ? f.is_primary===true : f.name===l[key]);
        if (matches.length!==1 || !matches[0].id) fail();
        mapping[key]=matches[0].id;
      }
      b.fields=mapping; b.state={...b.state,stage:'hide'}; await persist();
    }
    if (b.state.stage==='hide') {
      await privateDatabase(p,b,token,email);
      const schema=await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx(p,token));
      await execute('set_view_field_visibility',{database_id:b.database_id,view_id:b.view_id,field_id:b.fields.marker,
        visibility:'always_hidden',expected_revision:schema.revision,idempotency_key:randomUUID()},ctx(p,token));
      b.state={...b.state,stage:'ready'}; await persist();
    }
    if (b.state.stage!=='ready') fail('database_library_pending');
  }
  // Add the library columns once. Existing user-created columns are left alone.
  async function ensureDetails(client,p,b,token) {
    if (b.state.detailsVersion===1) return;
    const l=labels[b.state.locale] ?? labels.fa;
    let fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
    if (!Array.isArray(fields)) fail('database_library_schema');
    let mapping={...b.state.detailFields};
    for (const [key,type] of Object.entries(detailTypes)) {
      if (mapping[key]) continue;
      const matches=fields.filter(f=>f.name===l[key]);
      if (b.state.detailPending===key) {
        const expected=type==='date' ? /^(date|datetime)$/i : /^(text|richtext)$/i;
        if (matches.length!==1 || !expected.test(String(matches[0].field_type))) fail('database_library_pending');
        mapping[key]=matches[0].id;
      } else if (matches.length) {
        // A column with this name belongs to the user.
        mapping[key]=null;
      } else {
        b.state={...b.state,detailPending:key}; await save(client,p,b);
        let created;
        try {
          created=await execute('create_database_field',{database_id:b.database_id,name:l[key],type,
            idempotency_key:randomUUID()},ctx(p,token));
        } catch (error) {
          if (['VALIDATION_ERROR','PERMISSION_DENIED'].includes(error?.code)) {
            b.state={...b.state,detailPending:null}; await save(client,p,b);
          }
          throw error;
        }
        if (typeof created.field_id!=='string' || !created.field_id) fail('database_library_pending');
        mapping[key]=created.field_id;
        fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
        if (!Array.isArray(fields)) fail('database_library_schema');
      }
      b.state={...b.state,detailFields:mapping,detailPending:null}; await save(client,p,b);
    }
    if (b.state.newLibrary) {
      const order=[b.fields.name,...Object.keys(detailTypes).map(key=>mapping[key]),b.fields.link,b.fields.marker];
      // Reorder only a newly provisioned grid with exactly the expected columns.
      if (order.every(Boolean) && fields.length===order.length && fields.every(field=>order.includes(field.id))) {
        const schema=await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx(p,token));
        await execute('reorder_database_fields',{database_id:b.database_id,field_ids:order,
          expected_revision:schema.revision,idempotency_key:randomUUID()},ctx(p,token));
      }
    }
    b.state={...b.state,detailsVersion:1,newLibrary:false,detailsBackfill:true,detailsAfter:null}; await save(client,p,b);
  }
  function detailCells(b,view) {
    const details=extra(view).hambaft_library;
    const values={};
    for (const key of ['owner','status','description']) {
      const value=details?.version===1 && details[key];
      if (b.state.detailFields?.[key] && typeof value==='string' && value.trim()) values[b.state.detailFields[key]]=value.slice(0,500);
    }
    const time=view.last_edited_time;
    const parsed=typeof time==='number' || typeof time==='string' && /^\d{10,13}$/.test(time)
      ? Number(time)*(Number(time)<1e12 ? 1000 : 1) : Date.parse(time);
    if (b.state.detailFields?.lastEdited && Number.isFinite(parsed) && Math.abs(parsed)<=8.64e15)
      values[b.state.detailFields.lastEdited]=new Date(parsed).toISOString();
    return values;
  }
  async function sync(client,p,b,token,email) {
    await privateDatabase(p,b,token,email);
    const fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
    if (!Array.isArray(fields)) fail();
    const names=cellKeys(fields);
    if (!b.fields || ['name','link','marker'].some(k=>!names.has(b.fields[k])) ||
        fields.find(f=>f.id===b.fields.name)?.is_primary!==true ||
        !/url/i.test(String(fields.find(f=>f.id===b.fields.link)?.field_type)) ||
        !/^(text|richtext)$/i.test(String(fields.find(f=>f.id===b.fields.marker)?.field_type))) fail('database_library_schema');
    const rows=[]; let cursor,total;
    do {
      const page=await query({cloud:auth.cloud,base:base(p),token,args:{database_id:b.database_id,limit:100,...(cursor ? {cursor} : {})}});
      if (!Array.isArray(page.rows) || rows.length+page.rows.length>10000 || !Number.isSafeInteger(page.total) ||
          total!==undefined && total!==page.total || page.has_more && (!page.next_cursor || page.next_cursor===cursor)) fail();
      total=page.total; rows.push(...page.rows); cursor=page.next_cursor;
    } while (cursor);
    if (rows.length!==total) fail();
    const moveToLibraryTop=async rowId=>{
      const schema=await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx(p,token));
      if (!/^[a-f0-9]{64}$/.test(schema.revision ?? '')) fail('database_library_pending');
      try {
        await execute('move_database_row',{database_id:b.database_id,view_id:b.view_id,row_id:rowId,
          expected_revision:schema.revision,idempotency_key:randomUUID()},ctx(p,token));
      } catch (error) {
        if (error?.code!=='UNSUPPORTED_CAPABILITY') throw error;
      }
    };
    if (b.state.pending) {
      const found=rows.filter(r=>r.cells?.[names.get(b.fields.marker)]===b.state.pending);
      if (found.length!==1) fail('database_library_pending');
      await moveToLibraryTop(found[0].id);
      await client.query(`INSERT INTO hambaft_agents.native_database_library_entries(workspace_id,owner_id,database_id,row_id)
        VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,owner_id,database_id) DO UPDATE SET row_id=COALESCE(
          hambaft_agents.native_database_library_entries.row_id,EXCLUDED.row_id)`,[p.workspace,p.user,b.state.pending,found[0].id]);
      b.state={...b.state,pending:null}; await save(client,p,b);
    }
    const databases=await list(auth.cloud,token,base(p));
    const sources=new Map(databases.map(db=>[db.id,db]));
    const entries=libraryCatalogEntries(databases,b.database_id,p.workspace,origin);
    const entryById=new Map(entries.map(entry=>[entry.id,entry]));
    const bindings=(await client.query(`SELECT database_id,row_id FROM hambaft_agents.native_database_library_entries
      WHERE workspace_id=$1 AND owner_id=$2`,[p.workspace,p.user])).rows;
    const boundIds=new Set(bindings.map(item=>item.database_id));
    const boundDatabaseIds=new Set(bindings.filter(item=>item.row_id).map(item=>item.database_id));
    const denied=error=>error.code==='PERMISSION_DENIED' || error.code==='access_denied';
    async function sourceView(entry) {
      // The catalog may contain stale or inaccessible entries. Never copy
      // their names into the private index without checking current access.
      try {
        await access(auth.cloud,token,base(p),entry.id,false);
        const getView=id=>auth.cloud(base(p)+'/view/'+id+'?depth=0',token);
        const candidates=[entry.viewId,...(sources.get(entry.id)?.views ?? []).map(v=>v.view_id)];
        let view;
        for (const id of new Set(candidates)) {
          if (!uuid(id)) continue;
          let candidate;
          try { candidate=await getView(id); } catch (error) { if (denied(error)) continue; throw error; }
          const metadata=extra(candidate);
          if (candidate?.view_id!==id || metadata.database_id!==entry.id || metadata.is_database_container ||
              metadata.dashboard_owner || metadata.embedded || candidate.deleted_at || candidate.layout===11) continue;
          view=candidate;
          break;
        }
        if (!view) return null;
        entry.url=new URL('/app/'+p.workspace+'/'+view.view_id,origin).href;
        entry.name=view.name;
        if (uuid(view.parent_view_id)) {
          let parent;
          try { parent=await getView(view.parent_view_id); } catch (error) { if (!denied(error)) throw error; }
          const parentExtra=extra(parent);
          if (parent?.view_id===view.parent_view_id && parentExtra.is_database_container===true &&
              parentExtra.database_id===entry.id && typeof parent.name==='string') {
            entry.name=parent.name;
            return parent;
          }
        }
        return view;
      } catch (error) { if (denied(error)) return null; throw error; }
    }
    let count=0;
    const byMarker=new Map();
    for (const row of rows) {
      const marker=row.cells?.[names.get(b.fields.marker)];
      if (!uuid(row.id) || !uuid(marker)) continue;
      const matched=byMarker.get(marker) ?? []; matched.push(row); byMarker.set(marker,matched);
    }
    for (const [databaseId,matched] of byMarker) {
      const entry=entryById.get(databaseId);
      if (!entry || matched.length!==1 || boundDatabaseIds.has(databaseId)) continue;
      if (count===20) return true;
      const row=matched[0], source=await sourceView(entry);
      if (!source || row.cells?.[names.get(b.fields.link)]!==entry.url) continue;
      await client.query(`UPDATE hambaft_agents.native_database_library_entries SET row_id=$4
        WHERE workspace_id=$1 AND owner_id=$2 AND database_id=$3 AND row_id IS NULL`,[p.workspace,p.user,databaseId,row.id]);
      boundDatabaseIds.add(databaseId); count++;
    }
    const seen=new Set(boundIds);
    if (b.state.detailsBackfill) {
      const byId=new Map(entries.map(entry=>[entry.id,entry]));
      const remaining=rows.filter(row=>uuid(row.id) && (!b.state.detailsAfter || row.id>b.state.detailsAfter))
        .sort((a,c)=>a.id.localeCompare(c.id));
      for (const row of remaining) {
        if (count===20) return true;
        const entry=byId.get(row.cells?.[names.get(b.fields.marker)]);
        const source=entry && await sourceView(entry);
        if (source) {
          const current=await execute('get_database_row',{database_id:b.database_id,row_id:row.id,include_revision:true},ctx(p,token));
          if (!current.cells || typeof current.cells!=='object' || Array.isArray(current.cells)) fail('database_library_pending');
          const values=detailCells(b,source);
          const cells=Object.fromEntries(Object.entries(values).filter(([id])=>{
            const name=names.get(id);
            const value=current.cells[name];
            // Cloud returns an empty date as an object with null endpoints.
            const emptyDate=id===b.state.detailFields?.lastEdited && value && typeof value==='object' &&
              value.start===null && value.end==null;
            return name && (value == null || value==='' || emptyDate);
          }));
          if (Object.keys(cells).length) {
            if (!/^[a-f0-9]{64}$/.test(current.row_revision ?? '')) fail('database_library_pending');
            await execute('update_database_row',{database_id:b.database_id,row_id:row.id,
              cells,expected_revision:current.row_revision,idempotency_key:randomUUID()},ctx(p,token));
          }
        }
        b.state={...b.state,detailsAfter:row.id}; await save(client,p,b); count++;
      }
      b.state={...b.state,detailsBackfill:false,detailsAfter:null}; await save(client,p,b);
    }
    for (const entry of entries) {
      if (seen.has(entry.id)) continue;
      if (count===20) return true;
      const source=await sourceView(entry);
      if (!source || typeof entry.name!=='string') continue;
      b.state={...b.state,pending:entry.id}; await save(client,p,b);
      const created=await execute('create_database_row',{database_id:b.database_id,
        cells:{[b.fields.name]:entry.name,[b.fields.link]:entry.url,[b.fields.marker]:entry.id,...detailCells(b,source)},
        idempotency_key:randomUUID()},ctx(p,token));
      if (!uuid(created?.row_id)) fail('database_library_pending');
      await moveToLibraryTop(created.row_id);
      await client.query(`INSERT INTO hambaft_agents.native_database_library_entries(workspace_id,owner_id,database_id,row_id)
        VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,owner_id,database_id) DO UPDATE SET row_id=COALESCE(
          hambaft_agents.native_database_library_entries.row_id,EXCLUDED.row_id)`,[p.workspace,p.user,entry.id,created.row_id]);
      b.state={...b.state,pending:null}; await save(client,p,b);
      seen.add(entry.id); count++;
    }
    return false;
  }
  async function open(p,{create=false,locale='fa',syncIndex=true}={}) {
    if (!['fa','en'].includes(locale) || typeof create!=='boolean' || typeof syncIndex!=='boolean') fail('invalid_data',400);
    return locked(p,async(client,b)=>{
      if (!b && !create) return {viewId:null,more:false};
      const token=await auth.workspace(p), email=await auth.session(p);
      if (!b) {
        b={space_id:randomUUID(),database_id:null,view_id:null,fields:null,state:{stage:'space',locale,requested:false,newLibrary:true}};
        await client.query(`INSERT INTO hambaft_agents.native_database_libraries(workspace_id,owner_id,space_id,state)
          VALUES($1,$2,$3,$4)`,[p.workspace,p.user,b.space_id,b.state]);
      }
      if (b.state.stage!=='ready') await provision(client,p,b,token,email);
      if (b.state.detailsVersion!==1 || !syncIndex) await privateDatabase(p,b,token,email);
      await ensureDetails(client,p,b,token);
      if (!syncIndex) {
        return {viewId:b.view_id,more:false};
      }
      const more=await sync(client,p,b,token,email);
      return {viewId:b.view_id,more};
    });
  }

  // Read the current Library schema and the bound row for one database. The
  // private Library grid remains the source of truth for these properties.
  async function details(p,{databaseId}={}) {
    if (!uuid(databaseId)) fail('invalid_data',400);
    return locked(p,async(client,b)=>{
      if (!b || b.state.stage!=='ready' || !b.fields) return {properties:[]};
      if (databaseId===b.database_id) return {properties:[]};
      const token=await auth.workspace(p), email=await auth.session(p);
      await privateDatabase(p,b,token,email);
      await access(auth.cloud,token,base(p),databaseId,false);
      const databases=await list(auth.cloud,token,base(p));
      const entry=libraryCatalogEntries(databases,b.database_id,p.workspace,origin).find(item=>item.id===databaseId);
      if (!entry) return {properties:[]};
      const fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail('database_library_schema');
      const names=cellKeys(fields);
      if (['name','link','marker'].some(key=>!names.has(b.fields[key]))) fail('database_library_schema');
      const bindingRow=(await client.query(`SELECT row_id FROM hambaft_agents.native_database_library_entries
        WHERE workspace_id=$1 AND owner_id=$2 AND database_id=$3`,[p.workspace,p.user,databaseId])).rows[0];
      if (!uuid(bindingRow?.row_id)) return {properties:[]};
      const row=await execute('get_database_row',{database_id:b.database_id,row_id:bindingRow.row_id,include_revision:true},ctx(p,token));
      if (!row || typeof row.cells!=='object' || Array.isArray(row.cells) ||
          row.cells[names.get(b.fields.marker)]!==databaseId ||
          row.cells[names.get(b.fields.link)]!==entry.url) return {properties:[]};
      if (!/^[a-f0-9]{64}$/.test(row.row_revision ?? '')) fail('database_library_pending');
      return {canEdit:true,rowRevision:row.row_revision,properties:fields.filter(field=>field.id!==b.fields.name && field.id!==b.fields.link &&
        field.id!==b.fields.marker && typeof field.name==='string' && field.name.trim()).map(field=>({
          id:field.id,name:field.name,fieldType:field.field_type ?? 'text',value:row.cells[names.get(field.id)] ?? null,
          editable:editableFieldTypes.has(String(field.field_type ?? 'text').toLowerCase().replace(/[^a-z]/g,'')),
        }))};
    });
  }

  async function updateProperty(p,{databaseId,fieldId,value,expectedRevision}={}) {
    if (!uuid(databaseId) || typeof fieldId!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(fieldId) ||
        !/^[a-f0-9]{64}$/.test(expectedRevision ?? '')) fail('invalid_data',400);
    return locked(p,async(client,b)=>{
      if (!b || b.state.stage!=='ready' || !b.fields) fail('database_library_unavailable',404);
      if (databaseId===b.database_id) fail('database_library_field_readonly',403);
      const token=await auth.workspace(p), email=await auth.session(p);
      await privateDatabase(p,b,token,email);
      await access(auth.cloud,token,base(p),databaseId,false);
      const databases=await list(auth.cloud,token,base(p));
      const entry=libraryCatalogEntries(databases,b.database_id,p.workspace,origin).find(item=>item.id===databaseId);
      if (!entry) fail('database_library_row_changed',409);
      const fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail('database_library_schema');
      const names=cellKeys(fields), field=fields.find(item=>item.id===fieldId);
      if (!field || [b.fields.name,b.fields.link,b.fields.marker].includes(fieldId)) fail('database_library_field_readonly',403);
      const type=String(field.field_type ?? 'text').toLowerCase().replace(/[^a-z]/g,'');
      if (!editableFieldTypes.has(type)) fail('database_library_field_unsupported',400);
      let next=value;
      if (type==='richtext' || type==='text') {
        if (typeof value!=='string' || value.length>5000) fail('invalid_data',400);
      } else if (type==='number') {
        if (typeof value!=='number' || !Number.isFinite(value)) fail('invalid_data',400);
      } else if (type==='checkbox') {
        if (typeof value!=='boolean') fail('invalid_data',400);
      } else if (type==='datetime' || type==='date') {
        if (typeof value!=='string' || !/^\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2}))?$/.test(value) || !Number.isFinite(Date.parse(value))) fail('invalid_data',400);
      }
      const bindingRow=(await client.query(`SELECT row_id FROM hambaft_agents.native_database_library_entries
        WHERE workspace_id=$1 AND owner_id=$2 AND database_id=$3`,[p.workspace,p.user,databaseId])).rows[0];
      if (!uuid(bindingRow?.row_id)) fail('database_library_row_changed',409);
      const row=await execute('get_database_row',{database_id:b.database_id,row_id:bindingRow.row_id,include_revision:true},ctx(p,token));
      if (!row || !row.cells || row.cells[names.get(b.fields.marker)]!==databaseId ||
          row.cells[names.get(b.fields.link)]!==entry.url) fail('database_library_row_changed',409);
      if (!/^[a-f0-9]{64}$/.test(row.row_revision ?? '')) fail('database_library_pending');
      if (row.row_revision!==expectedRevision) {
        if (row.cells[names.get(fieldId)]===next) return {updated:true,rowRevision:row.row_revision,replayed:true};
        fail('database_library_conflict',409);
      }
      const result=await execute('update_database_row',{database_id:b.database_id,row_id:bindingRow.row_id,
        cells:{[fieldId]:next},expected_revision:row.row_revision,idempotency_key:randomUUID()},ctx(p,token));
      return {updated:true,rowRevision:result?.row_revision ?? null};
    });
  }

  async function addProperty(p,{name,type='text',idempotencyKey}={}) {
    if (typeof name!=='string' || !name.trim() || name.trim().length>80 || !Object.hasOwn(libraryFieldTypes,type) ||
        typeof idempotencyKey!=='string' || !/^[A-Za-z0-9_.:-]{8,128}$/.test(idempotencyKey)) fail('invalid_data',400);
    const propertyName=name.trim();
    return locked(p,async(client,b)=>{
      if (!b || b.state.stage!=='ready' || !b.fields) fail('database_library_unavailable',404);
      const token=await auth.workspace(p), email=await auth.session(p);
      await privateDatabase(p,b,token,email);
      const fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail('database_library_schema');
      const names=cellKeys(fields);
      if (['name','link','marker'].some(key=>!names.has(b.fields[key]))) fail('database_library_schema');
      const existing=fields.find(field=>typeof field.name==='string' && field.name.trim().toLocaleLowerCase()===propertyName.toLocaleLowerCase());
      if (existing) {
        const existingType=String(existing.field_type ?? '').toLowerCase().replace(/[^a-z]/g,'');
        const expected={text:'richtext',number:'number',date:'datetime',checkbox:'checkbox'}[type];
        if (existingType!==expected) fail('database_library_field_conflict',409);
        return {property:{id:existing.id,name:existing.name,fieldType:existing.field_type,editable:true,value:null},existing:true};
      }
      const created=await execute('create_database_field',{database_id:b.database_id,name:propertyName,type,
        idempotency_key:idempotencyKey},ctx(p,token));
      const field=created?.field_id && (await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token)).find(item=>item.id===created.field_id);
      if (!field) fail('database_library_pending');
      return {property:{id:field.id,name:field.name,fieldType:field.field_type ?? 'text',editable:true,value:null},existing:false};
    });
  }

  async function trashRows(p,{rowIds}={}) {
    if (!Array.isArray(rowIds) || rowIds.length<1 || rowIds.length>50 || rowIds.some(id=>!uuid(id)) ||
        new Set(rowIds).size!==rowIds.length) fail('invalid_data',400);
    return locked(p,async(client,b)=>{
      if (!b || b.state.stage!=='ready' || !b.fields) fail('database_library_unavailable',404);
      const token=await auth.workspace(p), email=await auth.session(p);
      await privateDatabase(p,b,token,email);
      const fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail('database_library_schema');
      const names=cellKeys(fields);
      if (!names.has(b.fields.marker) || !names.has(b.fields.link)) fail('database_library_schema');
      const records=[]; let cursor,total;
      do {
        const page=await query({cloud:auth.cloud,base:base(p),token,args:{database_id:b.database_id,limit:100,...(cursor ? {cursor} : {})}});
        if (!Array.isArray(page.rows) || !Number.isSafeInteger(page.total) ||
            total!==undefined && total!==page.total || page.has_more && (!page.next_cursor || page.next_cursor===cursor)) fail();
        total=page.total; records.push(...page.rows); cursor=page.next_cursor;
        if (records.length>10000) fail('database_library_limit');
      } while (cursor);
      if (records.length!==total) fail();
      const databases=await list(auth.cloud,token,base(p));
      const rowBindings=(await client.query(`SELECT database_id,row_id FROM hambaft_agents.native_database_library_entries
        WHERE workspace_id=$1 AND owner_id=$2 AND row_id=ANY($3::uuid[])`,[p.workspace,p.user,rowIds])).rows;
      const bindingByRow=new Map(rowBindings.map(item=>[item.row_id,item.database_id]));
      const trashedRowIds=[], failedRowIds=[];
      for (const rowId of rowIds) {
        const matches=records.filter(row=>row.id===rowId);
        if (matches.length!==1) { failedRowIds.push(rowId); continue; }
        const row=matches[0], databaseId=bindingByRow.get(rowId);
        const link=row.cells?.[names.get(b.fields.link)];
        if (!uuid(databaseId) || databaseId===b.database_id || row.cells?.[names.get(b.fields.marker)]!==databaseId || typeof link!=='string') { failedRowIds.push(rowId); continue; }
        try {
          await access(auth.cloud,token,base(p),databaseId,true);
          const database=databases.find(item=>item.id===databaseId);
          const permission=await auth.cloud(base(p)+'/collab/'+databaseId+'/permission?collab_type=1',token);
          const pageId=permission?.governing_view_id;
          if (!database || !uuid(pageId) || !Array.isArray(database.views) || database.views.length!==1 ||
              database.views[0].view_id!==pageId) { failedRowIds.push(rowId); continue; }
          const page=await auth.cloud(base(p)+'/view/'+pageId+'?depth=0',token);
          const metadata=extra(page);
          if (link!==new URL('/app/'+p.workspace+'/'+pageId,origin).href || page?.view_id!==pageId ||
              metadata.database_id!==databaseId || metadata.is_database_container || metadata.dashboard_owner || metadata.embedded ||
              page.is_locked || page.has_children || page.children?.length || page.deleted_at) {
            failedRowIds.push(rowId); continue;
          }
          const sourceView=database.views[0];
          if (extra(sourceView).dashboard_owner || extra(sourceView).embedded) { failedRowIds.push(rowId); continue; }
          await auth.cloud(base(p)+'/page-view/'+pageId+'/move-to-trash',token,{method:'POST'});
          trashedRowIds.push(rowId);
        } catch {
          failedRowIds.push(rowId);
        }
      }
      return {trashedRowIds,failedRowIds};
    });
  }
  return {open,details,updateProperty,addProperty,trashRows};
}
