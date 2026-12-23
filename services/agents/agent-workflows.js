import { randomBytes, randomUUID } from 'node:crypto';
import { hash, Problem, requireId, textValue } from './security.js';
import { studioId } from './agent-studio-policy.js';
import { workflowInput, workflowOrder, workflowPrevious, workflowPrompt } from './agent-workflow-policy.js';

const owned=p=>[p.workspace,p.user];
const terminal=new Set(['completed','failed','cancelled','uncertain']);
const inputText=value=>{
  const text=textValue(value,12000);
  if (!text) throw new Problem(400,'invalid_text');
  return text;
};

export function makeAgentWorkflows({pool,store,auth,runtime,wake}) {
  async function get(p,id,db=pool) {
    const row=(await db.query(`SELECT * FROM hambaft_agents.studio_workflows
      WHERE workspace_id=$1 AND owner_id=$2 AND id=$3 AND deleted_at IS NULL`,[...owned(p),requireId(id)])).rows[0];
    if (!row) throw new Problem(404,'not_found');
    return row;
  }
  const view=row=>({id:row.id,version:row.version,data:row.data,nextRunAt:row.next_run_at,hookEnabled:Boolean(row.hook_hash),
    scheduleError:row.schedule_error,updated_at:row.updated_at});
  async function agentsFor(p,graph,requireModel=false) {
    const ids=[...new Set(graph.nodes.filter(n=>n.kind==='agent').map(n=>n.agentId))];
    const agents=await store.getMany(p,'agent',ids);
    if (requireModel && agents.some(a=>!a.data.model)) throw new Problem(400,'model_required');
    return Object.fromEntries(agents.map(a=>[a.id,a.version]));
  }
  async function enqueue(p,row,id,input,db=pool) {
    await auth.workspace(p);
    const versions=await agentsFor(p,row.data,true);
    if (Object.keys(versions).length) await runtime.ensureChatAccount(p);
    const fingerprint=hash(JSON.stringify([row.id,row.version,input]));
    const data={principal:p,workflowVersion:row.version,graph:row.data,versions,input,states:{},fingerprint};
    const inserted=await db.query(`INSERT INTO hambaft_agents.studio_workflow_runs
      (id,workspace_id,owner_id,workflow_id,status,data) VALUES($1,$2,$3,$4,'running',$5)
      ON CONFLICT(id) DO NOTHING RETURNING id`,[requireId(id),...owned(p),row.id,data]);
    if (!inserted.rowCount) {
      const previous=(await db.query(`SELECT data FROM hambaft_agents.studio_workflow_runs
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3`,[id,...owned(p)])).rows[0];
      if (!previous || previous.data.fingerprint!==fingerprint) throw new Problem(409,'request_conflict');
    }
    return {id};
  }
  async function runRow(p,id,db=pool,lock=false) {
    const row=(await db.query(`SELECT * FROM hambaft_agents.studio_workflow_runs
      WHERE workspace_id=$1 AND owner_id=$2 AND id=$3`+(lock ? ' FOR UPDATE' : ''),[...owned(p),requireId(id)])).rows[0];
    if (!row) throw new Problem(404,'not_found');
    return row;
  }
  async function stopChildren(p,states,db) {
    let uncertain=false;
    for (const state of Object.values(states)) {
      if (state.status!=='waiting') continue;
      const child=(await db.query(`UPDATE hambaft_agents.runs SET
        status=CASE WHEN status='running' THEN 'uncertain' ELSE 'cancelled' END,lease_until=NULL,updated_at=now()
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND status IN ('queued','running','approval') RETURNING status`,
        [state.runId,...owned(p)])).rows[0];
      if (child) {
        const maybe=child.status==='uncertain'; uncertain ||= maybe;
        await db.query(`INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)`,
          [state.runId,maybe ? {type:'error',code:'action_uncertain'} : {type:'cancelled'}]);
        await db.query("SELECT pg_notify('hambaft_agents_events',$1)",[state.runId]);
      } else {
        const existing=(await db.query(`SELECT status FROM hambaft_agents.runs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3`,
          [state.runId,...owned(p)])).rows[0];
        uncertain ||= existing?.status==='uncertain';
      }
    }
    return uncertain;
  }
  async function advance(row,db) {
    const d=row.data, p=d.principal, states=d.states;
    let queued=false;
    const update=async(status,extra={})=>{
      Object.assign(d,extra);
      await db.query(`UPDATE hambaft_agents.studio_workflow_runs SET status=$1,data=$2,updated_at=now() WHERE id=$3`,
        [status,d,row.id]);
    };
    try {
      const workflow=await get(p,row.workflow_id,db);
      if (workflow.version!==d.workflowVersion) throw new Problem(409,'workflow_changed');
      await auth.workspace(p);
      const versions=await agentsFor(p,d.graph,true);
      if (JSON.stringify(versions)!==JSON.stringify(d.versions)) throw new Problem(409,'agent_changed');
      for (const node of workflowOrder(d.graph)) {
        let state=states[node.id];
        if (state?.status==='done' || state?.status==='skipped') continue;
        if (state?.status==='sleeping') {
          if (Date.now()>=Date.parse(state.until)) states[node.id]={status:'done',value:state.value};
          continue;
        }
        if (state?.status==='waiting') {
          const child=await store.run(p,state.runId);
          if (!terminal.has(child.status)) continue;
          if (child.status!=='completed') throw new Problem(409,child.status==='uncertain' ? 'action_uncertain' : 'workflow_node_failed');
          const value=String(child.data.result ?? '');
          if (value.length>24000) throw new Problem(422,'workflow_output_limit');
          states[node.id]={status:'done',value};
          continue;
        }
        if (node.kind==='start') { states[node.id]={status:'done',value:d.input}; continue; }
        const previous=workflowPrevious(node.id,d.graph.edges,states);
        if (!previous) continue;
        if (!previous.active) { states[node.id]={status:'skipped'}; continue; }
        if (previous.value.length>24000) throw new Problem(422,'workflow_output_limit');
        if (node.kind==='condition') {
          states[node.id]={status:'done',value:previous.value,
            port:previous.value.toLocaleLowerCase().includes(node.contains.toLocaleLowerCase()) ? 'yes' : 'no'};
        } else if (node.kind==='output') states[node.id]={status:'done',value:previous.value};
        else if (node.kind==='transform') states[node.id]={status:'done',value:workflowPrompt(node.prompt,d.input,previous.value)};
        else if (node.kind==='wait') states[node.id]={status:'sleeping',value:previous.value,
          until:new Date(Date.now()+node.minutes*60000).toISOString()};
        else {
          const childId=studioId(row.id,'node:'+node.id);
          const prompt=workflowPrompt(node.prompt,d.input,previous.value);
          const task={role:'single',agentVersion:d.versions[node.agentId],workflowRunId:row.id,
            workflowId:row.workflow_id,workflowVersion:d.workflowVersion};
          await store.createRun(p,{chatId:studioId(childId,'chat'),agentId:node.agentId,prompt,autoTitle:false,
            workspaceTask:task,requestId:childId,requestHash:hash(JSON.stringify([task,prompt,node.agentId]))},db);
          states[node.id]={status:'waiting',runId:childId};
          queued=true;
        }
      }
      if (Object.values(states).length===d.graph.nodes.length &&
          !Object.values(states).some(s=>['waiting','sleeping'].includes(s.status))) {
        const outputs=d.graph.nodes.filter(n=>n.kind==='output' && states[n.id]?.status==='done').map(n=>states[n.id].value);
        await update('completed',{result:outputs.join('\n\n')});
      } else await update('running');
    } catch (e) {
      if (!(e instanceof Problem)) throw e;
      const uncertain=await stopChildren(p,states,db);
      await update(uncertain || e.code==='action_uncertain' ? 'uncertain' : 'failed',{error:e.code});
    }
    return queued;
  }
  let ticking,again=false;
  function kick() { void tick().catch(()=>{}); }
  async function hook(id,token,input) {
    requireId(id);
    const denied=()=>{ throw new Problem(401,'workflow_hook_denied'); };
    if (typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) denied();
    const digest=hash(token);
    // Reserve capacity before contacting Cloud; this also limits busy or expired sessions.
    const reserved=await pool.query(`UPDATE hambaft_agents.studio_workflows SET
      hook_count=CASE WHEN hook_window IS DISTINCT FROM date_trunc('minute',clock_timestamp()) THEN 1 ELSE hook_count+1 END,
      hook_window=date_trunc('minute',clock_timestamp()) WHERE id=$1 AND hook_hash=$2 AND deleted_at IS NULL
      AND (hook_window IS DISTINCT FROM date_trunc('minute',clock_timestamp()) OR hook_count<10) RETURNING id`,[id,digest]);
    if (!reserved.rowCount) {
      const exists=await pool.query(`SELECT 1 FROM hambaft_agents.studio_workflows WHERE id=$1 AND hook_hash=$2 AND deleted_at IS NULL`,[id,digest]);
      if (!exists.rowCount) denied();
      throw new Problem(429,'workflow_hook_rate_limit');
    }
    const requestId=requireId(input.requestId), prompt=inputText(input.input);
    const db=await pool.connect();
    try {
      await db.query('BEGIN');
      const row=(await db.query(`SELECT * FROM hambaft_agents.studio_workflows
        WHERE id=$1 AND hook_hash=$2 AND deleted_at IS NULL FOR UPDATE`,[id,digest])).rows[0];
      if (!row) denied();
      const existing=await db.query(`SELECT 1 FROM hambaft_agents.studio_workflow_runs
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND workflow_id=$4`,[requestId,...owned(row.principal),id]);
      if (!existing.rowCount) {
        const busy=await db.query(`SELECT 1 FROM hambaft_agents.studio_workflow_runs WHERE workflow_id=$1 AND status='running' LIMIT 1`,[id]);
        if (busy.rowCount) throw new Problem(409,'workflow_busy');
      }
      const result=await enqueue(row.principal,row,requestId,prompt,db);
      await db.query('COMMIT'); kick(); return result;
    } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  }
  async function cycle() {
      // Row locks make schedule admission and the next occurrence atomic across replicas.
      for (let i=0;i<10;i++) {
        const db=await pool.connect();
        try {
          await db.query('BEGIN');
          const row=(await db.query(`SELECT * FROM hambaft_agents.studio_workflows WHERE deleted_at IS NULL
            AND next_run_at<=now() ORDER BY next_run_at FOR UPDATE SKIP LOCKED LIMIT 1`)).rows[0];
          if (!row) { await db.query('COMMIT'); break; }
          let error=null;
          try {
            const busy=await db.query(`SELECT 1 FROM hambaft_agents.studio_workflow_runs
              WHERE workflow_id=$1 AND status='running' LIMIT 1`,[row.id]);
            if (busy.rowCount) throw new Problem(409,'workflow_busy');
            await enqueue(row.principal,row,studioId(row.id,'schedule:'+row.next_run_at.toISOString()),row.data.scheduleInput,db);
          } catch (e) { if (!(e instanceof Problem)) throw e; error=e.code; }
          await db.query(`UPDATE hambaft_agents.studio_workflows SET next_run_at=now()+make_interval(mins=>$1),schedule_error=$2 WHERE id=$3`,
            [row.data.interval,error,row.id]);
          await db.query('COMMIT');
        } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
      }
      const seen=[];
      for (let i=0;i<30;i++) {
        const db=await pool.connect();
        try {
          await db.query('BEGIN');
          const row=(await db.query(`SELECT * FROM hambaft_agents.studio_workflow_runs WHERE status='running'
            AND NOT(id=ANY($1::uuid[])) ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1`,[seen])).rows[0];
          if (!row) { await db.query('COMMIT'); break; }
          seen.push(row.id);
          const queued=await advance(row,db);
          await db.query('COMMIT');
          if (queued) wake();
        } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
      }
  }
  function tick() {
    if (ticking) { again=true; return ticking; }
    ticking=(async()=>{
      do { again=false; await cycle(); } while (again);
    })().finally(()=>{ ticking=undefined; });
    return ticking;
  }
  async function handle(p,method,path,input={}) {
    const [resource,id,action]=path;
    if (resource==='workflows') {
      if (!id && method==='GET') return (await pool.query(`SELECT * FROM hambaft_agents.studio_workflows
        WHERE workspace_id=$1 AND owner_id=$2 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200`,owned(p))).rows.map(view);
      if (id && !action && method==='GET') return view(await get(p,id));
      if (id && action==='hook' && ['POST','DELETE'].includes(method)) {
        const token=method==='POST' ? randomBytes(32).toString('base64url') : null;
        const changed=await pool.query(`UPDATE hambaft_agents.studio_workflows
          SET hook_hash=$1,hook_window=NULL,hook_count=0 WHERE workspace_id=$2 AND owner_id=$3 AND id=$4 AND deleted_at IS NULL`,
          [token ? hash(token) : null,...owned(p),requireId(id)]);
        if (!changed.rowCount) throw new Problem(404,'not_found');
        return token ? {token} : {ok:true};
      }
      if ((!id && method==='POST') || (id && !action && method==='PUT')) {
        const data=workflowInput(input.data);
        await agentsFor(p,data);
        if (!id) {
          const row=(await pool.query(`INSERT INTO hambaft_agents.studio_workflows(id,workspace_id,owner_id,data,principal,next_run_at)
            VALUES($1,$2,$3,$4,$5,CASE WHEN $6::integer>0 THEN now()+make_interval(mins=>$6) END) RETURNING *`,
          [randomUUID(),...owned(p),data,p,data.interval])).rows[0];
          return view(row);
        }
        const row=(await pool.query(`UPDATE hambaft_agents.studio_workflows SET data=$1,principal=$2,version=version+1,
          next_run_at=CASE WHEN $3::integer>0 THEN now()+make_interval(mins=>$3) END,schedule_error=NULL,updated_at=now()
          WHERE workspace_id=$4 AND owner_id=$5 AND id=$6 AND version=$7 AND deleted_at IS NULL RETURNING *`,
        [data,p,data.interval,...owned(p),requireId(id),input.version])).rows[0];
        if (!row) throw new Problem(409,'version_conflict');
        kick();
        return view(row);
      }
      if (id && !action && method==='DELETE') {
        const r=await pool.query(`UPDATE hambaft_agents.studio_workflows SET deleted_at=now(),next_run_at=NULL,
          version=version+1,updated_at=now() WHERE workspace_id=$1 AND owner_id=$2 AND id=$3 AND deleted_at IS NULL`,
        [...owned(p),requireId(id)]);
        if (!r.rowCount) throw new Problem(404,'not_found');
        kick();
        return {ok:true};
      }
    }
    if (resource==='workflow-runs') {
      if (!id && method==='GET') return (await pool.query(`SELECT id,workflow_id,status,data,created_at FROM hambaft_agents.studio_workflow_runs
        WHERE workspace_id=$1 AND owner_id=$2 ORDER BY created_at DESC LIMIT 100`,owned(p))).rows
        .map(r=>({id:r.id,workflowId:r.workflow_id,status:r.status,input:r.data.input,created_at:r.created_at,result:r.data.result}));
      if (!id && method==='POST') {
        const row=await get(p,input.workflowId);
        const result=await enqueue(p,row,input.requestId,inputText(input.input));
        kick(); return result;
      }
      if (id && !action && method==='GET') {
        const row=await runRow(p,id), states={};
        for (const [nodeId,state] of Object.entries(row.data.states)) {
          if (state.status!=='waiting') { states[nodeId]=state; continue; }
          const child=await store.run(p,state.runId);
          states[nodeId]={...state,childStatus:child.status,...(child.status==='approval' ? {pending:child.data.pending} : {})};
        }
        return {id:row.id,workflowId:row.workflow_id,status:row.status,input:row.data.input,states,
          result:row.data.result,error:row.data.error,created_at:row.created_at};
      }
      if (id && action==='cancel' && method==='POST') {
        const db=await pool.connect();
        try {
          await db.query('BEGIN');
          const row=await runRow(p,id,db,true);
          if (row.status==='running') {
            const uncertain=await stopChildren(p,row.data.states,db);
            await db.query('UPDATE hambaft_agents.studio_workflow_runs SET status=$1,updated_at=now() WHERE id=$2',
              [uncertain ? 'uncertain' : 'cancelled',id]);
          }
          await db.query('COMMIT'); return {ok:true};
        } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
      }
    }
    throw new Problem(404,'not_found');
  }
  return {handle,tick,hook};
}
