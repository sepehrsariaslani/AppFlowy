import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { vault } from './security.js';
import { makeWorkers } from './workers.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('secret execution grants are owner-controlled, versioned and revoked with membership', {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  const owner={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const member={...owner,user:randomUUID(),session:randomUUID()};
  const stranger={...owner,user:randomUUID(),session:randomUUID()};
  let active=true, service;
  const auth={
    token:async p=>p.user,
    workspace:async p=>{if (p.user===member.user && !active) throw new Error('membership revoked');return p.user;},
    cloud:async()=>[owner,member].filter(p=>p===owner || active).map(p=>({uid:p.user,role:2,name:p.user})),
  };
  service=makeWorkers({pool,auth,vault:vault(randomBytes(32).toString('base64')),
    env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async(url,options)=>{
      if (url.endsWith('/build')) return Response.json({bundle:'compiled'});
      const {brokerToken}=JSON.parse(options.body);
      const key=await service.broker(brokerToken,{method:'secret.get',args:{name:'apiKey'}});
      return Response.json({result:{message:key}});
    }});
  const call=(p,path,method,input)=>service.handle(p,path,method,input);
  const manifest={name:'Search',kind:'tool',entry:'index.ts',secrets:['apiKey'],
    tool:{title:'Search',description:'Search records',inputSchema:{type:'object',properties:{},required:[],additionalProperties:false}}};
  const files={'index.ts':'export default () => null;'};
  async function share(type,id,revision=0) {
    return call(owner,[type,id,'members'],'POST',{revision,confirm:true,
      grants:[{user_id:member.user,level:'connect',source_access:false}]});
  }
  async function grant(id,version,users) {
    const path=['definitions',id,'secret-access',String(version)];
    const state=await call(owner,path,'GET');
    return call(owner,path,'POST',{revision:state.revision,users,confirm:true});
  }
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema);
    const worker=await call(owner,['definitions'],'POST',{manifest,files});
    await call(owner,['secret-scopes','worker',worker.id,'apiKey'],'PUT',{value:'owner-secret'});
    await share('definitions',worker.id);
    await assert.rejects(service.execute(member,worker.id),{code:'worker_denied'});
    const path=['definitions',worker.id,'secret-access','1'];
    const initial=await call(owner,path,'GET');
    await assert.rejects(call(member,path,'GET'));
    await assert.rejects(call(owner,path,'POST',{revision:initial.revision,users:[member.user],confirm:false}));
    await assert.rejects(call(owner,path,'POST',{revision:initial.revision,users:[stranger.user],confirm:true}));
    await grant(worker.id,1,[member.user]);
    await assert.rejects(call(owner,path,'POST',{revision:initial.revision,users:[],confirm:true}),{code:'worker_conflict'});
    await assert.rejects(call(member,['secret-scopes','worker',worker.id],'GET'));
    assert.deepEqual((await service.execute(member,worker.id,{}, {},1)).result,{message:'[redacted]'});
    assert.equal((await service.toolCatalog(member))[0].workerId,worker.id);
    await call(owner,['secret-scopes','worker',worker.id,'apiKey'],'PUT',{value:'rotated-secret'});
    assert.deepEqual((await service.execute(member,worker.id,{}, {},1)).result,{message:'[redacted]'});
    await call(owner,['definitions',worker.id],'PUT',{manifest,files,expectedVersion:1});
    await assert.rejects(service.execute(member,worker.id,{}, {},2),{code:'worker_denied'});
    assert.equal((await service.toolCatalog(member)).length,0);
    assert.deepEqual((await service.execute(member,worker.id,{}, {},1)).result,{message:'[redacted]'});
    active=false;
    await assert.rejects(service.execute(member,worker.id,{}, {},1),/membership revoked/);
    active=true;
    await share('definitions',worker.id,1);
    await assert.rejects(service.execute(member,worker.id,{}, {},1),{code:'worker_denied'});
    await grant(worker.id,1,[member.user]);
    await call(owner,['secret-scopes','worker',worker.id,'apiKey'],'DELETE');
    await assert.rejects(service.execute(member,worker.id,{}, {},1),{code:'worker_denied'});
    await call(owner,['secret-scopes','worker',worker.id,'apiKey'],'PUT',{value:'recreated-secret'});
    await assert.rejects(service.execute(member,worker.id,{}, {},1),{code:'worker_denied'});
    await grant(worker.id,1,[member.user]);
    assert.deepEqual((await service.execute(member,worker.id,{}, {},1)).result,{message:'[redacted]'});
    const project=await call(owner,['projects'],'POST',{manifest:{schemaVersion:2,name:'Project',
      capabilities:{search:{...manifest,name:undefined}}},files});
    const child=project.capabilities.search.id;
    await call(owner,['secret-scopes','project',project.id,'apiKey'],'PUT',{value:'project-secret'});
    await share('projects',project.id);
    await grant(child,1,[member.user]);
    assert.deepEqual((await service.execute(member,child,{}, {},1)).result,{message:'[redacted]'});
    await call(owner,['secret-scopes','project',project.id,'apiKey'],'DELETE');
    await call(owner,['secret-scopes','project',project.id,'apiKey'],'PUT',{value:'recreated-project-secret'});
    await assert.rejects(service.execute(member,child,{}, {},1),{code:'worker_denied'});
    await grant(child,1,[member.user]);
    await grant(child,1,[]);
    await assert.rejects(service.execute(member,child,{}, {},1),{code:'worker_denied'});
    const sync=await call(owner,['definitions'],'POST',{manifest:{name:'Sync',kind:'sync',entry:'index.ts',
      secrets:['apiKey'],databases:{target:'write'},sync:{binding:'target',mode:'incremental'}},files});
    await call(owner,['secret-scopes','worker',sync.id,'apiKey'],'PUT',{value:'sync-secret'});
    await share('definitions',sync.id);
    await assert.rejects(call(member,['sync',sync.id,'cycles'],'GET'),{code:'worker_denied'});
    await grant(sync.id,1,[member.user]);
    assert.deepEqual(await call(member,['sync',sync.id,'cycles'],'GET'),[]);
    await grant(sync.id,1,[]);
    await assert.rejects(call(member,['sync',sync.id,'cycles'],'GET'),{code:'worker_denied'});
  } finally {
    await pool.query('DELETE FROM hambaft_workers.runs WHERE workspace_id=$1',[owner.workspace]);
    await pool.query(`DELETE FROM hambaft_workers.project_capabilities WHERE project_id IN
      (SELECT id FROM hambaft_workers.projects WHERE workspace_id=$1)`,[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.projects WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.definitions WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.secret_scopes WHERE workspace_id=$1',[owner.workspace]);
    await pool.end();
  }
});
