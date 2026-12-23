import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizedPageContext, parsePageContext } from './page-context.js';
import { makeWorkspaceMcp } from './workspace-capabilities.js';
import { verifyAgentRequest } from '../local-mcp/agent-bridge.js';
import { makeRuntime } from './runtime.js';
import { restrictedAgent } from './agent-studio-policy.js';
import { validateObject } from './security.js';

const page='12345678-1234-4234-8234-123456789abc';
const database='12345678-1234-4234-8234-123456789def';
const principal={workspace:'12345678-1234-4234-8234-123456789bbb'};

test('navigation resolves the current database only after permission checks',async()=>{
  let allowed=true;
  const auth={async workspace(){return 'token';},async cloud(path){
    if (path.includes('/folder?')) return {view_id:page};
    if (path.endsWith('/database')) return [{id:database,views:[{view_id:page}]}];
    if (path.includes('/permission?')) return {object_id:database,collab_type:1,can_read:allowed};
  }};
  assert.deepEqual(await authorizedPageContext(auth,principal,{pageId:page}),{pageId:page,databaseId:database});
  allowed=false;
  assert.deepEqual(await authorizedPageContext(auth,principal,{pageId:page,databaseId:database}),{pageId:page});
  assert.throws(()=>parsePageContext({pageId:'invalid'}));
  assert.throws(()=>parsePageContext({pageId:page,extra:true}));
});

test('MCP requests use a signed private endpoint and reject invalid arguments',async()=>{
  const secret='test-secret-with-at-least-thirty-two-characters';
  const mcp=makeWorkspaceMcp({secret,auth:{async workspace(){return 'token';}},fetchImpl:async(url,init)=>{
    assert.equal(url.href,'http://appflowy_mcp:8002/internal/agent-tools');
    assert.equal(verifyAgentRequest(secret,init.headers['x-agent-time'],init.body,init.headers['x-agent-signature']),true);
    assert.deepEqual(JSON.parse(init.body),{action:'read',name:'get_database',arguments:{database_id:database},
      approved:false,workspaceId:principal.workspace,token:'token'});
    return Response.json({result:{id:database}});
  }});
  assert.deepEqual(await mcp.execute(principal,{name:'mcp_read'},{name:'get_database',arguments_json:JSON.stringify({database_id:database})}),{id:database});
  await assert.rejects(mcp.execute(principal,{name:'mcp_read'},{name:'x',arguments_json:'[]'}),/invalid_arguments/);
  assert.throws(()=>makeWorkspaceMcp({secret,auth:{},url:'http://example.test'}));
});

function runtimeStore() {
  const transitions=[];
  return {transitions,async list(){return [];},async active(){return true;},async event(){},
    async transition(_id,_from,status,data){transitions.push({status,data:structuredClone(data)});return true;}};
}
function runtimePool() {
  const client={async query(sql){
    if (sql.startsWith('SELECT coalesce(sum(requests)')) return {rows:[{n:'0'}]};
    return {rows:[{requests:1}],rowCount:1};
  },release(){}};
  return {async connect(){return client;},async query(){return {rows:[],rowCount:1};}};
}
const runPrincipal={...principal,user:page,session:database};
const call=(name,args)=>({call:{type:'function_call',name,call_id:'call',arguments:JSON.stringify(args)}});
const runRow=data=>({id:'run',chat_id:'chat',agent_id:null,data:{principal:runPrincipal,prompt:'درخواست',
  model:'model',workspaceAccess:true,approvalMode:'always',history:[],steps:0,...data}});

test('full tool access is explicit and delegated agents retain the narrower scope',()=>{
  const full=validateObject('agent',{name:'Full',workspaceAccess:true,allTools:true});
  const limited=validateObject('agent',{name:'Limited',workspaceAccess:true,tools:['read_page'],connections:[page]});
  assert.equal(full.allTools,true);
  assert.equal(limited.allTools,false);
  assert.equal(validateObject('agent',{name:'Denied',allTools:true}).allTools,false);
  const agent=data=>({version:1,data});
  const result=restrictedAgent(agent(full),agent(limited),{role:'member',agentVersion:1,supervisorVersion:1}).data;
  assert.equal(result.allTools,false);
  assert.deepEqual(result.tools,['read_page']);
  assert.deepEqual(result.connections,[page]);
});

test('MCP changes always ask, including after a run grant',async()=>{
  const store=runtimeStore(), writes=[];
  let turns=0;
  const runtime=makeRuntime({pool:runtimePool(),store,auth:{async workspace(){}},integrations:{},
    mcp:{async execute(_p,_tool,args){writes.push(args);return {ok:true};}},
    codex:{async isActive(){return true;},async turn(){
      if (++turns<=2) return call('mcp_write',{name:'create_database_field',arguments_json:'{}'});
      return {text:'done'};
    }}});
  const row=runRow({runWriteGrant:true});
  await runtime.run(row);
  let pending=store.transitions.at(-1);
  assert.equal(pending.status,'approval');
  assert.equal(pending.data.pending.approvalMode,'ask');
  assert.equal(writes.length,0);
  await runtime.run({...row,data:{...pending.data,decision:{digest:pending.data.pending.digest,approved:true,forRun:true}}});
  pending=store.transitions.at(-1);
  assert.equal(pending.status,'approval');
  assert.equal(writes.length,1);
});

test('large connected catalogs remain callable without exceeding the model tool limit',async()=>{
  const store=runtimeStore(), connection='12345678-1234-4234-8234-123456789bbb', calls=[];
  store.connectionIds=async()=>[connection];
  const inventory=Array.from({length:75},(_,i)=>({name:'old_'+i,remoteName:'tool'+i,provider:'google',
    connection,description:'tool '+i,parameters:{type:'object',properties:{}},write:false}));
  let turns=0;
  const runtime=makeRuntime({pool:runtimePool(),store,auth:{async workspace(){}},
    integrations:{async catalog(){return inventory;},async execute(_p,tool,args){calls.push([tool.remoteName,args]);return 'ok';}},
    codex:{async isActive(){return true;},async turn(_p,{tools}){
      assert.ok(tools.some(t=>t.name==='connected_search'));
      assert.ok(tools.length<128);
      if (++turns===1) return call('connected_read',{name:'ext_'+connection.replaceAll('-','')+'_tool74',arguments_json:'{}'});
      return {text:'done'};
    }}});
  await runtime.run(runRow({}));
  assert.deepEqual(calls,[['tool74',{}]]);
  assert.equal(store.transitions.at(-1).status,'completed');
});

test('component MCP failures preserve actionable recovery information',async()=>{
  const mcp=makeWorkspaceMcp({secret:'test-secret',auth:{async workspace(){return 'token';}},
    fetchImpl:async()=>new Response(JSON.stringify({error:'PARTIAL_FAILURE',details:{instance_id:page,cause:'VERSION_CONFLICT'}}),{status:502})});
  const result=await mcp.execute(principal,{name:'mcp_write'},{name:'install_worker_component',arguments_json:'{}'});
  assert.deepEqual(result,{error:'PARTIAL_FAILURE',details:{instance_id:page,cause:'VERSION_CONFLICT'}});
});

test('private preparation is limited to draft generation and read-only previews',async()=>{
  const requests=[];
  const mcp=makeWorkspaceMcp({secret:'test-secret',auth:{async workspace(){return 'token';}},fetchImpl:async(_url,options)=>{
    requests.push(JSON.parse(options.body));
    return new Response(JSON.stringify({result:{id:page}}),{status:200});
  }});
  const tool={name:'mcp_prepare'};
  assert.deepEqual(await mcp.execute(principal,tool,{name:'preview_worker_component',arguments_json:'{}'}),{id:page});
  assert.equal(requests[0].action,'prepare');
  await assert.rejects(mcp.execute(principal,tool,{name:'publish_worker_component',arguments_json:'{}'}),{code:'access_denied'});
  await assert.rejects(mcp.execute(principal,tool,{name:'install_worker_component',arguments_json:'{}'}),{code:'access_denied'});
  assert.equal(requests.length,1);
});
