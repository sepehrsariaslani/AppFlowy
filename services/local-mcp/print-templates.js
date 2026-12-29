import { ToolError } from './tool-query.js';

const databaseId={type:'string',format:'uuid'};
const templateId={type:'string',minLength:1,maxLength:128,pattern:'^[A-Za-z0-9_-]+$'};
const revision={type:'integer',minimum:1,maximum:1_000_000_000};
const name={type:'string',minLength:1,maxLength:120};
const template={type:'object',additionalProperties:true};
const idempotencyKey={type:'string',minLength:8,maxLength:128,pattern:'^[A-Za-z0-9_.:-]+$'};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});

export const printTemplateDefinitions=[
  {name:'list_database_print_templates',description:'قالب‌های چاپ شخصی این پایگاه را با نام و نسخه فهرست می‌کند. برای دیدن چیدمان کامل، get_database_print_template را اجرا کنید.',
    inputSchema:object({database_id:databaseId},['database_id']),requiredScope:'read'},
  {name:'get_database_print_template',description:'ساختار کامل قالب چاپ شخصی را می‌خواند تا پیش‌نمایش، اصلاح یا ویرایش آن انجام شود.',
    inputSchema:object({database_id:databaseId,template_id:templateId},['database_id','template_id']),requiredScope:'read'},
  {name:'create_database_print_template',description:'یک قالب PDF چاپ شخصی چندصفحه‌ای برای پایگاه می‌سازد. پیش از ساخت، get_database_schema را بخوانید؛ شناسه فیلد را در appflowyFieldId بگذارید و طرح pdfme را با basePdf و schemas ذخیره کنید. قالب در تنظیمات چاپ وب برای همین کاربر و پایگاه دیده و ویرایش می‌شود.',
    inputSchema:object({database_id:databaseId,name,template,idempotency_key:idempotencyKey},['database_id','name','template','idempotency_key']),requiredScope:'write'},
  {name:'update_database_print_template',description:'قالب چاپ شخصی را با کنترل revision و حفظ پیوند فیلدها به‌روزرسانی می‌کند. ابتدا نسخه جاری را با get_database_print_template بخوانید و همان revision را بفرستید.',
    inputSchema:object({database_id:databaseId,template_id:templateId,expected_revision:revision,name,template,idempotency_key:idempotencyKey},
      ['database_id','template_id','expected_revision','idempotency_key']),requiredScope:'write'},
  {name:'delete_database_print_template',description:'پس از تأیید، قالب چاپ شخصی را برای همین کاربر و پایگاه حذف می‌کند.',
    inputSchema:object({database_id:databaseId,template_id:templateId,expected_revision:revision,confirm:{type:'boolean'},idempotency_key:idempotencyKey},
      ['database_id','template_id','expected_revision','confirm','idempotency_key']),requiredScope:'delete',destructive:true},
];

const names=new Set(printTemplateDefinitions.map(item=>item.name));
export const isPrintTemplateTool=name=>names.has(name);
const isUuid=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail=(code,message,details={})=>{throw new ToolError(code,message,false,details);};

function safeTemplateResult(value,includeTemplate=false) {
  if (!value || typeof value!=='object' || Array.isArray(value) || typeof value.id!=='string' ||
      !Number.isSafeInteger(value.revision) || value.revision<1 || typeof value.name!=='string' ||
      !Number.isSafeInteger(value.createdAt) || !Number.isSafeInteger(value.updatedAt) ||
      includeTemplate && (!value.template || typeof value.template!=='object' || Array.isArray(value.template)))
    fail('UPSTREAM_ERROR','سرویس قالب چاپ پاسخ معتبر نداد.');
  return value;
}

function agentClient(context,fetchImpl) {
  let origin;
  try {
    origin=new URL(context.agentsUrl);
    if (!['http:','https:'].includes(origin.protocol) ||
        !['hambaft_agents','localhost','127.0.0.1'].includes(origin.hostname) || origin.username || origin.password ||
        origin.pathname!=='/' || origin.search || origin.hash) throw new Error();
  } catch { fail('UNSUPPORTED_CAPABILITY','سرویس قالب چاپ پیکربندی نشده است.'); }
  return async(path,method='GET',body)=>{
    let response,data;
    try {
      response=await fetchImpl(origin.origin+'/agent-api/w/'+context.workspaceId+'/'+path,{method,redirect:'error',
        signal:AbortSignal.timeout(120000),headers:{authorization:'Bearer '+context.token,'content-type':'application/json'},
        ...(body===undefined ? {} : {body:JSON.stringify(body)})});
      const raw=await response.text();
      if (Buffer.byteLength(raw)>3*1024*1024) throw new Error();
      data=JSON.parse(raw);
    } catch { fail('UPSTREAM_ERROR','سرویس قالب چاپ پاسخ معتبر نداد.'); }
    if (!response.ok) {
      if ([401,403].includes(response.status)) fail('PERMISSION_DENIED','مجوز خواندن پایگاه یا تغییر قالب تأیید نشد.');
      if (response.status===404) fail('RESOURCE_NOT_FOUND','قالب چاپ یا پایگاه در دسترس نیست.');
      if (response.status===409 && data?.error==='print_template_limit')
        fail('VALIDATION_ERROR','برای هر پایگاه حداکثر ۲۴ قالب چاپ شخصی نگه داشته می‌شود.');
      if (response.status===409) fail('VERSION_CONFLICT','قالب از زمان آخرین خواندن تغییر کرده است.');
      if (response.status===400 || response.status===413 || response.status===422)
        fail('VALIDATION_ERROR','نام یا ساختار قالب چاپ معتبر نیست یا از سقف حجم عبور کرده است.');
      if (response.status===429) fail('RATE_LIMITED','درخواست‌های قالب چاپ بیش از حد مجاز است.');
      fail('UPSTREAM_ERROR','سرویس قالب چاپ تغییر را ذخیره نکرد.');
    }
    return data;
  };
}

export async function executePrintTemplateTool(name,args,context,fetchImpl=fetch) {
  if (!names.has(name) || !isUuid(args.database_id)) fail('VALIDATION_ERROR','شناسه پایگاه معتبر نیست.');
  const agent=agentClient(context,fetchImpl),base='workers/print-templates/'+args.database_id;
  if (name==='list_database_print_templates') {
    const result=await agent(base);
    if (!Array.isArray(result)) fail('UPSTREAM_ERROR','فهرست قالب‌های چاپ معتبر نیست.');
    return result.map(item=>safeTemplateResult(item));
  }
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(args.template_id ?? '') && name!=='create_database_print_template')
    fail('VALIDATION_ERROR','شناسه قالب چاپ معتبر نیست.');
  if (name==='get_database_print_template') return safeTemplateResult(await agent(base+'/'+args.template_id),true);
  if (name==='create_database_print_template') {
    const result=await agent(base,'POST',{name:args.name,template:args.template,idempotencyKey:args.idempotency_key});
    return safeTemplateResult(result);
  }
  if (name==='update_database_print_template') {
    const result=await agent(base+'/'+args.template_id,'PUT',{expectedRevision:args.expected_revision,idempotencyKey:args.idempotency_key,
      ...(args.name===undefined ? {} : {name:args.name}),...(args.template===undefined ? {} : {template:args.template})});
    return safeTemplateResult(result);
  }
  if (args.confirm!==true) fail('VALIDATION_ERROR','برای حذف قالب چاپ تأیید صریح لازم است.');
  return agent(base+'/'+args.template_id,'DELETE',{expectedRevision:args.expected_revision,confirm:true,idempotencyKey:args.idempotency_key});
}
