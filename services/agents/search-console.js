import { randomUUID } from 'node:crypto';
import { executeExtended, databaseAccess } from '../local-mcp/workspace-tools.js';
import { cellKeys } from '../local-mcp/tool-query.js';
import { readNativeRow, readNativeScalarValues, readNativeRelationIds } from '../local-mcp/native-row.js';
import { Problem, hash, requireId, uuid } from './security.js';

const kinds=['query','page','pair'];
const types=['web','image','video','news'];
const devices=['DESKTOP','MOBILE','TABLET'];
export const fieldTypes={title:'text',property:'text',clicks:'number',impressions:'number',ctr:'number',
  position:'number',start:'text',end:'text',searchType:'text',sourceKey:'text',status:'text'};
const fieldNames={title:'عنوان',property:'ویژگی Google',clicks:'کلیک',impressions:'نمایش',ctr:'نرخ کلیک',
  position:'میانگین جایگاه',start:'از تاریخ',end:'تا تاریخ',searchType:'نوع جست‌وجو',sourceKey:'کلید همگام‌سازی',status:'وضعیت',
  queryRelation:'عبارت جست‌وجو',pageRelation:'صفحه'};
const names={query:'عبارت‌های جست‌وجو',page:'صفحه‌های جست‌وجو',pair:'عملکرد عبارت و صفحه'};
const englishNames={query:'Search queries',page:'Search pages',pair:'Query and page performance'};
const englishFields={title:'Title',property:'Google property',clicks:'Clicks',impressions:'Impressions',ctr:'CTR',
  position:'Average position',start:'Start date',end:'End date',searchType:'Search type',sourceKey:'Sync key',
  status:'Status',queryRelation:'Query',pageRelation:'Page'};
const fail=(code,status=400)=>{ throw new Problem(status,code); };
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function dateString(date) { return date.toISOString().slice(0,10); }
function validDate(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && dateString(d)===value;
}
function shift(day,n) { return dateString(new Date(Date.parse(day+'T00:00:00Z')+n*86400000)); }
function localDay(now,zone) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(now).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
// Tehran time is resolved through the timezone database, including historical offset changes.
export function nextDaily(now=new Date()) {
  const zone='Asia/Tehran', day=localDay(now,zone);
  function atThree(d) {
    const target=Date.parse(d+'T03:00:00Z');
    let t=target;
    for (let i=0;i<3;i++) {
      const shown=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
        hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));
      const p=Object.fromEntries(shown.map(x=>[x.type,x.value]));
      const local=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');
      t+=target-local;
    }
    return new Date(t);
  }
  const today=atThree(day);
  return today>now ? today : atThree(shift(day,1));
}
export function normalizeReport(input={}) {
  if (!input || typeof input!=='object' || Array.isArray(input)) fail('invalid_report');
  const type=input.type ?? 'web', country=String(input.country ?? '').toLowerCase(), device=String(input.device ?? '').toUpperCase();
  const window=input.window ?? 'rolling';
  if (!types.includes(type) || country && !/^[a-z]{3}$/.test(country) || device && !devices.includes(device) ||
      !['rolling','fixed'].includes(window)) fail('invalid_report');
  if (window==='fixed') {
    if (!validDate(input.start) || !validDate(input.end) || input.start>input.end ||
        (Date.parse(input.end)-Date.parse(input.start))/86400000>500 ||
        input.end>=localDay(new Date(),'America/Los_Angeles')) fail('invalid_date_range');
    return {type,country,device,window,start:input.start,end:input.end};
  }
  return {type,country,device,window};
}
export function sourceKey(kind,keys) { return hash(JSON.stringify([kind,...keys])); }
function cellsHash(cells) {
  return hash(JSON.stringify(Object.entries(cells).sort(([a],[b])=>a<b ? -1 : a>b ? 1 : 0)));
}
function filters(report) {
  const filters=[];
  if (report.country) filters.push({dimension:'country',operator:'equals',expression:report.country});
  if (report.device) filters.push({dimension:'device',operator:'equals',expression:report.device});
  return filters.length ? [{groupType:'and',filters}] : undefined;
}
export function decodeRows(rows,kind) {
  const length=kind==='pair' ? 2 : 1;
  return (rows ?? []).map(row=>{
    if (!Array.isArray(row.keys) || row.keys.length!==length || row.keys.some(v=>typeof v!=='string' || !v) ||
        ['clicks','impressions','ctr','position'].some(k=>!Number.isFinite(row[k]) || row[k]<0))
      fail('search_console_response',502);
    return {keys:row.keys,clicks:row.clicks,impressions:row.impressions,ctr:row.ctr,position:row.position,
      sourceKey:sourceKey(kind,row.keys)};
  });
}
export function makeSearchConsole({pool,auth,oauth,env=process.env,fetchImpl=fetch,workspaceTools={executeExtended,databaseAccess}}) {
  const {executeExtended,databaseAccess}=workspaceTools;
  async function google(p,connection,path,body) {
    const item=(await pool.query("SELECT data->>'provider' AS provider FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind='connection'",
      [requireId(connection),p.workspace,p.user])).rows[0];
    if (item?.provider!=='google-search-console') fail('connection_missing',404);
    for (let attempt=0;attempt<3;attempt++) {
      const credential=await oauth.credentials(p,connection);
      let response;
      try {
        response=await fetchImpl('https://www.googleapis.com/webmasters/v3/'+path,{
          method:body ? 'POST' : 'GET',redirect:'error',signal:AbortSignal.timeout(30000),
          headers:{authorization:'Bearer '+credential.token,accept:'application/json',...(body ? {'content-type':'application/json'} : {})},
          ...(body ? {body:JSON.stringify(body)} : {})
        });
      } catch {
        if (attempt<2) { await sleep(500*2**attempt); continue; }
        fail('search_console_unavailable',502);
      }
      if (response.ok) return response.json();
      let reason='';
      if (response.status===403) {
        try { reason=(await response.json()).error?.errors?.[0]?.reason ?? ''; } catch {}
      }
      const quota=response.status===429 || ['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded'].includes(reason);
      if ((quota || response.status>=500) && attempt<2) { await sleep(500*2**attempt); continue; }
      if (quota) fail('search_console_quota',503);
      if (response.status===401) fail('provider_reconnect',401);
      if (response.status===403 || response.status===404) fail('search_console_access',403);
      fail('search_console_unavailable',502);
    }
  }
  async function connections(p) {
    await auth.workspace(p);
    return {available: Boolean(env.AGENTS_GOOGLE_CLIENT_ID && env.AGENTS_GOOGLE_CLIENT_SECRET),
      connections:(await pool.query("SELECT id,data->>'name' AS name FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind='connection' AND data->>'provider'='google-search-console' ORDER BY updated_at DESC",
        [p.workspace,p.user])).rows};
  }
  async function sites(p,id) {
    await auth.workspace(p);
    const response=await google(p,id,'sites');
    if (!Array.isArray(response.siteEntry ?? [])) fail('search_console_response',502);
    return (response.siteEntry ?? []).filter(s=>typeof s.siteUrl==='string' && s.permissionLevel && s.permissionLevel!=='siteUnverifiedUser')
      .map(s=>({property:s.siteUrl,permission:s.permissionLevel}));
  }
  async function checkSite(p,id,property) {
    if (typeof property!=='string' || property.length>2048 || !(await sites(p,id)).some(s=>s.property===property)) fail('search_console_access',403);
  }
  async function query(p,id,property,report,dimensions,start,end,offset,limit) {
    const result=await google(p,id,'sites/'+encodeURIComponent(property)+'/searchAnalytics/query',{
      startDate:start,endDate:end,dimensions,type:report.type,dataState:'final',startRow:offset,rowLimit:limit,
      ...(filters(report) ? {dimensionFilterGroups:filters(report)} : {})
    });
    if (result.rows!==undefined && !Array.isArray(result.rows)) fail('search_console_response',502);
    return result.rows ?? [];
  }
  async function range(p,id,property,report) {
    if (report.window==='fixed') return {start:report.start,end:report.end};
    const today=localDay(new Date(),'America/Los_Angeles'), end=shift(today,-1), start=shift(today,-14);
    const rows=await query(p,id,property,report,['date'],start,end,0,14);
    const days=rows.map(r=>r.keys?.[0]).filter(validDate).sort();
    if (!days.length) fail('search_console_no_final_data',409);
    const latest=days.at(-1);
    return {start:shift(latest,-27),end:latest};
  }
  async function preview(p,id,input) {
    const report=normalizeReport(input.report), kind=input.kind ?? 'query', offset=input.offset ?? 0;
    if (!kinds.includes(kind) || !Number.isSafeInteger(offset) || offset<0 || offset>1000000) fail('invalid_report');
    await checkSite(p,id,input.property);
    const dates=await range(p,id,input.property,report);
    const dimensions=kind==='pair' ? ['query','page'] : [kind];
    const raw=await query(p,id,input.property,report,dimensions,dates.start,dates.end,offset,51);
    return {...dates,rows:decodeRows(raw.slice(0,50),kind),next:raw.length>50 ? offset+50 : null};
  }
  function context(p,token) { return {cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'read write'}; }
  async function readManaged(p,table,rowId,token,fieldIds) {
    if (workspaceTools.readManaged) return workspaceTools.readManaged(p,table,rowId,token,fieldIds);
    const row=await readNativeRow({...context(p,token),databaseId:table.databaseId,rowId});
    try {
      const entries=Object.entries(table.fields).filter(([,id])=>fieldIds.includes(id));
      const scalar=entries.filter(([key])=>!key.endsWith('Relation')).map(([key,id])=>({
        id,type:fieldTypes[key]==='number' ? 1 : 0
      }));
      const values=readNativeScalarValues(row,scalar);
      for (const [key,id] of entries.filter(([key])=>key.endsWith('Relation'))) values[id]=readNativeRelationIds(row,id);
      return {revision:row.revision,values};
    } finally { row.doc.destroy(); }
  }
  async function verifyManaged(p,table,rowId,token,fieldIds,expected) {
    for (let attempt=0;attempt<5;attempt++) {
      const current=await readManaged(p,table,rowId,token,fieldIds);
      if (current.revision && cellsHash(current.values)===expected) return current;
      if (attempt<4) await sleep(300*(attempt+1));
    }
    fail('search_console_uncertain',409);
  }
  async function schema(p,id,token) {
    requireId(id);
    return executeExtended('get_database_schema',{database_id:id,include_revision:true},context(p,token));
  }
  async function tablePermission(p,id,token) {
    const base='/api/workspace/'+p.workspace;
    const permission=await auth.cloud(base+'/collab/'+id+'/permission?collab_type=1',token,
      {notFoundCode:'search_console_cloud_unsupported'});
    if (permission?.object_id!==id || permission.collab_type!==1 || permission.can_read!==true ||
        !uuid(permission.governing_view_id)) fail('access_denied',403);
    const viewId=permission.governing_view_id, seen=new Set();
    let current=viewId, space, locked=false, reachedWorkspace=false;
    for (let depth=0;depth<128;depth++) {
      if (!uuid(current) || seen.has(current)) fail('access_denied',403);
      seen.add(current);
      const view=await auth.cloud(base+'/folder?'+new URLSearchParams({root_view_id:current,depth:'1'}),token);
      if (view?.view_id!==current) fail('access_denied',403);
      locked ||= view.is_locked===true;
      if (view.is_space===true) space=current;
      if (view.parent_view_id===p.workspace) { reachedWorkspace=true; break; }
      current=view.parent_view_id;
    }
    if (!reachedWorkspace) fail('access_denied',403);
    // Unknown visibility is treated as shared. Verify both space membership and
    // direct page sharing before allowing an unconfirmed private destination.
    let isPrivate=false;
    if (space) {
      try {
        const info=await auth.cloud(base+'/spaces/'+space+'/permission',token);
        const details=await auth.cloud('/api/sharing/workspace/'+p.workspace+'/access-details/v2?'+
          new URLSearchParams({type:'page',page_id:viewId}),token);
        const email=await auth.session(p);
        isPrivate=info?.space_id===space && info.permission?.visibility==='private' && info.explicit_member_count===1 &&
          (details?.view_id===viewId || details?.target?.page_id===viewId) && Array.isArray(details.shared_with) &&
          details.shared_with.every(person=>typeof person.email==='string' && person.email.toLowerCase()===String(email).toLowerCase()) &&
          Array.isArray(details.groups) && details.groups.length===0;
      } catch (e) {
        if (!(e instanceof Problem) || e.code!=='access_denied') throw e;
      }
    }
    return {viewId,canWrite:permission.can_write===true && !locked,isPrivate};
  }
  async function databases(p) {
    const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
    const all=await auth.cloud(base+'/database',token), result=[];
    if (!Array.isArray(all)) fail('cloud_unavailable',502);
    for (const db of all) {
      try {
        const permission=await tablePermission(p,db.id,token);
        if (permission.canWrite)
          result.push({id:db.id,name:db.views?.[0]?.name ?? db.id,isPrivate:permission.isPrivate});
      } catch (e) { if (e instanceof Problem && e.status===403) continue; throw e; }
    }
    return result;
  }
  async function getSchema(p,id) {
    const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
    const permission=await tablePermission(p,id,token);
    if (!permission.canWrite) fail('access_denied',403);
    await databaseAccess(auth.cloud,token,base,id,true);
    const db=await schema(p,id,token);
    return {id,viewId:permission.viewId,isPrivate:permission.isPrivate,fields:db.fields.map(f=>({
      id:f.id,name:f.name,type:f.field_type,primary:f.is_primary===true,
      target:f.type_option?.database_id, twoWay:f.type_option?.is_two_way===true
    }))};
  }
  async function validateTables(p,tables,allowShared,token) {
    if (!tables || kinds.some(k=>!uuid(tables[k]?.databaseId)) ||
        new Set(kinds.map(k=>tables[k].databaseId)).size!==3) fail('invalid_tables');
    const schemas={};
    for (const kind of kinds) {
      const table=tables[kind], s=await getSchema(p,table.databaseId);
      if (!s.isPrivate && !allowShared) fail('shared_confirmation_required',403);
      const required=[...Object.keys(fieldTypes),...(kind==='pair' ? ['queryRelation','pageRelation'] : [])];
      if (!table.fields || required.some(k=>typeof table.fields[k]!=='string') ||
          new Set(required.map(k=>table.fields[k])).size!==required.length) fail('invalid_mapping');
      for (const key of required) {
        const field=s.fields.find(f=>f.id===table.fields[key]);
        const type=String(field?.type).toLowerCase();
        if (!field || (fieldTypes[key]==='text' && !['text','richtext'].includes(type)) ||
            (fieldTypes[key]==='number' && type!=='number') ||
            (key.endsWith('Relation') && (type!=='relation' || field.twoWay ||
              field.target!==tables[key==='queryRelation' ? 'query' : 'page'].databaseId)) ||
            (key==='title' && !field.primary)) fail('invalid_mapping');
      }
      schemas[kind]=s;
    }
    return schemas;
  }
  async function provision(p,locale,token,allowShared,save) {
    let ctx=context(p,token);
    const key=()=>randomUUID();
    const labels=locale==='en' ? englishFields : fieldNames, tableNames=locale==='en' ? englishNames : names;
    const space=await executeExtended('create_space',{name:'Google Search Console',visibility:'private',idempotency_key:key()},ctx);
    const parent=space.space?.view_id;
    if (!uuid(parent)) fail('search_console_provision',502);
    const tables={};
    await save({spaceId:parent,tables});
    for (const kind of kinds) {
      token=await auth.workspace(p); ctx=context(p,token);
      const fields=Object.entries(fieldTypes).filter(([k])=>k!=='title').map(([k,type])=>({name:labels[k],type}));
      const created=await executeExtended('create_database',{parent_id:parent,name:tableNames[kind],
        primary_field:{name:labels.title,type:'text'},fields,create_default_fields:false,create_sample_rows:false,
        idempotency_key:key()},ctx);
      const s=await schema(p,created.database_id,token);
      const mapping={};
      for (const k of Object.keys(fieldTypes)) {
        const matches=s.fields.filter(f=>f.name===labels[k]);
        if (matches.length!==1) fail('search_console_provision',502);
        mapping[k]=matches[0].id;
      }
      tables[kind]={databaseId:created.database_id,viewId:created.view_id,fields:mapping};
      await save({spaceId:parent,tables});
    }
    for (const [keyName,target] of [['queryRelation','query'],['pageRelation','page']]) {
      token=await auth.workspace(p); ctx=context(p,token);
      const s=await schema(p,tables.pair.databaseId,token);
      const r=await executeExtended('create_relation_field',{database_id:tables.pair.databaseId,
        name:labels[keyName],target_database_id:tables[target].databaseId,expected_revision:s.revision,
        source_limit:'one',idempotency_key:key()},ctx);
      tables.pair.fields[keyName]=r.field_id;
      await save({spaceId:parent,tables});
    }
    await validateTables(p,tables,allowShared,token);
    return tables;
  }
  async function createJob(p,input) {
    if (input.confirm!==true) fail('confirmation_required');
    const connectionId=requireId(input.connectionId), property=input.property, report=normalizeReport(input.report);
    await checkSite(p,connectionId,property);
    const token=await auth.workspace(p);
    const mode=input.destination?.mode;
    if (!['new','existing'].includes(mode)) fail('invalid_tables');
    const allowShared=input.sharedConfirmed===true;
    let existingTables;
    if (mode==='existing') {
      const schemas=await validateTables(p,input.destination.tables,allowShared,token);
      existingTables=Object.fromEntries(kinds.map(kind=>[kind,{databaseId:input.destination.tables[kind].databaseId,
        fields:Object.fromEntries([...Object.keys(fieldTypes),...(kind==='pair' ? ['queryRelation','pageRelation'] : [])]
          .map(key=>[key,input.destination.tables[kind].fields[key]])),viewId:schemas[kind].viewId}]));
    }
    const id=input.requestId ? requireId(input.requestId) : randomUUID();
    const locale=input.locale==='en' ? 'en' : 'fa';
    const fingerprint=hash(JSON.stringify([connectionId,property,report,mode,mode==='existing' ? input.destination.tables : null,
      allowShared,locale,input.daily===true]));
    const config={property,report,allowShared,locale,fingerprint,tables:existingTables ?? {},mode};
    const client=await pool.connect();
    let locked=false;
    try {
      locked=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',['gsc:'+id])).rows[0].locked;
      if (!locked) fail('sync_running',409);
    const inserted=await pool.query(`INSERT INTO hambaft_agents.search_console_jobs
      (id,workspace_id,owner_id,connection_id,principal,config,enabled,next_at,paused_reason)
      VALUES($1,$2,$3,$4,$5,$6,false,NULL,'provisioning') ON CONFLICT(id) DO NOTHING RETURNING id`,
      [id,p.workspace,p.user,connectionId,p,config]);
    if (!inserted.rowCount) {
      const existing=await getJob(p,id);
      if (existing.config.fingerprint!==fingerprint) fail('version_conflict',409);
      if (['provisioning','provision_failed'].includes(existing.paused_reason)) fail('search_console_provision',409);
      return publicJob(existing);
    }
    try {
      if (mode==='new') {
        config.tables=await provision(p,locale,token,allowShared,async progress=>{
          config.progress=progress;
          const saved=await pool.query("UPDATE hambaft_agents.search_console_jobs SET config=$1,updated_at=now() WHERE id=$2 AND paused_reason='provisioning'",[config,id]);
          if (!saved.rowCount) fail('connection_missing',409);
        });
      }
      delete config.progress;
      const enabled=input.daily===true;
      const saved=await pool.query(`UPDATE hambaft_agents.search_console_jobs SET config=$1,enabled=$2,requested=true,
        next_at=now(),paused_reason=NULL,updated_at=now() WHERE id=$3 AND paused_reason='provisioning'`,[config,enabled,id]);
      if (!saved.rowCount) fail('connection_missing',409);
    } catch (e) {
      await pool.query("UPDATE hambaft_agents.search_console_jobs SET paused_reason='provision_failed',updated_at=now() WHERE id=$1 AND paused_reason='provisioning'",[id]);
      throw new Problem(e instanceof Problem ? e.status : 502,'search_console_provision');
    }
    return publicJob(await getJob(p,id));
    } finally {
      if (locked) {
        try { await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['gsc:'+id]); }
        catch { client.release(true); throw new Problem(502,'cloud_unavailable'); }
      }
      client.release();
      if (timer) setTimeout(()=>void tick(),0);
    }
  }
  async function getJob(p,id) {
    const row=(await pool.query("SELECT * FROM hambaft_agents.search_console_jobs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3",
      [requireId(id),p.workspace,p.user])).rows[0];
    if (!row) fail('sync_missing',404);
    return row;
  }
  function publicJob(row) {
    return {id:row.id,connectionId:row.connection_id,config:row.config,enabled:row.enabled,requested:row.requested,
      nextAt:row.next_at,pausedReason:row.paused_reason,createdAt:row.created_at,run:row.run ?? null};
  }
  async function listJobs(p) {
    await auth.workspace(p);
    const rows=(await pool.query(`SELECT j.*, row_to_json(r) AS run FROM hambaft_agents.search_console_jobs j
      LEFT JOIN LATERAL (SELECT id,status,error,counts,started_at,finished_at FROM hambaft_agents.search_console_runs
        WHERE job_id=j.id ORDER BY started_at DESC LIMIT 1) r ON true
      WHERE j.workspace_id=$1 AND j.owner_id=$2 ORDER BY j.created_at DESC`,[p.workspace,p.user])).rows;
    return rows.map(publicJob);
  }
  async function changeJob(p,id,input) {
    if (input.confirm!==true) fail('confirmation_required');
    await auth.workspace(p);
    const job=await getJob(p,id);
    if (job.paused_reason==='provision_failed' || job.paused_reason==='provisioning') fail('search_console_provision',409);
    if (input.run!==true && typeof input.enabled!=='boolean') fail('invalid_report');
    if (input.run===true || input.enabled===true) {
      await checkSite(p,job.connection_id,job.config.property);
      await validateTables(p,job.config.tables,job.config.allowShared,await auth.workspace(p));
    }
    await pool.query(`UPDATE hambaft_agents.search_console_jobs SET principal=$1,
      enabled=COALESCE($2,enabled),requested=CASE WHEN $3 THEN true WHEN $2=false THEN false ELSE requested END,
      next_at=CASE WHEN $3 THEN now() WHEN $2=true THEN $4 ELSE next_at END,paused_reason=CASE WHEN $2=false AND NOT $3 THEN 'user_paused' ELSE NULL END,updated_at=now()
      WHERE id=$5 AND workspace_id=$6 AND owner_id=$7`,
      [p,typeof input.enabled==='boolean' ? input.enabled : null,input.run===true,nextDaily(),id,p.workspace,p.user]);
    if (timer) void tick();
    return publicJob(await getJob(p,id));
  }
  async function deleteJob(p,id,input) {
    if (input.confirm!==true) fail('confirmation_required');
    await auth.workspace(p);
    await getJob(p,id);
    // Serialize deletion with the worker. Never delete the destination tables or rows.
    const client=await pool.connect();
    try {
      const lock=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',['gsc:'+id])).rows[0].locked;
      if (!lock) fail('sync_running',409);
      try { await client.query('DELETE FROM hambaft_agents.search_console_jobs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',[id,p.workspace,p.user]); }
      finally { await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['gsc:'+id]); }
    } finally { client.release(); }
    return {ok:true};
  }
  async function collect(p,connection,property,report,dates,alive) {
    const data={query:new Map(),page:new Map(),pair:new Map()};
    for (const kind of kinds) {
      const dims=kind==='pair' ? ['query','page'] : [kind];
      for (let offset=0;;offset+=25000) {
        await alive();
        const raw=await query(p,connection,property,report,dims,dates.start,dates.end,offset,25000);
        for (const row of decodeRows(raw,kind)) {
          const previous=data[kind].get(row.sourceKey);
          if (previous && JSON.stringify(previous)!==JSON.stringify(row)) fail('search_console_unstable',409);
          data[kind].set(row.sourceKey,row);
        }
        if (data[kind].size>50000) fail('search_console_limit',409);
        if (raw.length<25000) break;
        if (offset>=50000) fail('search_console_limit',409);
      }
    }
    // A pair can reference a query or page absent from the corresponding aggregate.
    for (const {keys} of data.pair.values()) {
      for (const [kind,value] of [['query',keys[0]],['page',keys[1]]]) {
        const key=sourceKey(kind,[value]);
        if (!data[kind].has(key)) data[kind].set(key,{keys:[value],sourceKey:key,aggregateMissing:true});
      }
    }
    return data;
  }
  async function findPending(p,table,jobId,kind,token) {
    const s=await schema(p,table.databaseId,token), keys=cellKeys(s.fields);
    const keyName=keys.get(table.fields.sourceKey), found=new Map(), prefix='gsc:'+jobId+':';
    if (!keyName) fail('invalid_mapping',409);
    let cursor;
    do {
      token=await auth.token(p);
      const page=await executeExtended('query_database',{database_id:table.databaseId,limit:100,...(cursor ? {cursor} : {})},context(p,token));
      for (const row of page.rows) {
        const key=row.cells?.[keyName];
        if (typeof key==='string' && key.startsWith(prefix)) {
          const source=key.slice(prefix.length);
          if (found.has(source)) fail('search_console_uncertain',409);
          found.set(source,row.id);
        }
      }
      cursor=page.next_cursor;
    } while (cursor);
    return found;
  }
  async function synchronize(p,job,alive,counts) {
    const {config,connection_id:connection,id}=job;
    await checkSite(p,connection,config.property);
    let token=await auth.workspace(p);
    await validateTables(p,config.tables,config.allowShared,token);
    const dates=await range(p,connection,config.property,config.report);
    const data=await collect(p,connection,config.property,config.report,dates,alive);
    const journal=(await pool.query('SELECT * FROM hambaft_agents.search_console_rows WHERE job_id=$1',[id])).rows;
    const entries=new Map(journal.map(r=>[r.kind+':'+r.source_key,r])), rowIds={query:new Map(),page:new Map()};
    for (const kind of kinds) {
      counts[kind]={created:0,updated:0,unchanged:0,stale:0};
      const table=config.tables[kind], pending=journal.filter(r=>r.kind===kind && !r.row_id);
      let recovered;
      if (pending.length) recovered=await findPending(p,table,id,kind,token);
      for (const entry of pending) {
        const rowId=recovered.get(entry.source_key);
        if (!rowId || !entry.value_hash?.startsWith('pending:') || !Array.isArray(entry.pending_fields))
          fail('search_console_uncertain',409);
        const row=await readManaged(p,table,rowId,token,entry.pending_fields);
        const actual={};
        for (const field of entry.pending_fields) {
          if (!Object.values(table.fields).includes(field)) fail('search_console_uncertain',409);
          actual[field]=row.values[field];
        }
        const expected=entry.value_hash.slice('pending:'.length);
        if (!row.revision || cellsHash(actual)!==expected) fail('search_console_uncertain',409);
        await pool.query('UPDATE hambaft_agents.search_console_rows SET row_id=$1,revision=$2,value_hash=$3,pending_fields=NULL WHERE job_id=$4 AND kind=$5 AND source_key=$6',
          [rowId,row.revision,expected,id,kind,entry.source_key]);
        Object.assign(entry,{row_id:rowId,revision:row.revision,value_hash:expected});
      }
      let index=0;
      for (const row of data[kind].values()) {
        if (index++%20===0) {
          await alive();
          await auth.workspace(p);
        }
        token=await auth.token(p);
        const entry=entries.get(kind+':'+row.sourceKey);
        const permission=await tablePermission(p,table.databaseId,token);
        if (!permission.canWrite) fail('access_denied',403);
        if (!permission.isPrivate && !config.allowShared) fail('shared_confirmation_required',403);
        const values={title:row.keys.join(' | '),property:config.property,
          ...(row.aggregateMissing && entry?.row_id ? {} : {start:dates.start,end:dates.end}),
          searchType:config.report.type,sourceKey:'gsc:'+id+':'+row.sourceKey,
          status:config.locale==='en' ? (row.aggregateMissing ? 'No aggregate data' : 'Active') :
            (row.aggregateMissing ? 'بدون داده تجمیعی' : 'فعال')};
        for (const key of ['clicks','impressions','ctr','position']) if (row[key]!==undefined) values[key]=row[key];
        if (kind==='pair') {
          const q=rowIds.query.get(sourceKey('query',[row.keys[0]])), page=rowIds.page.get(sourceKey('page',[row.keys[1]]));
          if (!q || !page) fail('search_console_uncertain',409);
          values.queryRelation=[q]; values.pageRelation=[page];
        }
        const cells=Object.fromEntries(Object.entries(values).map(([k,v])=>[table.fields[k],v]));
        const valueHash=cellsHash(cells);
        let rowId=entry?.row_id;
        if (entry?.value_hash===valueHash && rowId) {
          counts[kind].unchanged++;
        } else if (rowId) {
          const current=await executeExtended('get_database_row',{database_id:table.databaseId,row_id:rowId,include_revision:true},context(p,token));
          if (current.revision!==entry.revision) fail('search_console_row_changed',409);
          await executeExtended('update_database_row',{database_id:table.databaseId,row_id:rowId,cells,
            expected_revision:current.revision,idempotency_key:randomUUID()},context(p,token));
          counts[kind].updated++;
        } else {
          // Record the intent before calling Cloud. An interrupted create is never blindly repeated.
          await pool.query('INSERT INTO hambaft_agents.search_console_rows(job_id,kind,source_key,value_hash,pending_fields) VALUES($1,$2,$3,$4,$5)',
            [id,kind,row.sourceKey,'pending:'+valueHash,Object.keys(cells)]);
          const created=await executeExtended('create_database_row',{database_id:table.databaseId,cells,idempotency_key:randomUUID()},context(p,token));
          rowId=created.row_id;
          if (!uuid(rowId)) fail('search_console_uncertain',409);
          counts[kind].created++;
        }
        if (entry?.value_hash!==valueHash || !entry?.row_id) {
          const current=await verifyManaged(p,table,rowId,token,Object.keys(cells),valueHash);
          await pool.query('UPDATE hambaft_agents.search_console_rows SET row_id=$1,revision=$2,value_hash=$3,pending_fields=NULL WHERE job_id=$4 AND kind=$5 AND source_key=$6',
            [rowId,current.revision,valueHash,id,kind,row.sourceKey]);
        }
        if (kind!=='pair') rowIds[kind].set(row.sourceKey,rowId);
      }
      // Preserve old rows and their last metrics when they leave the current report.
      for (const entry of journal.filter(r=>r.kind===kind && r.row_id && !data[kind].has(r.source_key))) {
        await alive();
        token=await auth.workspace(p);
        const permission=await tablePermission(p,table.databaseId,token);
        if (!permission.canWrite) fail('access_denied',403);
        if (!permission.isPrivate && !config.allowShared) fail('shared_confirmation_required',403);
        const staleHash=hash('stale:'+entry.source_key);
        if (entry.value_hash===staleHash) continue;
        const current=await executeExtended('get_database_row',{database_id:table.databaseId,row_id:entry.row_id,include_revision:true},context(p,token));
        if (current.revision!==entry.revision) fail('search_console_row_changed',409);
        await executeExtended('update_database_row',{database_id:table.databaseId,row_id:entry.row_id,
          cells:{[table.fields.status]:config.locale==='en' ? 'Absent from current report' : 'در گزارش فعلی نیست'},
          expected_revision:current.revision,idempotency_key:randomUUID()},context(p,token));
        const expectedStatus=config.locale==='en' ? 'Absent from current report' : 'در گزارش فعلی نیست';
        const updated=await verifyManaged(p,table,entry.row_id,token,[table.fields.status],cellsHash({[table.fields.status]:expectedStatus}));
        await pool.query('UPDATE hambaft_agents.search_console_rows SET revision=$1,value_hash=$2 WHERE job_id=$3 AND kind=$4 AND source_key=$5',
          [updated.revision,staleHash,id,kind,entry.source_key]);
        counts[kind].stale++;
      }
    }
    counts.range=dates;
  }
  let timer,active,stopping=false;
  async function tick() {
    if (stopping || active) return;
    active=(async()=>{
      const due=(await pool.query(`SELECT id FROM hambaft_agents.search_console_jobs
        WHERE (enabled OR requested) AND next_at<=now() ORDER BY next_at LIMIT 100`)).rows;
      for (const {id} of due) {
        if (stopping) break;
        const client=await pool.connect();
        let locked=false;
        try {
          locked=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',['gsc:'+id])).rows[0].locked;
          if (!locked) continue;
          const job=(await client.query(`UPDATE hambaft_agents.search_console_jobs SET requested=false,next_at=$2,updated_at=now()
            WHERE id=$1 AND (enabled OR requested) AND next_at<=now() RETURNING *`,[id,nextDaily()])).rows[0];
          if (!job) continue;
          await client.query("UPDATE hambaft_agents.search_console_runs SET status='interrupted',error='search_console_uncertain',finished_at=now() WHERE job_id=$1 AND status='running'",[id]);
          const runId=randomUUID(), counts={};
          await client.query("INSERT INTO hambaft_agents.search_console_runs(id,job_id,status) VALUES($1,$2,'running')",[runId,id]);
          const alive=async()=>{
            const current=(await pool.query('SELECT paused_reason FROM hambaft_agents.search_console_jobs WHERE id=$1',[id])).rows[0];
            if (!current || current.paused_reason) fail(current?.paused_reason ?? 'sync_missing',409);
            await auth.session(job.principal);
          };
          try {
            await alive();
            await synchronize(job.principal,job,alive,counts);
            await client.query("UPDATE hambaft_agents.search_console_runs SET status='completed',counts=$1,finished_at=now() WHERE id=$2",[counts,runId]);
          } catch (e) {
            const code=e instanceof Problem ? e.code : e?.code==='VERSION_CONFLICT' ? 'search_console_row_changed' :
              e?.code==='PERMISSION_DENIED' ? 'access_denied' : 'search_console_sync_failed';
            const transient=['search_console_quota','search_console_unavailable','cloud_unavailable'].includes(code);
            if (transient) {
              await client.query(`WITH finished AS (
                UPDATE hambaft_agents.search_console_runs SET status='failed',error=$1,counts=$2,finished_at=now() WHERE id=$3
              ) UPDATE hambaft_agents.search_console_jobs SET requested=true,next_at=now()+interval '15 minutes',updated_at=now()
                WHERE id=$4 AND paused_reason IS NULL`,[code,counts,runId,id]);
            } else {
              await client.query(`WITH finished AS (
                UPDATE hambaft_agents.search_console_runs SET status='failed',error=$1,counts=$2,finished_at=now() WHERE id=$3
              ) UPDATE hambaft_agents.search_console_jobs SET enabled=false,requested=false,
                paused_reason=COALESCE(paused_reason,$1),updated_at=now() WHERE id=$4`,[code,counts,runId,id]);
            }
          }
        } finally {
          if (locked) { try { await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['gsc:'+id]); } catch { client.release(true); continue; } }
          client.release();
        }
      }
    })();
    try { await active; } catch { /* The next tick retries database availability. */ } finally { active=undefined; }
  }
  function start() {
    stopping=false;
    if (timer) return;
    timer=setInterval(()=>void tick(),30000);
    timer.unref?.();
    void tick();
  }
  async function stop() { stopping=true; clearInterval(timer); timer=undefined; await active; }
  return {connections,sites,preview,databases,getSchema,createJob,listJobs,changeJob,deleteJob,start,stop};
}
