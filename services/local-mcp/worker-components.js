import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { databaseAccess, executeExtended, listDatabases } from './workspace-tools.js';
import { readStoreEntry, reserveStoreOperation, updateStoreOperation } from './store.js';
import { describeNativeBlock, mutateDocument, readNativeDocument } from './native-document.js';
import { withNativeWriteLock, requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';

const uuid = { type:'string', format:'uuid' };
const str = { type:'string' };
const obj = { type:'object' };
const databaseBindingsSchema = { type:'object',maxProperties:20,additionalProperties:uuid };
const revision = { type:'string', pattern:'^[a-f0-9]{64}$' };
const version = { type:'integer', minimum:1 };
const placement = { type:'string', enum:['block','view','page','row'] };
const kind = { type:'string', enum:['customBlock','customView','customPage'] };
const confirm = { type:'boolean' };
const workerGenerationSyncWaitMs=75000;
const spec = (name,description,scope,properties,required) => ({ name,description,requiredScope:scope,
  inputSchema:{ type:'object',properties,required,additionalProperties:false } });
function waitForWorkerGeneration(task,timeoutMs) {
  let timer;
  return Promise.race([task,new Promise(resolve=>{ timer=setTimeout(()=>resolve(null),timeoutMs); })])
    .finally(()=>clearTimeout(timer));
}
const location = { placement,target_id:uuid,view_id:uuid };
export const componentDefinitions = [
  spec('generate_worker_component','از توضیح فارسی، پیش‌نویس قابل ویرایش می‌سازد. اگر ساخت بیش از یک دقیقه طول کشید، operation_id را با get_operation_status بررسی و پس از موفقیت با get_operation_result شناسهٔ پیش‌نویس را بگیرید. برای اصلاح پیش‌نویس draft_id یا برای ویرایش نسخهٔ منتشرشده worker_id را بفرستید. کد نمایش داده نمی‌شود.','write',
    {prompt:{type:'string',minLength:1,maxLength:4000},kind,placement,model:str,database_id:uuid,database_bindings:databaseBindingsSchema,
      draft_id:uuid,worker_id:uuid},['prompt','kind','placement']),
  spec('get_worker_draft','نام و نیازهای اتصال پیش‌نویس موقت همین کاربر را بدون نمایش کد می‌خواند.','read',{id:uuid},['id']),
  spec('list_worker_draft_versions','نسخه‌های ذخیره‌شدهٔ پیش‌نویس خودتان را برای بازبینی یا بازیابی فهرست می‌کند.','read',{id:uuid},['id']),
  spec('get_worker_draft_version','نسخهٔ مشخص پیش‌نویس را برای بازبینی می‌خواند.','read',{id:uuid,version},['id','version']),
  spec('restore_worker_draft_version','نسخهٔ قبلی را به‌عنوان نسخهٔ تازهٔ پیش‌نویس بازیابی می‌کند و تاریخچه را حفظ می‌کند.','write',
    {id:uuid,version,expected_revision:{type:'integer',minimum:1},confirm},['id','version','expected_revision','confirm']),
  spec('preview_worker_component','پیش‌نمایش فقط‌خواندنی می‌سازد و خواندن هر پایگاه را بررسی می‌کند. اجرای رابط React جداگانه باید در مرورگر بررسی شود.','write',
    {draft_id:uuid,placement,target_id:uuid,row_id:uuid,bindings:obj,configuration:obj,confirm_users:confirm},['draft_id','placement','target_id','bindings']),
  spec('get_worker_preview','مشخصات و مقصد پیش‌نمایش متعلق به همین کاربر را می‌خواند.','read',{id:uuid},['id']),
  spec('call_worker_preview','یک عملیات فقط‌خواندنی را روی دادهٔ پیش‌نمایش اجرا می‌کند.','read',
    {id:uuid,method:str,arguments:obj,row_id:uuid},['id','method','arguments']),
  spec('publish_worker_component','پس از تأیید کاربر، پیش‌نویس را منتشر می‌کند. پیش‌نویس ویرایش، نسخهٔ همان تعریف را افزایش می‌دهد. برای تلاش مجدد همان کلید را بفرستید.','write',
    {draft_id:uuid,idempotency_key:uuid,confirm},['draft_id','idempotency_key','confirm']),
  spec('create_custom_database_view','پس از بازبینی پیش‌نمایش و تأیید کاربر، مؤلفه را منتشر می‌کند، زبانهٔ تازه می‌سازد و نمای React را با دادهٔ واقعی نصب می‌کند. همان کلید برای تلاش مجدد استفاده شود.','write',
    {draft_id:uuid,preview_id:uuid,database_id:uuid,source_view_id:uuid,name:{type:'string',minLength:1,maxLength:200},
      layout:{type:'string',enum:['grid','board','calendar','list','gallery','feed','timeline']},bindings:obj,configuration:obj,
      idempotency_key:uuid,confirm,confirm_users:confirm},
    ['draft_id','preview_id','database_id','source_view_id','name','layout','bindings','idempotency_key','confirm']),
  spec('create_custom_view','پیش‌نویس customView بازبینی‌شده را در نمای پایگاه موجود نصب می‌کند. در جایگاه ردیف row_id لازم است. برای ساخت زبانهٔ تازه از create_custom_database_view استفاده شود.','write',
    {draft_id:uuid,preview_id:uuid,database_id:uuid,view_id:uuid,placement:{type:'string',enum:['view','row']},row_id:uuid,
      bindings:obj,configuration:obj,idempotency_key:uuid,confirm,confirm_users:confirm},
    ['draft_id','preview_id','database_id','view_id','placement','bindings','idempotency_key','confirm']),
  spec('create_custom_block','پیش‌نویس customBlock بازبینی‌شده را به‌عنوان بلوک sandboxشده در سند قرار می‌دهد.','write',
    {draft_id:uuid,preview_id:uuid,page_id:uuid,bindings:obj,configuration:obj,idempotency_key:uuid,confirm,confirm_users:confirm},
    ['draft_id','preview_id','page_id','bindings','idempotency_key','confirm']),
  spec('create_html_element','یک عنصر تعاملی HTML/React را در بلوک sandboxشدهٔ همبافت قرار می‌دهد. اجرای HTML خام در سند میزبان انجام نمی‌شود.','write',
    {draft_id:uuid,preview_id:uuid,page_id:uuid,bindings:obj,configuration:obj,idempotency_key:uuid,confirm,confirm_users:confirm},
    ['draft_id','preview_id','page_id','bindings','idempotency_key','confirm']),
  spec('create_custom_page','صفحهٔ تازه می‌سازد و customPage بازبینی‌شده را روی آن نصب می‌کند. پیش‌نمایش باید روی صفحهٔ والد ساخته شده باشد.','write',
    {draft_id:uuid,preview_id:uuid,parent_id:uuid,name:{type:'string',minLength:1,maxLength:200},page_data:obj,
      bindings:obj,configuration:obj,idempotency_key:uuid,confirm,confirm_users:confirm},
    ['draft_id','preview_id','parent_id','name','bindings','idempotency_key','confirm']),
  spec('edit_custom_component','نسخهٔ تازهٔ پیش‌نویس را پس از بازبینی روی همان نمونهٔ نصب‌شده اعمال می‌کند. برای نمای پایگاه view_id و برای جایگاه ردیف row_id را بدهید. اتصال‌ها و تنظیماتِ حذف‌شده از درخواست از نمونهٔ فعلی گرفته می‌شوند. تغییر منابع و مجوزها نیازمند تأیید دوباره است.','write',
    {instance_id:uuid,draft_id:uuid,preview_id:uuid,view_id:uuid,row_id:uuid,bindings:obj,configuration:obj,idempotency_key:uuid,confirm,confirm_users:confirm},
    ['instance_id','draft_id','preview_id','bindings','idempotency_key','confirm']),
  spec('get_worker_component_location','جایگاه و نسخهٔ قابل ویرایش صفحه، بلوک یا نمای پایگاه را می‌خواند. برای نما شناسهٔ نمای میزبان لازم است؛ برای بلوک شناسهٔ نمونه و ارتفاع ذخیره‌شده را نیز برمی‌گرداند.','read',
    location,['placement','target_id']),
  spec('install_worker_component','پس از تأیید، نسخهٔ منتشرشده را در صفحه، بلوک، نمای موجود یا جزئیات ردیف قرار می‌دهد. مجوزهای مقصد و منابع بررسی می‌شوند.', 'write',
    {...location,worker_id:uuid,version,bindings:obj,configuration:obj,expected_revision:revision,
      idempotency_key:uuid,block_id:str,after_block_id:str,replace:confirm,confirm,confirm_users:confirm},
    ['placement','target_id','worker_id','version','bindings','expected_revision','idempotency_key','confirm']),
  spec('remove_worker_component','پس از تأیید، جایگاه را از میزبان برمی‌دارد. تعریف و داده‌های ورکر حفظ می‌شوند.','write',
    {...location,block_id:str,expected_revision:revision,confirm},['placement','target_id','expected_revision','confirm']),
  spec('set_custom_block_size','اندازهٔ یک بلوک سفارشی نصب‌شده را با نسخهٔ فعلی سند تغییر می‌دهد یا به اندازهٔ محتوا برمی‌گرداند.','write',
    {page_id:uuid,block_id:str,instance_id:uuid,expected_revision:revision,height:{type:'integer',minimum:100,maximum:10000},
      fit_content:confirm,confirm},['page_id','block_id','instance_id','expected_revision','confirm']),
  spec('get_worker_instance','مجوزها، اتصال‌ها و نسخهٔ مؤلفهٔ نصب‌شده را می‌خواند.','read',{id:uuid},['id']),
  spec('read_worker_instance','دادهٔ زندهٔ مجاز مؤلفهٔ نصب‌شده را فقط می‌خواند.','read',
    {id:uuid,method:str,arguments:obj,row_id:uuid},['id','method','arguments']),
  spec('call_worker_instance','عملیات مجاز مؤلفهٔ نصب‌شده را روی داده اجرا می‌کند. نوشتن به تأیید صریح نیاز دارد.','write',
    {id:uuid,method:str,arguments:obj,row_id:uuid,confirm},['id','method','arguments']),
];

const names = new Set(componentDefinitions.map(tool => tool.name));
export const isComponentTool = name => names.has(name);
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = value => typeof value==='string' && idPattern.test(value);
const blockPattern = /^[A-Za-z0-9_-]{1,128}$/;
const readMethods = new Set(['database.schema','database.query','database.get','database.pageContent','page.get','page.content','row.get','user.get','user.list','user.avatar']);
const writeMethods = new Set(['database.create','database.update','database.pageAppend','database.pageUpdateBlock','page.rename','page.updateBlock','page.create','page.metadata','page.archivePreview','page.archive','page.restorePreview','page.restore','row.update']);
const fail = (code,message,details={}) => { throw new ToolError(code,message,false,details); };
const invalid = () => fail('VALIDATION_ERROR','ورودی مؤلفه معتبر نیست.');
const id = value => typeof value === 'string' && idPattern.test(value) ? value : invalid();
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function componentDatabaseBindings(value) {
  if (value===undefined) return {};
  if (!record(value) || Object.keys(value).length>20 || Object.entries(value).some(([alias,databaseId])=>
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(alias) || !isUuid(databaseId))) invalid();
  return {...value};
}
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

function savedDraft(row) {
  if (!row || !record(row.data) || !record(row.data.package)) fail('UPSTREAM_ERROR','ذخیرهٔ پیش‌نویس پاسخ معتبر نداد.');
  return {id:id(row.id),revision:row.revision,pkg:row.data.package,source:row.data.source ?? null,
    placement:row.data.placement,databaseId:row.data.databaseId,
    databaseBindings:record(row.data.databaseBindings) ? row.data.databaseBindings : row.data.databaseId ? {source:row.data.databaseId} : {},
    prompt:row.data.prompt,model:row.data.model};
}
async function getDraft(agent,key) {
  return savedDraft(await agent('workers/mcp-component-drafts/' + id(key)));
}
function draftSummary(draft) {
  const {name,kind,placements,databases,pages,properties,users}=draft.pkg.manifest;
  return {draft_id:draft.id,revision:draft.revision,name,kind,placements,placement:draft.placement,databases,pages,properties,
    ...(Object.keys(draft.databaseBindings).length ? {database_bindings:draft.databaseBindings} : {}),
    ...(draft.databaseId ? {database_id:draft.databaseId} : {}),
    ...(users ? {users} : {}),...(draft.source ? {worker_id:draft.source.id,version:draft.source.version} : {})};
}
function savedData(pkg,source,placement,{databaseId,databaseBindings,prompt,model}={}) {
  return {package:pkg,source:source ?? null,placement,
    ...(databaseBindings && Object.keys(databaseBindings).length ? {databaseBindings} : {}),
    ...(databaseId ? {databaseId} : {}),...(prompt!==undefined ? {prompt} : {}),...(model ? {model} : {})};
}

function previewUrl(origin,workspace,preview,row) {
  let url;
  try { url=new URL('/app/' + id(workspace),origin); } catch { invalid(); }
  if (!['https:','http:'].includes(url.protocol)) invalid();
  url.searchParams.set('workerPreview',id(preview));
  if (row!==undefined) url.searchParams.set('rowId',id(row));
  return url.href;
}

function derivedId(key,label) {
  const bytes=createHash('sha256').update(key + ':' + label).digest().subarray(0,16);
  bytes[6]=(bytes[6]&0x0f)|0x40; bytes[8]=(bytes[8]&0x3f)|0x80;
  return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}

function draftPackageDigest(pkg) { return digest(pkg); }

async function createCustomDatabaseView(args,context,agent,fetchImpl) {
  if (args.confirm!==true) invalid();
  if (!context.store || !context.userId) fail('UNSUPPORTED_CAPABILITY','ذخیرهٔ عملیات امن برای تلاش مجدد در دسترس نیست.');
  const draft=await getDraft(agent,args.draft_id), databaseId=id(args.database_id), sourceViewId=id(args.source_view_id);
  if (draft.pkg.manifest.kind!=='customView' || draft.placement!=='view' ||
      draft.databaseId && draft.databaseId!==databaseId || !record(args.bindings) || !record(args.configuration ?? {})) invalid();
  if (draft.pkg.manifest.users && args.confirm_users!==true) invalid();
  if (!Object.values(args.bindings).includes(databaseId)) invalid();
  const preview=await agent('workers/previews/' + id(args.preview_id));
  const target=preview.context?.target, placement=preview.context?.placement;
  if (preview.sourceDraftId!==draft.id || preview.sourceDraftRevision!==draft.revision ||
      preview.packageDigest!==draftPackageDigest(draft.pkg) || placement!=='view' ||
      target?.type!=='database' || target.id!==databaseId ||
      preview.bindingsDigest!==digest(args.bindings))
    fail('VERSION_CONFLICT','پیش‌نمایش تازه با پیش‌نویس یا اتصال‌های فعلی یکسان نیست. دوباره پیش‌نمایش بگیرید.');
  const effectiveConfiguration={pages:args.configuration?.pages ?? {},properties:args.configuration?.properties ?? {}};
  if (preview.configurationDigest!==digest(effectiveConfiguration))
    fail('VERSION_CONFLICT','تنظیمات پیش‌نمایش با درخواست نصب یکسان نیست.');

  const key=id(args.idempotency_key), operationId=digest(['create_custom_database_view',context.userId,context.workspaceId,key]);
  const fingerprint=digest({draft_id:draft.id,draft_revision:draft.revision,database_id:databaseId,source_view_id:sourceViewId,
    name:args.name,layout:args.layout,bindings:args.bindings,configuration:effectiveConfiguration});
  const leaseToken=randomUUID(), now=Date.now();
  await reserveStoreOperation(context.store,operationId,existing=>{
    if (existing) {
      if (existing.fingerprint!==fingerprint) fail('VERSION_CONFLICT','کلید تلاش دوباره برای درخواست دیگری استفاده شده است.');
      if (existing.lease_until>now) fail('VERSION_CONFLICT','همین عملیات در نشست دیگری در حال اجرا است.',{operation_id:operationId});
      return {operation:{...existing,lease_token:leaseToken,lease_until:now+5*60*1000},replace:true,result:null};
    }
    return {operation:{userId:context.userId,workspaceId:context.workspaceId,name:'create_custom_database_view',fingerprint,
      resourceRefs:{database_id:databaseId,view_id:sourceViewId},phase:'reserved',started:now,
      lease_token:leaseToken,lease_until:now+5*60*1000},result:null};
  });
  const update=changes=>updateStoreOperation(context.store,operationId,operation=>{
    if (operation?.lease_token!==leaseToken) fail('VERSION_CONFLICT','مالک قفل عملیات تغییر کرده است.',{operation_id:operationId});
    Object.assign(operation,changes);
  });
  let operation=await readStoreEntry(context.store,'operations',operationId);
  if (!operation || operation.fingerprint!==fingerprint || operation.lease_token!==leaseToken)
    fail('UPSTREAM_ERROR','وضعیت تلاش دوباره ذخیره نشد.');

  try {
  const base='/api/workspace/' + id(context.workspaceId);
  await databaseAccess(context.cloud,context.token,base,databaseId,true);
  const currentDatabases=await listDatabases(context.cloud,context.token,base);
  const database=currentDatabases.find(item=>item.id===databaseId);
  if (!database?.views?.some(view=>view.view_id===sourceViewId)) fail('PERMISSION_DENIED','نمای مبدأ به پایگاه انتخاب‌شده تعلق ندارد.');
  const sourceResponse=await context.cloud(base + '/page-view/' + sourceViewId,context.token);
  const source=sourceResponse?.view ?? sourceResponse;
  if (source?.view_id!==sourceViewId || !isUuid(source.parent_view_id)) fail('UNSUPPORTED_CAPABILITY','والد نمای پایگاه مشخص نیست.');

  if (!operation.worker_id) {
    await update({phase:'publishing'});
    const published=await agent('workers/definitions' + (draft.source?.id ? '/' + id(draft.source.id) : ''),draft.source?.id ? 'PUT' : 'POST',
      {...draft.pkg,...(draft.source?.id ? {expectedVersion:draft.source.version} : {}),
        idempotencyKey:derivedId(key,'publish')});
    if (!isUuid(published?.id) || !Number.isSafeInteger(published.version) || published.version<1)
      fail('UPSTREAM_ERROR','انتشار مؤلفه تأیید نشد. با همان کلید تلاش کنید.');
    await update({phase:'published',worker_id:published.id,version:published.version});
    operation=await readStoreEntry(context.store,'operations',operationId);
  }

  let viewId=operation.created_view_id;
  if (viewId) {
    const latest=(await listDatabases(context.cloud,context.token,base)).find(item=>item.id===databaseId);
    const detailResponse=await context.cloud(base + '/page-view/' + id(viewId),context.token);
    const detail=detailResponse?.view ?? detailResponse;
    if (!latest?.views?.some(view=>view.view_id===viewId) || detail?.view_id!==viewId ||
        detail.parent_view_id!==source.parent_view_id || detail.name!==args.name)
      fail('VERSION_CONFLICT','نمای ثبت‌شدهٔ عملیات تغییر کرده یا دیگر در دسترس نیست.');
  } else {
    if (!operation.before_view_ids) {
      await update({phase:'preparing_view',before_view_ids:database.views.map(view=>view.view_id)});
      operation=await readStoreEntry(context.store,'operations',operationId);
    }
    if (operation.view_create_started) {
      const latest=(await listDatabases(context.cloud,context.token,base)).find(item=>item.id===databaseId);
      const before=new Set(operation.before_view_ids);
      const candidates=(latest?.views ?? []).filter(view=>!before.has(view.view_id) && isUuid(view.view_id));
      const matches=[];
      for (const candidate of candidates) {
        const detailResponse=await context.cloud(base + '/page-view/' + candidate.view_id,context.token);
        const detail=detailResponse?.view ?? detailResponse;
        if (detail?.view_id===candidate.view_id && detail.parent_view_id===source.parent_view_id && detail.name===args.name)
          matches.push(candidate.view_id);
      }
      if (matches.length!==1) fail('PARTIAL_FAILURE','نتیجهٔ ساخت زبانه قطعی نیست؛ برای جلوگیری از ساخت تکراری، وضعیت پایگاه را بررسی کنید.',
        {database_id:databaseId,operation_id:operationId});
      viewId=matches[0];
      await update({phase:'view_created',created_view_id:viewId});
    } else {
      await update({phase:'creating_view',view_create_started:true});
      try {
        const created=await executeExtended('create_database_view',{view_id:sourceViewId,name:args.name,layout:args.layout,
          idempotency_key:derivedId(key,'view')},context);
        if (created.database_id!==databaseId || !isUuid(created.view_id) || created.view_id===sourceViewId)
          fail('PARTIAL_FAILURE','شناسهٔ زبانهٔ ساخته‌شده تأیید نشد.');
        viewId=created.view_id;
        await update({phase:'view_created',created_view_id:viewId});
      } catch (error) {
        const safeToRetry=error instanceof ToolError &&
          ['VALIDATION_ERROR','PERMISSION_DENIED','RESOURCE_NOT_FOUND','UNSUPPORTED_CAPABILITY','INVALID_FIELD_TYPE'].includes(error.code);
        await update({phase:safeToRetry ? 'view_creation_preflight_failed' : 'view_creation_uncertain',view_create_started:!safeToRetry});
        throw error;
      }
    }
  }

  const location={placement:'view',target_id:databaseId,view_id:id(viewId)};
  const current=await hostLocation(context,location,true);
  if (current.instance_id) {
    const grants=await agent('workers/instances/' + id(current.instance_id) + '/grants');
    if (grants.workerId!==operation.worker_id || grants.version!==operation.version || grants.targetId!==databaseId ||
        digest(grants.bindings)!==digest(args.bindings) || digest(grants.configuration)!==digest(effectiveConfiguration))
      fail('VERSION_CONFLICT','زبانه هم‌اکنون مؤلفهٔ دیگری دارد و بازنویسی نمی‌شود.');
    const result={database_id:databaseId,view_id:viewId,worker_id:operation.worker_id,version:operation.version,
      instance_id:current.instance_id,already_installed:true,operation_id:operationId};
    await update({phase:'complete',status:'complete',result,finished:Date.now()});
    return result;
  }
  await update({phase:'installing'});
  const installed=await executeComponentTool('install_worker_component',{
    ...location,worker_id:operation.worker_id,version:operation.version,bindings:args.bindings,configuration:effectiveConfiguration,
    expected_revision:current.revision,idempotency_key:derivedId(key,'install'),confirm:true,
    ...(args.confirm_users===true ? {confirm_users:true} : {}),
  },context,fetchImpl);
  const result={database_id:databaseId,view_id:viewId,worker_id:operation.worker_id,version:operation.version,
    instance_id:installed.instance_id,already_installed:installed.already_installed===true,operation_id:operationId};
  await update({phase:'complete',status:'complete',result,finished:Date.now()});
  return result;
  } finally {
    await updateStoreOperation(context.store,operationId,current=>{
      if (current?.lease_token===leaseToken) {
        current.lease_until=0;
        delete current.lease_token;
      }
    });
  }
}

function normalizedConfiguration(value) {
  if (value!==undefined && !record(value)) invalid();
  return {pages:value?.pages ?? {},properties:value?.properties ?? {}};
}

async function reviewedComponent(args,context,agent,{kind:expectedKind,placement:expectedPlacement,targetType,targetId,bindings,configuration}) {
  const draft=await getDraft(agent,args.draft_id);
  if (draft.pkg.manifest.kind!==expectedKind || draft.placement!==expectedPlacement ||
      !record(bindings) || !record(configuration)) invalid();
  if (draft.pkg.manifest.users && args.confirm_users!==true) invalid();
  if (['view','row'].includes(expectedPlacement) && !Object.values(bindings).includes(targetId)) invalid();
  const preview=await agent('workers/previews/' + id(args.preview_id));
  if (preview.sourceDraftId!==draft.id || preview.sourceDraftRevision!==draft.revision ||
      preview.packageDigest!==draftPackageDigest(draft.pkg) || preview.context?.placement!==expectedPlacement ||
      preview.context?.target?.type!==targetType || preview.context?.target?.id!==targetId ||
      preview.bindingsDigest!==digest(bindings) || preview.configurationDigest!==digest(configuration))
    fail('VERSION_CONFLICT','پیش‌نمایش با نسخه یا اتصال‌های فعلی یکسان نیست. دوباره پیش‌نمایش بگیرید.');
  return draft;
}

async function publishDraft(draft,key,agent) {
  const workerId=draft.source?.id;
  return agent('workers/definitions' + (workerId ? '/' + id(workerId) : ''),workerId ? 'PUT' : 'POST',{
    ...draft.pkg,...(workerId ? {expectedVersion:draft.source.version} : {}),idempotencyKey:derivedId(key,'publish')});
}

async function createCustomPageHost(args,context,key,parentId) {
  if (!context.store || !context.userId) fail('UNSUPPORTED_CAPABILITY','ذخیرهٔ امن وضعیت ساخت صفحه در دسترس نیست.');
  const operationId=digest(['create_custom_page',context.userId,context.workspaceId,id(key)]);
  const fingerprint=digest({draft_id:args.draft_id,parent_id:parentId,name:args.name,page_data:args.page_data ?? null});
  const leaseToken=randomUUID(), now=Date.now();
  await reserveStoreOperation(context.store,operationId,existing=>{
    if (existing) {
      if (existing.fingerprint!==fingerprint) fail('VERSION_CONFLICT','کلید تلاش دوباره برای درخواست دیگری استفاده شده است.');
      if (existing.lease_until>now) fail('VERSION_CONFLICT','همین ساخت صفحه در نشست دیگری در حال اجرا است.',{operation_id:operationId});
      return {operation:{...existing,lease_token:leaseToken,lease_until:now+5*60*1000},replace:true,result:null};
    }
    return {operation:{userId:context.userId,workspaceId:context.workspaceId,name:'create_custom_page',fingerprint,
      resourceRefs:{parent_id:parentId},phase:'reserved',started:now,lease_token:leaseToken,lease_until:now+5*60*1000},result:null};
  });
  const update=changes=>updateStoreOperation(context.store,operationId,operation=>{
    if (operation?.lease_token!==leaseToken) fail('VERSION_CONFLICT','مالک قفل عملیات تغییر کرده است.',{operation_id:operationId});
    Object.assign(operation,changes);
  });
  let createAttempted=false;
  const verifyPage=async pageId=>{
    const result=await executeExtended('get_page',{page_id:id(pageId)},context), page=result?.page ?? result;
    if (page?.view_id!==pageId || page.parent_view_id!==parentId || page.name!==args.name)
      fail('VERSION_CONFLICT','صفحهٔ ثبت‌شدهٔ عملیات تغییر کرده یا دیگر در دسترس نیست.',{operation_id:operationId});
    return pageId;
  };
  try {
    let operation=await readStoreEntry(context.store,'operations',operationId);
    if (!operation || operation.fingerprint!==fingerprint || operation.lease_token!==leaseToken)
      fail('UPSTREAM_ERROR','وضعیت تلاش دوباره ذخیره نشد.');
    if (operation.created_page_id) return {pageId:await verifyPage(operation.created_page_id),operationId};
    if (operation.page_create_started) {
      const current=await executeExtended('get_page_children',{parent_id:parentId},context);
      const before=new Set(operation.before_page_ids ?? []);
      const candidates=(current.children ?? []).filter(child=>!before.has(child.page_id) && child.name===args.name);
      const candidateId=candidates.length===1 && isUuid(candidates[0].page_id) ? candidates[0].page_id : undefined;
      fail('PARTIAL_FAILURE','پاسخ ساخت صفحه گم شده و Cloud کلید idempotency را تضمین نمی‌کند. برای جلوگیری از نصب روی صفحهٔ هم‌نام دیگر، نتیجه را خودکار انتخاب نکردیم؛ صفحه را بررسی و در صورت نیاز نصب را جداگانه ادامه دهید.',
        {parent_id:parentId,operation_id:operationId,...(candidateId ? {page_id:candidateId} : {}),candidate_count:candidates.length});
    }
    const before=await executeExtended('get_page_children',{parent_id:parentId},context);
    if (!Array.isArray(before.children) || before.children.some(item=>!isUuid(item.page_id)))
      fail('UPSTREAM_ERROR','فهرست صفحه‌های والد برای ساخت امن معتبر نیست.');
    await update({phase:'preparing_page',before_page_ids:before.children.map(item=>item.page_id)});
    operation=await readStoreEntry(context.store,'operations',operationId);
    if (!operation || operation.lease_token!==leaseToken) fail('VERSION_CONFLICT','مالک قفل عملیات تغییر کرده است.');
    await update({phase:'creating_page',page_create_started:true});
    createAttempted=true;
    const created=await executeExtended('create_page',{parent_id:parentId,name:args.name,
      idempotency_key:derivedId(key,'page'),...(args.page_data ? {page_data:args.page_data} : {})},context);
    if (!isUuid(created?.view_id)) {
      await update({phase:'page_creation_uncertain',page_create_started:true});
      fail('PARTIAL_FAILURE','پاسخ ساخت صفحه شناسهٔ معتبر نداشت؛ با همان کلید نتیجه را بررسی کنید و صفحهٔ دیگری نسازید.',
        {parent_id:parentId,operation_id:operationId});
    }
    const pageId=created.view_id;
    await update({phase:'page_created',created_page_id:pageId,page_create_started:false});
    await verifyPage(pageId);
    return {pageId,operationId};
  } catch (error) {
    if (!createAttempted) throw error;
    if (error instanceof ToolError && ['PERMISSION_DENIED','VALIDATION_ERROR','RESOURCE_NOT_FOUND','UNSUPPORTED_CAPABILITY'].includes(error.code)) {
      const operation=await readStoreEntry(context.store,'operations',operationId);
      if (!operation?.created_page_id) await update({phase:'reserved',page_create_started:false});
      throw error;
    }
    if (error instanceof ToolError && error.code==='PARTIAL_FAILURE') throw error;
    await update({phase:'page_creation_uncertain',page_create_started:true});
    fail('PARTIAL_FAILURE','نتیجهٔ ساخت صفحه قطعی نیست؛ با همان کلید ادامه دهید و صفحهٔ دیگری نسازید.',
      {parent_id:parentId,operation_id:operationId,cause:error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'});
  } finally {
    await updateStoreOperation(context.store,operationId,current=>{
      if (current?.lease_token===leaseToken) {current.lease_until=0;delete current.lease_token;}
    });
  }
}

async function createCustomComponent(name,args,context,agent,fetchImpl) {
  if (args.confirm!==true) invalid();
  const mapping={
    create_custom_block:{kind:'customBlock',placement:'block'},
    create_html_element:{kind:'customBlock',placement:'block'},
    create_custom_page:{kind:'customPage',placement:'page'},
    create_custom_view:{kind:'customView',placement:'view'},
  }[name];
  if (!mapping) invalid();
  if (name==='create_custom_page' && (!context.store || !context.userId))
    fail('UNSUPPORTED_CAPABILITY','ذخیرهٔ امن وضعیت ساخت صفحه در دسترس نیست.');
  if (name==='create_custom_view') {
    if (!['view','row'].includes(args.placement) || (args.placement==='row') !== (args.row_id!==undefined)) invalid();
    mapping.placement=args.placement;
    if (args.row_id!==undefined) id(args.row_id);
  }
  let targetId,targetType,location,configuration=normalizedConfiguration(args.configuration),createdPageId;
  if (name==='create_custom_page') {
    targetId=id(args.parent_id); targetType='page';
    location={placement:'page',target_id:targetId};
  } else if (mapping.placement==='block') {
    targetId=id(args.page_id); targetType='page';
    location={placement:'block',target_id:targetId};
  } else {
    targetId=id(args.database_id); targetType='database';
    location={placement:mapping.placement,target_id:targetId,view_id:id(args.view_id)};
  }
  const draft=await reviewedComponent(args,context,agent,{...mapping,targetType,targetId,bindings:args.bindings,configuration});
  if (draft.databaseId && draft.databaseId!==targetId) invalid();
  // Check write access and locks before publication or page creation.
  await hostLocation(context,location,true);
  const key=id(args.idempotency_key);
  const published=await publishDraft(draft,key,agent);
  if (!isUuid(published?.id) || !Number.isSafeInteger(published.version) || published.version<1)
    fail('UPSTREAM_ERROR','انتشار مؤلفه تأیید نشد. با همان کلید تلاش کنید.');

  if (name==='create_custom_page') {
    const created=await createCustomPageHost(args,context,key,targetId);
    createdPageId=created.pageId;
    location={placement:'page',target_id:createdPageId};
  }
  const current=await hostLocation(context,location,true);
  if (current.instance_id) {
    const existing=await agent('workers/instances/' + id(current.instance_id) + '/grants');
    if (existing.workerId!==published.id || existing.version!==published.version ||
        existing.targetId!== (mapping.placement==='view' ? targetId : location.target_id) ||
        digest(existing.bindings)!==digest(args.bindings) ||
        digest(normalizedConfiguration(existing.configuration))!==digest(configuration))
      fail('VERSION_CONFLICT','میزبان از زمان بررسی مؤلفهٔ دیگری گرفته است و بازنویسی نشد.');
    return {worker_id:published.id,version:published.version,instance_id:current.instance_id,
      ...(createdPageId ? {page_id:createdPageId} : {}),
      ...(['view','row'].includes(mapping.placement) ? {database_id:targetId,view_id:location.view_id,placement:mapping.placement} : {}),
      already_installed:true};
  }
  let installed;
  try {
    installed=await executeComponentTool('install_worker_component',{
      ...location,worker_id:published.id,version:published.version,bindings:args.bindings,configuration,
      expected_revision:current.revision,idempotency_key:derivedId(key,'install'),confirm:true,
      ...(args.confirm_users===true ? {confirm_users:true} : {}),
    },context,fetchImpl);
  } catch (error) {
    fail('PARTIAL_FAILURE','نسخه منتشر شد اما نصب آن کامل نشد. جایگاه را دوباره بخوانید و با همان کلید تلاش کنید.',{
      worker_id:published.id,version:published.version,...(createdPageId ? {page_id:createdPageId} : {}),
      ...(typeof error?.details?.instance_id==='string' ? {instance_id:error.details.instance_id} : {}),
      cause:error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'});
  }
  return {worker_id:published.id,version:published.version,instance_id:installed.instance_id,
    ...(installed.block_id ? {block_id:installed.block_id} : {}),
    ...(createdPageId ? {page_id:createdPageId} : {}),
    ...(['view','row'].includes(mapping.placement) ? {database_id:targetId,view_id:location.view_id,placement:mapping.placement} : {}),
    already_installed:installed.already_installed===true};
}

async function editCustomComponent(args,context,agent) {
  if (args.confirm!==true) invalid();
  const instanceId=id(args.instance_id), installed=await agent('workers/instances/' + instanceId + '/grants');
  const draft=await getDraft(agent,args.draft_id), placement=installed.placement;
  const expectedKind=placement==='block' ? 'customBlock' : placement==='page' ? 'customPage' : 'customView';
  if (draft.pkg.manifest.kind!==expectedKind || draft.placement!==placement || draft.source?.id!==installed.workerId ||
      !Number.isSafeInteger(installed.instanceVersion) || !Number.isSafeInteger(installed.version) ||
      draft.source?.version!==installed.version)
    fail('VERSION_CONFLICT','پیش‌نویس از نسخهٔ فعال همین نمونه ساخته نشده است. منبع را دوباره بخوانید.',{
      ...(Number.isSafeInteger(draft.source?.version) ? {draft_base_version:draft.source.version} : {}),
      ...(Number.isSafeInteger(installed.version) ? {active_version:installed.version} : {}),
      ...(Number.isSafeInteger(installed.instanceVersion) ? {installed_version:installed.instanceVersion} : {}),
      ...(Number.isSafeInteger(installed.latestVersion) ? {latest_version:installed.latestVersion} : {}),
    });
  const targetType=['view','row'].includes(placement) ? 'database' : 'page';
  if (placement==='row' && args.row_id===undefined) invalid();
  if (args.row_id!==undefined) id(args.row_id);
  const targetId=id(installed.targetId), bindings=args.bindings ?? installed.bindings;
  if (!record(bindings)) invalid();
  const configuration=normalizedConfiguration(args.configuration ?? installed.configuration);
  const location={placement,target_id:targetId,...(['view','row'].includes(placement) ? {view_id:id(args.view_id)} : {})};
  const current=await hostLocation(context,location,true);
  const mounted=placement==='block'
    ? current.blocks?.some(block=>block.instance_id===instanceId)
    : current.instance_id===instanceId;
  if (!mounted) fail('VERSION_CONFLICT','نمونهٔ ثبت‌شده دیگر در این جایگاه نصب نیست.');
  const approvedDraft=await reviewedComponent(args,context,agent,{kind:expectedKind,placement,targetType,targetId,bindings,configuration});
  if (approvedDraft.id!==draft.id) invalid();
  const key=id(args.idempotency_key), published=await publishDraft(approvedDraft,key,agent);
  if (published.id!==installed.workerId || !Number.isSafeInteger(published.version) || published.version<=installed.version)
    fail('VERSION_CONFLICT','نسخهٔ تازهٔ مؤلفه منتشر نشد.');
  try {
    const updated=await agent('workers/instances/' + instanceId + '/update','POST',{
      workerId:installed.workerId,version:published.version,expectedVersion:installed.version,
      expectedBindings:installed.bindings,expectedConfiguration:installed.configuration,
      bindings,configuration,confirm:true,...(args.confirm_users===true ? {confirmUsers:true} : {}),
    });
    return {instance_id:instanceId,worker_id:installed.workerId,version:published.version,placement,
      target_id:targetId,updated:updated?.id===instanceId};
  } catch (error) {
    fail('PARTIAL_FAILURE','نسخه منتشر شد اما نصب آن روی نمونه کامل نشد. با همان کلید تلاش کنید.',
      {instance_id:instanceId,worker_id:installed.workerId,version:published.version,
        cause:error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'});
  }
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
      if (response.status===404) {
        const serviceCode=typeof data?.error==='string' && /^[a-z][a-z0-9_]{0,63}$/.test(data.error)
          ? data.error : 'resource_not_found';
        fail('RESOURCE_NOT_FOUND','پیش‌نویس، پیش‌نمایش یا منبع در دسترس نیست.',
          {service_code:serviceCode,service_status:response.status});
      }
      if (response.status===409) {
        if (['worker_conflict','version_conflict'].includes(data?.error))
          fail('VERSION_CONFLICT','نسخه یا جایگاه ورکر تغییر کرده است.');
        const serviceCode=['agent_changed','workflow_changed','cancelled','codex_mode_required','worker_draft_not_ready'].includes(data?.error)
          ? data.error : 'service_conflict';
        fail('UPSTREAM_ERROR','سرویس تولید نتوانست درخواست را در وضعیت فعلی ادامه دهد.',{service_code:serviceCode});
      }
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
        const marker=block.data?.hambaftWorkerBlock;
        return block.type==='html_embed' && marker?.version===1
          ? [{block_id:blockId,instance_id:marker.instanceId ?? null,
            ...(marker.height===undefined ? {} : Number.isSafeInteger(marker.height) && marker.height>=100 && marker.height<=10000
              ? {height:marker.height} : {height_invalid:true})}] : [];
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

export async function executeComponentTool(name,args,context,fetchImpl=fetch,{generationWaitMs=workerGenerationSyncWaitMs}={}) {
  if (!isComponentTool(name) || !record(args)) invalid();
  const agent = agentClient({agentsUrl:context.agentsUrl},context.token,context.workspaceId,fetchImpl);
  if (name==='generate_worker_component') {
    const allowed = {customBlock:['block'],customView:['view','row'],customPage:['page']};
    if (!allowed[args.kind]?.includes(args.placement) || typeof args.prompt!=='string' ||
        !args.prompt.trim() || args.prompt.length>4000 || args.database_id!==undefined && args.placement!=='view') invalid();
    if (args.database_id!==undefined) id(args.database_id);
    if (args.draft_id!==undefined && args.worker_id!==undefined) invalid();
    if (!context.store) fail('UNSUPPORTED_CAPABILITY','تاریخچهٔ ساخت پیش‌نویس در دسترس نیست.');
    const operationId=digest([context.userId,context.workspaceId,randomUUID()]);
    await reserveStoreOperation(context.store,operationId,existing=>{
      if (existing) fail('VERSION_CONFLICT','شناسهٔ عملیات تکراری است.');
      return {operation:{userId:context.userId,workspaceId:context.workspaceId,name,
        fingerprint:digest([name,args]),status:'running',started:Date.now()},result:null};
    });
    const task=(async()=>{
      let stage='prepare';
      try {
        let previous, source, priorDraft;
        if (args.draft_id!==undefined) {
          priorDraft=await getDraft(agent,args.draft_id);
          if (priorDraft.pkg.manifest.kind!==args.kind || priorDraft.placement!==args.placement) invalid();
          previous=priorDraft.pkg; source=priorDraft.source;
        } else if (args.worker_id!==undefined) {
          const worker=await agent('workers/definitions/' + id(args.worker_id));
          if (!worker.canManage || worker.projectId) fail('PERMISSION_DENIED','ویرایش این تعریف مجاز نیست.');
          previous={manifest:worker.manifest,files:worker.files};
          source={id:worker.id,version:worker.version};
        }
        stage='models';
        const models=await agent('models');
        if (!Array.isArray(models)) fail('UPSTREAM_ERROR','فهرست مدل‌ها معتبر نیست.');
        const available=models.filter(item=>item.hidden!==true && typeof item.id==='string');
        const model=args.model ? available.find(item=>item.id===args.model) : available.find(item=>item.isDefault) ?? available[0];
        if (!model) fail('UNSUPPORTED_CAPABILITY','مدل فعال و قابل استفاده‌ای پیدا نشد.');
        const databaseBindings=args.database_bindings===undefined ? {...(priorDraft?.databaseBindings ?? {})}
          : componentDatabaseBindings(args.database_bindings);
        if (args.database_bindings!==undefined && !record(args.database_bindings)) invalid();
        const databaseId=args.database_id ?? priorDraft?.databaseId ??
          (args.placement==='view' ? databaseBindings.source : undefined);
        if (databaseId) {
          if (args.placement!=='view') invalid();
          id(databaseId);
          if (databaseBindings.source && databaseBindings.source!==databaseId) invalid();
          databaseBindings.source=databaseId;
        }
        stage='database_access';
        for (const [alias,database] of Object.entries(databaseBindings)) {
          if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(alias)) invalid();
          await databaseAccess(context.cloud,context.token,'/api/workspace/' + id(context.workspaceId),id(database));
        }
        stage='generation';
        const pkg=await agent('worker-generation','POST',{prompt:args.prompt,model:model.id,kind:args.kind,placement:args.placement,
          ...(databaseId ? {databaseId} : {}),...(Object.keys(databaseBindings).length ? {databaseBindings} : {}),
          ...(previous ? {package:previous} : {})});
        stage='manifest_validation';
        if (pkg?.manifest?.kind!==args.kind || !record(pkg.files)) fail('UPSTREAM_ERROR','پیش‌نویس ورکر معتبر نیست.');
        const missingAliases=Object.keys(databaseBindings).filter(alias=>!Object.hasOwn(pkg.manifest.databases ?? {},alias));
        if (missingAliases.length)
          fail('VALIDATION_ERROR','پیش‌نویس یک نام معنایی برای اتصال پایگاه انتخاب‌شده ندارد.',{missing_aliases:missingAliases});
        const draftId=priorDraft?.id ?? randomUUID();
        const data=savedData(pkg,source,args.placement,{databaseId,databaseBindings,prompt:args.prompt,model:model.id});
        stage='save_draft';
        const saved=priorDraft
          ? await agent('workers/mcp-component-drafts/' + draftId,'PUT',{expectedRevision:priorDraft.revision,data})
          : await agent('workers/mcp-component-drafts','POST',{id:draftId,data});
        const draft=draftSummary(savedDraft(saved));
        await updateStoreOperation(context.store,operationId,operation=>{
          operation.status='complete'; operation.finished=Date.now();
          operation.result={draft_id:draft.draft_id,revision:draft.revision,name:draft.name,kind:draft.kind,placement:draft.placement,
            ...(draft.database_id ? {database_id:draft.database_id} : {}),
            ...(draft.database_bindings ? {database_bindings:draft.database_bindings} : {})};
          delete operation.error_code;
        });
        return {draft};
      } catch (error) {
        const reported=error instanceof ToolError
          ? new ToolError(error.code,error.message,error.retryable,{...error.details,stage}) : error;
        try {
          await updateStoreOperation(context.store,operationId,operation=>{
            operation.status='failed'; operation.finished=Date.now();
            operation.error_code=typeof reported?.code==='string' && /^[A-Za-z0-9_]{1,64}$/.test(reported.code)
              ? reported.code : 'UPSTREAM_ERROR';
            operation.error_details={stage,...(stage==='manifest_validation' && Array.isArray(reported?.details?.missing_aliases)
              ? {missing_aliases:reported.details.missing_aliases} : {}),
              ...(typeof reported?.details?.service_code==='string' ? {service_code:reported.details.service_code} : {}),
              ...(Number.isInteger(reported?.details?.service_status) ? {service_status:reported.details.service_status} : {})};
          });
        } catch { /* The original generation error is more useful than a failed status write. */ }
        return {error:reported};
      }
    })();
    const outcome=await waitForWorkerGeneration(task,generationWaitMs);
    if (outcome) {
      if (outcome.error) throw outcome.error;
      return outcome.draft;
    }
    return {operation_id:operationId,status:'running'};
  }
  if (name==='get_worker_draft') return draftSummary(await getDraft(agent,args.id));
  if (name==='list_worker_draft_versions') return agent('workers/mcp-component-drafts/' + id(args.id) + '/versions');
  if (name==='get_worker_draft_version') {
    const result=await agent('workers/mcp-component-drafts/' + id(args.id) + '/versions/' + args.version);
    return {revision:result.revision,created_at:result.created_at,...draftSummary(savedDraft({id:args.id,revision:result.revision,data:result.data}))};
  }
  if (name==='restore_worker_draft_version') {
    if (args.confirm!==true) invalid();
    const current=await getDraft(agent,args.id);
    if (current.revision!==args.expected_revision) fail('VERSION_CONFLICT','پیش‌نویس از زمان بازبینی تغییر کرده است.');
    const historical=await agent('workers/mcp-component-drafts/' + id(args.id) + '/versions/' + args.version);
    const restored=await agent('workers/mcp-component-drafts/' + id(args.id),'PUT',
      {expectedRevision:current.revision,data:historical.data});
    return {...draftSummary(savedDraft(restored)),restored_from_revision:historical.revision};
  }
  if (name==='preview_worker_component') {
    const draft=await getDraft(agent,args.draft_id);
    if (!record(args.bindings) || args.placement!==draft.placement) invalid();
    if (args.placement==='row' && !args.row_id || args.placement!=='row' && args.row_id!==undefined) invalid();
    if (args.row_id) id(args.row_id);
    const targetType = ['view','row'].includes(args.placement) ? 'database' : 'page';
    const result = await agent('workers/previews','POST',{package:draft.pkg,placement:args.placement,
      targetType,targetId:id(args.target_id),bindings:args.bindings,configuration:args.configuration ?? {},
      confirmUsers:args.confirm_users===true,sourceDraftId:draft.id,sourceDraftRevision:draft.revision});
    const previewId=id(result.id), databaseChecks={};
    for (const binding of Object.keys(draft.pkg.manifest.databases ?? {})) {
      try {
        const path='workers/previews/' + previewId + '/call';
        const rowContext=args.row_id ? {rowId:args.row_id} : {};
        const schema=await agent(path,'POST',{method:'database.schema',args:{binding},...rowContext});
        const page=await agent(path,'POST',{method:'database.query',args:{binding,limit:1},...rowContext});
        if (!Array.isArray(schema?.fields) || !Array.isArray(page?.rows) || !Number.isSafeInteger(page.total) || page.total<0)
          fail('UPSTREAM_ERROR','پاسخ بررسی پایگاه معتبر نیست.');
        databaseChecks[binding]={fields:schema.fields.length,total:page.total};
      } catch (error) {
        if (error instanceof ToolError) throw new ToolError(error.code,error.message,error.retryable,
          {...error.details,stage:'preview_read',binding});
        throw error;
      }
    }
    return {...result,draft_id:draft.id,draft_revision:draft.revision,
      preview_url:previewUrl(context.origin,context.workspaceId,previewId,args.row_id),read_only:true,expires_in_seconds:900,
      database_checks:databaseChecks,render_verified:false};
  }
  if (name==='get_worker_preview') {
    const result = await agent('workers/previews/' + id(args.id));
    const {name:label,kind,context:target} = result;
    return {id:args.id,name:label,kind,context:target,read_only:true,
      ...(result.sourceDraftId ? {draft_id:result.sourceDraftId,draft_revision:result.sourceDraftRevision,
        package_digest:result.packageDigest,bindings_digest:result.bindingsDigest,configuration_digest:result.configurationDigest} : {})};
  }
  if (name==='call_worker_preview') {
    if (!readMethods.has(args.method) || !record(args.arguments)) invalid();
    return agent('workers/previews/' + id(args.id) + '/call','POST',
      {method:args.method,args:args.arguments,...(args.row_id ? {rowId:id(args.row_id)} : {})});
  }
  if (name==='publish_worker_component') {
    if (args.confirm!==true) invalid();
    const draft=await getDraft(agent,args.draft_id), workerId=draft.source?.id;
    const result=await agent('workers/definitions' + (workerId ? '/' + id(workerId) : ''),workerId ? 'PUT' : 'POST',
      {...draft.pkg,...(workerId ? {expectedVersion:draft.source.version} : {}),idempotencyKey:id(args.idempotency_key)});
    return {id:result.id,version:result.version,digest:result.digest};
  }
  if (name==='create_custom_database_view') return createCustomDatabaseView(args,context,agent,fetchImpl);
  if (['create_custom_block','create_custom_page','create_custom_view','create_html_element'].includes(name))
    return createCustomComponent(name,args,context,agent,fetchImpl);
  if (name==='edit_custom_component') return editCustomComponent(args,context,agent);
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
  if (name==='set_custom_block_size') {
    if (args.confirm!==true || typeof args.expected_revision!=='string' ||
        !blockPattern.test(args.block_id) || (args.fit_content===true) === (args.height!==undefined) ||
        args.fit_content!==undefined && args.fit_content!==true ||
        args.height!==undefined && (!Number.isSafeInteger(args.height) || args.height<100 || args.height>10000)) invalid();
    const pageId=id(args.page_id), instanceId=id(args.instance_id);
    const current=await hostLocation(context,{placement:'block',target_id:pageId},true);
    requireRevision(current.revision,args.expected_revision);
    const block=current.blocks?.find(item=>item.block_id===args.block_id);
    if (!block || block.instance_id!==instanceId) fail('VERSION_CONFLICT','بلوکی که بازبینی کردید تغییر کرده است.');
    const nextHeight=args.fit_content===true ? undefined : args.height;
    if (block.height===nextHeight && block.height_invalid!==true)
      return {page_id:pageId,block_id:args.block_id,height:nextHeight ?? null,unchanged:true};
    return withNativeWriteLock(JSON.stringify([context.workspaceId,'worker-block',pageId]),() =>
      mutateDocument({cloud:context.cloud,token:context.token,workspaceId:context.workspaceId,pageId},args.expected_revision,state=>{
        const info=describeNativeBlock(state,args.block_id), marker=info.data?.hambaftWorkerBlock;
        if (info.type!=='html_embed' || marker?.version!==1 || marker.instanceId!==instanceId)
          fail('VERSION_CONFLICT','نمونهٔ بلوک هنگام ویرایش تغییر کرده است.');
        const {height:_previousHeight,...preserved}=marker;
        const nextMarker=nextHeight===undefined ? preserved : {...preserved,height:nextHeight};
        state.doc.transact(()=>state.blocks.get(args.block_id).set('data',JSON.stringify({
          ...info.data,hambaftWorkerBlock:nextMarker,
        })),'hambaft-mcp');
        return {block_id:args.block_id,height:nextHeight ?? null};
      }));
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
