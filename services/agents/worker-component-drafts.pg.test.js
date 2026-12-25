import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeComponentDrafts } from './worker-component-drafts.js';
import { makeWorkerMcpDrafts } from './worker-mcp-drafts.js';

const url=process.env.AGENTS_WORKER_DRAFT_TEST_DATABASE_URL;
test('PostgreSQL serializes draft revisions and scopes history',{skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url});let created=false;
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    assert.equal((await pool.query("SELECT to_regnamespace('hambaft_workers') AS ns")).rows[0].ns,null);
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));created=true;
    const principal={workspace:randomUUID(),user:randomUUID()}, page=randomUUID(), route=[page,'view%3Aone'];
    const handle=makeComponentDrafts({pool,authorizePage:async()=>{}});
    const data={source:JSON.stringify({manifest:{name:'View',kind:'customView',entry:'index.tsx'},
      files:{'index.tsx':'export default function View() {}'}}),bindings:{},pages:{},properties:{}};
    const results=await Promise.allSettled([1,2].map(()=>handle(principal,route,'PUT',{expectedRevision:0,data})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(results.find(r=>r.status==='rejected').reason.code,'worker_conflict');
    assert.equal((await handle(principal,route,'PUT',{expectedRevision:1,data})).revision,2);
    assert.deepEqual((await handle(principal,[...route,'versions'],'GET')).map(v=>v.revision),[2,1]);
    assert.equal((await handle(principal,[...route,'versions','1'],'GET')).revision,1);
    assert.equal(await handle({...principal,user:randomUUID()},route,'GET'),null);

    const mcp=makeWorkerMcpDrafts({pool,authorizeDatabase:async()=>{}}), draftId=randomUUID(), databaseId=randomUUID();
    const draftData={package:{manifest:{name:'Customer cards',kind:'customView',entry:'index.tsx',placements:['view'],
      databases:{source:'read'},pages:{},properties:{}},files:{'index.tsx':'export default function View() {}'}},
      placement:'view',databaseId,source:null,prompt:'Cards',model:'test'};
    assert.equal((await mcp(principal,[],'POST',{id:draftId,data:draftData})).revision,1);
    const mcpResults=await Promise.allSettled([1,2].map(()=>mcp(principal,[draftId],'PUT',
      {expectedRevision:1,data:{...draftData,prompt:'Cards revision'}})));
    assert.equal(mcpResults.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(mcpResults.find(r=>r.status==='rejected').reason.code,'worker_conflict');
    assert.deepEqual((await mcp(principal,[draftId,'versions'],'GET')).map(v=>v.revision),[2,1]);
    assert.equal((await mcp(principal,[draftId,'versions','1'],'GET')).revision,1);
    await assert.rejects(mcp({...principal,user:randomUUID()},[draftId],'GET'),{code:'worker_missing'});
  } finally {
    if (created) await pool.query('DROP SCHEMA hambaft_workers CASCADE');
    await pool.end();
  }
});
