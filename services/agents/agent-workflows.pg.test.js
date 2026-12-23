import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { makeAgentWorkflows } from './agent-workflows.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('workflow execution, permissions, approvals, schedules and version changes', {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:10});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()}, other={...p,user:randomUUID()};
  const store=new Store(pool);
  let allowed=true;
  const workflows=makeAgentWorkflows({pool,store,auth:{workspace:async()=>{
    if (!allowed) { const {Problem}=await import('./security.js'); throw new Problem(403,'access_denied'); }
  }},runtime:{ensureChatAccount:async()=>{}},wake:()=>{}});
  const call=(who,path,method='GET',data={})=>workflows.handle(who,method,path,data);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    for (const file of ['schema.sql','agent-studio-schema.sql','agent-studio-schema.sql'])
      await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));
    const agent=await store.save(p,'agent',{name:'Agent',instructions:'Work',model:'test'});
    const [start,work,condition,yes,no]=Array.from({length:5},randomUUID);
    const node=(id,kind,extra={})=>({id,kind,x:0,y:0,label:'',...extra});
    const edge=(from,to,port='next')=>({from,to,port});
    const data={name:'Branch',interval:15,scheduleInput:'Scheduled task',nodes:[node(start,'start'),
      node(work,'agent',{agentId:agent.id,prompt:'{input}: {previous}'}),node(condition,'condition',{contains:'yes'}),
      node(yes,'output'),node(no,'output')],edges:[edge(start,work),edge(work,condition),edge(condition,yes,'yes'),edge(condition,no,'no')]};
    const item=await call(p,['workflows'],'POST',{data});
    await assert.rejects(call(other,['workflows',item.id]),{code:'not_found'});
    const requestId=randomUUID();
    await call(p,['workflow-runs'],'POST',{workflowId:item.id,requestId,input:'Task'});
    await call(p,['workflow-runs'],'POST',{workflowId:item.id,requestId,input:'Task'});
    await assert.rejects(call(p,['workflow-runs'],'POST',{workflowId:item.id,requestId,input:'Changed'}),{code:'request_conflict'});
    await workflows.tick();
    let run=await call(p,['workflow-runs',requestId]);
    const child=run.states[work].runId;
    assert.equal((await store.run(p,child)).data.prompt,'Task: Task');
    assert.equal((await store.run(p,child)).data.workspaceTask.workflowRunId,requestId);
    await pool.query(`UPDATE hambaft_agents.runs SET status='approval',data=data || $1::jsonb WHERE id=$2`,
      [{pending:{name:'write',digest:'digest',args:{}}},child]);
    run=await call(p,['workflow-runs',requestId]);
    assert.equal(run.states[work].pending.digest,'digest');
    await pool.query(`UPDATE hambaft_agents.runs SET status='completed',data=data || $1::jsonb WHERE id=$2`,[{result:'Yes, done'},child]);
    await workflows.tick();
    run=await call(p,['workflow-runs',requestId]);
    assert.equal(run.status,'completed'); assert.equal(run.result,'Yes, done'); assert.equal(run.states[no].status,'skipped');
    await assert.rejects(call(other,['workflow-runs',requestId]),{code:'not_found'});
    const cancelled=await call(p,['workflow-runs'],'POST',{workflowId:item.id,requestId:randomUUID(),input:'Cancel'});
    await workflows.tick(); await call(p,['workflow-runs',cancelled.id,'cancel'],'POST');
    assert.equal((await call(p,['workflow-runs',cancelled.id])).status,'cancelled');
    const changed=await call(p,['workflow-runs'],'POST',{workflowId:item.id,requestId:randomUUID(),input:'Changed'});
    await call(p,['workflows',item.id],'PUT',{data:{...data,name:'New version'},version:item.version});
    await workflows.tick();
    assert.equal((await call(p,['workflow-runs',changed.id])).status,'failed');
    await pool.query('UPDATE hambaft_agents.studio_workflows SET next_run_at=now()-interval \'1 minute\' WHERE id=$1',[item.id]);
    await workflows.tick();
    const scheduled=(await call(p,['workflow-runs'])).find(r=>r.input==='Scheduled task');
    assert.ok(scheduled);
    await pool.query('UPDATE hambaft_agents.studio_workflows SET next_run_at=now()-interval \'1 minute\' WHERE id=$1',[item.id]);
    await workflows.tick();
    assert.equal((await call(p,['workflows',item.id])).scheduleError,'workflow_busy');
    await call(p,['workflow-runs',scheduled.id,'cancel'],'POST');
    allowed=false;
    await pool.query('UPDATE hambaft_agents.studio_workflows SET next_run_at=now()-interval \'1 minute\' WHERE id=$1',[item.id]);
    await workflows.tick();
    assert.equal((await call(p,['workflows',item.id])).scheduleError,'access_denied');
    allowed=true;
    await assert.rejects(call(other,['workflows',item.id,'hook'],'POST'),{code:'not_found'});
    const {token}=await call(p,['workflows',item.id,'hook'],'POST');
    assert.equal((await call(p,['workflows',item.id])).hookEnabled,true);
    const hookInput={requestId:randomUUID(),input:'From webhook'};
    await assert.rejects(workflows.hook(item.id,'invalid',hookInput),{code:'workflow_hook_denied'});
    await workflows.hook(item.id,token,hookInput);
    await workflows.hook(item.id,token,hookInput);
    await assert.rejects(workflows.hook(item.id,token,{requestId:randomUUID(),input:'Busy'}),{code:'workflow_busy'});
    const rotated=await call(p,['workflows',item.id,'hook'],'POST');
    await assert.rejects(workflows.hook(item.id,token,hookInput),{code:'workflow_hook_denied'});
    await call(p,['workflows',item.id,'hook'],'DELETE');
    await assert.rejects(workflows.hook(item.id,rotated.token,hookInput),{code:'workflow_hook_denied'});
    await call(p,['workflows',item.id],'DELETE');
    assert.deepEqual(await call(p,['workflows']),[]);
    const [s,t,w,o]=Array.from({length:4},randomUUID);
    const textFlow=await call(p,['workflows'],'POST',{data:{name:'Text',interval:0,scheduleInput:'',nodes:[
      node(s,'start'),node(t,'transform',{prompt:'Result: {input}'}),node(w,'wait',{minutes:1}),node(o,'output')],
      edges:[edge(s,t),edge(t,w),edge(w,o)]}});
    const textRun=await call(p,['workflow-runs'],'POST',{workflowId:textFlow.id,requestId:randomUUID(),input:'Hello'});
    await workflows.tick();
    assert.equal((await call(p,['workflow-runs',textRun.id])).states[w].status,'sleeping');
    await pool.query(`UPDATE hambaft_agents.studio_workflow_runs SET data=jsonb_set(data,ARRAY['states',$2,'until'],$3::jsonb) WHERE id=$1`,
      [textRun.id,w,JSON.stringify(new Date(0).toISOString())]);
    await workflows.tick();
    assert.equal((await call(p,['workflow-runs',textRun.id])).result,'Result: Hello');
  } finally { await pool.end(); }
});
