import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkerProjects } from './worker-projects.js';
import { makeWorkerSharing } from './worker-sharing.js';

const owner = { workspace:'11111111-1111-4111-8111-111111111111', user:'22222222-2222-4222-8222-222222222222' };
const other = { ...owner, user:'33333333-3333-4333-8333-333333333333' };
const pkg = () => ({ manifest:{schemaVersion:2,name:'CRM',capabilities:{
  lookup:{kind:'tool',entry:'lookup.ts'}, events:{kind:'webhook',entry:'events.ts'},
}}, files:{'lookup.ts':'export default () => 1','events.ts':'export default () => 2','page.tsx':'export default () => null'} });

function fixture() {
  let state = { projects:new Map(), children:new Map(), snapshots:new Map(), operations:new Map(), events:[] }, backup;
  let allowed = true, failVersion = false, builds = [];
  const result = rows => ({ rows, rowCount:rows.length });
  async function query(sql,args=[]) {
    sql = sql.replace(/\s+/g,' ').trim();
    const [a,b,c,d,e,f] = args;
    if (sql === 'BEGIN') { backup=structuredClone(state); return result([]); }
    if (sql === 'COMMIT') { backup=undefined; return result([]); }
    if (sql === 'ROLLBACK') { state=backup; backup=undefined; return result([]); }
    if (sql.startsWith('SELECT p.*,g.level,g.source_access')) {
      const row=state.projects.get(a);
      return result(row && row.workspace_id===b ? [{...row,level:null,source_access:null}] : []);
    }
    if (sql.startsWith('SELECT id FROM hambaft_workers.projects')) {
      const row=state.projects.get(a); return result(row && row.workspace_id===b ? [{id:a}] : []);
    }
    if (sql.startsWith('SELECT owner_id FROM hambaft_workers.projects')) {
      const row=state.projects.get(a); return result(row ? [{owner_id:row.owner_id}] : []);
    }
    if (sql.startsWith('SELECT * FROM hambaft_workers.projects')) {
      const row=state.projects.get(a);
      return result(row && row.workspace_id===b && row.owner_id===c ? [row] : []);
    }
    if (sql.startsWith('SELECT manifest,files,capabilities')) {
      const row=state.snapshots.get(a+':'+b); return result(row ? [row] : []);
    }
    if (sql.startsWith('SELECT manifest FROM hambaft_workers.project_versions')) {
      const row=state.snapshots.get(a+':'+b); return result(row ? [{manifest:row.manifest}] : []);
    }
    if (sql.startsWith('SELECT id,name,current_version')) return result([...state.projects.values()]
      .filter(row=>row.workspace_id===a && row.owner_id===b));
    if (sql.startsWith('SELECT current_version FROM hambaft_workers.projects')) {
      const row=state.projects.get(a);
      return result(row && row.workspace_id===b && row.owner_id===c ? [row] : []);
    }
    if (sql.startsWith('SELECT c.key,c.worker_id')) return result([...state.children.values()]
      .filter(row=>row.project_id===a));
    if (sql.startsWith("SELECT DISTINCT entry.key,entry.value->>'id'")) return result([...state.snapshots]
      .filter(([key])=>key.startsWith(a+':'))
      .flatMap(([,snapshot])=>Object.entries(snapshot.capabilities)
        .filter(([key])=>b.includes(key)).map(([key,value])=>({key,worker_id:value.id}))));
    if (sql.startsWith('SELECT c.key,d.id,d.current_version,d.kind')) return result([...state.children.values()]
      .filter(row=>row.project_id===a && (sql.includes('NOT c.active') ? !row.active : row.active))
      .map(row=>({...row,id:row.worker_id})));
    if (sql.startsWith('INSERT INTO hambaft_workers.projects(')) {
      state.projects.set(a,{id:a,workspace_id:b,owner_id:c,name:d,current_version:e}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.definitions(')) {
      state.children.set(a,{worker_id:a,kind:e,current_version:1,active:true,versions:new Map()}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.project_capabilities')) {
      Object.assign(state.children.get(c),{project_id:a,key:b}); return result([]);
    }
    if (sql.startsWith('UPDATE hambaft_workers.project_capabilities')) {
      const child=state.children.get(d);
      if (!child || child.project_id!==a || child.key!==b) return result([]);
      child.key=c;child.active=e;return {rows:[],rowCount:1};
    }
    if (sql.startsWith('SELECT MAX(version)')) {
      return result([{version:Math.max(...state.children.get(a).versions.keys())}]);
    }
    if (sql.startsWith('UPDATE hambaft_workers.definitions')) {
      state.children.get(a).current_version=c; return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.versions(')) {
      if (failVersion) throw new Error('storage failed');
      state.children.get(a).versions.set(b,{manifest:c,files:d,bundle:e,digest:f}); return result([]);
    }
    if (sql.startsWith('UPDATE hambaft_workers.projects')) {
      Object.assign(state.projects.get(a),{name:b,current_version:c}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.project_versions')) {
      state.snapshots.set(a+':'+b,{manifest:c,files:d,capabilities:e}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.project_publish_events')) {
      state.events.push(args); return result([]);
    }
    throw new Error('Unexpected SQL: '+sql);
  }
  const pool={query,connect:async()=>({query,release(){}})};
  const policy={lockCreation:async()=>{},requireCreate:async()=>{ if (!allowed) throw new Error('denied'); }};
  const runner=async(_path,child)=>{ builds.push(child.manifest.kind); return {bundle:'bundle:'+child.manifest.kind}; };
  const priorOperation=async(_client,p,op,key,request)=>{
    if (!key) return;
    const prior=state.operations.get(p.user+op+key);
    if (prior && prior.request!==JSON.stringify(request)) throw new Error('key conflict');
    return {key:p.user+op+key,request:JSON.stringify(request),result:prior?.result};
  };
  const rememberOperation=async(_client,_p,_op,_key,prior,value)=>{
    if (prior) state.operations.set(prior.key,{request:prior.request,result:value});
  };
  const sharing=makeWorkerSharing({pool,policy});
  const service=makeWorkerProjects({pool,policy,sharing,runner,priorOperation,rememberOperation,secretStore:{create:async()=>{}}});
  return {service,get state(){return state;},builds,
    allow:value=>{allowed=value;},fail:value=>{failVersion=value;}};
}

test('publishes capabilities together, preserves IDs and restores compatible versions',async()=>{
  const f=fixture(), first=await f.service.publish(owner,{...pkg(),idempotencyKey:'one'});
  assert.deepEqual(f.builds,['tool','webhook']);
  assert.deepEqual(await f.service.publish(owner,{...pkg(),idempotencyKey:'one'}),first);
  assert.deepEqual(f.builds,['tool','webhook']);
  assert.equal(f.state.events.length,1);
  assert.deepEqual(f.state.events[0].slice(0,6),[owner.workspace,first.id,null,owner.user,'session',1]);
  assert.deepEqual(f.state.events[0].slice(7),['publish',null]);
  await assert.rejects(f.service.get(other,first.id),{code:'worker_missing'});
  const next=pkg(); next.manifest.name='CRM 2'; next.manifest.capabilities.page={kind:'customPage',entry:'page.tsx'};
  const second=await f.service.publish(owner,{...next,expectedVersion:1},first.id);
  assert.equal(second.version,2);
  assert.equal(second.capabilities.lookup.id,first.capabilities.lookup.id);
  assert.equal(second.capabilities.lookup.version,2);
  assert.equal(f.state.events.length,2);
  await assert.rejects(f.service.publish(owner,{...next,expectedVersion:1},first.id),{code:'worker_conflict'});
  const older=await f.service.restore(owner,first.id,{version:1,expectedVersion:2});
  assert.equal(older.version,3);
  assert.equal(f.state.children.get(second.capabilities.page.id).active,false);
  const restore={version:2,expectedVersion:3,idempotencyKey:'restore'};
  const restored=await f.service.restore(owner,first.id,restore);
  assert.equal(restored.version,4);
  assert.equal(restored.capabilities.page.id,second.capabilities.page.id);
  assert.equal(f.state.children.get(second.capabilities.page.id).active,true);
  assert.deepEqual(f.state.events[3].slice(7),['restore',2]);
  assert.deepEqual(await f.service.restore(owner,first.id,restore),restored);
  assert.equal(f.state.events.length,4);
  await assert.rejects(f.service.restore(owner,first.id,{...restore,version:3}),/key conflict/);
  assert.equal((await f.service.get(owner,first.id,1)).manifest.name,'CRM');
});

test('rejects permission changes, type changes and partial writes',async()=>{
  const f=fixture(); f.allow(false);
  await assert.rejects(f.service.publish(owner,pkg()),/denied/);
  assert.deepEqual(f.builds,[]);
  f.allow(true); f.fail(true);
  await assert.rejects(f.service.publish(owner,pkg()),/storage failed/);
  assert.equal(f.state.projects.size,0); assert.equal(f.state.children.size,0);
  f.fail(false);
  const first=await f.service.publish(owner,pkg()), changed=pkg();
  changed.manifest.capabilities.lookup.kind='sync';
  await assert.rejects(f.service.publish(owner,{...changed,expectedVersion:1},first.id),{code:'worker_conflict'});
  const added=pkg(); added.manifest.capabilities.page={kind:'customPage',entry:'page.tsx'};
  f.allow(false);
  await assert.rejects(f.service.publish(owner,{...added,expectedVersion:1},first.id),/denied/);
  assert.equal((await f.service.get(owner,first.id)).version,1);
});

test('renames published capabilities without changing worker identities and restores the old names',async()=>{
  const f=fixture(), first=await f.service.publish(owner,pkg());
  const next=pkg();
  next.manifest.capabilities.search=next.manifest.capabilities.lookup;
  delete next.manifest.capabilities.lookup;
  const input={...next,expectedVersion:1,capabilityRenames:{lookup:'search'},idempotencyKey:'rename'};
  f.allow(false);
  const renamed=await f.service.publish(owner,input,first.id);
  assert.equal(renamed.capabilities.search.id,first.capabilities.lookup.id);
  assert.equal(renamed.capabilities.search.version,2);
  assert.deepEqual(await f.service.publish(owner,input,first.id),renamed);
  await assert.rejects(f.service.publish(owner,{...input,capabilityRenames:{lookup:'other'}},first.id),/key conflict/);
  const reused=structuredClone(next);
  reused.manifest.capabilities.lookup={kind:'tool',entry:'lookup.ts'};
  await assert.rejects(f.service.publish(owner,{...reused,expectedVersion:2},first.id),{code:'worker_conflict'});
  const restore={version:1,expectedVersion:2,idempotencyKey:'restore-rename'};
  const restored=await f.service.restore(owner,first.id,restore);
  assert.equal(restored.capabilities.lookup.id,first.capabilities.lookup.id);
  assert.deepEqual(await f.service.restore(owner,first.id,restore),restored);
  assert.equal(f.state.events.length,3);
});

test('rejects ambiguous, missing and incompatible capability renames without partial writes',async()=>{
  const f=fixture(), first=await f.service.publish(owner,pkg());
  const next=pkg();
  next.manifest.capabilities.search={kind:'sync',entry:'lookup.ts'};
  delete next.manifest.capabilities.lookup;
  for (const capabilityRenames of [{lookup:'search'},{missing:'search'},{lookup:'events'},
    {lookup:'search',events:'search'},null,[],{lookup:'lookup'}]) {
    await assert.rejects(f.service.publish(owner,{...next,expectedVersion:1,capabilityRenames},first.id));
    assert.equal(f.state.children.get(first.capabilities.lookup.id).key,'lookup');
    assert.equal((await f.service.get(owner,first.id)).version,1);
  }
});

test('retires only confirmed capabilities and restores their original identities',async()=>{
  const f=fixture(), first=await f.service.publish(owner,pkg()), next=pkg();
  delete next.manifest.capabilities.events;
  await assert.rejects(f.service.publish(owner,{...next,expectedVersion:1},first.id),{code:'worker_conflict'});
  await assert.rejects(f.service.publish(owner,{...next,expectedVersion:1,retireCapabilities:['events']},first.id),
    {code:'invalid_worker'});
  const input={...next,expectedVersion:1,retireCapabilities:['events'],confirmRetirement:true,idempotencyKey:'retire'};
  f.allow(false);
  const retired=await f.service.publish(owner,input,first.id);
  assert.equal(f.state.children.get(first.capabilities.events.id).active,false);
  assert.equal(retired.capabilities.events,undefined);
  assert.deepEqual(await f.service.publish(owner,input,first.id),retired);
  await assert.rejects(f.service.restore(owner,first.id,{version:1,expectedVersion:2}),/denied/);
  assert.equal(f.state.children.get(first.capabilities.events.id).active,false);
  f.allow(true);
  assert.equal((await f.service.get(owner,first.id)).retiredCapabilities.events.id,first.capabilities.events.id);
  await assert.rejects(f.service.publish(owner,{...pkg(),expectedVersion:2},first.id),{code:'worker_conflict'});
  await assert.rejects(f.service.publish(owner,{...pkg(),expectedVersion:2,reactivateCapabilities:['events']},first.id),
    {code:'invalid_worker'});
  const reactivated=await f.service.publish(owner,{...pkg(),expectedVersion:2,
    reactivateCapabilities:['events'],confirmReactivation:true},first.id);
  assert.equal(reactivated.capabilities.events.id,first.capabilities.events.id);
  assert.equal(f.state.children.get(first.capabilities.events.id).active,true);
  await f.service.publish(owner,{...input,expectedVersion:3,idempotencyKey:'retire-again'},first.id);
  const restored=await f.service.restore(owner,first.id,{version:1,expectedVersion:4});
  assert.equal(restored.capabilities.events.id,first.capabilities.events.id);
  assert.equal(f.state.children.get(first.capabilities.events.id).active,true);
});
