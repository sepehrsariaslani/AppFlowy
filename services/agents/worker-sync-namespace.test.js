import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { syncNamespace, upstreamTime, validSharedState } from './worker-sync-namespace.js';
import { syncPage } from './worker-sync-cycle.js';

const p={workspace:randomUUID(),user:randomUUID()};
const def={id:randomUUID(),project_id:randomUUID(),owner_id:p.user,
  manifest:{sync:{group:'orders'}}};
test('shared namespaces are stable within the authorized project',()=>{
  const ns=syncNamespace(p,def,'source',randomUUID()), db=ns.keys[4];
  assert.deepEqual(syncNamespace(p,{...def,id:randomUUID()},'other',db),ns);
  assert.notDeepEqual(syncNamespace(p,{...def,project_id:randomUUID()},'source',db),ns);
  assert.notDeepEqual(syncNamespace(p,{...def,manifest:{sync:{group:'invoices'}}},'source',db),ns);
  const member={...p,user:randomUUID()};
  assert.throws(()=>syncNamespace(member,def,'source',db),{code:'worker_denied'});
  assert.deepEqual(syncNamespace(member,{...def,member_level:'connect'},'source',db),ns);
  assert.throws(()=>syncNamespace(p,{...def,project_id:null},'source',db),{code:'worker_denied'});
  assert.deepEqual(syncNamespace(p,{...def,manifest:{...def.manifest,managedDatabases:{source:{}}}},'source',db),ns);
  assert.equal(syncNamespace(p,{...def,manifest:{}},'source',db).shared,false);
});

test('requires a valid source time on every shared change and validates saved state',()=>{
  const t='2026-12-23T12:00:00.000Z';
  assert.equal(upstreamTime('2026-12-23T15:30:00+03:30'),t);
  for (const bad of [null,'','2026-02-30T00:00:00Z','2026-12-23T24:00:00Z','2026-12-23',
    '2026-12-23T12:00:00.1234Z','9999-12-31T23:59:59-01:00'])
    assert.throws(()=>upstreamTime(bad));
  const page=changes=>syncPage({changes,hasMore:false},'incremental',true,false,true);
  const upsert={type:'upsert',key:'a',properties:{title:'A'},upstreamUpdatedAt:t};
  assert.equal(page([upsert]).upserts[0].upstreamUpdatedAt,t);
  assert.equal(page([{type:'delete',key:'a',upstreamUpdatedAt:t}]).deletes[0].upstreamUpdatedAt,t);
  assert.throws(()=>page([{...upsert,upstreamUpdatedAt:undefined}]),{code:'invalid_worker'});
  assert.throws(()=>page([{type:'delete',key:'a'}]),{code:'invalid_worker'});
  const row={key:'a',rowId:randomUUID(),revision:'v1',fingerprint:'hash',upstreamUpdatedAt:t};
  assert.equal(validSharedState({shared:true,rows:[row],tombstones:[['b',t]]}),true);
  assert.equal(validSharedState({shared:true,rows:[row],tombstones:[['a',t]]}),false);
  assert.equal(validSharedState({shared:true,rows:[{...row,upstreamUpdatedAt:'bad'}],tombstones:[]}),false);
});
