import test from 'node:test';
import assert from 'node:assert/strict';
import { workerToolName, workerToolDefinition, workerToolBindings, validateWorkerToolCall, isWorkerToolName } from './worker-agent-tools.js';
import { validateObject } from './security.js';
import { actionHash, scopeTool } from './runtime.js';

const id='11111111-1111-4111-8111-111111111111';
const owner='22222222-2222-4222-8222-222222222222';
const member='33333333-3333-4333-8333-333333333333';
const database='44444444-4444-4444-8444-444444444444';
const inputSchema={type:'object',properties:{query:{type:'string',minLength:1}},required:['query'],additionalProperties:false};
const row={id,owner_id:owner,kind:'tool',version:2,manifest:{secrets:[],databases:{customers:'read'},
  tool:{title:'Find customer',description:'Search customers',inputSchema,readOnlyHint:true}}};

test('only explicitly described, accessible tools enter the agent catalog',()=>{
  const name=workerToolName(id);
  assert.equal(isWorkerToolName(name),true);
  assert.equal(isWorkerToolName('worker_invalid'),false);
  const tool=workerToolDefinition(row,owner);
  assert.equal(tool.name,name); assert.equal(tool.write,false); assert.equal(tool.workerVersion,2);
  assert.deepEqual(tool.parameters,inputSchema);
  assert.deepEqual(workerToolDefinition({...row,manifest:{...row.manifest,databases:{customers:'write'}}},owner).databases,{customers:'read'});
  assert.equal(workerToolDefinition(row,member),null);
  assert.ok(workerToolDefinition({...row,member_level:'connect'},member));
  assert.equal(workerToolDefinition({...row,member_level:'manage',manifest:{...row.manifest,secrets:['token']}},member),null);
  assert.equal(workerToolDefinition({...row,kind:'webhook'},owner),null);
  assert.equal(workerToolDefinition({...row,manifest:{secrets:[]}},owner),null);
  assert.equal(workerToolDefinition({...row,manifest:{...row.manifest,tool:{title:''}}},owner),null);
  const write=workerToolDefinition({...row,manifest:{...row.manifest,tool:{...row.manifest.tool,readOnlyHint:false}}},owner);
  assert.equal(write.write,true);
  assert.notEqual(actionHash(write,{query:'Ada'},1),actionHash({...write,workerVersion:3},{query:'Ada'},1));
});

test('agent tool bindings require matching database scope and valid input',()=>{
  const tool=workerToolDefinition(row,owner);
  const agent={data:{workspaceAccess:false,sources:[database],workerBindings:{[tool.name]:{customers:database}}}};
  assert.deepEqual(workerToolBindings(tool,agent),{customers:database});
  assert.deepEqual(validateWorkerToolCall(tool,{query:'Ada'},agent),{customers:database});
  assert.doesNotThrow(()=>scopeTool(tool,{query:'Ada'},agent));
  for (const change of [
    a=>{a.data.sources=[];}, a=>{a.data.workerBindings[tool.name]={};},
    a=>{a.data.workerBindings[tool.name].extra=database;}, a=>{a.data.workerBindings[tool.name].customers='bad';},
  ]) {
    const copy=structuredClone(agent); change(copy);
    assert.throws(()=>scopeTool(tool,{query:'Ada'},copy),{code:'source_denied'});
  }
  assert.equal(workerToolBindings({...tool,databases:{}},null),null);
  for (const args of [{}, {query:2}, {query:''}, {query:'Ada',extra:1}])
    assert.throws(()=>scopeTool(tool,args,agent),{code:'invalid_arguments'});
  const global=structuredClone(agent); global.data.workspaceAccess=true; global.data.sources=[];
  assert.doesNotThrow(()=>scopeTool(tool,{query:'Ada'},global));
});

test('agent persistence validates worker bindings and excludes unselected tools',()=>{
  const name=workerToolName(id);
  const data={name:'Agent',tools:[name],workerBindings:{[name]:{customers:database}},sources:[]};
  assert.deepEqual(validateObject('agent',data).workerBindings,data.workerBindings);
  for (const bindings of [{[name]:{customers:'bad'}},{[name]:Object.fromEntries([['__proto__',database]])}, {other:{customers:database}}, null])
    assert.throws(()=>validateObject('agent',{...data,workerBindings:bindings}),{code:'invalid_data'});
  assert.throws(()=>validateObject('agent',{...data,tools:[]}),{code:'invalid_data'});
});
