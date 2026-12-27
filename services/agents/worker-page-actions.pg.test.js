import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeWorkerPageActions } from './worker-page-actions.js';
import { makeWorkerBudgets } from './worker-budgets.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('page creation claims are durable across concurrent requests',{skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5});
  const p={workspace:randomUUID(),user:randomUUID()}, id=randomUUID(), child=randomUUID(), requestId=randomUUID();
  let release, entered, writes=0;
  const started=new Promise(resolve=>{entered=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    const cloud=async(path,_token,options={})=>{
      if (path.includes('/folder?')) return {view_id:id,name:'Parent',access_level:30};
      if (path.endsWith('/page-view') && options.method==='POST') {writes++;entered();await gate;return {view_id:child};}
      throw new Error('unexpected cloud request');
    };
    const run=makeWorkerPageActions({pool,cloud,access:async()=> 'token',target:async()=>{},budgets:makeWorkerBudgets({pool})});
    const args={binding:'parent',title:'Child',requestId}, manifest={pages:{parent:'write'},pageActions:{parent:['insert']}};
    const config={pages:{parent:id}};
    const first=run(p,manifest,config,'page.create',args);
    await started;
    await assert.rejects(run(p,manifest,config,'page.create',args),{code:'worker_operation_uncertain'});
    release();
    const page=await first;
    assert.deepEqual(await run(p,manifest,config,'page.create',args),page);
    assert.equal(writes,1);
    await assert.rejects(run(p,manifest,config,'page.create',{...args,title:'Other'}),{code:'worker_conflict'});
    const stored=(await pool.query(`SELECT result FROM hambaft_workers.idempotency
      WHERE workspace_id=$1 AND owner_id=$2 AND operation='page.create' AND operation_key=$3`,
    [p.workspace,p.user,requestId])).rows[0];
    assert.equal(stored.result.state,'complete');
  } finally { release(); await pool.end(); }
});

test('block writes use one durable claim across concurrent requests',{skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5});
  const p={workspace:randomUUID(),user:randomUUID()}, id=randomUUID(), requestId=randomUUID();
  let release, entered, writes=0;
  const started=new Promise(resolve=>{entered=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    const cloud=async(path)=>{
      if (path.includes('/folder?')) return {view_id:id,name:'Parent',access_level:30};
      throw new Error('unexpected cloud request');
    };
    const executeExtended=async()=>{writes++;entered();await gate;return {page_id:id,block_ids:['block-a']};};
    const run=makeWorkerPageActions({pool,cloud,access:async()=> 'token',target:async()=>{},budgets:makeWorkerBudgets({pool}),executeExtended});
    const args={binding:'parent',blocks:[{type:'paragraph',text:'Once'}],revision:'a'.repeat(64),requestId};
    const manifest={pages:{parent:'write'},pageActions:{parent:['content']}}, config={pages:{parent:id}};
    const first=run(p,manifest,config,'page.appendBlocks',args);
    await started;
    await assert.rejects(run(p,manifest,config,'page.appendBlocks',args),{code:'worker_operation_uncertain'});
    release();
    const result=await first;
    assert.deepEqual(await run(p,manifest,config,'page.appendBlocks',args),result);
    assert.equal(writes,1);
    await assert.rejects(run(p,manifest,config,'page.appendBlocks',{
      ...args,blocks:[{type:'paragraph',text:'Different'}],
    }),{code:'worker_conflict'});
  } finally { release(); await pool.end(); }
});
