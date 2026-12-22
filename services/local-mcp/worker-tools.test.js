import test from 'node:test';
import assert from 'node:assert/strict';
import { executeWorkerTool, isWorkerTool, workerDefinitions } from './worker-tools.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';

const id='11111111-1111-4111-8111-111111111111';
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
