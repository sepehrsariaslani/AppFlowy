import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { budgetCharges, makeWorkerBudgets } from './worker-budgets.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;

test('budget charges combine duplicates and reject invalid scopes and amounts',()=>{
  assert.deepEqual(budgetCharges([{kind:'syncOperations',units:2},{kind:'syncOperations',units:3}]),
    [{kind:'syncOperations',scope:'',units:5,windows:[[60,25000],[3600,1000000]]}]);
  for (const request of [{kind:'unknown'},{kind:'execution',units:61},{kind:'webhookWorker',scope:'invalid'},
    {kind:'sync',scope:randomUUID()},{kind:'syncOperations',units:0}])
    assert.throws(()=>budgetCharges([request]),{code:'invalid_worker'});
});

test('workspace budgets are atomic across processes, windows and categories',{skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:12});
  const workspace=randomUUID(), other=randomUUID(), worker=randomUUID();
  const budgets=makeWorkerBudgets({pool});
  const reserve=(kind,units=1,scope='')=>budgets.reserve(workspace,[{kind,units,scope}]);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    await reserve('execution',55);
    const results=await Promise.allSettled(Array.from({length:12},()=>reserve('execution')));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,5);
    for (const result of results.filter(r=>r.status==='rejected')) {
      assert.equal(result.reason.code,'worker_rate_limited');
      assert.ok(result.reason.retryAfterSeconds>=1 && result.reason.retryAfterSeconds<=61);
    }
    await budgets.reserve(other,[{kind:'execution',units:60}]);
    await reserve('sync',60);
    await reserve('webhookWorker',600,worker);
    await assert.rejects(budgets.reserve(workspace,[{kind:'webhookWorkspace'},{kind:'webhookWorker',scope:worker}]),
      {code:'worker_rate_limited'});
    assert.equal((await pool.query("SELECT count(*)::integer AS n FROM hambaft_workers.budget_seconds WHERE workspace_id=$1 AND kind='webhookWorkspace'",[workspace])).rows[0].n,0);
    await reserve('build',10);
    await assert.rejects(reserve('build'),error=>error.code==='worker_rate_limited' && error.retryAfterSeconds>=1);
    await reserve('syncOperations',25000);
    await assert.rejects(reserve('syncOperations'),{code:'worker_rate_limited'});
    const stamp=Number((await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS n')).rows[0].n);
    await pool.query("INSERT INTO hambaft_workers.budget_seconds(workspace_id,kind,scope,slot_second,units) SELECT $1,'webhookAdmission','',$2::bigint-3500+i*120,60 FROM generate_series(0,9) i",[workspace,stamp]);
    await assert.rejects(reserve('webhookAdmission'),error=>error.code==='worker_rate_limited' &&
      error.retryAfterSeconds>=100 && error.retryAfterSeconds<=102);
    await reserve('webhookWorkspace',1200);
    await assert.rejects(reserve('webhookWorkspace'),{code:'worker_rate_limited'});
  } finally {
    try { await pool.query('DELETE FROM hambaft_workers.budget_seconds WHERE workspace_id=ANY($1::uuid[])',[[workspace,other]]); }
    finally { await pool.end(); }
  }
});
