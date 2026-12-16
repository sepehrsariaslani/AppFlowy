import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { vault, validateObject, Problem } from './security.js';
import { actionHash, sse, matchSkills } from './runtime.js';
import { toolCatalog, validateArgs, readDocument, executeTool } from './tools.js';
import { providerConfig } from './oauth.js';
import { allowedMcp } from './integrations.js';
import { makeAuth } from './auth.js';
import { signGoTrueToken } from '../local-mcp/oauth.js';

test('vault authenticates ciphertext and binds it to account and connection',()=>{
  const box=vault(randomBytes(32).toString('base64'));
  const encrypted=box.seal({token:'secret'},'owner:connection');
  assert.deepEqual(box.open(encrypted,'owner:connection'),{token:'secret'});
  assert.throws(()=>box.open(encrypted,'other:connection'));
  assert.throws(()=>box.open(encrypted.slice(0,-4),'owner:connection'));
  assert.throws(()=>vault('short'));
});
test('definitions default to restricted access and bound execution',()=>{
  const agent=validateObject('agent',{name:' test ',instructions:'task',maxSteps:1000});
  assert.equal(agent.name,'test'); assert.equal(agent.workspaceAccess,false); assert.equal(agent.maxSteps,20);
  assert.equal(agent.autoSkills,false);
  assert.deepEqual(agent.tools,[]); assert.throws(()=>validateObject('agent',{name:''}),Problem);
  const tool=toolCatalog.find(t=>t.name==='read_page');
  assert.throws(()=>validateArgs(tool,{page_id:'../secret'}));
  assert.throws(()=>validateArgs(tool,{page_id:randomUUID(),extra:'x'}));
});
test('agent settings preserve a bounded personal default model',()=>{
  const settings=validateObject('settings',{name:'Agent preferences',dailyRequests:12,monthlyRequests:340,defaultModel:'gpt-model'});
  assert.equal(settings.defaultModel,'gpt-model');
  assert.equal(settings.dailyRequests,12);
  assert.equal(settings.monthlyRequests,340);
  assert.equal(validateObject('settings',{name:'Agent preferences'}).defaultModel,'');
  assert.throws(()=>validateObject('settings',{name:'Agent preferences',defaultModel:'m'.repeat(101)}),Problem);
});
test('automatic skills match the task in Persian and English and remain bounded',()=>{
  const skills=['گزارش','Summary','Unrelated','Summary notes','Summary draft','Summary review'].map((name,i)=>({id:String(i),data:{name}}));
  assert.equal(matchSkills(skills,'گزارش تهیه کن')[0].data.name,'گزارش');
  assert.equal(matchSkills(skills,'Summary please').length,3);
  assert.deepEqual(matchSkills(skills,'nothing relevant'),[]);
});
test('approval binds exact arguments, connection and agent version',()=>{
  const t={name:'send',connection:'a',remoteName:'send'};
  assert.notEqual(actionHash(t,{to:'a'},1),actionHash(t,{to:'b'},1));
  assert.notEqual(actionHash(t,{to:'a'},1),actionHash(t,{to:'a'},2));
  assert.notEqual(actionHash(t,{to:'a'},1),actionHash({...t,connection:'b'},{to:'a'},1));
  assert.notEqual(actionHash({...t,endpoint:'https://one.test'},{to:'a'},1),actionHash({...t,endpoint:'https://two.test'},{to:'a'},1));
});
test('page reads use permission-checked document data and writes use Cloud block format',async()=>{
  const workspace=randomUUID(),id=randomUUID(),calls=[];
  const auth={workspace:async()=>'token',cloud:async(path,token,options)=>{
    calls.push({path,token,options});
    if (path.includes('/json?')) return {collab:{document:{text:'Hello'}}};
    return {view:{view_id:id}};
  }};
  const base='/api/workspace/'+workspace;
  assert.deepEqual((await readDocument(auth,base,id,'token')).collab,{document:{text:'Hello'}});
  assert.equal(calls[1].path,'/api/workspace/v1/'+workspace+'/collab/'+id+'/json?collab_type=0');
  await executeTool('append_text',{page_id:id,body:'One\nTwo'},{workspace},auth);
  assert.deepEqual(calls.at(-1).options.body.blocks.map(b=>b.data.delta[0].insert),['One','Two']);
});
test('SSE handles split frames and Unicode',async()=>{
  const bytes=Buffer.from('data: {"text":"سلام"}\r\n\r\ndata: [DONE]\n\n');
  async function* chunks(){for (let i=0;i<bytes.length;i+=3) yield bytes.subarray(i,i+3);}
  const events=[]; for await (const event of sse(chunks())) events.push(event);
  assert.deepEqual(events,[{text:'سلام'}]);
});
test('hosted subscription and external destinations require configuration',()=>{
  assert.throws(()=>providerConfig('chatgpt',{AGENTS_PUBLIC_ORIGIN:'https://example.test',AGENTS_CHATGPT_CLIENT_ID:'id'}),Problem);
  assert.throws(()=>providerConfig('chatgpt',{AGENTS_PUBLIC_ORIGIN:'http://evil.test',AGENTS_CHATGPT_CLIENT_ID:'id',AGENTS_CHATGPT_HOSTED_APPROVED:'true'}),Problem);
  assert.deepEqual(allowedMcp({AGENTS_MCP_SERVERS:JSON.stringify({bad:'http://localhost',ip:'https://127.0.0.1',ok:'https://example.com/mcp'})}),[['ok','https://example.com/mcp']]);
});
test('authentication rejects revoked sessions and non-members',async()=>{
  const user=randomUUID(),session=randomUUID(),workspace=randomUUID(),secret='test-secret';
  const token=signGoTrueToken({userId:user,sessionId:session,email:'test@example.com',secret});
  const auth=makeAuth({secret,cloudUrl:'http://cloud',pool:{query:async()=>({rowCount:0,rows:[]})},fetchImpl:async()=>{throw new Error('must not fetch');}});
  await assert.rejects(auth.authenticate('Bearer '+token,workspace),e=>e.code==='session_expired');
  const other=makeAuth({secret,cloudUrl:'http://cloud',pool:{query:async()=>({rowCount:1,rows:[{email:'test@example.com'}]})},
    fetchImpl:async()=>Response.json({code:0,data:[]})});
  await assert.rejects(other.authenticate('Bearer '+token,workspace),e=>e.code==='access_denied');
});
