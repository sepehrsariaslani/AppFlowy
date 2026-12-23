import { randomUUID } from 'node:crypto';
import { configureCreatedDatabase, databaseAccess, executeExtended, listDatabases } from '../local-mcp/workspace-tools.js';
import { cellKeys, queryRows } from '../local-mcp/tool-query.js';
import { Problem, uuid } from './security.js';

const labels={
  fa:{space:'فضای خصوصی کتابخانه',database:'کتابخانه',name:'نام',link:'پیوند',marker:'شناسهٔ دیتابیس',table:'دیتابیس‌ها'},
  en:{space:'Private library space',database:'Library',name:'Name',link:'Link',marker:'Database ID',table:'Databases'},
};
const fail=(code='database_library_conflict',status=409)=>{throw new Problem(status,code);};
const extra=view=>{
  if (typeof view?.extra!=='string') return view?.extra ?? {};
  try { return JSON.parse(view.extra) ?? {}; } catch { return {}; }
};
export function libraryCatalogEntries(databases, ownId, workspace, origin) {
  const seen=new Set();
  return databases.flatMap(db=>{
    if (!uuid(db?.id) || db.id===ownId || seen.has(db.id) || !Array.isArray(db.views)) return [];
    const views=db.views.filter(v=>uuid(v?.view_id) && v.layout!==11 && !v.dashboard_owner && !extra(v).dashboard_owner);
    const container=views.find(v=>v.is_container || extra(v).is_database_container);
    const view=views.find(v=>!v.is_container && !extra(v).is_database_container && !v.embedded && !extra(v).embedded) ??
      views.find(v=>!v.is_container && !extra(v).is_database_container);
    if (!view || typeof (container ?? view).name!=='string') return [];
    seen.add(db.id);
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
    if (b.state.pending) {
      const found=rows.filter(r=>r.cells?.[names.get(b.fields.marker)]===b.state.pending);
      if (found.length!==1) fail('database_library_pending');
      await client.query(`INSERT INTO hambaft_agents.native_database_library_entries(workspace_id,owner_id,database_id)
        VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[p.workspace,p.user,b.state.pending]);
      b.state={...b.state,pending:null}; await save(client,p,b);
    }
    const seen=new Set((await client.query(`SELECT database_id FROM hambaft_agents.native_database_library_entries
      WHERE workspace_id=$1 AND owner_id=$2`,[p.workspace,p.user])).rows.map(r=>r.database_id));
    const databases=await list(auth.cloud,token,base(p));
    const sources=new Map(databases.map(db=>[db.id,db]));
    const entries=libraryCatalogEntries(databases,b.database_id,p.workspace,origin);
    const denied=error=>error.code==='PERMISSION_DENIED' || error.code==='access_denied';
    let count=0;
    for (const entry of entries) {
      if (seen.has(entry.id)) continue;
      if (count===20) return true;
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
        if (!view) continue;
        entry.url=new URL('/app/'+p.workspace+'/'+view.view_id,origin).href;
        entry.name=view.name;
        if (uuid(view.parent_view_id)) {
          let parent;
          try { parent=await getView(view.parent_view_id); } catch (error) { if (!denied(error)) throw error; }
          const parentExtra=extra(parent);
          if (parent?.view_id===view.parent_view_id && parentExtra.is_database_container===true &&
              parentExtra.database_id===entry.id && typeof parent.name==='string') entry.name=parent.name;
        }
        if (typeof entry.name!=='string') continue;
      } catch (error) { if (denied(error)) continue; throw error; }
      b.state={...b.state,pending:entry.id}; await save(client,p,b);
      await execute('create_database_row',{database_id:b.database_id,
        cells:{[b.fields.name]:entry.name,[b.fields.link]:entry.url,[b.fields.marker]:entry.id},
        idempotency_key:randomUUID()},ctx(p,token));
      await client.query(`INSERT INTO hambaft_agents.native_database_library_entries(workspace_id,owner_id,database_id)
        VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[p.workspace,p.user,entry.id]);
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
        b={space_id:randomUUID(),database_id:null,view_id:null,fields:null,state:{stage:'space',locale,requested:false}};
        await client.query(`INSERT INTO hambaft_agents.native_database_libraries(workspace_id,owner_id,space_id,state)
          VALUES($1,$2,$3,$4)`,[p.workspace,p.user,b.space_id,b.state]);
      }
      if (b.state.stage!=='ready') await provision(client,p,b,token,email);
      if (!syncIndex) {
        await privateDatabase(p,b,token,email);
        return {viewId:b.view_id,more:false};
      }
      const more=await sync(client,p,b,token,email);
      return {viewId:b.view_id,more};
    });
  }
  return {open};
}
