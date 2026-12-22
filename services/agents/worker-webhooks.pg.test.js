import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { makeWorkers } from './workers.js';
import { vault } from './security.js';
import { verifyWorkerWebhooks } from './fixtures/worker-webhook-scenario.js';
import { verifyWorkerWebhookHttp } from './fixtures/worker-webhook-http-scenario.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('managed webhook delivery, signatures, retries, deduplication and revocation', {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    await verifyWorkerWebhooks(pool);
    await verifyWorkerWebhookHttp(pool);
  } finally { await pool.end(); }
});

test('concurrent webhook admissions respect the rate window and deduplicate once', {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:12});
  const workspace=randomUUID(), user=randomUUID(), principal={workspace,user,session:randomUUID()};
  const auth={token:async()=>user,workspace:async()=>user,cloud:async()=>[{uid:user,role:'Owner',name:'Owner'}]};
  const workers=makeWorkers({pool,auth,vault:vault(Buffer.alloc(32,9).toString('base64')),
    env:{AGENTS_PUBLIC_ORIGIN:'https://workspace.example',WORKER_RUNNER_URL:'https://runner.example',
      WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async()=>new Response('{"bundle":"compiled"}')});
  let ready=false;
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    ready=true;
    const create=async(ratePerMinute)=>{
      const def=await workers.handle(principal,['definitions'],'POST',{
        manifest:{name:'Concurrent',kind:'webhook',entry:'index.ts',
          webhook:{ratePerMinute,retrySafe:false,dedupeHeader:'x-delivery'}},
        files:{'index.ts':'export default () => null'},
      });
      const job=await workers.handle(principal,['jobs'],'POST',{
        workerId:def.id,kind:'webhook',bindings:{},consent:true,
      });
      return {job,token:new URL(job.hookUrl).pathname.split('/').at(-1)};
    };
    const request={method:'POST',headers:{'x-delivery':'same'},readBody:async()=>Buffer.from('{"ok":true}')};
    const limited=await create(3);
    const limits=await Promise.allSettled(Array.from({length:12},()=>workers.webhookRequest(limited.job.id,limited.token,request)));
    assert.equal(limits.filter(r=>r.status==='fulfilled').length,3);
    assert.ok(limits.filter(r=>r.status==='rejected').every(r=>r.reason.code==='worker_rate_limited'));
    const deduped=await create(60);
    const results=await Promise.all(Array.from({length:12},()=>workers.webhookRequest(deduped.job.id,deduped.token,request)));
    assert.equal(new Set(results.map(r=>r.deliveryId)).size,1);
    assert.equal(results.filter(r=>!r.duplicate).length,1);
    assert.equal((await workers.handle(principal,['webhook-deliveries',deduped.job.id],'GET')).length,1);
  } finally {
    try {
      if (ready) for (const table of ['jobs','runs','definitions','secrets','secret_scopes','idempotency','workspace_policy'])
        await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[workspace]);
    } finally { await pool.end(); }
  }
});
