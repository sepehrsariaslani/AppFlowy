import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { vault } from './security.js';
import { makeWorkers } from './workers.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('scoped OAuth uses PKCE, separates accounts, refreshes and invalidates changed credentials',
  {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:8});
  const owner={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const member={...owner,user:randomUUID(),session:randomUUID()};
  const box=vault(randomBytes(32).toString('base64'));
  const config={authorizationUrl:'https://identity.example.com/authorize',tokenUrl:'https://identity.example.com/token',
    clientIdSecret:'CLIENT_ID',clientSecret:'CLIENT_SECRET',scopes:['read:user'],
    resourceOrigins:['https://api.example.com'],authorizationParams:{prompt:'consent'},accessTokenExpireMs:5000};
  const manifest={name:'OAuth worker',kind:'tool',entry:'index.ts',origins:['https://api.example.com'],
    oauth:['example'],oauthProviders:{example:config}};
  const files={'index.ts':'export default () => null'};
  const exchanges=[];
  let service,challenge;
  const oauthFetchWorker=async(url,options)=>{
    if (url==='https://identity.example.com/token') {
      const form=new URLSearchParams(options.body);
      exchanges.push(Object.fromEntries(form));
      if (form.get('grant_type')==='authorization_code') {
        assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'),challenge);
        return {status:200,body:JSON.stringify({access_token:'first-access',refresh_token:'refresh',expires_in:1})};
      }
      assert.equal(form.get('refresh_token'),'refresh');
      return {status:200,body:JSON.stringify({access_token:'refreshed-access',expires_in:3600})};
    }
    assert.equal(url,'https://api.example.com/items');
    assert.equal(options.headers.authorization,'Bearer refreshed-access');
    return {status:200,body:'authorized response'};
  };
  const auth={workspace:async()=> 'token',token:async()=> 'token'};
  service=makeWorkers({pool,auth,vault:box,oauthFetchWorker,env:{
    WORKER_OAUTH_CALLBACK_URL:'https://app.example.com/agent-api/worker-oauth/callback',
    AGENTS_PUBLIC_ORIGIN:'https://app.example.com',WORKER_RUNNER_URL:'https://runner.example.com',
    WORKER_RUNNER_SECRET:'s'.repeat(40)},fetchImpl:async(url,options)=>{
    if (url.endsWith('/build')) return Response.json({bundle:'compiled'});
    const {brokerToken}=JSON.parse(options.body);
    const result=await service.broker(brokerToken,{method:'oauth.fetch',
      args:{provider:'example',url:'https://api.example.com/items'}});
    return Response.json({result:result.body});
  }});
  const call=(p,path,method,input)=>service.handle(p,path,method,input);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    const first=await call(owner,['definitions'],'POST',{manifest,files});
    const second=await call(owner,['definitions'],'POST',{manifest:{...manifest,name:'Other'},files});
    const project=await call(owner,['projects'],'POST',{manifest:{schemaVersion:2,name:'Project',
      capabilities:{first:{...manifest,name:undefined},second:{...manifest,name:undefined}}},files});
    for (const [kind,id,prefix] of [['worker',first.id,'first'],['worker',second.id,'second'],['project',project.id,'project']]) {
      await call(owner,['secret-scopes',kind,id,'CLIENT_ID'],'PUT',{value:prefix+'-id'});
      await call(owner,['secret-scopes',kind,id,'CLIENT_SECRET'],'PUT',{value:prefix+'-secret'});
    }
    await pool.query(`INSERT INTO hambaft_workers.worker_member_grants(worker_id,user_id,level,source_access)
      VALUES($1,$2,'manage',true)`,[first.id,member.user]);
    await pool.query(`INSERT INTO hambaft_workers.project_member_grants(project_id,user_id,level,source_access)
      VALUES($1,$2,'manage',true)`,[project.id,member.user]);
    const browser='b'.repeat(43);
    const start=async(p,id)=>{
      const u=new URL((await service.oauth.connect(p,'example',browser,id)).url);
      assert.equal(u.searchParams.get('code_challenge_method'),'S256');
      assert.equal(u.searchParams.get('prompt'),'consent');
      challenge=u.searchParams.get('code_challenge');
      return u.searchParams.get('state');
    };
    const state=await start(member,first.id);
    await assert.rejects(service.oauth.callback(state,'code','c'.repeat(43)),{code:'worker_oauth_denied'});
    assert.equal(await service.oauth.callback(state,'code',browser),owner.workspace);
    await assert.rejects(service.oauth.callback(state,'code',browser),{code:'worker_oauth_denied'});
    assert.equal(exchanges[0].client_id,'first-id');
    assert.equal(exchanges[0].client_secret,'first-secret');
    assert.deepEqual(await service.oauth.list(member,first.id),['example']);
    assert.deepEqual(await service.oauth.list(owner,first.id),[]);
    assert.deepEqual(await service.oauth.list(owner,second.id),[]);
    assert.equal((await service.execute(member,first.id)).result,'authorized response');
    assert.equal(exchanges[1].grant_type,'refresh_token');
    await assert.rejects(service.execute(owner,second.id));
    const projectState=await start(member,project.capabilities.first.id);
    await service.oauth.callback(projectState,'code',browser);
    assert.deepEqual(await service.oauth.list(member,project.capabilities.second.id),['example']);
    assert.equal((await service.execute(member,project.capabilities.second.id)).result,'authorized response');
    const changed={...manifest,oauthProviders:{example:{...config,tokenUrl:'https://evil.example.com/token'}}};
    await assert.rejects(call(member,['definitions',first.id],'PUT',{manifest:changed,files,expectedVersion:1}),
      {code:'worker_denied'});
    await assert.rejects(call(member,['projects',project.id],'PUT',{manifest:{schemaVersion:2,name:'Project',
      capabilities:{first:changed,second:changed}},files,expectedVersion:1}),{code:'worker_denied'});
    await call(owner,['secret-scopes','worker',first.id,'CLIENT_SECRET'],'PUT',{value:'rotated-secret'});
    assert.deepEqual(await service.oauth.list(member,first.id),[]);
    await assert.rejects(service.execute(member,first.id));
    const pending=await start(owner,first.id);
    await call(owner,['secret-scopes','worker',first.id,'CLIENT_SECRET'],'PUT',{value:'rotated-again'});
    await assert.rejects(service.oauth.callback(pending,'code',browser),{code:'worker_oauth_denied'});
    const beforeChange=await start(owner,first.id);
    await service.oauth.callback(beforeChange,'code',browser);
    const pendingBeforeChange=await start(owner,first.id);
    await call(owner,['definitions',first.id],'PUT',{manifest:changed,files,expectedVersion:1});
    await assert.rejects(call(member,['definitions',first.id,'rollback'],'POST',{version:1,expectedVersion:2}),
      {code:'worker_denied'});
    await call(owner,['definitions',first.id,'rollback'],'POST',{version:1,expectedVersion:2});
    assert.deepEqual(await service.oauth.list(owner,first.id),[]);
    await assert.rejects(service.oauth.callback(pendingBeforeChange,'code',browser),{code:'worker_oauth_denied'});
    await call(owner,['projects',project.id],'PUT',{manifest:{schemaVersion:2,name:'Project',
      capabilities:{first:changed,second:changed}},files,expectedVersion:1});
    await call(owner,['projects',project.id,'restore'],'POST',{version:1,expectedVersion:2});
    assert.deepEqual(await service.oauth.list(member,project.capabilities.first.id),[]);
    const publicConfig={...config}; delete publicConfig.clientSecret;
    const publicWorker=await call(owner,['definitions'],'POST',{manifest:{...manifest,name:'Public',
      oauthProviders:{example:publicConfig}},files});
    await call(owner,['secret-scopes','worker',publicWorker.id,'CLIENT_ID'],'PUT',{value:'public-id'});
    const publicState=await start(owner,publicWorker.id);
    await service.oauth.callback(publicState,'code',browser);
    assert.equal(exchanges.at(-1).client_id,'public-id');
    assert.equal(Object.hasOwn(exchanges.at(-1),'client_secret'),false);
    await service.oauth.disconnect(owner,'example',publicWorker.id);
    assert.deepEqual(await service.oauth.list(owner,publicWorker.id),[]);
    await pool.query('DELETE FROM hambaft_workers.worker_member_grants WHERE worker_id=$1 AND user_id=$2',[first.id,member.user]);
    await assert.rejects(service.oauth.connect(member,'example',browser,first.id));
  } finally {
    await pool.query('DELETE FROM hambaft_workers.runs WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.oauth_states WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.oauth_scoped_tokens WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.oauth_scopes WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.project_capabilities WHERE project_id IN (SELECT id FROM hambaft_workers.projects WHERE workspace_id=$1)',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.projects WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.definitions WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.secret_scopes WHERE workspace_id=$1',[owner.workspace]);
    await pool.query('DELETE FROM hambaft_workers.idempotency WHERE workspace_id=$1',[owner.workspace]);
    await pool.end();
  }
});
