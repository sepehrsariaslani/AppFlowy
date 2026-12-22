import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseTeamPlan, restrictedAgent, studioId, teamInput } from './agent-studio-policy.js';
import { browserConfiguration, browserOrigin } from './agent-studio-browser.js';

const supervisorId=randomUUID(), memberId=randomUUID();
const agent=(id,data={})=>({id,version:2,data:{tools:[],sources:[],connections:[],skills:[],workspaceAccess:false,
  approvalMode:'ask',...data}});
test('team input requires distinct owned candidates and caps parallel members',()=>{
  assert.deepEqual(teamInput({name:' Team ',supervisorId,memberIds:[memberId]}),
    {name:'Team',supervisorId,memberIds:[memberId]});
  for (const members of [[],[supervisorId],[memberId,memberId],Array.from({length:4},()=>randomUUID())])
    assert.throws(()=>teamInput({name:'Team',supervisorId,memberIds:members}));
});
test('plans accept only selected members once and stable IDs prevent replay',()=>{
  const text=JSON.stringify({tasks:[{agentId:memberId,prompt:'Do work'}]});
  assert.deepEqual(parseTeamPlan(text,[memberId]),[{agentId:memberId,prompt:'Do work'}]);
  assert.throws(()=>parseTeamPlan(text,[supervisorId]),{code:'invalid_team_plan'});
  assert.throws(()=>parseTeamPlan(JSON.stringify({tasks:[{agentId:memberId,prompt:'a'},{agentId:memberId,prompt:'b'}]}),[memberId]));
  assert.equal(studioId(memberId,'plan'),studioId(memberId,'plan'));
  assert.notEqual(studioId(memberId,'plan'),studioId(memberId,'summary'));
});
test('delegated agents cannot exceed supervisor permissions or approval policy',()=>{
  const s=agent(supervisorId,{tools:['read','write','worker_x'],sources:['shared'],connections:['shared'],
    approvalMode:'ask',workerBindings:{worker_x:{db:'a'}}});
  const m=agent(memberId,{tools:['read','write','other','worker_x'],sources:['shared','private'],connections:['private','shared'],
    workspaceAccess:true,approvalMode:'always',workerBindings:{worker_x:{db:'b'}}});
  const task={role:'member',agentVersion:2,supervisorVersion:2};
  const result=restrictedAgent(m,s,task).data;
  assert.deepEqual(result.tools,['read','write']);
  assert.deepEqual(result.sources,['shared']);
  assert.deepEqual(result.connections,['shared']);
  assert.equal(result.workspaceAccess,false);
  assert.equal(result.approvalMode,'ask');
  assert.deepEqual(restrictedAgent(s,s,{...task,role:'plan'}).data.tools,[]);
  assert.throws(()=>restrictedAgent(m,{...s,version:3},task),{code:'agent_changed'});
});
test('browser configuration and sites fail closed',()=>{
  assert.equal(browserConfiguration({}),null);
  assert.equal(browserConfiguration({AGENTS_BROWSER_RUNNER_URL:'http://example.com',AGENTS_BROWSER_RUNNER_SECRET:'x'.repeat(32)}),null);
  assert.ok(browserConfiguration({AGENTS_BROWSER_RUNNER_URL:'http://127.0.0.1:8040',AGENTS_BROWSER_RUNNER_SECRET:'x'.repeat(32)}));
  for (const url of ['http://example.com','https://user:pass@example.com','https://127.0.0.1','file:///etc/passwd','https://example.com:8443'])
    assert.throws(()=>browserOrigin(url),{code:'invalid_browser_site'});
  assert.equal(browserOrigin('https://example.com/path?token=hidden'),'https://example.com');
});
