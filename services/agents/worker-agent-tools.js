import { validateToolDescriptor, matchesToolSchema } from '../workers/sdk/tool-schema.js';
import { Problem, uuid } from './security.js';

const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
export const workerToolName=id=>'worker_'+id.replaceAll('-','').toLowerCase();
export const isWorkerToolName=name=>typeof name==='string' && /^worker_[0-9a-f]{32}$/.test(name);

export function workerToolDefinition(row,user) {
  if (!uuid(row.id) || row.kind!=='tool' || !row.manifest?.tool ||
      row.owner_id!==user && (!row.member_level || row.manifest.secrets?.length && !row.secret_access)) return null;
  try { validateToolDescriptor(row.manifest.tool); } catch { return null; }
  const tool=row.manifest.tool;
  return {name:workerToolName(row.id),title:tool.title,description:tool.description,
    parameters:tool.inputSchema,write:tool.readOnlyHint!==true,workerId:row.id,workerVersion:row.version,
    databases:tool.readOnlyHint ? Object.fromEntries(Object.keys(row.manifest.databases ?? {}).map(key=>[key,'read']))
      : row.manifest.databases ?? {}};
}

export function workerToolBindings(tool,agent) {
  if (!agent?.data) return null;
  const bindings=agent?.data?.workerBindings?.[tool.name] ?? {};
  const keys=Object.keys(tool.databases ?? {});
  if (!record(bindings) || Object.keys(bindings).length!==keys.length ||
      keys.some(key=>!uuid(bindings[key])) ||
      !agent?.data?.workspaceAccess && keys.some(key=>!agent?.data?.sources?.includes(bindings[key]))) return null;
  return bindings;
}

export function validateWorkerToolCall(tool,args,agent) {
  const bindings=workerToolBindings(tool,agent);
  if (!bindings) throw new Problem(403,'source_denied');
  let size;
  try { size=Buffer.byteLength(JSON.stringify(args)); } catch { throw new Problem(400,'invalid_arguments'); }
  if (!size || size>256*1024 || !matchesToolSchema(tool.parameters,args)) throw new Problem(400,'invalid_arguments');
  return bindings;
}
