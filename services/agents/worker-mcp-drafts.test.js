import assert from 'node:assert/strict';
import test from 'node:test';
import { makeWorkerMcpDrafts } from './worker-mcp-drafts.js';

const workspace='12345678-1234-4234-8234-123456789abc';
const owner='12345678-1234-4234-8234-123456789aaa';
const other='12345678-1234-4234-8234-123456789aab';
const database='12345678-1234-4234-8234-123456789bbb';
const draftId='12345678-1234-4234-8234-123456789ccc';
const worker='12345678-1234-4234-8234-123456789ddd';
const packageValue={manifest:{name:'Customer cards',kind:'customView',entry:'index.tsx',placements:['view'],databases:{source:'read'},
  pages:{},properties:{}},files:{'index.tsx':'export default function View() {}'}};
const data={package:packageValue,placement:'view',databaseId:database,source:{id:worker,version:2},prompt:'Cards',model:'connected-model'};

function fixture() {
  const rows=new Map(), history=new Map(), accesses=[];
  const pool={query:async(sql,params=[])=>{
    if (sql.includes('INSERT INTO hambaft_workers.mcp_component_drafts')) {
      const [id,ws,user,databaseId,serialized]=params, row={id,workspace_id:ws,owner_id:user,database_id:databaseId,
        revision:1,data:JSON.parse(serialized),created_at:'created',updated_at:'created'};
      rows.set(id,row); history.set(id,[row]); return {rows:[row],rowCount:1};
    }
    if (sql.includes('FROM hambaft_workers.mcp_component_drafts WHERE id=')) {
      const row=rows.get(params[0]);
      return {rows:row && row.workspace_id===params[1] && row.owner_id===params[2] ? [row] : [],rowCount:row?1:0};
    }
    if (sql.includes('FROM hambaft_workers.mcp_component_draft_versions')) {
      const versions=history.get(params[0]) ?? [];
      if (params.length===4) return {rows:versions.filter(row=>row.workspace_id===params[1] && row.owner_id===params[2] && row.revision===params[3])};
      return {rows:versions.filter(row=>row.workspace_id===params[1] && row.owner_id===params[2])
        .sort((a,b)=>b.revision-a.revision).map(({revision,created_at})=>({revision,created_at}))};
    }
    if (sql.includes('UPDATE hambaft_workers.mcp_component_drafts')) {
      const [id,ws,user,databaseId,serialized,expected]=params, row=rows.get(id);
      if (!row || row.workspace_id!==ws || row.owner_id!==user || row.revision!==expected) return {rows:[],rowCount:0};
      const next={...row,database_id:databaseId,data:JSON.parse(serialized),revision:row.revision+1,updated_at:'updated'};
      rows.set(id,next); history.get(id).push(next); return {rows:[next],rowCount:1};
    }
    throw new Error('Unexpected SQL '+sql);
  }};
  const handle=makeWorkerMcpDrafts({pool,authorizeDatabase:async(p,id,write)=>accesses.push([p.user,id,write])});
  return {handle,rows,history,accesses};
}

test('MCP draft revisions persist, conflict safely and remain user scoped',async()=>{
  const f=fixture(), principal={workspace,user:owner};
  const first=await f.handle(principal,[],'POST',{id:draftId,data});
  assert.equal(first.revision,1);
  assert.deepEqual(f.accesses,[[owner,database,false]]);
  const outcomes=await Promise.allSettled([
    f.handle(principal,[draftId],'PUT',{expectedRevision:1,data:{...data,prompt:'Revision one'}}),
    f.handle(principal,[draftId],'PUT',{expectedRevision:1,data:{...data,prompt:'Concurrent revision'}}),
  ]);
  assert.equal(outcomes.filter(item=>item.status==='fulfilled').length,1);
  assert.equal(outcomes.find(item=>item.status==='rejected').reason.code,'worker_conflict');
  const current=await f.handle(principal,[draftId],'GET');
  assert.equal(current.revision,2);
  assert.deepEqual((await f.handle(principal,[draftId,'versions'],'GET')).map(item=>item.revision),[2,1]);
  assert.equal((await f.handle(principal,[draftId,'versions','1'],'GET')).revision,1);
  await assert.rejects(f.handle({workspace,user:other},[draftId],'GET'),{code:'worker_missing'});
});

test('MCP draft data rejects invalid package, target and source version',async()=>{
  const f=fixture();
  await assert.rejects(f.handle({workspace,user:owner},[], 'POST',{id:draftId,data:{...data,package:{}}}),{code:'invalid_worker'});
  await assert.rejects(f.handle({workspace,user:owner},[], 'POST',{id:draftId,data:{...data,source:{id:worker,version:0}}}),{code:'invalid_worker'});
  await assert.rejects(f.handle({workspace,user:owner},[], 'POST',{id:draftId,data:{...data,placement:'page'}}),{code:'invalid_worker'});
});

test('custom blocks and pages preserve multiple semantic database bindings and recheck each on read',async()=>{
  const f=fixture(), principal={workspace,user:owner}, second='12345678-1234-4234-8234-123456789ab3';
  const pkg={manifest:{name:'Customer follow-up',kind:'customPage',placements:['page'],entry:'index.tsx',
    databases:{clients:'read',followUps:'write'},pages:{},properties:{}},files:{'index.tsx':'export default function Page() {}'}};
  const bindings={clients:database,followUps:second};
  const saved=await f.handle(principal,[],'POST',{id:draftId,data:{package:pkg,placement:'page',databaseBindings:bindings}});
  assert.deepEqual(saved.data.databaseBindings,bindings);
  assert.equal(saved.database_id,database);
  assert.deepEqual(f.accesses.map(item=>item[1]).sort(),[database,second].sort());
  f.accesses.length=0;
  await f.handle(principal,[draftId],'GET');
  assert.deepEqual(f.accesses.map(item=>item[1]).sort(),[database,second].sort());
  await assert.rejects(f.handle(principal,[draftId],'PUT',{expectedRevision:1,data:{package:pkg,placement:'page',
    databaseBindings:{clients:database,missing:second}}}),{code:'invalid_worker'});
});
