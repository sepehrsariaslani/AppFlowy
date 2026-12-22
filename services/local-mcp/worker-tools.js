import { ToolError } from './tool-query.js';

const string = { type:'string' };
const object = { type:'object' };
const uuid = { type:'string', format:'uuid' };
const spec = (name, description, requiredScope, properties, required) => ({
  name, description, requiredScope, inputSchema:{ type:'object', properties, required, additionalProperties:false },
});
export const workerDefinitions = [
  spec('list_workers','ورکرهای در دسترس فضای کاری و مجوزهای اعلام‌شده را می‌خواند.','read',{},[]),
  spec('get_worker','کد و مشخصات نسخهٔ ورکر را می‌خواند.','read',{ id:uuid, version:{type:'integer',minimum:1} },['id']),
  spec('deploy_worker','بستهٔ منبع ورکر را در محیط ایزوله می‌سازد و نسخه منتشر می‌کند.','write',
    { package:object, id:uuid, expectedVersion:{type:'integer',minimum:1} },['package']),
  spec('run_worker','ورکر را با اتصال‌های مشخص و مجوز کاربر اجرا می‌کند.','write',
    { id:uuid, version:{type:'integer',minimum:1}, input:object, bindings:object },['id','bindings']),
  spec('list_worker_runs','گزارش اجراهای متعلق به کاربر را می‌خواند.','read',{},[]),
  spec('share_worker','اشتراک ورکر متعلق به کاربر را در فضای کاری تغییر می‌دهد.','write',
    { id:uuid, shared:{type:'boolean'} },['id','shared']),
  spec('get_worker_members','دسترسی اعضای منتخب ورکر یا پروژه را می‌خواند.','read',
    {id:uuid,type:{type:'string',enum:['worker','project']}},['id','type']),
  spec('list_worker_secret_names','نام رازهای محدودهٔ ورکر یا پروژه را بدون مقدار آن‌ها می‌خواند.','read',
    {id:uuid,type:{type:'string',enum:['worker','project']}},['id','type']),
  spec('migrate_worker_secrets','پس از تأیید، رازهای تعریف‌شده را به محدودهٔ مستقل کپی می‌کند.','write',
    {id:uuid,type:{type:'string',enum:['worker','project']},confirm:{type:'boolean'}},['id','type','confirm']),
  spec('delete_worker_secret','پس از تأیید، راز نام‌برده را از محدودهٔ ورکر یا پروژه حذف می‌کند.','write',
    {id:uuid,type:{type:'string',enum:['worker','project']},name:string,confirm:{type:'boolean'}},
    ['id','type','name','confirm']),
  spec('set_worker_members','دسترسی اعضای منتخب را با تأیید و شمارهٔ نسخه تغییر می‌دهد.','write',
    {id:uuid,type:{type:'string',enum:['worker','project']},revision:{type:'integer',minimum:0},
      grants:{type:'array',maxItems:500,items:{type:'object',properties:{user_id:uuid,
        level:{type:'string',enum:['connect','manage']},source_access:{type:'boolean'}},
        required:['user_id','level','source_access'],additionalProperties:false}},confirm:{type:'boolean'}},
    ['id','type','revision','grants','confirm']),
  spec('list_worker_projects','پروژه‌های ورکر متعلق به کاربر را می‌خواند.','read',{},[]),
  spec('get_worker_project_summary','مشخصات و شناسهٔ قابلیت‌های پروژه را بدون کد می‌خواند.','read',{id:uuid},['id']),
  spec('get_worker_project','منبع و قابلیت‌های نسخهٔ پروژهٔ ورکر را می‌خواند.','read',
    { id:uuid, version:{type:'integer',minimum:1} },['id']),
  spec('deploy_worker_project','قابلیت‌های نام‌دار پروژهٔ ورکر را در یک نسخه منتشر می‌کند. برای تلاش مجدد همان کلید را بفرستید.','write',
    { package:object, id:uuid, expectedVersion:{type:'integer',minimum:1}, idempotencyKey:uuid },['package','idempotencyKey']),
  spec('restore_worker_project','نسخهٔ سازگار پروژهٔ ورکر را به عنوان نسخه‌ای تازه بازیابی می‌کند.','write',
    { id:uuid, version:{type:'integer',minimum:1}, expectedVersion:{type:'integer',minimum:1}, idempotencyKey:uuid },
    ['id','version','expectedVersion','idempotencyKey']),
  spec('get_worker_sync_status','پیشرفت چرخه‌های همگام‌سازی ورکر را می‌خواند.','read',{id:uuid},['id']),
  spec('preview_worker_sync','صفحهٔ بعد همگام‌سازی را بدون نوشتن در پایگاه اجرا می‌کند.','write',
    {id:uuid,version:{type:'integer',minimum:1},bindings:object,input:object},['id','bindings']),
  spec('reset_worker_sync','پس از تأیید صریح مکان‌نمای همگام‌سازی را بازنشانی می‌کند. ردیف‌ها حفظ می‌شوند.','write',
    {id:uuid,binding:string,databaseId:uuid,confirm:{type:'boolean'}},['id','binding','databaseId','confirm']),
  spec('get_worker_managed_databases','وضعیت اتصال پایگاه‌های مدیریت‌شدهٔ ورکر را می‌خواند.','read',{id:uuid},['id']),
  spec('plan_worker_database','تغییرات شِمای پایگاه و تعارض‌ها را بدون نوشتن پیش‌نمایش می‌کند.','read',
    {id:uuid,binding:string,renames:object,adopt:object,typeChanges:object,removeFields:object,backupFieldData:{type:'boolean'},backupTypeData:{type:'boolean'},backupId:uuid},['id','binding']),
  spec('manage_worker_database','پس از تأیید، پایگاه را می‌سازد، متصل می‌کند، تغییرات پیش‌نمایش‌شده را اعمال می‌کند یا اتصال را آزاد می‌کند.','write',
    {id:uuid,binding:string,action:{type:'string',enum:['provision','attach','migrate','detach','recover','restore']},
      parentId:uuid,databaseId:uuid,viewId:uuid,planHash:string,revision:string,renames:object,adopt:object,typeChanges:object,removeFields:object,backupFieldData:{type:'boolean'},backupTypeData:{type:'boolean'},backupId:uuid,
      confirm:{type:'boolean'}},['id','binding','action','confirm']),
  spec('create_worker_webhook','پس از تأیید، ورودی وب‌هوک ورکر را می‌سازد. نشانی بازگشتی محرمانه است.','write',
    {id:uuid,version:{type:'integer',minimum:1},bindings:object,confirm:{type:'boolean'}},['id','bindings','confirm']),
  spec('list_worker_webhook_deliveries','وضعیت تحویل‌های وب‌هوک متعلق به کاربر را می‌خواند.','read',{id:uuid},['id']),
  spec('get_worker_webhook_verification','وضعیت بررسی سفارشی وب‌هوک را می‌خواند.','read',{id:uuid},['id']),
  spec('set_worker_webhook_verification','پس از تأیید وضعیت بررسی وب‌هوک را تغییر می‌دهد. غیرفعال کردن بررسی سفارشی را دور می‌زند.','write',
    {id:uuid,enabled:{type:'boolean'},confirm:{type:'boolean'}},['id','enabled','confirm']),
  spec('retry_worker_webhook_delivery','پس از تأیید، تحویل ناموفق یا نامشخص وب‌هوک را دوباره اجرا می‌کند.','write',
    {id:uuid,deliveryId:uuid,confirm:{type:'boolean'}},['id','deliveryId','confirm']),
];
const names = new Set(workerDefinitions.map(d => d.name));
export const isWorkerTool = name => names.has(name);
export async function executeWorkerTool(name,args,session,config,token,fetchImpl=fetch) {
  const definition = workerDefinitions.find(d => d.name === name);
  if (!definition || !args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(key => !Object.hasOwn(definition.inputSchema.properties,key)) ||
      definition.inputSchema.required.some(key => args[key] === undefined))
    throw new ToolError('VALIDATION_ERROR','ورودی ورکر معتبر نیست.');
  let origin;
  try {
    origin = new URL(config.agentsUrl);
    if (!['http:','https:'].includes(origin.protocol) || !['hambaft_agents','localhost','127.0.0.1'].includes(origin.hostname) ||
        origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error();
  } catch { throw new ToolError('UNSUPPORTED_CAPABILITY','سرویس ورکر پیکربندی نشده است.'); }
  const id = args.id;
  if (id !== undefined && (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))
    throw new ToolError('VALIDATION_ERROR','شناسه ورکر معتبر نیست.');
  if (args.idempotencyKey !== undefined && (typeof args.idempotencyKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(args.idempotencyKey)))
    throw new ToolError('VALIDATION_ERROR','کلید تلاش مجدد معتبر نیست.');
  if (name === 'deploy_worker_project' && id && !Number.isSafeInteger(args.expectedVersion))
    throw new ToolError('VALIDATION_ERROR','نسخهٔ جاری پروژه را مشخص کنید.');
  if (name==='reset_worker_sync' && (args.confirm!==true || typeof args.binding!=='string' ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(args.binding) || typeof args.databaseId!=='string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(args.databaseId)))
    throw new ToolError('VALIDATION_ERROR','بازنشانی به اتصال، پایگاه معتبر و تأیید صریح نیاز دارد.');
  if (['plan_worker_database','manage_worker_database'].includes(name)) {
    const uuidValue=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    const hashValue=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
    const mapValue=value=>value===undefined || value && typeof value==='object' && !Array.isArray(value) &&
      Object.keys(value).length<=20 && Object.values(value).every(item=>typeof item==='string' && item.length>0 && item.length<=100);
    const typeChanges=value=>value===undefined || value && typeof value==='object' && !Array.isArray(value) &&
      Object.keys(value).length<=20 && Object.values(value).every(item=>item===true);
    if (typeof args.binding!=='string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(args.binding) ||
        !mapValue(args.renames) || !mapValue(args.adopt) || !typeChanges(args.typeChanges) || !typeChanges(args.removeFields) ||
        args.backupId!==undefined && (!uuidValue(args.backupId) || name==='plan_worker_database' &&
          [args.renames,args.adopt,args.typeChanges,args.removeFields,args.backupFieldData,args.backupTypeData].some(value=>value!==undefined)) ||
        args.backupFieldData!==undefined && typeof args.backupFieldData!=='boolean' ||
        args.backupFieldData===true && !Object.keys(args.removeFields ?? {}).length ||
        name==='manage_worker_database' && args.action!=='migrate' && args.backupFieldData!==undefined ||
        args.backupTypeData!==undefined && typeof args.backupTypeData!=='boolean' ||
        args.backupTypeData===true && !Object.keys(args.typeChanges ?? {}).length ||
        name==='manage_worker_database' && args.action!=='migrate' && args.backupTypeData!==undefined ||
        name==='manage_worker_database' && (args.confirm!==true ||
          !['provision','attach','migrate','detach','recover','restore'].includes(args.action) ||
          args.action==='provision' && !uuidValue(args.parentId) ||
          args.action==='attach' && (!uuidValue(args.databaseId) || args.viewId!==undefined && !uuidValue(args.viewId)) ||
          ['migrate','restore'].includes(args.action) && (!hashValue(args.planHash) || !hashValue(args.revision)) ||
          args.action==='restore' && !uuidValue(args.backupId)))
      throw new ToolError('VALIDATION_ERROR','اتصال معتبر و تأیید متناسب با عملیات لازم است.');
  }
  if (['create_worker_webhook','retry_worker_webhook_delivery'].includes(name) && args.confirm!==true ||
      name==='retry_worker_webhook_delivery' && (typeof args.deliveryId!=='string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(args.deliveryId)))
    throw new ToolError('VALIDATION_ERROR','شناسهٔ تحویل معتبر و تأیید صریح لازم است.');
  if (name==='set_worker_webhook_verification' && (args.confirm!==true || typeof args.enabled!=='boolean'))
    throw new ToolError('VALIDATION_ERROR','تغییر بررسی به وضعیت معتبر و تأیید صریح نیاز دارد.');
  if (['get_worker_members','set_worker_members'].includes(name) && !['worker','project'].includes(args.type))
    throw new ToolError('VALIDATION_ERROR','نوع دسترسی معتبر نیست.');
  if (['list_worker_secret_names','migrate_worker_secrets','delete_worker_secret'].includes(name) &&
      (!['worker','project'].includes(args.type) || name!=='list_worker_secret_names' && args.confirm!==true ||
       name==='delete_worker_secret' && (typeof args.name!=='string' ||
         !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(args.name) || ['constructor','prototype','__proto__'].includes(args.name))))
    throw new ToolError('VALIDATION_ERROR','محدوده، نام معتبر و تأیید لازم است.');
  if (name==='set_worker_members' && (args.confirm!==true || !Number.isSafeInteger(args.revision) || args.revision<0 ||
      !Array.isArray(args.grants) || args.grants.length>500 || args.grants.some(g=>!g ||
        typeof g.user_id!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(g.user_id) ||
        !['connect','manage'].includes(g.level) || typeof g.source_access!=='boolean' ||
        Object.keys(g).some(k=>!['user_id','level','source_access'].includes(k))) ||
      new Set(args.grants.map(g=>g.user_id.toLowerCase())).size!==args.grants.length))
    throw new ToolError('VALIDATION_ERROR','تغییر دسترسی به تأیید و فهرست معتبر اعضا نیاز دارد.');
  const memberPath=(args.type==='project' ? 'projects/' : 'definitions/') + id + '/members';
  const secretPath='secret-scopes/'+args.type+'/'+id;
  const routes = {
    list_workers:['definitions','GET'], get_worker:['definitions/' + id,'GET'],
    deploy_worker:[id ? 'definitions/' + id : 'definitions',id ? 'PUT' : 'POST',
      { ...args.package, ...(id ? { expectedVersion:args.expectedVersion } : {}) }],
    run_worker:['run/' + id,'POST',{ version:args.version, input:args.input ?? {}, bindings:args.bindings }],
    list_worker_runs:['runs','GET'], share_worker:['definitions/' + id + '/share','POST',{ shared:args.shared }],
    get_worker_members:[memberPath,'GET'], set_worker_members:[memberPath,'POST',
      {revision:args.revision,grants:args.grants,confirm:true}],
    list_worker_secret_names:[secretPath,'GET'], migrate_worker_secrets:[secretPath+'/migrate','POST',{confirm:true}],
    delete_worker_secret:[secretPath+'/'+args.name,'DELETE',{}],
    get_worker_project_summary:['projects/' + id + '/summary','GET'],
    list_worker_projects:['projects','GET'], get_worker_project:['projects/' + id,'GET'],
    deploy_worker_project:[id ? 'projects/' + id : 'projects',id ? 'PUT' : 'POST',
      {...args.package,...(id ? {expectedVersion:args.expectedVersion} : {}),idempotencyKey:args.idempotencyKey}],
    restore_worker_project:['projects/' + id + '/restore','POST',{
      version:args.version,expectedVersion:args.expectedVersion,idempotencyKey:args.idempotencyKey,
    }],
    get_worker_sync_status:['sync/' + id + '/cycles','GET'],
    preview_worker_sync:['sync/' + id + '/preview','POST',{version:args.version,bindings:args.bindings,input:args.input ?? {}}],
    reset_worker_sync:['sync/' + id + '/reset','POST',{binding:args.binding,databaseId:args.databaseId,confirm:true}],
    get_worker_managed_databases:['managed/' + id + '/status','GET'],
    plan_worker_database:args.backupId ? ['managed/' + id + '/restore-plan','POST',{binding:args.binding,backupId:args.backupId}] :
      ['managed/' + id + '/plan','POST',{binding:args.binding,renames:args.renames,adopt:args.adopt,typeChanges:args.typeChanges,removeFields:args.removeFields,backupFieldData:args.backupFieldData,backupTypeData:args.backupTypeData}],
    manage_worker_database:['managed/' + id + '/' + args.action,'POST',{binding:args.binding,confirm:true,
      ...(args.action==='provision' ? {parentId:args.parentId} : {}),
      ...(args.action==='attach' ? {databaseId:args.databaseId,viewId:args.viewId} : {}),
      ...(args.action==='migrate' ? {planHash:args.planHash,revision:args.revision,renames:args.renames,adopt:args.adopt,typeChanges:args.typeChanges,removeFields:args.removeFields,backupFieldData:args.backupFieldData,backupTypeData:args.backupTypeData} : {}),
      ...(args.action==='restore' ? {backupId:args.backupId,planHash:args.planHash,revision:args.revision} : {})}],
    create_worker_webhook:['jobs','POST',{workerId:id,version:args.version,kind:'webhook',bindings:args.bindings,consent:true}],
    list_worker_webhook_deliveries:['webhook-deliveries/' + id,'GET'],
    get_worker_webhook_verification:['webhook-deliveries/' + id + '/verification','GET'],
    set_worker_webhook_verification:['webhook-deliveries/' + id + '/verification','POST',{enabled:args.enabled,confirm:true}],
    retry_worker_webhook_delivery:['webhook-deliveries/' + id + '/' + args.deliveryId + '/retry','POST',{confirm:true}],
  };
  const [path,method,body] = routes[name];
  const query = ['get_worker','get_worker_project'].includes(name) && args.version !== undefined
    ? '?version=' + encodeURIComponent(args.version) : '';
  const managedMutation=name==='manage_worker_database';
  try {
    const response = await fetchImpl(origin.origin + '/agent-api/w/' + session.workspace_id + '/workers/' + path + query,
      { method, redirect:'error', signal:AbortSignal.timeout(['deploy_worker_project','restore_worker_project','plan_worker_database','manage_worker_database'].includes(name) ? 300000 : 60000),
        headers:{ authorization:'Bearer ' + token,'content-type':'application/json' },
        ...(body === undefined ? {} : { body:JSON.stringify(body) }) });
    const raw = await response.text();
    if (Buffer.byteLength(raw) > 3 * 1024 * 1024) throw new Error();
    const data=JSON.parse(raw);
    if (response.status===429 && data.error==='worker_rate_limited') {
      const seconds=data.retryAfterSeconds;
      throw new ToolError('RATE_LIMITED','به سقف نرخ ورکرهای فضای کاری رسیدید.',true,
        Number.isSafeInteger(seconds) && seconds>0 && seconds<=86401 ? {retryAfterSeconds:seconds} : {});
    }
    if (!response.ok && managedMutation) throw new ToolError('UPSTREAM_ERROR','سرویس ورکر عملیات را نپذیرفت.');
    if (!response.ok) throw new Error();
    return data;
  } catch (error) {
    if (error instanceof ToolError) throw error;
    if (managedMutation) throw new ToolError('PARTIAL_FAILURE','نتیجهٔ عملیات تأیید نشد. پیش از تلاش دوباره وضعیت پایگاه را بررسی کنید.');
    throw new ToolError('UPSTREAM_ERROR','سرویس ورکر درخواست را تأیید نکرد.',true);
  }
}
