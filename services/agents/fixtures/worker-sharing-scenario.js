import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { makeWorkers } from '../workers.js';

// Run against an initialized, dedicated PostgreSQL database.
export async function verifyWorkerSharing(pool) {
  const workspace=randomUUID(), owner=randomUUID(), connect=randomUUID(), manager=randomUUID(), stranger=randomUUID();
  const principal=user=>({workspace,user,session:randomUUID()});
  const a=principal(owner), b=principal(connect), c=principal(manager), d=principal(stranger);
  const auth={token:async p=>p.user,workspace:async p=>p.user,cloud:async path=>{
    assert.ok(path.endsWith('/member'));
    return [
      {uid:owner,name:'Owner',role:'Owner'}, {uid:connect,name:'Connect',role:'Member'},
      {uid:manager,name:'Manager',role:'Member'}, {uid:stranger,name:'Guest',role:'Guest'},
      {uid:randomUUID(),name:'Pending',role:'Member',is_pending_invitation:true},
    ];
  }};
  let duringRun;
  const service=makeWorkers({pool,auth,vault:{},env:{WORKER_RUNNER_URL:'https://runner.example',
    WORKER_RUNNER_SECRET:'s'.repeat(40)},fetchImpl:async (url,options)=>{
      if (url.endsWith('/execute') && duringRun) await duringRun(JSON.parse(options.body).brokerToken);
      return new Response(JSON.stringify(url.endsWith('/build') ? {bundle:'compiled'} : {result:'ok'}));
    }});
  const call=(p,path,method,input)=>service.handle(p,path,method,input);
  const pkg={manifest:{name:'Lookup',kind:'tool',entry:'index.ts',databases:{}},
    files:{'index.ts':'export default () => 1'}};
  const grant=(user_id,level,source_access=false)=>({user_id,level,source_access});
  const set=(type,id,revision,grants)=>call(a,[type,id,'members'],'POST',{revision,grants,confirm:true});
  try {
    const {id}=await call(a,['definitions'],'POST',pkg);
    await assert.rejects(call(b,['definitions',id],'GET'),{code:'worker_missing'});
    const initial=await call(a,['definitions',id,'members'],'GET');
    assert.deepEqual(new Set(initial.members.map(m=>m.id)),new Set([connect,manager]));
    await assert.rejects(set('definitions',id,initial.revision,[grant(stranger,'connect')]),{code:'worker_denied'});
    await assert.rejects(set('definitions',id,initial.revision,[grant(connect,'connect'),grant(connect,'manage')]),{code:'invalid_worker'});
    const saved=await set('definitions',id,initial.revision,[grant(connect,'connect'),grant(manager,'manage')]);
    await assert.rejects(set('definitions',id,initial.revision,[]),{code:'worker_conflict'});
    const listed=await call(b,['definitions'],'GET');
    assert.equal(listed.find(w=>w.id===id).can_manage,false);
    assert.equal(listed.find(w=>w.id===id).can_read_source,false);
    await assert.rejects(call(b,['definitions',id],'GET'),{code:'worker_denied'});
    await assert.rejects(call(b,['definitions',id],'PUT',{...pkg,expectedVersion:1}),{code:'worker_denied'});
    await assert.rejects(call(c,['definitions',id,'members'],'GET'),{code:'worker_missing'});
    assert.equal((await call(b,['run',id],'POST',{bindings:{}})).result,'ok');
    const update=await call(c,['definitions',id],'PUT',{...pkg,expectedVersion:1});
    assert.equal(update.version,2);
    assert.equal((await call(a,['definitions',id],'GET')).version,2);
    const rolled=await call(c,['definitions',id,'rollback'],'POST',{version:1,expectedVersion:2});
    assert.equal(rolled.version,1);
    await assert.rejects(call(c,['definitions',id],'GET'),{code:'worker_denied'});
    const next=await set('definitions',id,saved.revision,[grant(connect,'connect',true),grant(manager,'manage')]);
    assert.equal((await call(b,['definitions',id],'GET')).files['index.ts'],pkg.files['index.ts']);
    await assert.rejects(call(b,['definitions',id],'PUT',{...pkg,expectedVersion:1}),{code:'worker_denied'});
    await set('definitions',id,next.revision,[]);
    await assert.rejects(call(b,['run',id],'POST',{bindings:{}}),{code:'worker_missing'});
    await assert.rejects(call(c,['definitions',id],'PUT',{...pkg,expectedVersion:1}),{code:'worker_missing'});
    const legacy=await call(a,['definitions'],'POST',{...pkg,manifest:{...pkg.manifest,name:'Legacy'}});
    await call(a,['definitions',legacy.id,'share'],'POST',{shared:true});
    await call(a,['definitions',legacy.id,'share-source'],'POST',{shared:true});
    assert.equal((await call(b,['definitions',legacy.id],'GET')).files['index.ts'],pkg.files['index.ts']);
    await call(a,['definitions',legacy.id,'share'],'POST',{shared:false});
    await assert.rejects(call(b,['definitions',legacy.id],'GET'),{code:'worker_missing'});
    await assert.rejects(call(a,['definitions',legacy.id,'share-source'],'POST',{shared:true}),{code:'invalid_worker'});
    const hook=await call(a,['definitions'],'POST',{...pkg,manifest:{...pkg.manifest,name:'Events',kind:'webhook'}});
    await call(a,['definitions',hook.id,'share'],'POST',{shared:true});
    const hookAccess=await call(a,['definitions',hook.id,'members'],'GET');
    const hookGrant=await set('definitions',hook.id,hookAccess.revision,[grant(connect,'connect')]);
    const job=await call(b,['jobs'],'POST',{workerId:hook.id,kind:'webhook',bindings:{},consent:true});
    const revoked=await set('definitions',hook.id,hookGrant.revision,[]);
    await assert.rejects(service.webhook(job.id,job.hookToken,{}),{code:'worker_failed'});
    const stopped=(await call(b,['jobs'],'GET')).find(j=>j.id===job.id);
    assert.equal(stopped.enabled,false);
    const again=await set('definitions',hook.id,revoked.revision,[grant(connect,'connect')]);
    const active=await call(b,['jobs'],'POST',{workerId:hook.id,kind:'webhook',bindings:{},consent:true});
    duringRun=async token=>{
      await set('definitions',hook.id,again.revision,[]);
      await assert.rejects(service.broker(token,{method:'state.get',args:{key:'cursor'}}),{code:'worker_denied'});
    };
    await service.webhook(active.id,active.hookToken,{});
    duringRun=undefined;
    const secret=await call(a,['definitions'],'POST',{...pkg,manifest:{...pkg.manifest,name:'Secret',secrets:['apiKey']}});
    await set('definitions',secret.id,0,[grant(connect,'connect')]);
    await assert.rejects(call(b,['run',secret.id],'POST',{bindings:{}}),{code:'worker_denied'});
    const project={manifest:{schemaVersion:2,name:'CRM',capabilities:{lookup:{kind:'tool',entry:'index.ts'}}},files:pkg.files};
    const published=await call(a,['projects'],'POST',project);
    const projectGrant=await set('projects',published.id,0,[grant(connect,'connect'),grant(manager,'manage')]);
    const child=published.capabilities.lookup.id;
    const summary=await call(b,['projects',published.id,'summary'],'GET');
    assert.equal(summary.capabilities.lookup.id,child); assert.equal(summary.files,undefined);
    assert.equal((await call(b,['run',child],'POST',{bindings:{}})).result,'ok');
    await assert.rejects(call(b,['projects',published.id],'GET'),{code:'worker_denied'});
    await assert.rejects(call(a,['definitions',child,'members'],'GET'),{code:'worker_denied'});
    const expanded=structuredClone(project);
    expanded.manifest.capabilities.second={kind:'webhook',entry:'index.ts'};
    const version=await call(c,['projects',published.id],'PUT',{...expanded,expectedVersion:1});
    assert.equal(version.version,2);
    const restored=await call(c,['projects',published.id,'restore'],'POST',{version:2,expectedVersion:2});
    assert.equal(restored.version,3);
    const childOwner=(await pool.query('SELECT owner_id FROM hambaft_workers.definitions WHERE id=$1',[version.capabilities.second.id])).rows[0].owner_id;
    assert.equal(childOwner,owner);
    await assert.rejects(call(c,['projects',published.id],'GET'),{code:'worker_denied'});
    const withSource=await set('projects',published.id,projectGrant.revision,[grant(connect,'connect',true),grant(manager,'manage',true)]);
    assert.equal((await call(b,['projects',published.id],'GET')).version,3);
    assert.equal((await call(b,['definitions',child],'GET')).projectId,published.id);
    await assert.rejects(call(b,['projects',published.id],'PUT',{...expanded,expectedVersion:2}),{code:'worker_denied'});
    await set('projects',published.id,withSource.revision,[]);
    await assert.rejects(call(c,['projects',published.id],'PUT',{...expanded,expectedVersion:2}),{code:'worker_missing'});
    await assert.rejects(call(b,['run',child],'POST',{bindings:{}}),{code:'worker_missing'});
    await assert.rejects(call({...a,workspace:randomUUID()},['definitions',id],'GET'),{code:'worker_missing'});
  } finally {
    for (const table of ['jobs','runs','projects','definitions','idempotency','workspace_policy'])
      await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[workspace]);
  }
}
