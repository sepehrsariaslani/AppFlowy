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
  const routes = {
    list_workers:['definitions','GET'], get_worker:['definitions/' + id,'GET'],
    deploy_worker:[id ? 'definitions/' + id : 'definitions',id ? 'PUT' : 'POST',
      { ...args.package, ...(id ? { expectedVersion:args.expectedVersion } : {}) }],
    run_worker:['run/' + id,'POST',{ version:args.version, input:args.input ?? {}, bindings:args.bindings }],
    list_worker_runs:['runs','GET'], share_worker:['definitions/' + id + '/share','POST',{ shared:args.shared }],
  };
  const [path,method,body] = routes[name];
  const query = name === 'get_worker' && args.version !== undefined ? '?version=' + encodeURIComponent(args.version) : '';
  try {
    const response = await fetchImpl(origin.origin + '/agent-api/w/' + session.workspace_id + '/workers/' + path + query,
      { method, redirect:'error', signal:AbortSignal.timeout(60000),
        headers:{ authorization:'Bearer ' + token,'content-type':'application/json' },
        ...(body === undefined ? {} : { body:JSON.stringify(body) }) });
    if (!response.ok) throw new Error();
    const raw = await response.text();
    if (Buffer.byteLength(raw) > 3 * 1024 * 1024) throw new Error();
    return JSON.parse(raw);
  } catch { throw new ToolError('UPSTREAM_ERROR','سرویس ورکر درخواست را تأیید نکرد.',true); }
}
