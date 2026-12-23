import { Problem, requireId, textValue } from './security.js';

const invalid=()=>{ throw new Problem(400,'invalid_workflow'); };
const id=value=>requireId(value).toLowerCase();
const kinds=['start','agent','condition','transform','wait','output'];
const coordinate=value=>Number.isInteger(value) && value>=0 && value<=3000 ? value : invalid();

// Validate the graph on the server as well as in the editor. Its order is independent of screen position.
export function workflowGraph(input) {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.edges) ||
      input.nodes.length<2 || input.nodes.length>16 || input.edges.length>32) invalid();
  const nodes=input.nodes.map(n=>{
    if (!n || !kinds.includes(n.kind)) invalid();
    const node={id:id(n.id),kind:n.kind,x:coordinate(n.x),y:coordinate(n.y),label:textValue(n.label ?? '',100)};
    if (n.kind==='agent') {
      node.agentId=id(n.agentId);
      node.prompt=textValue(n.prompt,4000);
      if (!node.prompt) invalid();
    }
    if (n.kind==='condition') {
      node.contains=textValue(n.contains,500);
      if (!node.contains) invalid();
    }
    if (n.kind==='transform') {
      node.prompt=textValue(n.prompt,4000);
      if (!node.prompt) invalid();
    }
    if (n.kind==='wait') {
      if (!Number.isInteger(n.minutes) || n.minutes<1 || n.minutes>60) invalid();
      node.minutes=n.minutes;
    }
    return node;
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  if (byId.size!==nodes.length || nodes.filter(n=>n.kind==='start').length!==1 || !nodes.some(n=>n.kind==='output')) invalid();
  const seen=new Set();
  const edges=input.edges.map(e=>{
    if (!e) invalid();
    const from=id(e.from), to=id(e.to);
    if (!byId.has(from) || !byId.has(to) || from===to || byId.get(to).kind==='start') invalid();
    const kind=byId.get(from).kind;
    if (kind==='output' || !(kind==='condition' ? ['yes','no'] : ['next']).includes(e.port)) invalid();
    const key=[from,to,e.port].join(':');
    if (seen.has(key)) invalid();
    seen.add(key);
    return {from,to,port:e.port};
  });
  for (const n of nodes) {
    const outgoing=edges.filter(e=>e.from===n.id);
    if (n.kind!=='start' && !edges.some(e=>e.to===n.id)) invalid();
    if (n.kind==='condition' && (outgoing.filter(e=>e.port==='yes').length!==1 || outgoing.filter(e=>e.port==='no').length!==1)) invalid();
    if (n.kind!=='output' && n.kind!=='condition' && !outgoing.length) invalid();
  }
  const ordered=workflowOrder({nodes,edges});
  if (ordered.length!==nodes.length) invalid();
  return {nodes,edges};
}

export function workflowOrder({nodes,edges}) {
  const remaining=new Set(nodes.map(n=>n.id)), result=[];
  while (remaining.size) {
    const ready=nodes.filter(n=>remaining.has(n.id) && !edges.some(e=>e.to===n.id && remaining.has(e.from)));
    if (!ready.length) break;
    for (const n of ready) { remaining.delete(n.id); result.push(n); }
  }
  return result;
}

export function workflowInput(input) {
  if (!input) invalid();
  const name=textValue(input.name,160), interval=Number(input.interval ?? 0);
  if (!name || ![0,15,60,1440].includes(interval)) invalid();
  const scheduleInput=textValue(input.scheduleInput ?? '',12000);
  if (interval && !scheduleInput) invalid();
  return {name,interval,scheduleInput,...workflowGraph(input)};
}

export function workflowPrevious(nodeId,edges,states) {
  const incoming=edges.filter(e=>e.to===nodeId);
  if (incoming.some(e=>!states[e.from] || ['waiting','sleeping'].includes(states[e.from].status))) return null;
  const active=incoming.filter(e=>states[e.from].status==='done' && (states[e.from].port ?? 'next')===e.port);
  return {active:active.length>0,value:[...new Set(active.map(e=>e.from))].map(id=>states[id].value ?? '').join('\n\n')};
}

export function workflowPrompt(template,input,previous) {
  const prompt=template.replace(/\{(input|previous)\}/g,(_,key)=>key==='input' ? input : previous).trim();
  if (!prompt || prompt.length>12000) throw new Problem(422,'workflow_prompt_limit');
  return prompt;
}
