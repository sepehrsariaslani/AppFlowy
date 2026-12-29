import { randomUUID } from 'node:crypto';
import { Problem, hash, requireId, textValue } from './security.js';
import { databaseAccess, executeExtended } from '../local-mcp/workspace-tools.js';

const string = {type:'string'};
const schema = properties => ({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const definitions = [
  ['search_pages','Search accessible page titles. Use an empty query to list accessible page names and IDs when choosing a parent for a new page or database.',{query:string},false],
  ['list_databases','List accessible workspace databases with their IDs. Read the fields of a selected database before editing it.',{},false],
  ['list_chats','List chats belonging to the signed-in user in this workspace. Use decimal string offset and limit to page through every chat.',{offset:string,limit:string},false],
  ['read_chat','Read messages from one of the signed-in user’s workspace chats. Use decimal string offset and limit to page through the full history.',{chat_id:string,offset:string,limit:string},false],
  ['rename_chat','Rename one of the signed-in user’s workspace chats.',{chat_id:string,name:string},true],
  ['database_fields','Read database fields.',{database_id:string},false],
  ['query_database','Read up to 100 database rows.',{database_id:string},false],
  ['print_template_list','قالب‌های چاپ شخصی این پایگاه را فهرست کن.',{database_id:string},false],
  ['print_template_get','ساختار کامل قالب چاپ شخصی را برای اصلاح بخوان.',{database_id:string,template_id:string},false],
  ['print_template_create','قالب چاپ pdfme بساز؛ پیش از ساخت شِمای پایگاه را بخوان و appflowyFieldId را به شناسهٔ واقعی هر فیلد پیوند بده.',
    {database_id:string,name:string,template_json:string},true],
  ['print_template_update','قالب چاپ را با expected_revision فعلی و changes_json شامل name و یا template به‌روزرسانی کن.',
    {database_id:string,template_id:string,expected_revision:string,changes_json:string},true],
  ['print_template_delete','پس از تأیید کاربر، قالب چاپ را با revision فعلی حذف کن.',
    {database_id:string,template_id:string,expected_revision:string,confirm:string},true],
  ['create_database','Create a table inside an editable page. parent_id must be an accessible page ID, found with search_pages when the user has not named a page. fields_json is a JSON array of initial fields; pass [] for the default schema.',{parent_id:string,name:string,fields_json:string},true],
  ['create_database_field','Add a supported field to a database. field_json is a JSON object with name and type.',{database_id:string,field_json:string},true],
  ['update_database_field','Rename a database field or edit its supported computed settings. changes_json is a JSON object.',{database_id:string,field_id:string,changes_json:string},true],
  ['create_database_row','Create a database row. Cells are a JSON object encoded as a string.',{database_id:string,cells_json:string},true],
  ['update_database_row','Edit cells on an existing row. Cells are a JSON object encoded as a string.',{database_id:string,row_id:string,cells_json:string},true],
  ['read_page','Read an accessible page.',{page_id:string},false],
  ['create_page','Create a page under a parent with text content.',{parent_id:string,name:string,body:string},true],
  ['append_text','Append paragraphs to a page.',{page_id:string,body:string},true],
  ['rename_page','Rename a page.',{page_id:string,name:string},true],
  ['propose_skill','Propose a reusable skill for user review.',{name:string,instructions:string},true],
];
export const toolCatalog = definitions.map(([name,description,props,write]) => ({name,description,parameters:schema(props),write}));
export function validateArgs(tool,args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Problem(400,'invalid_arguments');
  const keys=Object.keys(tool.parameters.properties);
  if (Object.keys(args).length!==keys.length || keys.some(k=>typeof args[k]!=='string' || args[k].length>20000)) throw new Problem(400,'invalid_arguments');
  for (const k of keys) {
    if (['database_id','page_id','parent_id','chat_id','row_id','target_database_id'].includes(k)) requireId(args[k]);
    if (k==='field_id' && !/^[A-Za-z0-9_-]{1,128}$/.test(args[k])) throw new Problem(400,'invalid_arguments');
    if (k==='template_id' && !/^[A-Za-z0-9_-]{1,128}$/.test(args[k])) throw new Problem(400,'invalid_arguments');
    if (k==='expected_revision' && !/^[1-9]\d{0,8}$/.test(args[k])) throw new Problem(400,'invalid_arguments');
  }
  return args;
}
export async function readDocument(auth,base,id,token) {
  // The page endpoint checks folder access and the collab endpoint checks
  // document access using the same user's credentials.
  const workspaceId=base.split('/').pop();
  const [page,document]=await Promise.all([
    auth.cloud(base+'/page-view/'+id,token),
    auth.cloud('/api/workspace/v1/'+workspaceId+'/collab/'+id+'/json?collab_type=0',token).catch(async error=>{
      if (error.code!=='cloud_unavailable' && !(error.status>=500)) throw error;
      // Cloud JSON conversion can fail for a valid native document. The
      // existing reader independently checks its permission and native state.
      return await executeExtended('get_document',{page_id:id},{cloud:auth.cloud,token,workspaceId});
    }),
  ]);
  return {view:page.view,collab:document.collab};
}
const componentFieldTypes = {
  text:['text','richtext'], number:['number'], date:['date','datetime'], select:['select','singleselect'],
  multi_select:['multiselect'], checkbox:['checkbox'], url:['url'],
};
const fieldName = value => String(value).trim().toLocaleLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ');

export async function createComponentField({pool,auth,principal,databaseId,name,type}) {
  requireId(databaseId);
  if (!Object.hasOwn(componentFieldTypes,type) || typeof name!=='string' || !name.trim() || name.length>100)
    throw new Problem(400,'invalid_arguments');
  const token=await auth.workspace(principal), base='/api/workspace/'+principal.workspace;
  await databaseAccess(auth.cloud,token,base,databaseId,true);
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [principal.workspace+':'+databaseId+':'+fieldName(name)]);
    const list=async()=>{
      const fields=await auth.cloud(base+'/database/'+databaseId+'/fields',token);
      if (!Array.isArray(fields)) throw new Problem(502,'cloud_unavailable');
      return fields.filter(field=>fieldName(field.name)===fieldName(name));
    };
    const match=fields=>{
      if (fields.length!==1 || !componentFieldTypes[type].includes(fieldName(fields[0].field_type).replace(/[_\s]/g,'')))
        throw new Problem(409,'field_conflict');
      return {id:fields[0].id,name:fields[0].name,field_type:fields[0].field_type};
    };
    let fields=await list();
    if (!fields.length) {
      await executeExtended('create_database_field',{database_id:databaseId,name:name.trim(),type,idempotency_key:randomUUID()},
        {cloud:auth.cloud,token,workspaceId:principal.workspace,userId:principal.user});
      fields=await list();
    }
    const result=match(fields);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
const paragraphs=body=>body.split('\n').map(line=>({type:'paragraph',data:{delta:[{insert:line}]}}));
export async function executeTool(name,args,p,auth,store,workers,runId) {
  const tool=toolCatalog.find(t=>t.name===name);
  if (!tool) throw new Problem(403,'tool_denied');
  validateArgs(tool,args);
  const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
  const call=(path,options)=>auth.cloud(base+path,token,options);
  const extended=async(operation,values)=>{
    const workspaceToken=await auth.workspace(p);
    return await executeExtended(operation,values,{cloud:auth.cloud,token:workspaceToken,workspaceId:p.workspace,userId:p.user});
  };
  const parseJson=(value,expected)=>{
    let parsed;
    try { parsed=JSON.parse(value); } catch { throw new Problem(400,'invalid_arguments'); }
    if (!parsed || typeof parsed!=='object' || (expected==='object' && Array.isArray(parsed)) ||
        (expected==='array' && !Array.isArray(parsed))) throw new Problem(400,'invalid_arguments');
    return parsed;
  };
  const pageArgs=(offset,limit)=>{
    if (!/^\d{1,8}$/.test(offset) || !/^\d{1,3}$/.test(limit)) throw new Problem(400,'invalid_arguments');
    const start=Number(offset), size=Number(limit);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(size) || size<1 || size>100) throw new Problem(400,'invalid_arguments');
    return {offset:start,limit:size};
  };
  const printTemplate=async(route,method,input={})=>{
    if (!workers?.handle) throw new Problem(503,'worker_service_unavailable');
    return await workers.handle(p,['print-templates',...route],method,input);
  };
  const printIdempotencyKey=()=>runId ? 'agent-print-'+hash(JSON.stringify([runId,p.workspace,p.user,name,args]))
    : 'agent-print-'+randomUUID();
  const revisionValue=value=>{
    const revision=Number(value);
    if (!Number.isSafeInteger(revision) || revision<1) throw new Problem(400,'invalid_arguments');
    return revision;
  };
  if (name==='print_template_list') return await printTemplate([args.database_id],'GET');
  if (name==='print_template_get') return await printTemplate([args.database_id,args.template_id],'GET');
  if (name==='print_template_create') {
    const template=parseJson(args.template_json,'object');
    return await printTemplate([args.database_id],'POST',
      {name:textValue(args.name,120),template,idempotencyKey:printIdempotencyKey()});
  }
  if (name==='print_template_update') {
    const changes=parseJson(args.changes_json,'object');
    if (!Object.keys(changes).length || Object.keys(changes).some(key=>!['name','template'].includes(key)))
      throw new Problem(400,'invalid_arguments');
    return await printTemplate([args.database_id,args.template_id],'PUT',
      {...changes,expectedRevision:revisionValue(args.expected_revision),idempotencyKey:printIdempotencyKey()});
  }
  if (name==='print_template_delete') {
    if (args.confirm!=='true') throw new Problem(400,'confirmation_required');
    return await printTemplate([args.database_id,args.template_id],'DELETE',
      {confirm:true,expectedRevision:revisionValue(args.expected_revision),idempotencyKey:printIdempotencyKey()});
  }
  if (name==='search_pages') {
    // Search names in the permission-filtered folder without invoking a
    // separate embedding provider or generating additional model charges.
    const folder=await call('/folder?depth=10'), query=args.query.toLocaleLowerCase();
    const found=[];
    const visit=views=>{ for (const v of views ?? []) {
      if (typeof v.name==='string' && v.name.toLocaleLowerCase().includes(query)) found.push({id:v.view_id ?? v.id,name:v.name});
      visit(v.children);
    }};
    visit(Array.isArray(folder) ? folder : folder?.children ?? folder?.outline);
    return found.slice(0,100);
  }
  if (name==='list_databases') {
    const databases=await call('/database');
    if (!Array.isArray(databases)) throw new Problem(502,'cloud_unavailable');
    const accessible=[];
    for (let offset=0;offset<databases.length;offset+=4) {
      const batch=await Promise.all(databases.slice(offset,offset+4).map(async database=>{
        try { await databaseAccess(auth.cloud,token,base,database.id); return database; }
        catch (error) { if (error.status===403 || error.status===404 || error.code==='PERMISSION_DENIED') return null; throw error; }
      }));
      accessible.push(...batch.filter(Boolean));
    }
    return accessible;
  }
  if (name==='list_chats') return await store.chats(p,pageArgs(args.offset,args.limit));
  if (name==='read_chat') return await store.chatTranscript(p,args.chat_id,pageArgs(args.offset,args.limit));
  if (name==='rename_chat') return await store.renameChat(p,args.chat_id,textValue(args.name,160));
  if (name==='database_fields') return await extended('get_database_schema',{database_id:args.database_id});
  if (name==='query_database') return await extended('query_database',{database_id:args.database_id,limit:100});
  if (name==='create_database') {
    const fields=args.fields_json.trim() ? parseJson(args.fields_json,'array') : [];
    return await extended('create_database',{parent_id:args.parent_id,name:textValue(args.name,160),fields,idempotency_key:randomUUID()});
  }
  if (name==='create_database_field') {
    const field=parseJson(args.field_json,'object');
    const current=await extended('get_database_schema',{database_id:args.database_id,include_revision:true});
    if (typeof field.name!=='string' || current.fields?.some(item=>item.name===field.name))
      throw new Problem(409,'field_conflict');
    return await extended('create_database_field',{...field,database_id:args.database_id,
      ...(['created_by','last_edited_by','subtable'].includes(field.type) ? {expected_revision:current.revision} : {}),
      idempotency_key:randomUUID()});
  }
  if (name==='update_database_field') {
    const changes=parseJson(args.changes_json,'object');
    const current=await extended('get_database_schema',{database_id:args.database_id,include_revision:true});
    return await extended('update_database_field',{...changes,database_id:args.database_id,field_id:args.field_id,
      expected_revision:current.revision,idempotency_key:randomUUID()});
  }
  if (name==='create_database_row') {
    const cells=parseJson(args.cells_json,'object');
    return await extended('create_database_row',{database_id:args.database_id,cells,idempotency_key:randomUUID()});
  }
  if (name==='update_database_row') {
    const cells=parseJson(args.cells_json,'object');
    const current=await extended('get_database_row',{database_id:args.database_id,row_id:args.row_id,include_revision:true});
    return await extended('update_database_row',{database_id:args.database_id,row_id:args.row_id,cells,
      expected_revision:current.revision,idempotency_key:randomUUID()});
  }
  if (name==='read_page') {
    await extended('get_page',{page_id:args.page_id});
    return await readDocument(auth,base,args.page_id,token);
  }
  if (name==='create_page') return await extended('create_page',{parent_id:args.parent_id,name:textValue(args.name,160),
    page_data:{type:'page',children:paragraphs(args.body)},idempotency_key:randomUUID()});
  if (name==='append_text') return await call('/page-view/'+args.page_id+'/append-block',{method:'POST',body:{blocks:paragraphs(args.body)}});
  if (name==='rename_page') return await call('/page-view/'+args.page_id+'/update-name',{method:'POST',body:{name:textValue(args.name,160)}});
  if (name==='propose_skill') return await store.save(p,'skill',{name:args.name,instructions:args.instructions});
}
