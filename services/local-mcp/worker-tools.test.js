import test from 'node:test';
import assert from 'node:assert/strict';
import { executeWorkerTool, isWorkerTool } from './worker-tools.js';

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
