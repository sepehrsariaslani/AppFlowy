import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { vault, validateObject, Problem } from './security.js';
import { actionHash, normalizeChatTitle, sse, matchSkills, scopeTool } from './runtime.js';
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
test('agent definitions default to restricted access and discard obsolete step limits',()=>{
  const agent=validateObject('agent',{name:' test ',instructions:'task',maxSteps:1000});
  assert.equal(agent.name,'test'); assert.equal(agent.workspaceAccess,false);
  assert.equal(agent.approvalMode,'ask');
  assert.equal(Object.hasOwn(agent,'maxSteps'),false); assert.equal(Object.hasOwn(agent,'maxStepsVersion'),false);
  assert.equal(agent.autoSkills,false);
  assert.deepEqual(agent.tools,[]); assert.throws(()=>validateObject('agent',{name:''}),Problem);
  assert.equal(validateObject('agent',{name:'Always',approvalMode:'always'}).approvalMode,'always');
  assert.deepEqual(validateObject('chat',{name:'Chat'}),{name:'Chat',agentId:null,workspaceAccess:true,approvalMode:'ask'});
  assert.equal(validateObject('chat',{name:'Restricted',workspaceAccess:false}).workspaceAccess,false);
  assert.equal(validateObject('chat',{name:'Chat',workspaceAccess:true,approvalMode:'run'}).approvalMode,'run');
  const tool=toolCatalog.find(t=>t.name==='read_page');
  assert.throws(()=>validateArgs(tool,{page_id:'../secret'}));
  assert.throws(()=>validateArgs(tool,{page_id:randomUUID(),extra:'x'}));
});
test('automatic chat titles are clean, bounded, and keep the model language',()=>{
  assert.equal(normalizeChatTitle('  عنوان: «برنامه‌ریزی سفر به شیراز»\n'), 'برنامه‌ریزی سفر به شیراز');
  assert.equal(Array.from(normalizeChatTitle('عنوان: '+'الف'.repeat(100))).length,72);
  assert.equal(normalizeChatTitle({}), '');
});
test('agent settings preserve model and shared context without request caps',()=>{
  const settings=validateObject('settings',{name:'Agent preferences',dailyRequests:12,monthlyRequests:340,defaultModel:'gpt-model',workspaceContext:'Team task workflow'});
  assert.equal(settings.defaultModel,'gpt-model');
  assert.equal(settings.workspaceContext,'Team task workflow');
  assert.equal(Object.hasOwn(settings,'dailyRequests'),false);
  assert.equal(Object.hasOwn(settings,'monthlyRequests'),false);
  assert.equal(validateObject('settings',{name:'Agent preferences'}).defaultModel,'');
  assert.equal(validateObject('settings',{name:'Agent preferences'}).workspaceContext,'');
  assert.throws(()=>validateObject('settings',{name:'Agent preferences',defaultModel:'m'.repeat(101)}),Problem);
  assert.throws(()=>validateObject('settings',{name:'Agent preferences',workspaceContext:'c'.repeat(8001)}),Problem);
});
test('workspace-wide data tools require workspace access or an explicitly scoped object',()=>{
  const workspaceId=randomUUID(),chatId=randomUUID(),databaseId=randomUUID();
  const agent={data:{workspaceAccess:false,sources:[workspaceId,databaseId,chatId]}};
  const pageTool=toolCatalog.find(t=>t.name==='create_page');
  const databaseTool=toolCatalog.find(t=>t.name==='update_database_row');
  const chatTool=toolCatalog.find(t=>t.name==='read_chat');

  assert.throws(()=>scopeTool(toolCatalog.find(t=>t.name==='list_chats'),{offset:'0',limit:'50'},agent),e=>e.code==='source_denied');
  assert.doesNotThrow(()=>scopeTool(pageTool,{parent_id:workspaceId,name:'New page',body:'Text'},agent));
  assert.doesNotThrow(()=>scopeTool(databaseTool,{database_id:databaseId,row_id:randomUUID(),cells_json:'{}'},agent));
  assert.doesNotThrow(()=>scopeTool(chatTool,{chat_id:chatId,offset:'0',limit:'40'},agent));
  assert.doesNotThrow(()=>scopeTool(toolCatalog.find(t=>t.name==='list_chats'),{offset:'0',limit:'50'},
    {data:{workspaceAccess:true,sources:[]}}));
});
test('database create and edit tools are approval-gated and accept native field IDs',()=>{
  const tool=toolCatalog.find(t=>t.name==='update_database_field');
  assert.equal(tool.write,true);
  assert.doesNotThrow(()=>validateArgs(tool,{database_id:randomUUID(),field_id:'field_7a',changes_json:'{"name":"Title"}'}));
  assert.throws(()=>validateArgs(tool,{database_id:randomUUID(),field_id:'../unsafe',changes_json:'{}'}),Problem);
  for (const name of ['create_database','create_database_field','create_database_row','update_database_row','rename_chat']) {
    assert.equal(toolCatalog.find(t=>t.name===name)?.write,true,name+' should require approval');
  }
});
test('in-product AI print template tools stay database-scoped and use revisioned Agent storage',async()=>{
  const workspace=randomUUID(),user=randomUUID(),database=randomUUID(),templateId='invoice_1',calls=[];
  const principal={workspace,user},auth={async workspace(){return 'workspace-token';},async cloud(){throw new Error('unexpected Cloud call');}};
  const workers={async handle(p,route,method,input){calls.push({p,route,method,input});return {id:templateId,revision:1};}};
  const template={basePdf:'A4',schemas:[[{name:'title',type:'text',position:{x:10,y:10},width:80,height:12,appflowyFieldId:'field-title'}]]};
  const agent={data:{workspaceAccess:false,sources:[database]}};
  for (const name of ['print_template_list','print_template_get','print_template_create','print_template_update','print_template_delete']) {
    const tool=toolCatalog.find(item=>item.name===name);
    assert.ok(tool,name+' is in the Agent catalog');
    assert.equal(tool.write,name.endsWith('create')||name.endsWith('update')||name.endsWith('delete'));
  }
  assert.doesNotThrow(()=>scopeTool(toolCatalog.find(item=>item.name==='print_template_create'),
    {database_id:database,name:'فاکتور',template_json:JSON.stringify(template)},agent));
  assert.throws(()=>scopeTool(toolCatalog.find(item=>item.name==='print_template_create'),
    {database_id:randomUUID(),name:'فاکتور',template_json:JSON.stringify(template)},agent),error=>error.code==='source_denied');
  await executeTool('print_template_list',{database_id:database},principal,auth,{},workers,'run-id');
  await executeTool('print_template_get',{database_id:database,template_id:templateId},principal,auth,{},workers,'run-id');
  const createArgs={database_id:database,name:'فاکتور',template_json:JSON.stringify(template)};
  await executeTool('print_template_create',createArgs,principal,auth,{},workers,'run-id');
  await executeTool('print_template_create',createArgs,principal,auth,{},workers,'run-id');
  await executeTool('print_template_update',{database_id:database,template_id:templateId,expected_revision:'1',
    changes_json:JSON.stringify({name:'فاکتور فروش'})},principal,auth,{},workers,'run-id');
  await assert.rejects(executeTool('print_template_delete',{database_id:database,template_id:templateId,
    expected_revision:'1',confirm:'false'},principal,auth,{},workers,'run-id'),error=>error.code==='confirmation_required');
  await executeTool('print_template_delete',{database_id:database,template_id:templateId,expected_revision:'1',confirm:'true'},
    principal,auth,{},workers,'run-id');
  assert.deepEqual(calls.map(call=>[call.route,call.method]),[
    [['print-templates',database],'GET'],[['print-templates',database,templateId],'GET'],
    [['print-templates',database],'POST'],[['print-templates',database],'POST'],
    [['print-templates',database,templateId],'PUT'],[['print-templates',database,templateId],'DELETE'],
  ]);
  assert.equal(calls[2].input.idempotencyKey,calls[3].input.idempotencyKey);
  assert.deepEqual(calls[2].input.template,template);
  assert.equal(calls[4].input.expectedRevision,1);
  assert.equal(calls[5].input.confirm,true);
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
  const placement=await other.authenticatePlacement('Bearer '+token,workspace);
  assert.equal(placement.user,user);
  assert.equal(placement.placementOnly,true);
  await assert.rejects(auth.authenticatePlacement('Bearer '+token,workspace),e=>e.code==='session_expired');
});
