import test from 'node:test';
import assert from 'node:assert/strict';
import { executeWorkerTool, isWorkerTool, workerDefinitions } from './worker-tools.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';

const id='11111111-1111-4111-8111-111111111111';

test('managed database tools require confirmation and preserve the reviewed plan',async()=>{
  const requests=[], session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'};
  const fetchImpl=async(url,options)=>{
    requests.push({url,body:options.body && JSON.parse(options.body)});
    return new Response('{}');
  };
  for (const name of ['get_worker_managed_databases','plan_worker_database','manage_worker_database'])
    assert.ok(isWorkerTool(name) && MANAGEMENT_TOOLS.includes(name));
  await executeWorkerTool('plan_worker_database',{id,binding:'source',renames:{Old:'New'},typeChanges:{Status:true},removeFields:{Note:true},backupFieldData:true,backupTypeData:true},session,config,'caller',fetchImpl);
  assert.match(requests[0].url,/\/managed\/.*\/plan$/);
  assert.deepEqual(requests[0].body,{binding:'source',renames:{Old:'New'},typeChanges:{Status:true},removeFields:{Note:true},backupFieldData:true,backupTypeData:true});
  await assert.rejects(executeWorkerTool('plan_worker_database',{id,binding:'source',backupFieldData:true},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('plan_worker_database',{id,binding:'source',backupTypeData:true},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('plan_worker_database',{id,binding:'source',removeFields:{Note:true},backupFieldData:'true'},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('plan_worker_database',{id,binding:'source',typeChanges:{Status:'yes'}},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('manage_worker_database',{id,binding:'source',action:'detach',confirm:false},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  const hash='a'.repeat(64);
  await executeWorkerTool('manage_worker_database',{id,binding:'source',action:'migrate',confirm:true,
    planHash:hash,revision:hash,renames:{Old:'New'},typeChanges:{Status:true},removeFields:{Note:true},backupFieldData:true,backupTypeData:true},session,config,'caller',fetchImpl);
  assert.deepEqual(requests[1].body,{binding:'source',confirm:true,planHash:hash,revision:hash,renames:{Old:'New'},typeChanges:{Status:true},removeFields:{Note:true},backupFieldData:true,backupTypeData:true});
  await assert.rejects(executeWorkerTool('manage_worker_database',{id,binding:'source',action:'detach',confirm:true,
    backupFieldData:false},session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await executeWorkerTool('plan_worker_database',{id,binding:'source',backupId:id},session,config,'caller',fetchImpl);
  assert.match(requests[2].url,/\/restore-plan$/);assert.deepEqual(requests[2].body,{binding:'source',backupId:id});
  await executeWorkerTool('manage_worker_database',{id,binding:'source',action:'restore',backupId:id,confirm:true,
    planHash:hash,revision:hash},session,config,'caller',fetchImpl);
  assert.deepEqual(requests[3].body,{binding:'source',confirm:true,backupId:id,planHash:hash,revision:hash});
  await assert.rejects(executeWorkerTool('manage_worker_database',{id,binding:'source',action:'restore',backupId:id,
    confirm:true,planHash:hash,revision:hash},session,config,'caller',async()=>{throw Error('connection lost');}),
    {code:'PARTIAL_FAILURE',retryable:false});
});

test('worker tools preserve rate limit retry details',async()=>{
  await assert.rejects(executeWorkerTool('run_worker',{id,bindings:{}},{workspace_id:id},
    {agentsUrl:'http://hambaft_agents:8030'},'caller',async()=>new Response(
      JSON.stringify({error:'worker_rate_limited',retryAfterSeconds:42}),{status:429})),
  {code:'RATE_LIMITED',retryable:true,details:{retryAfterSeconds:42}});
});
test('worker tools route through the configured internal agent with the caller token',async()=>{
  let request;
  const result=await executeWorkerTool('run_worker',{id,bindings:{source:id}},
    {workspace_id:id},{agentsUrl:'http://hambaft_agents:8030'},'caller',async(url,options)=>{
      request={url,options};return new Response('{"runId":"ok"}');
    });
  assert.deepEqual(result,{runId:'ok'});
  assert.equal(request.url,'http://hambaft_agents:8030/agent-api/w/'+id+'/workers/run/'+id);
  assert.equal(request.options.headers.authorization,'Bearer caller');
  assert.equal(request.options.redirect,'error');
  assert.equal(isWorkerTool('run_worker'),true);
});
test('worker tools reject external destinations and invalid identifiers',async()=>{
  const args={id,bindings:{}};
  await assert.rejects(executeWorkerTool('run_worker',args,{workspace_id:id},
    {agentsUrl:'https://example.com'},'caller'),{code:'UNSUPPORTED_CAPABILITY'});
  await assert.rejects(executeWorkerTool('run_worker',{...args,id:'../other'},{workspace_id:id},
    {agentsUrl:'http://localhost:8030'},'caller'),{code:'VALIDATION_ERROR'});
});

test('project tools preserve caller scope, revision and retry key',async()=>{
  const session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'}, requests=[];
  const fetchImpl=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body),auth:options.headers.authorization});
    return new Response('{"version":2}');
  };
  for (const name of ['list_worker_projects','get_worker_project','deploy_worker_project','restore_worker_project'])
    assert.ok(MANAGEMENT_TOOLS.includes(name) && isWorkerTool(name));
  assert.equal(workerDefinitions.find(d=>d.name==='deploy_worker_project').requiredScope,'write');
  await executeWorkerTool('get_worker_project',{id,version:1},session,config,'caller',fetchImpl);
  assert.equal(requests[0].url,'http://hambaft_agents:8030/agent-api/w/'+id+'/workers/projects/'+id+'?version=1');
  const packageValue={manifest:{schemaVersion:2,name:'CRM'},files:{}};
  await executeWorkerTool('deploy_worker_project',{id,package:packageValue,expectedVersion:1,idempotencyKey:id},
    session,config,'caller',fetchImpl);
  assert.deepEqual(requests[1],{url:'http://hambaft_agents:8030/agent-api/w/'+id+'/workers/projects/'+id,
    method:'PUT',body:{...packageValue,expectedVersion:1,idempotencyKey:id},auth:'Bearer caller'});
  await executeWorkerTool('restore_worker_project',{id,version:1,expectedVersion:2,idempotencyKey:id},
    session,config,'caller',fetchImpl);
  assert.equal(requests[2].url.endsWith('/projects/'+id+'/restore'),true);
  await assert.rejects(executeWorkerTool('deploy_worker_project',{package:packageValue,idempotencyKey:'bad'},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
});

test('sync tools use scoped routes and require confirmation for resetting',async()=>{
  const requests=[], session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'};
  const fetchImpl=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body)});
    return new Response('{"ok":true}');
  };
  for (const name of ['get_worker_sync_status','preview_worker_sync','reset_worker_sync'])
    assert.ok(MANAGEMENT_TOOLS.includes(name) && isWorkerTool(name));
  await executeWorkerTool('get_worker_sync_status',{id},session,config,'caller',fetchImpl);
  await executeWorkerTool('preview_worker_sync',{id,bindings:{target:id}},session,config,'caller',fetchImpl);
  await assert.rejects(executeWorkerTool('reset_worker_sync',{id,binding:'target',databaseId:id,confirm:false},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await executeWorkerTool('reset_worker_sync',{id,binding:'target',databaseId:id,confirm:true},session,config,'caller',fetchImpl);
  assert.ok(requests[0].url.endsWith('/sync/'+id+'/cycles'));
  assert.deepEqual(requests[1].body,{bindings:{target:id},input:{}});
  assert.deepEqual(requests[2].body,{binding:'target',databaseId:id,confirm:true});
});

test('member tools scope the subject and require confirmation and valid grants',async()=>{
  const requests=[], session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'};
  const fetchImpl=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body)});
    return new Response('{"revision":1}');
  };
  for (const name of ['get_worker_members','set_worker_members'])
    assert.ok(MANAGEMENT_TOOLS.includes(name) && isWorkerTool(name));
  await executeWorkerTool('get_worker_members',{id,type:'project'},session,config,'caller',fetchImpl);
  const input={id,type:'worker',revision:0,grants:[{user_id:id,level:'manage',source_access:false}],confirm:true};
  await assert.rejects(executeWorkerTool('set_worker_members',{...input,confirm:false},session,config,'caller',fetchImpl),
    {code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('set_worker_members',{...input,grants:[...input.grants,...input.grants]},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await executeWorkerTool('set_worker_members',input,session,config,'caller',fetchImpl);
  assert.ok(requests[0].url.endsWith('/projects/'+id+'/members'));
  assert.ok(requests[1].url.endsWith('/definitions/'+id+'/members'));
  assert.deepEqual(requests[1].body,{revision:0,grants:input.grants,confirm:true});
});

test('project summary returns capability metadata without requesting source',async()=>{
  let requested;
  const result=await executeWorkerTool('get_worker_project_summary',{id},{workspace_id:id},
    {agentsUrl:'http://hambaft_agents:8030'},'caller',async url=>{
      requested=url; return new Response('{"version":2,"capabilities":{}}');
    });
  assert.ok(MANAGEMENT_TOOLS.includes('get_worker_project_summary'));
  assert.ok(requested.endsWith('/projects/'+id+'/summary'));
  assert.equal(result.version,2);
});

test('webhook tools require consent and preserve the caller scope',async()=>{
  const requests=[];
  const fetchImpl=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body),auth:options.headers.authorization});
    return new Response('{"ok":true}');
  };
  const session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'};
  await assert.rejects(executeWorkerTool('create_worker_webhook',{id,bindings:{},confirm:false},session,config,'caller',fetchImpl),
    {code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('retry_worker_webhook_delivery',{id,deliveryId:'../bad',confirm:true},session,config,'caller',fetchImpl),
    {code:'VALIDATION_ERROR'});
  await executeWorkerTool('create_worker_webhook',{id,bindings:{},confirm:true},session,config,'caller',fetchImpl);
  assert.ok(requests[0].url.endsWith('/workers/jobs'));
  assert.deepEqual(requests[0].body,{workerId:id,kind:'webhook',bindings:{},consent:true});
  await executeWorkerTool('list_worker_webhook_deliveries',{id},session,config,'caller',fetchImpl);
  assert.ok(requests[1].url.endsWith('/webhook-deliveries/'+id));
  await executeWorkerTool('retry_worker_webhook_delivery',{id,deliveryId:id,confirm:true},session,config,'caller',fetchImpl);
  assert.ok(requests[2].url.endsWith('/webhook-deliveries/'+id+'/'+id+'/retry'));
  await executeWorkerTool('get_worker_webhook_verification',{id},session,config,'caller',fetchImpl);
  assert.ok(requests[3].url.endsWith('/webhook-deliveries/'+id+'/verification'));
  await assert.rejects(executeWorkerTool('set_worker_webhook_verification',{id,enabled:false,confirm:false},
    session,config,'caller',fetchImpl),{code:'VALIDATION_ERROR'});
  await executeWorkerTool('set_worker_webhook_verification',{id,enabled:false,confirm:true},session,config,'caller',fetchImpl);
  assert.deepEqual(requests[4].body,{enabled:false,confirm:true});
  assert.ok(MANAGEMENT_TOOLS.includes('set_worker_webhook_verification'));
  assert.deepEqual(requests[2].body,{confirm:true});
  assert.ok(requests.every(r=>r.auth==='Bearer caller'));
  assert.ok(MANAGEMENT_TOOLS.includes('retry_worker_webhook_delivery'));
});

test('secret management tools expose names only and require scoped confirmation for changes',async()=>{
  const requests=[], session={workspace_id:id}, config={agentsUrl:'http://hambaft_agents:8030'};
  const fetchImpl=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body)});
    return new Response('{"mode":"scoped","names":["apiKey"]}');
  };
  for (const name of ['list_worker_secret_names','migrate_worker_secrets','delete_worker_secret'])
    assert.ok(MANAGEMENT_TOOLS.includes(name) && isWorkerTool(name));
  await executeWorkerTool('list_worker_secret_names',{id,type:'project'},session,config,'caller',fetchImpl);
  await assert.rejects(executeWorkerTool('migrate_worker_secrets',{id,type:'project',confirm:false},session,config,'caller',fetchImpl),
    {code:'VALIDATION_ERROR'});
  await assert.rejects(executeWorkerTool('delete_worker_secret',{id,type:'worker',name:'../secret',confirm:true},session,config,'caller',fetchImpl),
    {code:'VALIDATION_ERROR'});
  await executeWorkerTool('migrate_worker_secrets',{id,type:'project',confirm:true},session,config,'caller',fetchImpl);
  await executeWorkerTool('delete_worker_secret',{id,type:'worker',name:'apiKey',confirm:true},session,config,'caller',fetchImpl);
  assert.ok(requests[0].url.endsWith('/secret-scopes/project/'+id));
  assert.ok(requests[1].url.endsWith('/secret-scopes/project/'+id+'/migrate'));
  assert.equal(requests[2].method,'DELETE');
  assert.ok(requests[2].url.endsWith('/secret-scopes/worker/'+id+'/apiKey'));
});
