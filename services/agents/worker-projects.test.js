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
    if (sql.startsWith('INSERT INTO hambaft_workers.projects(')) {
      state.projects.set(a,{id:a,workspace_id:b,owner_id:c,name:d,current_version:e}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.definitions(')) {
      state.children.set(a,{worker_id:a,kind:e,current_version:1,versions:new Map()}); return result([]);
    }
    if (sql.startsWith('INSERT INTO hambaft_workers.project_capabilities')) {
      Object.assign(state.children.get(c),{project_id:a,key:b}); return result([]);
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
  await assert.rejects(f.service.restore(owner,first.id,{version:1,expectedVersion:2}),{code:'worker_conflict'});
  const restore={version:2,expectedVersion:2,idempotencyKey:'restore'};
  const restored=await f.service.restore(owner,first.id,restore);
  assert.equal(restored.version,3);
  assert.deepEqual(f.state.events[2].slice(7),['restore',2]);
  assert.deepEqual(await f.service.restore(owner,first.id,restore),restored);
  assert.equal(f.state.events.length,3);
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
