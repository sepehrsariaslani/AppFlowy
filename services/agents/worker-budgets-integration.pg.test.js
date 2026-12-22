import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeWorkers } from './workers.js';
import { makeWorkerBudgets } from './worker-budgets.js';
import { vault } from './security.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('limits stop execution and builds, and defer queued webhooks without losing them',
  {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:8});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const budgets=makeWorkerBudgets({pool});
  let executions=0, builds=0, ready=false;
  const auth={token:async()=>p.user,workspace:async()=>p.user,cloud:async()=>[{workspace_id:p.workspace,role:'Owner'}]};
  const workers=makeWorkers({pool,auth,vault:vault(Buffer.alloc(32,4).toString('base64')),
    env:{AGENTS_PUBLIC_ORIGIN:'https://workspace.example',WORKER_RUNNER_URL:'https://runner.example',
      WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async url=>{
      if (url.endsWith('/build')) { builds++; return new Response(JSON.stringify({bundle:'compiled'})); }
      executions++; return new Response(JSON.stringify({result:{ok:true}}));
    }});
  const pkg=kind=>({manifest:{name:kind,kind,entry:'index.ts',databases:{},
    ...(kind==='webhook' ? {webhook:{ratePerMinute:60,retrySafe:true}} : {})},
    files:{'index.ts':'export default () => null'}});
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    ready=true;
    const tool=await workers.handle(p,['definitions'],'POST',pkg('tool'));
    const hook=await workers.handle(p,['definitions'],'POST',pkg('webhook'));
    const job=await workers.handle(p,['jobs'],'POST',{workerId:hook.id,kind:'webhook',bindings:{},consent:true});
    const token=new URL(job.hookUrl).pathname.split('/').at(-1);
    const request={method:'POST',headers:{},readBody:async()=>Buffer.from('{}')};
    await budgets.reserve(p.workspace,[{kind:'execution',units:60}]);
    let rateError;
    try { await workers.handle(p,['run',tool.id],'POST',{}); } catch (error) { rateError=error; }
    assert.equal(rateError?.code,'worker_rate_limited');
    assert.ok(rateError.retryAfterSeconds>0);
    const run=(await pool.query('SELECT status,result FROM hambaft_workers.runs WHERE id=$1',[rateError.runId])).rows[0];
    assert.equal(run.status,'rate_limited'); assert.equal(run.result.error,'rate_limit_error');
    const accepted=await workers.webhookRequest(job.id,token,request);
    await workers.tickWebhooks();
    const delivery=(await pool.query('SELECT status,attempts,next_at>now() AS delayed FROM hambaft_workers.webhook_deliveries WHERE id=$1',
      [accepted.deliveryId])).rows[0];
    assert.deepEqual(delivery,{status:'pending',attempts:0,delayed:true});
    assert.equal(executions,0);
    await budgets.reserve(p.workspace,[{kind:'webhookAdmission',units:59}]);
    await assert.rejects(workers.webhookRequest(job.id,token,request),{code:'worker_rate_limited'});
    await budgets.reserve(p.workspace,[{kind:'build',units:8}]);
    await assert.rejects(workers.handle(p,['definitions'],'POST',pkg('tool')),{code:'worker_rate_limited'});
    assert.equal(builds,2);
  } finally {
    try {
      if (ready) for (const table of ['jobs','runs','definitions','secrets','secret_scopes','idempotency','workspace_policy','budget_seconds'])
        await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[p.workspace]);
    } finally { await pool.end(); }
  }
});
