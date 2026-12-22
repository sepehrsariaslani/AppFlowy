import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

const principal={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const page='33333333-3333-4333-8333-333333333333';

test('page draft uses revisions, stays owner scoped, and requires current page write permission',async()=>{
  let row,allowed=true;
  const versions=new Map();
  const pool={async query(sql,params) {
    if (sql.includes('FROM hambaft_workers.workspace_policy')) return { rows: [] };
    assert.deepEqual(params.slice(0,3),[principal.workspace,principal.user,page]);
    if (sql.includes('FROM hambaft_workers.page_draft_versions')) {
      if (params.length===4) return {rows:versions.has(params[3]) ? [versions.get(params[3])] : []};
      return {rows:[...versions.values()].reverse().map(item=>({revision:item.revision}))};
    }
    if (sql.trim().startsWith('SELECT revision,data,updated_at')) return {rows:row ? [row] : []};
    if (sql.includes('INSERT INTO hambaft_workers.page_drafts')) {
      if (row) return {rowCount:0,rows:[]};
      row={revision:1,data:params[3]}; versions.set(1,row); return {rowCount:1,rows:[row]};
    }
    if (sql.includes('UPDATE hambaft_workers.page_drafts')) {
      if (!row || row.revision!==params[4]) return {rowCount:0,rows:[]};
      row={revision:row.revision+1,data:params[3]}; versions.set(row.revision,row); return {rowCount:1,rows:[row]};
    }
    if (sql.includes('DELETE FROM hambaft_workers.page_drafts')) {
      if (!row || row.revision!==params[3]) return {rowCount:0,rows:[]};
      row=undefined; return {rowCount:1,rows:[{revision:params[3]}]};
    }
    throw new Error('unexpected query: '+sql);
  }};
  const auth={workspace:async()=> 'token',cloud:async(path)=>path.includes('/permission?') ?
    {object_id:page,collab_type:0,can_read:true,can_write:allowed} : {view_id:page,is_locked:false}};
  const service=makeWorkers({pool,auth,vault:{},env:{}});
  const call=(method,input={})=>service.handle(principal,['page-drafts',page],method,input);
  assert.equal(await call('GET'),null);
  assert.equal((await call('PUT',{expectedRevision:0,data:{source:'draft'}})).revision,1);
  await assert.rejects(call('PUT',{expectedRevision:0,data:{source:'other'}}),{code:'worker_conflict'});
  assert.equal((await call('PUT',{expectedRevision:1,data:{source:'new'}})).revision,2);
  assert.deepEqual((await service.handle(principal,['page-drafts',page,'versions'],'GET')).map(item=>item.revision),[2,1]);
  assert.equal((await service.handle(principal,['page-drafts',page,'versions','1'],'GET')).data.source,'draft');
  await assert.rejects(service.handle(principal,['page-drafts',page,'versions','3'],'GET'),{code:'worker_missing'});
  await assert.rejects(call('DELETE',{expectedRevision:1}),{code:'worker_conflict'});
  allowed=false;
  await assert.rejects(call('GET'),{code:'worker_denied'});
  allowed=true;
  assert.equal((await call('GET')).data.source,'new');
  assert.deepEqual(await call('DELETE',{expectedRevision:2}),{ok:true});
});
