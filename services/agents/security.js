import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export class Problem extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export const hash = value => createHash('sha256').update(value).digest('hex');
export const random = () => randomBytes(32).toString('base64url');
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function workerBindings(value,tools) {
  const record=v=>v!==null && typeof v==='object' && !Array.isArray(v);
  if (!record(value) || Object.keys(value).length>100) throw new Problem(400,'invalid_data');
  const result={};
  for (const [name,bindings] of Object.entries(value)) {
    if (!/^worker_[0-9a-f]{32}$/.test(name) || !tools.includes(name) || !record(bindings) ||
        Object.keys(bindings).length>20 || Object.entries(bindings).some(([key,id])=>
          !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) || ['constructor','prototype'].includes(key) || !uuid(id)))
      throw new Problem(400,'invalid_data');
    result[name]={...bindings};
  }
  return result;
}
export function equal(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export function vault(key) {
  const bytes = Buffer.from(key ?? '', 'base64');
  if (bytes.length !== 32) throw new Error('AGENTS_VAULT_KEY must contain 32 base64-encoded bytes');
  return {
    seal(value, context) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', bytes, iv);
      cipher.setAAD(Buffer.from(context));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
    },
    open(value, context) {
      const raw = Buffer.from(value, 'base64'), decipher = createDecipheriv('aes-256-gcm', bytes, raw.subarray(0,12));
      decipher.setAAD(Buffer.from(context)); decipher.setAuthTag(raw.subarray(12,28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString());
    }
  };
}
export function requireId(id) { if (!uuid(id)) throw new Problem(400, 'invalid_id'); return id; }
export function textValue(value, max = 20000) {
  if (typeof value !== 'string' || value.length > max) throw new Problem(400, 'invalid_text');
  return value.trim();
}
export function validateObject(kind, data) {
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new Problem(400, 'invalid_data');
  const name = textValue(data.name, 160);
  if (!name) throw new Problem(400, 'name_required');
  const approvalMode = ['ask','run','always'].includes(data.approvalMode) ? data.approvalMode : 'ask';
  if (kind === 'agent') {
    const ids = v => Array.isArray(v) && v.length <= 100 && v.every(uuid) ? [...new Set(v)] : [];
    const tools = Array.isArray(data.tools) ? data.tools.filter(x => typeof x === 'string' && /^[a-z0-9_]{1,64}$/.test(x)).slice(0,100) : [];
    return { name, description: textValue(data.description ?? '', 2000), instructions: textValue(data.instructions ?? ''),
      model: textValue(data.model ?? '', 100), skills: ids(data.skills), connections: ids(data.connections),
      tools: [...new Set(tools)], sources: ids(data.sources), workspaceAccess: data.workspaceAccess === true,
      allTools: data.workspaceAccess === true && data.allTools === true, approvalMode, autoSkills: data.autoSkills === true, memory: textValue(data.memory ?? ''),
      ...(data.workerBindings===undefined ? {} : {workerBindings:workerBindings(data.workerBindings,tools)}),
      memoryEnabled: data.memoryEnabled === true };
  }
  if (kind === 'skill') return { name, description: textValue(data.description ?? '', 2000), instructions: textValue(data.instructions ?? ''),
    ...(data.category === undefined ? {} : { category: textValue(data.category, 80) }) };
  if (kind === 'chat') return { name, agentId: uuid(data.agentId) ? data.agentId : null,
    workspaceAccess: data.workspaceAccess !== false, approvalMode,
    ...(uuid(data.pageBuilderId) ? {pageBuilderId:data.pageBuilderId} : {}) };
  if (kind === 'trigger') {
    if (!uuid(data.agentId) || !['interval','change'].includes(data.type)) throw new Problem(400,'invalid_trigger');
    if (data.type === 'interval' && (!Number.isInteger(data.minutes) || data.minutes < 15 || data.minutes > 525600)) throw new Problem(400,'invalid_interval');
    if (data.type === 'change' && !uuid(data.objectId)) throw new Problem(400,'invalid_trigger');
    return { name, agentId: data.agentId, type: data.type, minutes: data.minutes, objectId: data.objectId,
      objectType: data.objectType === 'database' ? 'database' : 'document', prompt: textValue(data.prompt ?? '', 4000), enabled: data.enabled === true };
  }
  if (kind === 'settings') return {
    name,
    dailyRequests: Math.min(10000, Math.max(1, Number.isInteger(data.dailyRequests) ? data.dailyRequests : 100)),
    monthlyRequests: Math.min(300000, Math.max(1, Number.isInteger(data.monthlyRequests) ? data.monthlyRequests : 1000)),
    defaultModel: textValue(data.defaultModel ?? '', 100),
    workspaceContext: textValue(data.workspaceContext ?? '', 8000),
  };
  throw new Problem(400, 'invalid_kind');
}
