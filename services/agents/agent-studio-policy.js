import { createHash } from 'node:crypto';
import { Problem, requireId, textValue } from './security.js';

export function studioId(parent, label) {
  const bytes=createHash('sha256').update(requireId(parent)+':'+label).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|0x50;
  bytes[8]=(bytes[8]&63)|0x80;
  const h=bytes.toString('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
export function teamInput(input) {
  if (!input || !Array.isArray(input.memberIds) || input.memberIds.length<1 || input.memberIds.length>3)
    throw new Problem(400,'invalid_team');
  const supervisorId=requireId(input.supervisorId), memberIds=input.memberIds.map(requireId);
  if (new Set([supervisorId,...memberIds]).size!==memberIds.length+1) throw new Problem(400,'invalid_team');
  const name=textValue(input.name,160);
  if (!name) throw new Problem(400,'name_required');
  return {name,supervisorId,memberIds};
}
export function parseTeamPlan(text, allowed) {
  let plan;
  try { plan=JSON.parse(String(text)); } catch { throw new Problem(422,'invalid_team_plan'); }
  if (!plan || !Array.isArray(plan.tasks) || plan.tasks.length<1 || plan.tasks.length>3)
    throw new Problem(422,'invalid_team_plan');
  const seen=new Set();
  return plan.tasks.map(task=>{
    if (!task || !allowed.includes(task.agentId) || seen.has(task.agentId)) throw new Problem(422,'invalid_team_plan');
    seen.add(task.agentId);
    const prompt=textValue(task.prompt,8000);
    if (!prompt) throw new Problem(422,'invalid_team_plan');
    return {agentId:task.agentId,prompt};
  });
}
const intersect=(left=[],right=[])=>left.filter(value=>right.includes(value));
const shared=(a,s,key)=>a.allTools===true && a.workspaceAccess===true ? s[key] :
  s.allTools===true && s.workspaceAccess===true ? a[key] : intersect(a[key],s[key]);
export function restrictedAgent(agent, supervisor, task) {
  if (!task) return agent;
  if (!agent || agent.version!==task.agentVersion) throw new Problem(409,'agent_changed');
  if (task.role==='single') return agent;
  if (!supervisor || supervisor.version!==task.supervisorVersion) throw new Problem(409,'agent_changed');
  const a=agent.data, s=supervisor.data;
  if (task.role==='plan' || task.role==='summary') return {...agent,data:{...a,workspaceAccess:false,allTools:false,
    tools:[],connections:[],sources:[],skills:[],autoSkills:false,memoryEnabled:false,workerBindings:{}}};
  if (task.role!=='member') throw new Problem(403,'tool_denied');
  const tools=shared(a,s,'tools');
  const workerBindings=Object.fromEntries(tools.filter(name=>
    JSON.stringify(a.workerBindings?.[name] ?? {})===JSON.stringify(s.workerBindings?.[name] ?? {}))
    .filter(name=>a.workerBindings?.[name]).map(name=>[name,a.workerBindings[name]]));
  const order=['always','run','ask'];
  const approvalMode=order[Math.max(order.indexOf(a.approvalMode ?? 'ask'),order.indexOf(s.approvalMode ?? 'ask'))];
  return {...agent,data:{...a,tools:tools.filter(name=>!a.workerBindings?.[name] || workerBindings[name]),
    connections:shared(a,s,'connections'),sources:a.workspaceAccess===true ? s.sources :
      s.workspaceAccess===true ? a.sources : intersect(a.sources,s.sources),
    workspaceAccess:a.workspaceAccess===true && s.workspaceAccess===true,
    allTools:a.allTools===true && s.allTools===true && a.workspaceAccess===true && s.workspaceAccess===true,approvalMode,workerBindings}};
}
