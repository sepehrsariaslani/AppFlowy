import test from 'node:test';
import assert from 'node:assert/strict';
import { makeComponentDrafts } from './worker-component-drafts.js';

const page='33333333-3333-4333-8333-333333333333';
const principal={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const data={source:JSON.stringify({manifest:{name:'Example',kind:'customView',entry:'index.tsx',
  placements:['view'],databases:{}},files:{'index.tsx':'export default function View() {}'}}),
  bindings:{},pages:{},properties:{}};

test('component history is scoped, immutable, permission checked and rejects stale writes',async()=>{
  const versions=new Map();let allowed=true;
  const pool={async query(sql,args) {
    assert.deepEqual(args.slice(0,4),[principal.workspace,principal.user,page,'view:one']);
    const [, , , ,revision,payload]=args;
    if (sql.includes('INSERT INTO')) {
      if (revision!==versions.size) return {rows:[]};
      const row={revision:revision+1,data:JSON.parse(payload),created_at:'2026-12-23T00:00:00Z'};
      versions.set(row.revision,row);return {rows:[row]};
    }
    if (args.length===5) return {rows:versions.has(revision) ? [versions.get(revision)] : []};
    const rows=[...versions.values()].reverse();
    return {rows:/LIMIT 1\s*$/.test(sql) ? rows.slice(0,1) : rows.map(({revision,created_at})=>({revision,created_at}))};
  }};
  const handle=makeComponentDrafts({pool,authorizePage:async()=>{if (!allowed) throw new Error('denied');}});
  const route=[page,'view%3Aone'];
  assert.equal(await handle(principal,route,'GET'),null);
  assert.equal((await handle(principal,route,'PUT',{expectedRevision:0,data})).revision,1);
  await assert.rejects(handle(principal,route,'PUT',{expectedRevision:0,data}),{code:'worker_conflict'});
  assert.equal((await handle(principal,route,'PUT',{expectedRevision:1,data})).revision,2);
  assert.deepEqual((await handle(principal,[...route,'versions'],'GET')).map(v=>v.revision),[2,1]);
  assert.equal((await handle(principal,[...route,'versions','1'],'GET')).revision,1);
  await assert.rejects(handle(principal,[...route,'versions','3'],'GET'),{code:'worker_missing'});
  await assert.rejects(handle(principal,route,'PUT',{expectedRevision:2,data:{source:'bad'}}),{code:'invalid_worker'});
  allowed=false;
  await assert.rejects(handle(principal,route,'GET'),/denied/);
  await assert.rejects(handle(principal,route,'PUT',{expectedRevision:2,data}),/denied/);
});
