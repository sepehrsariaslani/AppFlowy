import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { databaseAccess, listDatabases } from './workspace-tools.js';
import { describeNativeBlock, mutateDocument, readNativeDocument } from './native-document.js';
import { withNativeWriteLock, requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';

const uuid = { type:'string', format:'uuid' };
const str = { type:'string' };
const obj = { type:'object' };
const revision = { type:'string', pattern:'^[a-f0-9]{64}$' };
const version = { type:'integer', minimum:1 };
const placement = { type:'string', enum:['block','view','page','row'] };
const kind = { type:'string', enum:['customBlock','customView','customPage'] };
const confirm = { type:'boolean' };
const spec = (name,description,scope,properties,required) => ({ name,description,requiredScope:scope,
  inputSchema:{ type:'object',properties,required,additionalProperties:false } });
const location = { placement,target_id:uuid,view_id:uuid };
export const componentDefinitions = [
  spec('generate_worker_component','از توضیح فارسی، پیش‌نویس قابل ویرایش می‌سازد. برای اصلاح پیش‌نویس draft_id یا برای ویرایش نسخهٔ منتشرشده worker_id را بفرستید. کد نمایش داده نمی‌شود.','write',
    {prompt:{type:'string',minLength:1,maxLength:4000},kind,placement,model:str,database_id:uuid,draft_id:uuid,worker_id:uuid},['prompt','kind','placement']),
  spec('get_worker_draft','نام و نیازهای اتصال پیش‌نویس موقت همین کاربر را بدون نمایش کد می‌خواند.','read',{id:uuid},['id']),
  spec('preview_worker_component','پیش‌نویس را با داده و مجوز مقصد در محیط خصوصی پیش‌نمایش می‌کند. پیش‌نمایش فقط‌خواندنی است.','write',
    {draft_id:uuid,placement,target_id:uuid,row_id:uuid,bindings:obj,configuration:obj,confirm_users:confirm},['draft_id','placement','target_id','bindings']),
  spec('get_worker_preview','مشخصات و مقصد پیش‌نمایش متعلق به همین کاربر را می‌خواند.','read',{id:uuid},['id']),
  spec('call_worker_preview','یک عملیات فقط‌خواندنی را روی دادهٔ پیش‌نمایش اجرا می‌کند.','read',
    {id:uuid,method:str,arguments:obj,row_id:uuid},['id','method','arguments']),
  spec('publish_worker_component','پس از تأیید کاربر، پیش‌نویس را منتشر می‌کند. پیش‌نویس ویرایش، نسخهٔ همان تعریف را افزایش می‌دهد. برای تلاش مجدد همان کلید را بفرستید.','write',
    {draft_id:uuid,idempotency_key:uuid,confirm},['draft_id','idempotency_key','confirm']),
  spec('get_worker_component_location','جایگاه و نسخهٔ قابل ویرایش صفحه یا نمای پایگاه را می‌خواند. برای نما شناسهٔ نمای میزبان لازم است.','read',
    location,['placement','target_id']),
  spec('install_worker_component','پس از تأیید، نسخهٔ منتشرشده را در صفحه، بلوک، نمای موجود یا جزئیات ردیف قرار می‌دهد. مجوزهای مقصد و منابع بررسی می‌شوند.', 'write',
    {...location,worker_id:uuid,version,bindings:obj,configuration:obj,expected_revision:revision,
      idempotency_key:uuid,block_id:str,after_block_id:str,replace:confirm,confirm,confirm_users:confirm},
    ['placement','target_id','worker_id','version','bindings','expected_revision','idempotency_key','confirm']),
  spec('remove_worker_component','پس از تأیید، جایگاه را از میزبان برمی‌دارد. تعریف و داده‌های ورکر حفظ می‌شوند.','write',
    {...location,block_id:str,expected_revision:revision,confirm},['placement','target_id','expected_revision','confirm']),
  spec('get_worker_instance','مجوزها، اتصال‌ها و نسخهٔ مؤلفهٔ نصب‌شده را می‌خواند.','read',{id:uuid},['id']),
  spec('read_worker_instance','دادهٔ زندهٔ مجاز مؤلفهٔ نصب‌شده را فقط می‌خواند.','read',
    {id:uuid,method:str,arguments:obj,row_id:uuid},['id','method','arguments']),
  spec('call_worker_instance','عملیات مجاز مؤلفهٔ نصب‌شده را روی داده اجرا می‌کند. نوشتن به تأیید صریح نیاز دارد.','write',
    {id:uuid,method:str,arguments:obj,row_id:uuid,confirm},['id','method','arguments']),
];

const names = new Set(componentDefinitions.map(tool => tool.name));
export const isComponentTool = name => names.has(name);
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const blockPattern = /^[A-Za-z0-9_-]{1,128}$/;
const readMethods = new Set(['database.schema','database.query','database.get','database.pageContent','page.get','page.content','row.get','user.get','user.list','user.avatar']);
const writeMethods = new Set(['database.create','database.update','database.pageAppend','database.pageUpdateBlock','page.rename','page.updateBlock','page.create','page.metadata','page.archivePreview','page.archive','page.restorePreview','page.restore','row.update']);
const fail = (code,message,details={}) => { throw new ToolError(code,message,false,details); };
const invalid = () => fail('VALIDATION_ERROR','ورودی مؤلفه معتبر نیست.');
const id = value => typeof value === 'string' && idPattern.test(value) ? value : invalid();
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const stable = value => Array.isArray(value) ? value.map(stable) : record(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key,stable(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const markers = {page:'hambaft_worker_page_v1',view:'hambaft_worker_view_v1',row:'hambaft_worker_row_v1'};

function extraOf(view) {
  let extra = view?.extra ?? {};
  if (typeof extra === 'string') { try { extra = JSON.parse(extra); } catch { invalid(); } }
  if (!record(extra)) invalid();
  return extra;
}

// Draft source stays on the server. Entries are short-lived and scoped to the
// authenticated user and workspace. A restart expires drafts without changing
// published components.
const drafts = new Map();
const draftLifetime = 30 * 60 * 1000;
const draftLimit = 64;
const draftByteLimit = 16 * 1024 * 1024;
function draftOwner(context) {
  if (!context.userId) fail('PERMISSION_DENIED','شناسهٔ کاربر تأیید نشد.');
  return id(context.workspaceId) + ':' + context.userId;
}
function saveDraft(context,pkg,source,placement) {
  const owner=draftOwner(context), now=Date.now(), bytes=Buffer.byteLength(JSON.stringify(pkg));
  if (bytes>draftByteLimit) invalid();
  for (const [key,item] of drafts) if (item.expires<=now) drafts.delete(key);
  while (drafts.size>=draftLimit || [...drafts.values()].reduce((n,item)=>n+item.bytes,bytes)>draftByteLimit)
    drafts.delete(drafts.keys().next().value);
  const draftId=randomUUID();
  const draft={owner,pkg,source,placement,bytes,expires:now+draftLifetime};
  drafts.set(draftId,draft);
  return draftSummary(draftId,draft);
}
function getDraft(context,key) {
  const item=drafts.get(id(key));
  if (!item || item.owner!==draftOwner(context) || item.expires<=Date.now())
    fail('RESOURCE_NOT_FOUND','پیش‌نویس منقضی شده یا در دسترس نیست. دوباره آن را بسازید.');
  return item;
}
function draftSummary(draftId,draft) {
  const {name,kind,placements,databases,pages,properties,users}=draft.pkg.manifest;
  return {draft_id:draftId,name,kind,placements,placement:draft.placement,databases,pages,properties,
    ...(users ? {users} : {}),...(draft.source ? {worker_id:draft.source.id,version:draft.source.version} : {}),
    expires_in_seconds:Math.max(0,Math.floor((draft.expires-Date.now())/1000))};
}

function previewUrl(origin,workspace,preview,row) {
  let url;
  try { url=new URL('/app/' + id(workspace),origin); } catch { invalid(); }
  if (!['https:','http:'].includes(url.protocol)) invalid();
  url.searchParams.set('workerPreview',id(preview));
  if (row!==undefined) url.searchParams.set('rowId',id(row));
  return url.href;
}

function agentClient(config,token,workspace,fetchImpl) {
  let origin;
  try {
    origin = new URL(config.agentsUrl);
    if (!['http:','https:'].includes(origin.protocol) || !['hambaft_agents','localhost','127.0.0.1'].includes(origin.hostname) ||
        origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error();
  } catch { fail('UNSUPPORTED_CAPABILITY','سرویس ورکر پیکربندی نشده است.'); }
  return async (path,method='GET',body) => {
    let response, data;
    try {
      response = await fetchImpl(origin.origin + '/agent-api/w/' + id(workspace) + '/' + path, {
        method, redirect:'error', signal:AbortSignal.timeout(path==='worker-generation' ? 240000 : 120000),
        headers:{authorization:'Bearer ' + token,'content-type':'application/json'},
        ...(body === undefined ? {} : {body:JSON.stringify(body)}),
      });
      const raw = await response.text();
      if (Buffer.byteLength(raw)>3*1024*1024) throw new Error();
      data = JSON.parse(raw);
    } catch { fail('UPSTREAM_ERROR','سرویس ورکر پاسخ معتبر نداد.'); }
    if (!response.ok) {
      if (data?.error==='worker_build_failed' && typeof data.diagnostic==='string' &&
          /^(?:(?:Syntax error|Unsupported import|Missing source file|Compilation failed)(?: at (?:[\w-]+\/)*[\w-]+\.(?:tsx?|jsx?|mjs|css)(?::\d{1,6})?)?|View must read live database rows through the worker SDK)$/.test(data.diagnostic) &&
          data.diagnostic.length<=200) fail('BUILD_FAILED','ساخت پیش‌نویس ناموفق بود. پیش‌نویس را اصلاح و دوباره پیش‌نمایش کن.',{diagnostic:data.diagnostic});
      if (data?.error==='worker_build_failed') fail('UPSTREAM_ERROR','سرویس ساخت پاسخ قابل بررسی نداد.');
      if ([401,403].includes(response.status)) fail('PERMISSION_DENIED','مجوز ورکر یا منبع تأیید نشد.');
      if (response.status===409) fail('VERSION_CONFLICT','نسخه یا جایگاه ورکر تغییر کرده است.');
      if (response.status===429) fail('RATE_LIMITED','سقف درخواست‌های ورکر پر شده است.');
      if (response.status===400 || response.status===422) fail('VALIDATION_ERROR','بسته یا اتصال‌های ورکر معتبر نیستند.');
      fail('UPSTREAM_ERROR','سرویس ورکر درخواست را انجام نداد.');
    }
    return data;
  };
}

// The web editor stores the instance marker on the host view, or on an html_embed block.
async function hostLocation(context,args,write=false) {
  const {cloud,token,workspaceId} = context;
  const target = id(args.target_id), place = args.placement, base = '/api/workspace/' + id(workspaceId);
  if (!['block','view','page','row'].includes(place)) invalid();
  if (place==='block' || place==='page') {
    if (args.view_id !== undefined) invalid();
  } else {
    const viewId = id(args.view_id);
    await databaseAccess(cloud,token,base,target,write);
    const db = (await listDatabases(cloud,token,base)).find(item=>item.id===target);
    if (!db?.views?.some(view=>view.view_id===viewId)) fail('PERMISSION_DENIED','نمای میزبان به این پایگاه تعلق ندارد.');
    if (place==='row') {
      const permission = await cloud(base + '/collab/' + target + '/permission?collab_type=1',token);
      if (permission?.governing_view_id !== viewId) fail('VALIDATION_ERROR','جایگاه ردیف باید نمای اصلی پایگاه باشد.');
    }
  }
  const hostId = args.view_id ?? target;
  const view = await cloud(base + '/folder?' + new URLSearchParams({root_view_id:hostId,depth:'1'}),token);
  if (view?.view_id!==hostId || write && view.is_locked===true) fail('PERMISSION_DENIED','میزبان پیدا نشد یا قفل است.');
  const permission = await cloud(base + '/collab/' + hostId + '/permission?collab_type=0',token);
  if (permission?.object_id!==hostId || permission.collab_type!==0 || permission.can_read!==true || write && permission.can_write!==true)
    fail('PERMISSION_DENIED','مجوز میزبان تأیید نشد.');
  if (place==='block') {
    const state = await readNativeDocument({cloud,token,workspaceId,pageId:hostId,write});
    try {
      const blocks = state.rootChildren.toArray().flatMap(blockId => {
        const block = describeNativeBlock(state,blockId);
        return block.type==='html_embed' && block.data?.hambaftWorkerBlock?.version===1
          ? [{block_id:blockId,instance_id:block.data.hambaftWorkerBlock.instanceId ?? null}] : [];
      });
      return {revision:state.revision,blocks,hostId};
    } finally { state.doc.destroy(); }
  }
  const page = await cloud(base + '/page-view/' + hostId,token);
  const detail = page?.view ?? page;
  if (detail?.view_id!==hostId) fail('PERMISSION_DENIED','فرادادهٔ میزبان تأیید نشد.');
  const extra = extraOf(detail);
  return {revision:digest(extra),instance_id:extra[markers[place]]?.instanceId ?? null,hostId,extra};
}

async function saveExtra(context,hostId,expected,extra) {
  const {cloud,token,workspaceId} = context, base = '/api/workspace/' + workspaceId;
  const path = base + '/page-view/' + hostId;
  try {
    await cloud(path + '/update-extra-if-unchanged',token,{method:'POST',body:{expected_extra:expected,extra}});
  } catch (error) {
    if (error.upstreamStatus!==404) throw error;
    // Older Cloud versions lack the conditional endpoint. Recheck permissions and
    // metadata immediately before the existing ACL-checked writer.
    const page = await cloud(base + '/page-view/' + hostId,token);
    const view = page?.view ?? page;
    const permission = await cloud(base + '/collab/' + hostId + '/permission?collab_type=0',token);
    if (view?.view_id!==hostId || view.is_locked || permission?.object_id!==hostId || permission.collab_type!==0 || permission.can_write!==true)
      fail('PERMISSION_DENIED','مجوز ویرایش میزبان تأیید نشد.');
    if (digest(extraOf(view))!==digest(expected)) fail('VERSION_CONFLICT','فرادادهٔ میزبان تغییر کرده است.');
    await cloud(path + '/update-extra',token,{method:'POST',body:{extra:JSON.stringify(extra)}});
  }
}

async function changeHost(context,args,instanceId) {
  const {cloud,token,workspaceId} = context, place=args.placement;
  const hostId = place==='block' || place==='page' ? id(args.target_id) : id(args.view_id);
  if (args.block_id!==undefined && !blockPattern.test(args.block_id) ||
      args.after_block_id!==undefined && !blockPattern.test(args.after_block_id)) invalid();
  if (place!=='block' && (args.block_id!==undefined || args.after_block_id!==undefined)) invalid();
  if (place==='block') {
    return withNativeWriteLock(JSON.stringify([workspaceId,'worker-block',hostId]), () =>
      mutateDocument({cloud,token,workspaceId,pageId:hostId},args.expected_revision,state => {
        const children = state.rootChildren, order = children.toArray();
        if (args.block_id) {
          if (!order.includes(args.block_id) || args.after_block_id) invalid();
          const block = describeNativeBlock(state,args.block_id);
          if (block.type!=='html_embed' || block.data?.hambaftWorkerBlock?.version!==1 || block.children.length ||
              state.blocks.get(args.block_id).has('external_id')) invalid();
          const index = order.indexOf(args.block_id);
          if (!instanceId) {
            state.doc.transact(()=>{children.delete(index,1);state.blocks.delete(args.block_id);state.children.delete(args.block_id);},'hambaft-mcp');
          } else state.blocks.get(args.block_id).set('data',JSON.stringify({...block.data,hambaftWorkerBlock:{version:1,instanceId}}));
          return {block_id:args.block_id};
        }
        if (!instanceId || args.after_block_id && !order.includes(args.after_block_id)) invalid();
        let blockId;
        do { blockId=randomBytes(6).toString('base64url'); } while (state.blocks.has(blockId) || state.children.has(blockId));
        const block = new Y.Map();
        block.set('id',blockId); block.set('ty','html_embed'); block.set('parent',state.rootId);
        block.set('children',blockId); block.set('data',JSON.stringify({hambaftWorkerBlock:{version:1,instanceId}}));
        state.doc.transact(()=>{state.blocks.set(blockId,block);state.children.set(blockId,new Y.Array());
          children.insert(args.after_block_id ? order.indexOf(args.after_block_id)+1 : order.length,[blockId]);},'hambaft-mcp');
        return {block_id:blockId};
      }));
  }
  const current = await hostLocation(context,args,true);
  requireRevision(current.revision,args.expected_revision);
  const extra = {...current.extra}, marker = markers[place];
  if (instanceId) extra[marker]={instanceId}; else delete extra[marker];
  await saveExtra(context,hostId,current.extra,extra);
  return {view_id:hostId};
}

export async function executeComponentTool(name,args,context,fetchImpl=fetch) {
  if (!isComponentTool(name) || !record(args)) invalid();
  const agent = agentClient({agentsUrl:context.agentsUrl},context.token,context.workspaceId,fetchImpl);
  if (name==='generate_worker_component') {
    const allowed = {customBlock:['block'],customView:['view','row'],customPage:['page']};
    if (!allowed[args.kind]?.includes(args.placement) || typeof args.prompt!=='string' ||
        !args.prompt.trim() || args.prompt.length>4000 || args.database_id!==undefined && args.placement!=='view') invalid();
    if (args.database_id!==undefined) id(args.database_id);
    if (args.draft_id!==undefined && args.worker_id!==undefined) invalid();
    let previous, source;
    if (args.draft_id!==undefined) {
      const draft=getDraft(context,args.draft_id);
      previous=draft.pkg; source=draft.source;
    } else if (args.worker_id!==undefined) {
      const worker=await agent('workers/definitions/' + id(args.worker_id));
      if (!worker.canManage || worker.projectId) fail('PERMISSION_DENIED','ویرایش این تعریف مجاز نیست.');
      previous={manifest:worker.manifest,files:worker.files};
      source={id:worker.id,version:worker.version};
    }
    const models = await agent('models');
    if (!Array.isArray(models)) fail('UPSTREAM_ERROR','فهرست مدل‌ها معتبر نیست.');
    const available = models.filter(item=>item.hidden!==true && typeof item.id==='string');
    const model = args.model ? available.find(item=>item.id===args.model) : available.find(item=>item.isDefault) ?? available[0];
    if (!model) fail('UNSUPPORTED_CAPABILITY','مدل فعال و قابل استفاده‌ای پیدا نشد.');
    const pkg = await agent('worker-generation','POST',{prompt:args.prompt,model:model.id,kind:args.kind,placement:args.placement,
      ...(args.database_id ? {databaseId:args.database_id} : {}),...(previous ? {package:previous} : {})});
    if (pkg?.manifest?.kind!==args.kind || !record(pkg.files)) fail('UPSTREAM_ERROR','پیش‌نویس ورکر معتبر نیست.');
    return {...saveDraft(context,pkg,source,args.placement),model:model.id};
  }
  if (name==='get_worker_draft') return draftSummary(args.id,getDraft(context,args.id));
  if (name==='preview_worker_component') {
    const draft=getDraft(context,args.draft_id);
    if (!record(args.bindings) || args.placement!==draft.placement) invalid();
    if (args.placement==='row' && !args.row_id || args.placement!=='row' && args.row_id!==undefined) invalid();
    if (args.row_id) id(args.row_id);
    const targetType = ['view','row'].includes(args.placement) ? 'database' : 'page';
    const result = await agent('workers/previews','POST',{package:draft.pkg,placement:args.placement,
      targetType,targetId:id(args.target_id),bindings:args.bindings,configuration:args.configuration ?? {},
      confirmUsers:args.confirm_users===true});
    return {...result,preview_url:previewUrl(context.origin,context.workspaceId,result.id,args.row_id),read_only:true,expires_in_seconds:900};
  }
  if (name==='get_worker_preview') {
    const result = await agent('workers/previews/' + id(args.id));
    const {name:label,kind,context:target} = result;
    return {id:args.id,name:label,kind,context:target,read_only:true};
  }
  if (name==='call_worker_preview') {
    if (!readMethods.has(args.method) || !record(args.arguments)) invalid();
    return agent('workers/previews/' + id(args.id) + '/call','POST',
      {method:args.method,args:args.arguments,...(args.row_id ? {rowId:id(args.row_id)} : {})});
  }
  if (name==='publish_worker_component') {
    if (args.confirm!==true) invalid();
    const draft=getDraft(context,args.draft_id), workerId=draft.source?.id;
    const result=await agent('workers/definitions' + (workerId ? '/' + id(workerId) : ''),workerId ? 'PUT' : 'POST',
      {...draft.pkg,...(workerId ? {expectedVersion:draft.source.version} : {}),idempotencyKey:id(args.idempotency_key)});
    return {id:result.id,version:result.version,digest:result.digest};
  }
  if (name==='get_worker_instance') return agent('workers/instances/' + id(args.id) + '/grants');
  if (name==='call_worker_instance' || name==='read_worker_instance') {
    if (!(name==='read_worker_instance' ? readMethods : writeMethods).has(args.method) || !record(args.arguments) ||
        name==='call_worker_instance' && args.confirm!==true) invalid();
    return agent('workers/instances/' + id(args.id) + '/call','POST',{method:args.method,args:args.arguments,
      confirmed:args.confirm===true,...(args.row_id ? {rowId:id(args.row_id)} : {})});
  }
  if (name==='get_worker_component_location') {
    const {revision,blocks,instance_id,hostId} = await hostLocation(context,args);
    return {revision,...(blocks ? {blocks} : {instance_id}),host_id:hostId};
  }
  if (args.confirm!==true || typeof args.expected_revision!=='string') invalid();
  const current = await hostLocation(context,args,true);
  requireRevision(current.revision,args.expected_revision);
  if (args.block_id!==undefined && (!blockPattern.test(args.block_id) ||
      !current.blocks?.some(block=>block.block_id===args.block_id))) invalid();
  if (name==='remove_worker_component') {
    if (args.placement==='block' ? !args.block_id : !current.instance_id) invalid();
    return {...await changeHost(context,args,null),removed:true};
  }
  if (name!=='install_worker_component' || !record(args.bindings) || !Number.isSafeInteger(args.version) || args.version<1) invalid();
  if (args.placement==='block' ? args.block_id && args.replace!==true : current.instance_id && args.replace!==true) invalid();
  if (args.placement!=='block' && args.after_block_id!==undefined ||
      args.after_block_id!==undefined && !blockPattern.test(args.after_block_id)) invalid();
  const workerId=id(args.worker_id), key=id(args.idempotency_key);
  // Inspect the exact version before granting any declared user-directory access.
  const definitions = await agent('workers/definitions');
  const definition = Array.isArray(definitions) && definitions.find(item=>item.id===workerId);
  if (!definition || definition.current_version!==args.version) fail('VERSION_CONFLICT','نسخهٔ جاری ورکر پیدا نشد.');
  if (definition.manifest?.users && args.confirm_users!==true) invalid();
  if (definition.kind==='customView' && args.placement==='view' && !Object.values(args.bindings).includes(args.target_id)) invalid();
  const targetType = ['view','row'].includes(args.placement) ? 'database' : 'page';
  const instance = await agent('workers/instances','POST',{workerId,version:args.version,targetType,targetId:id(args.target_id),
    placement:args.placement,bindings:args.bindings,configuration:args.configuration ?? {},idempotencyKey:key});
  const instanceId=id(instance?.id);
  // A retry after a lost response must not insert the same instance twice.
  const existing = current.blocks?.find(block=>block.instance_id===instanceId);
  if (existing || current.instance_id===instanceId) return {instance_id:instanceId,already_installed:true,
    ...(existing ? {block_id:existing.block_id} : {view_id:current.hostId})};
  try { return {instance_id:instanceId,...await changeHost(context,args,instanceId)}; }
  catch (error) {
    fail('PARTIAL_FAILURE','ورکر ساخته شد اما درج در میزبان تأیید نشد. جایگاه را دوباره بخوانید و با همان کلید تلاش کنید.',
      {instance_id:instanceId,cause:error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'});
  }
}
