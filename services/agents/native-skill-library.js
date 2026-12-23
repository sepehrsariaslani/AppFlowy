import { randomUUID } from 'node:crypto';
import { configureCreatedDatabase, databaseAccess, executeExtended, listDatabases } from '../local-mcp/workspace-tools.js';
import { cellKeys, queryRows } from '../local-mcp/tool-query.js';
import { updateNativeRow } from '../local-mcp/native-row.js';
import { Problem, requireId, uuid, validateObject } from './security.js';
import { Store } from './store.js';
import { deleteSkill } from './skill-library.js';

const labels={
  fa:{space:'مهارت‌های شخصی ایجنت',database:'کتابخانهٔ مهارت‌ها',name:'نام',description:'توضیحات',
    instructions:'دستورالعمل',category:'دسته‌بندی',marker:'شناسهٔ اتصال مهارت',updated:'آخرین تغییر',
    table:'جدول',gallery:'شبکه',board:'تخته'},
  en:{space:'Personal agent skills',database:'Skill library',name:'Name',description:'Description',
    instructions:'Instructions',category:'Category',marker:'Skill connection ID',updated:'Last edited',
    table:'Table',gallery:'Gallery',board:'Board'},
};
const keys=['name','description','instructions','category','marker'];
const schemaKeys=[...keys,'updated'];
const fail=(code='skill_library_conflict',status=409)=>{throw new Problem(status,code);};
const same=(a,b)=>['name','description','instructions','category'].every(k=>(a[k] ?? '')===(b[k] ?? ''));
const context=(p,auth,token)=>({cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'read write delete'});
const base=p=>'/api/workspace/'+p.workspace;
function optionList(field) {
  let content=field?.type_option?.content ?? field?.type_option;
  if (typeof content==='string') { try { content=JSON.parse(content); } catch { fail(); } }
  if (!Array.isArray(content?.options)) fail();
  return content.options;
}
function categoryValue(value) {
  if (value==null || value==='') return '';
  if (Array.isArray(value)) {
    if (!value.length) return '';
    if (value.length!==1) fail();
    return categoryValue(value[0]);
  }
  if (typeof value==='string') return value;
  if (typeof value?.name==='string') return value.name;
  fail();
}
export function decodeSkillRows(rows,fields,mapping) {
  const names=cellKeys(fields);
  if (keys.some(key=>!names.has(mapping[key]))) fail();
  return rows.map(row=>{
    if (!uuid(row.id) || !row.cells || typeof row.cells!=='object') fail();
    const get=key=>row.cells[names.get(mapping[key])] ?? '';
    const data={name:get('name'),description:get('description'),instructions:get('instructions'),
      category:categoryValue(get('category'))};
    const marker=get('marker');
    if (Object.values(data).some(v=>typeof v!=='string') || typeof marker!=='string' || marker && !uuid(marker)) fail();
    return {rowId:row.id,marker,data};
  });
}

// Native database rows are authoritative once linked. The agent store remains
// the execution cache and keeps its existing skill IDs and agent references.
export function makeNativeSkillLibrary({pool,auth,dependencies={}}) {
  const raw=new Store(pool);
  const execute=dependencies.execute ?? executeExtended;
  const query=dependencies.query ?? queryRows;
  async function binding(client,p) {
    return (await client.query('SELECT * FROM hambaft_agents.native_skill_libraries WHERE workspace_id=$1 AND owner_id=$2',
      [p.workspace,p.user])).rows[0];
  }
  async function locked(p,fn) {
    const key=p.workspace+':'+p.user+':native_skill_library';
    const deadline=Date.now()+30000;
    let client, held=false;
    try {
      do {
        client=await pool.connect();
        held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 2)) AS locked',[key])).rows[0].locked;
        if (held) break;
        client.release(); client=null;
        await new Promise(resolve=>setTimeout(resolve,75));
      } while (Date.now()<deadline);
      if (!held) fail('skill_library_busy');
      return await fn(client,await binding(client,p));
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 2))',[key]).catch(()=>{});
      client?.release();
    }
  }
  async function updateBinding(client,p,b) {
    await client.query(`UPDATE hambaft_agents.native_skill_libraries SET database_id=$3,view_id=$4,fields=$5,state=$6
      WHERE workspace_id=$1 AND owner_id=$2`,[p.workspace,p.user,b.database_id,b.view_id,b.fields,b.state]);
  }
  async function privateSharing(p,id,token,email) {
    const details=await auth.cloud('/api/sharing/workspace/'+p.workspace+'/access-details/v2?'+
      new URLSearchParams({type:'page',page_id:id}),token);
    if (!(details?.view_id===id || details?.target?.page_id===id) ||
        !Array.isArray(details.shared_with) || details.shared_with.some(person=>
          typeof person.email!=='string' || person.email.toLowerCase()!==String(email).toLowerCase()) ||
        !Array.isArray(details.groups) || details.groups.length) fail('skill_library_private',403);
  }
  async function privateSpace(p,space,token) {
    const view=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:space,depth:'1'}),token);
    const info=await auth.cloud(base(p)+'/spaces/'+space+'/permission',token);
    if (view?.view_id!==space || view.is_space!==true || view.parent_view_id!==p.workspace ||
        view.is_locked || view.is_private!==true || view.is_published!==false ||
        info?.space_id!==space || info.permission?.visibility!=='private' ||
        info.permission.invite_link_enabled!==false || info.can_manage_space!==true ||
        info.current_user_access_level!==50 || info.explicit_member_count!==0) fail('skill_library_private',403);
    // The creator is implicit. Cloud counts only explicitly added members.
    await privateSharing(p,space,token,await auth.session(p));
  }
  async function privateDatabase(p,b,token) {
    await privateSpace(p,b.space_id,token);
    if (!uuid(b.database_id) || !uuid(b.view_id)) fail();
    await (dependencies.access ?? databaseAccess)(auth.cloud,token,base(p),b.database_id,true);
    const databases=await (dependencies.listDatabases ?? listDatabases)(auth.cloud,token,base(p));
    const database=databases.find(d=>d.id===b.database_id);
    if (!database?.views?.some(v=>v.view_id===b.view_id)) fail('skill_library_private',403);
    const email=await auth.session(p);
    for (const linkedView of database.views) {
      const seen=new Set(); let current=linkedView.view_id;
      while (current!==b.space_id) {
        if (!uuid(current) || seen.has(current) || seen.size>=128) fail('skill_library_private',403);
        seen.add(current);
        const view=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:current,depth:'1'}),token);
        if (view?.view_id!==current || view.is_locked || view.is_published!==false) fail('skill_library_private',403);
        await privateSharing(p,current,token,email);
        current=view.parent_view_id;
      }
    }
  }
  async function schema(p,b,token) {
    const result=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
    if (!Array.isArray(result) || !b.fields || schemaKeys.some(k=>{
      const field=result.find(f=>f.id===b.fields[k]), type=String(field?.field_type).toLowerCase();
      return !field || (k==='category' ? type!=='singleselect' : k==='updated' ? type!=='lasteditedtime' :
        !['text','richtext'].includes(type)) ||
        k==='name' && field.is_primary!==true;
    })) fail('skill_library_schema');
    return result;
  }
  async function readRows(p,b,token,fields) {
    const rows=[]; let cursor, total;
    do {
      const page=await query({cloud:auth.cloud,base:base(p),token,args:{database_id:b.database_id,limit:100,...(cursor ? {cursor} : {})}});
      if (!Array.isArray(page.rows) || rows.length+page.rows.length>10000 ||
          !Number.isSafeInteger(page.total) || total!==undefined && total!==page.total ||
          page.has_more && (!page.next_cursor || page.next_cursor===cursor)) fail('skill_library_limit');
      total=page.total;
      rows.push(...page.rows); cursor=page.next_cursor;
    } while (cursor);
    if (rows.length!==total) fail('skill_library_conflict');
    const latest=await schema(p,b,token);
    if (schemaKeys.some(key=>fields.find(f=>f.id===b.fields[key])?.name!==
        latest.find(f=>f.id===b.fields[key])?.name)) fail('skill_library_conflict');
    return decodeSkillRows(rows,fields,b.fields);
  }
  async function mappings(client,p) {
    return (await client.query('SELECT skill_id,row_id FROM hambaft_agents.native_skill_rows WHERE workspace_id=$1 AND owner_id=$2',
      [p.workspace,p.user])).rows;
  }
  async function mapRow(client,p,skillId,rowId) {
    await client.query(`INSERT INTO hambaft_agents.native_skill_rows(workspace_id,owner_id,skill_id,row_id)
      VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,owner_id,skill_id) DO NOTHING`,[p.workspace,p.user,skillId,rowId]);
    const stored=(await client.query(`SELECT row_id FROM hambaft_agents.native_skill_rows
      WHERE workspace_id=$1 AND owner_id=$2 AND skill_id=$3`,[p.workspace,p.user,skillId])).rows[0];
    if (stored?.row_id!==rowId) fail();
  }
  async function syncLocked(client,p,b,token) {
    if (b.state.stage!=='ready') fail('skill_library_pending');
    await privateDatabase(p,b,token);
    const fields=await schema(p,b,token), rows=await readRows(p,b,token,fields), links=await mappings(client,p);
    const byRow=new Map(links.map(l=>[l.row_id,l]));
    const present=new Set(rows.map(r=>r.rowId));
    if (present.size!==rows.length) fail();
    for (const row of rows) {
      const link=byRow.get(row.rowId);
      if (link && row.marker && row.marker!==link.skill_id ||
          link && link.skill_id!==row.rowId && row.marker!==link.skill_id ||
          !link && row.marker) fail();
      if (link && !row.data.name.trim()) fail('skill_library_incomplete');
      if (row.data.name.trim()) validateObject('skill',row.data);
    }
    // Never discard an execution-cache entry while an agent still refers to it.
    for (const link of links.filter(l=>!present.has(l.row_id))) {
      const used=await client.query(`SELECT 1 FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2
        AND kind='agent' AND coalesce(data->'skills','[]'::jsonb) @> jsonb_build_array($3::text) LIMIT 1`,
      [p.workspace,p.user,link.skill_id]);
      if (used.rowCount) fail('skill_in_use');
    }
    for (const link of links) {
      if (present.has(link.row_id)) continue;
      const current=await raw.get(p,'skill',link.skill_id).catch(e=>{if(e.code==='not_found') return null; throw e;});
      if (current) await deleteSkill(pool,p,link.skill_id,{version:current.version});
      await client.query('DELETE FROM hambaft_agents.native_skill_rows WHERE workspace_id=$1 AND owner_id=$2 AND skill_id=$3',
        [p.workspace,p.user,link.skill_id]);
    }
    for (const row of rows) {
      const link=byRow.get(row.rowId);
      if (link && row.marker && row.marker!==link.skill_id ||
          link && link.skill_id!==row.rowId && row.marker!==link.skill_id) fail();
      if (!link && row.marker) fail();
      if (!row.data.name.trim()) {
        if (link) fail('skill_library_incomplete');
        continue; // A native new-row editor can briefly contain an empty row.
      }
      const data=validateObject('skill',row.data), id=link?.skill_id ?? row.rowId;
      requireId(id);
      let current=await raw.get(p,'skill',id).catch(e=>{if(e.code==='not_found') return null; throw e;});
      if (!link && row.marker && !current) fail();
      if (current && !same(current.data,data)) current=await raw.save(p,'skill',data,id,current.version);
      if (!current) {
        const inserted=await client.query(`INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data)
          VALUES($1,$2,$3,'skill',$4) ON CONFLICT(id) DO NOTHING RETURNING id`,[id,p.workspace,p.user,data]);
        if (!inserted.rowCount) fail();
      }
      if (!link) await mapRow(client,p,id,row.rowId);
    }
    return {fields,rows,links:await mappings(client,p)};
  }
  async function ensureCategory(p,b,token,name) {
    if (!name) return;
    const fields=await schema(p,b,token), field=fields.find(f=>f.id===b.fields.category);
    const options=optionList(field);
    if (options.some(o=>o.name===name)) return;
    if (options.length>=100 || options.some(o=>o.name.toLocaleLowerCase()===name.toLocaleLowerCase())) fail('skill_library_schema');
    const current=await execute('get_database_schema',{database_id:b.database_id,include_revision:true},context(p,auth,token));
    await execute('set_database_select_options',{database_id:b.database_id,field_id:b.fields.category,
      options:[...options.map(({id,name,color})=>({id,name,...(color ? {color} : {})})),{name}],
      expected_revision:current.revision,idempotency_key:randomUUID()},context(p,auth,token));
  }
  async function cellsFor(p,b,token,data,marker) {
    if (data.category) await ensureCategory(p,b,token,data.category);
    const cells={};
    for (const key of ['name','description','instructions']) cells[b.fields[key]]=data[key] ?? '';
    if (data.category) cells[b.fields.category]=data.category;
    if (marker) cells[b.fields.marker]=marker;
    return cells;
  }
  async function findCreatedDatabase(p,b,token,name) {
    // Cloud represents a database page as a container with separate tab IDs.
    const tree=await auth.cloud(base(p)+'/folder?'+new URLSearchParams({root_view_id:b.space_id,depth:'2'}),token);
    if (tree?.view_id!==b.space_id || !Array.isArray(tree.children)) fail('skill_library_pending');
    const pages=tree.children.filter(v=>v.parent_view_id===b.space_id && v.name===name);
    if (pages.length>1) fail('skill_library_pending');
    if (!pages.length) return null;
    const page=pages[0];
    let extra=page.extra;
    if (typeof extra==='string') { try { extra=JSON.parse(extra); } catch { fail('skill_library_pending'); } }
    const databases=await (dependencies.listDatabases ?? listDatabases)(auth.cloud,token,base(p));
    const matches=databases.filter(db=>extra?.is_database_container===true
      ? db.id===extra.database_id : db.views?.some(v=>v.view_id===page.view_id));
    if (matches.length!==1 || !uuid(matches[0].id)) fail('skill_library_pending');
    const db=matches[0];
    const tabs=(db.views ?? []).filter(v=>v.view_id===page.view_id ||
      (page.children ?? []).some(child=>child.view_id===v.view_id && child.parent_view_id===page.view_id));
    if (tabs.length!==1 || !uuid(tabs[0].view_id)) fail('skill_library_pending');
    return {database_id:db.id,view_id:tabs[0].view_id};
  }
  async function provision(client,p,b,token,locale) {
    const l=labels[b.state.locale] ?? labels[locale] ?? labels.fa, ctx=context(p,auth,token);
    const persist=()=>updateBinding(client,p,b);
    if (b.state.stage==='space') {
      const tree=await auth.cloud(base(p)+'/folder?depth=1',token);
      if (!Array.isArray(tree?.children)) fail('skill_library_pending');
      const exists=tree.children.some(v=>v.view_id===b.space_id);
      if (!exists) {
        if (b.state.requested) fail('skill_library_pending');
        b.state={...b.state,requested:true}; await persist();
        await auth.cloud(base(p)+'/space',token,{method:'POST',body:{view_id:b.space_id,name:l.space,
          space_permission:1,space_icon:'',space_icon_color:''}});
      }
      await privateSpace(p,b.space_id,token);
      b.state={...b.state,stage:'database',requested:false}; await persist();
    }
    await privateSpace(p,b.space_id,token);
    if (b.state.stage==='database') {
      if (!b.database_id) {
        let found=await findCreatedDatabase(p,b,token,l.database);
        if (found && !b.state.requested) fail('skill_library_pending');
        if (!found) {
          if (b.state.requested) fail('skill_library_pending');
          b.state={...b.state,requested:true}; await persist();
          try {
            const created=await execute('create_database',{parent_id:b.space_id,name:l.database,
              primary_field:{name:l.name,type:'text'},fields:[{name:l.description,type:'text'},
                {name:l.instructions,type:'text'},{name:l.category,type:'select'},{name:l.marker,type:'text'},
                {name:l.updated,type:'last_edited_time'}],
              create_default_fields:false,create_sample_rows:false,default_view:{name:l.table,layout:'grid'},
              idempotency_key:randomUUID()},ctx);
            found={database_id:created.database_id,view_id:created.view_id};
          } catch (error) {
            if (error?.code!=='PARTIAL_FAILURE') {
              // These errors occur before the create request is sent.
              if (['VALIDATION_ERROR','PERMISSION_DENIED'].includes(error?.code)) {
                b.state={...b.state,requested:false}; await persist();
              }
              throw error;
            }
            // Older Cloud versions can create the container and then report
            // failure because the returned page ID is not a database tab ID.
            found=await findCreatedDatabase(p,b,token,l.database);
            if (!found) throw error;
          }
        }
        if (!uuid(found.database_id) || !uuid(found.view_id)) fail('skill_library_pending');
        Object.assign(b,found);
        await persist();
      }
      await privateDatabase(p,b,token);
      let fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
      if (!Array.isArray(fields)) fail('skill_library_schema');
      // Resume a page created before its default fields were initialized.
      if (fields.length===3 && fields.some(f=>f.is_primary && f.name==='Name') &&
          fields.some(f=>!f.is_primary && f.name==='Type') && fields.some(f=>!f.is_primary && f.name==='Done')) {
        await (dependencies.configure ?? configureCreatedDatabase)(
          {cloud:auth.cloud,token,workspaceId:p.workspace,databaseId:b.database_id},b.view_id,
          {create_default_fields:false,create_sample_rows:false,primary_field:{name:l.name},
            default_view:{name:l.table,layout:'grid'}});
        fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
        if (!Array.isArray(fields)) fail('skill_library_schema');
      }
      if (!fields.some(f=>f.is_primary && f.name===l.name)) fail('skill_library_schema');
      const types={description:'text',instructions:'text',category:'select',marker:'text',updated:'last_edited_time'};
      // Cloud may have created the page before a later field creation failed.
      for (const [key,type] of Object.entries(types)) {
        if (fields.some(f=>f.name===l[key])) continue;
        await execute('create_database_field',{database_id:b.database_id,name:l[key],type,
          idempotency_key:randomUUID()},ctx);
        fields=await auth.cloud(base(p)+'/database/'+b.database_id+'/fields',token);
        if (!Array.isArray(fields)) fail('skill_library_schema');
      }
      const mapping={};
      for (const key of schemaKeys) {
        const matches=fields.filter(f=>key==='name' ? f.is_primary===true : f.name===l[key]);
        if (matches.length!==1) fail('skill_library_pending');
        mapping[key]=matches[0].id;
      }
      b.fields=mapping; await schema(p,b,token);
      b.state={...b.state,stage:'views',requested:false}; await persist();
    }
    await privateDatabase(p,b,token);
    if (b.state.stage==='views') {
      for (const layout of ['gallery','board']) {
        const views=await execute('list_database_views',{database_id:b.database_id},ctx);
        if (!Array.isArray(views)) fail('skill_library_pending');
        const matches=views.filter(v=>v.name===l[layout]);
        if (matches.length>1) fail('skill_library_pending');
        let id=matches[0]?.view_id;
        if (!id) {
          if (b.state.requestedView===layout) fail('skill_library_pending');
          b.state={...b.state,requestedView:layout}; await persist();
          const created=await execute('create_database_view',{view_id:b.view_id,name:l[layout],layout,
            idempotency_key:randomUUID()},ctx);
          id=created.view_id;
        }
        if (!uuid(id)) fail('skill_library_pending');
        if (layout==='board' && !b.state.grouped) {
          const current=await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx);
          await execute('set_view_groups',{database_id:b.database_id,view_id:id,field_id:b.fields.category,
            expected_revision:current.revision,idempotency_key:randomUUID()},ctx);
          b.state={...b.state,grouped:true}; await persist();
        }
        b.state={...b.state,requestedView:null}; await persist();
      }
      b.state={...b.state,stage:'migrate',pending:null}; await persist();
    }
    if (b.state.stage==='migrate') {
      let fields=await schema(p,b,token);
      const rows=await readRows(p,b,token,fields);
      const existing=(await client.query(`SELECT id,data FROM hambaft_agents.objects
        WHERE workspace_id=$1 AND owner_id=$2 AND kind='skill' ORDER BY id`,[p.workspace,p.user])).rows;
      const links=await mappings(client,p), bySkill=new Map(links.map(x=>[x.skill_id,x.row_id]));
      for (const skill of existing) {
        const matches=rows.filter(r=>r.marker===skill.id);
        if (matches.length>1 || matches.length===1 && !same(matches[0].data,skill.data)) fail('skill_library_conflict');
        if (matches.length) {
          if (bySkill.has(skill.id) && bySkill.get(skill.id)!==matches[0].rowId) fail();
          await mapRow(client,p,skill.id,matches[0].rowId);
          if (b.state.pending===skill.id) { b.state={...b.state,pending:null}; await persist(); }
          continue;
        }
        if (bySkill.has(skill.id) || b.state.pending) fail('skill_library_pending');
        const data=validateObject('skill',skill.data);
        if (!data.name) fail('skill_library_incomplete');
        const cells=await cellsFor(p,b,token,data,skill.id);
        b.state={...b.state,pending:skill.id}; await persist();
        const created=await execute('create_database_row',{database_id:b.database_id,cells,idempotency_key:randomUUID()},ctx);
        if (!uuid(created.row_id)) fail('skill_library_pending');
        await mapRow(client,p,skill.id,created.row_id);
        bySkill.set(skill.id,created.row_id);
        b.state={...b.state,pending:null}; await persist();
      }
      if (b.state.pending) fail('skill_library_pending');
      b.state={...b.state,stage:'legacyViews',legacy:{}}; await persist();
    }
    if (b.state.stage==='legacyViews') {
      const saved=(await client.query(`SELECT id,name,config FROM hambaft_agents.skill_views
        WHERE workspace_id=$1 AND owner_id=$2 ORDER BY created_at,id`,[p.workspace,p.user])).rows;
      for (const old of saved) {
        let progress=b.state.legacy[old.id];
        if (progress?.done) continue;
        const {layout,sort,direction,category}=old.config;
        if (!['table','gallery','board'].includes(layout) || !['name','category','updated'].includes(sort) ||
            !['asc','desc'].includes(direction) || typeof category!=='string') fail('skill_library_conflict');
        if (!progress?.viewId) {
          const views=await execute('list_database_views',{database_id:b.database_id},ctx);
          if (!progress) {
            let name=old.name, n=2;
            while (views.some(v=>v.name===name)) name=old.name+' ('+(n++)+')';
            progress={name}; b.state.legacy[old.id]=progress; await persist();
          } else {
            const matches=views.filter(v=>v.name===progress.name);
            if (matches.length>1) fail('skill_library_pending');
            if (matches.length===1) progress.viewId=matches[0].view_id;
            else fail('skill_library_pending');
          }
          if (!progress.viewId) {
            const created=await execute('create_database_view',{view_id:b.view_id,name:progress.name,
              layout:layout==='table' ? 'grid' : layout,idempotency_key:randomUUID()},ctx);
            progress.viewId=created.view_id;
          }
          if (!uuid(progress.viewId)) fail('skill_library_pending');
          await persist();
        }
        const revision=async()=> (await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx)).revision;
        if (layout==='board') await execute('set_view_groups',{database_id:b.database_id,view_id:progress.viewId,
          field_id:b.fields.category,expected_revision:await revision(),idempotency_key:randomUUID()},ctx);
        await execute('set_view_sorts',{database_id:b.database_id,view_id:progress.viewId,
          sorts:[{field_id:b.fields[sort],direction}],expected_revision:await revision(),idempotency_key:randomUUID()},ctx);
        if (category) {
          await ensureCategory(p,b,token,category);
          const field=(await schema(p,b,token)).find(f=>f.id===b.fields.category);
          const option=optionList(field).find(o=>o.name===category);
          if (!option) fail('skill_library_schema');
          await execute('set_view_filters',{database_id:b.database_id,view_id:progress.viewId,operator:'and',
            rules:[{field_id:b.fields.category,condition:'equals',value:option.id}],
            expected_revision:await revision(),idempotency_key:randomUUID()},ctx);
        }
        progress.done=true; await persist();
      }
      const views=await execute('list_database_views',{database_id:b.database_id},ctx);
      if (!Array.isArray(views)) fail('skill_library_pending');
      for (const view of views) {
        if (!uuid(view.view_id)) fail('skill_library_pending');
        if (b.state.hiddenViews?.includes(view.view_id)) continue;
        const revision=(await execute('get_database_schema',{database_id:b.database_id,include_revision:true},ctx)).revision;
        await execute('set_view_field_visibility',{database_id:b.database_id,view_id:view.view_id,
          field_id:b.fields.marker,visibility:'always_hidden',expected_revision:revision,idempotency_key:randomUUID()},ctx);
        b.state={...b.state,hiddenViews:[...(b.state.hiddenViews ?? []),view.view_id]}; await persist();
      }
      b.state={...b.state,stage:'ready'}; await persist();
    }
    if (b.state.stage!=='ready') fail('skill_library_pending');
    return b.view_id;
  }
  async function open(p,locale='fa') {
    if (!['fa','en'].includes(locale)) fail('invalid_data',400);
    return locked(p,async(client,b)=>{
      const token=await auth.workspace(p);
      if (!b) {
        b={space_id:randomUUID(),database_id:null,view_id:null,fields:null,state:{stage:'space',locale,requested:false}};
        await client.query(`INSERT INTO hambaft_agents.native_skill_libraries(workspace_id,owner_id,space_id,state)
          VALUES($1,$2,$3,$4)`,[p.workspace,p.user,b.space_id,b.state]);
      }
      if (b.state.stage==='ready') { await privateDatabase(p,b,token); return {viewId:b.view_id}; }
      return {viewId:await provision(client,p,b,token,locale)};
    });
  }
  async function sync(p) {
    if (!(await binding(pool,p))) return false;
    return locked(p,async(client,b)=>{
      if (!b || b.state.stage!=='ready') return false;
      const token=await auth.workspace(p);
      await syncLocked(client,p,b,token); return true;
    });
  }
  async function save(p,input,id,version) {
    return locked(p,async(client,b)=>{
      if (!b) return raw.save(p,'skill',input,id,version);
      const token=await auth.workspace(p), ctx=context(p,auth,token);
      const {links}=await syncLocked(client,p,b,token);
      const data=validateObject('skill',input);
      if (!data.instructions) fail('invalid_data',400);
      let rowId;
      if (id) {
        const current=await raw.get(p,'skill',id), link=links.find(l=>l.skill_id===id);
        if (!link || current.version!==version) fail('version_conflict');
        rowId=link.row_id;
        const row=await execute('get_database_row',{database_id:b.database_id,row_id:rowId,include_revision:true},ctx);
        const cells=await cellsFor(p,b,token,data);
        // Empty select values are cleared in the native editor. Preserve the
        // existing category for older clients that omit the optional field.
        if (!Object.hasOwn(input,'category')) delete cells[b.fields.category];
        if (Object.hasOwn(input,'category') && !data.category && current.data.category) {
          const profile=await auth.cloud('/api/user/profile',token);
          if (profile?.uuid!==p.user || !/^\d+$/.test(profile.uid_string ?? '')) fail('skill_library_private',403);
          const fields=await schema(p,b,token);
          await (dependencies.updateNativeRow ?? updateNativeRow)({...ctx,databaseId:b.database_id,rowId},
            fields,{...cells,[b.fields.category]:[]},row.revision,profile.uid_string);
        } else await execute('update_database_row',{database_id:b.database_id,row_id:rowId,cells,
          expected_revision:row.revision,idempotency_key:randomUUID()},ctx);
      } else {
        const cells=await cellsFor(p,b,token,data);
        const created=await execute('create_database_row',{database_id:b.database_id,cells,idempotency_key:randomUUID()},ctx);
        if (!uuid(created.row_id)) fail('skill_library_pending');
        rowId=created.row_id;
      }
      const next=await syncLocked(client,p,b,token), link=next.links.find(l=>l.row_id===rowId);
      if (!link) fail('skill_library_pending');
      return raw.get(p,'skill',link.skill_id);
    });
  }
  async function remove(p,id,version) {
    return locked(p,async(client,b)=>{
      if (!b) return deleteSkill(pool,p,id,{version});
      const token=await auth.workspace(p), ctx=context(p,auth,token), {links}=await syncLocked(client,p,b,token);
      const current=await raw.get(p,'skill',id), link=links.find(l=>l.skill_id===id);
      if (!link || current.version!==version) fail('version_conflict');
      const linked=await client.query(`SELECT 1 FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2
        AND kind='agent' AND coalesce(data->'skills','[]'::jsonb) @> jsonb_build_array($3::text) LIMIT 1`,
      [p.workspace,p.user,id]);
      if (linked.rowCount) fail('skill_in_use');
      // Native deletion is performed in the database UI, which owns its
      // confirmation and trash/restore behavior. Legacy API cannot bypass it.
      fail('skill_library_use_database');
    });
  }
  async function legacyView(p,fn) {
    return locked(p,async(_client,b)=>{
      if (b) fail('skill_library_use_database');
      return fn();
    });
  }
  return {open,sync,save,remove,legacyView,raw};
}
