import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRuntime } from './runtime.js';
import { Problem } from './security.js';

const principal={workspace:'00000000-0000-4000-8000-000000000001',user:'00000000-0000-4000-8000-000000000002'};
const prompt='برای سفر سه‌روزه به شیراز برنامه‌ریزی کن';
const answer='یک برنامهٔ سه‌روزه با بازدید از حافظیه و باغ ارم.';
const title='سفر سه‌روزه به شیراز';

test('guidance supersedes an unapproved tool call and the replacement still requires approval',async()=>{
  const events=[],transitions=[],writes=[],turns=[],guidance=[];
  const chatId='00000000-0000-4000-8000-000000000033';
  const store={
    async list(){return [];},async active(){return true;},
    async steeringAfter(_id,version){return guidance.filter(m=>m.version>version);},
    async event(_id,e){events.push(e);},
    async transition(_id,_from,status,data){transitions.push({status,data:structuredClone(data)});return true;},
    async renameChat(...args){writes.push(args);return {};},
  };
  const runtime=makeRuntime({pool:makePool(),store,auth:{async workspace(){}},oauth:{},
    integrations:{async catalog(){return [];}},
    codex:{async isActive(){return true;},async turn(_p,input){
      turns.push(structuredClone(input.history));
      if (turns.length===1) guidance.push({version:1,messageId:'message-1',text:'نام دیگری انتخاب کن'});
      return {call:{type:'function_call',name:'rename_chat',call_id:'call-'+turns.length,
        arguments:JSON.stringify({chat_id:chatId,name:'Name '+turns.length})}};
    }}});
  await runtime.run({id:'run-id',chat_id:chatId,agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',workspaceAccess:true,approvalMode:'ask',history:[],steps:0,
  }});
  assert.equal(writes.length,0);
  assert.equal(transitions.at(-1).status,'approval');
  assert.equal(transitions.at(-1).data.pending.args.name,'Name 2');
  assert.ok(turns[1].some(x=>x.type==='function_call_output' && x.call_id==='call-1' && x.output.includes('superseded')));
  assert.ok(turns[1].some(x=>x.role==='user' && String(x.content).includes('نام دیگری')));
  assert.equal(events.filter(e=>e.type==='steering_applied').length,1);
});

test('guidance arriving during finalization causes another turn in the same run',async()=>{
  const events=[],guidance=[],turns=[];
  let completions=0;
  const store={async list(){return [];},async active(){return true;},
    async steeringAfter(_id,version){return guidance.filter(m=>m.version>version);},
    async event(_id,e){events.push(e);},
    async transition(_id,_from,status){
      if (status==='completed' && completions++===0) {
        guidance.push({version:1,messageId:'message-1',text:'Use a shorter route'});return false;
      }
      return true;
    }};
  const runtime=makeRuntime({pool:makePool(),store,auth:{async workspace(){}},oauth:{},
    integrations:{async catalog(){return [];}},
    codex:{async isActive(){return true;},async turn(_p,input){
      turns.push({history:structuredClone(input.history)});return {text:turns.length===1 ? 'First' : 'Short route'};
    }}});
  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',history:[],steps:0,
  }});
  assert.equal(turns.length,2);
  assert.ok(turns[1].history.some(x=>x.role==='user' && String(x.content).includes('shorter route')));
  assert.equal(events.filter(e=>e.type==='completed').length,1);
  assert.match(events.find(e=>e.type==='completed').text,/Short route/);
  assert.match(events.find(e=>e.type==='completed').text,/مجوزها و تأییدهای لازم/);
});

function streamedAnswer() {
  const events=[
    {type:'response.output_text.delta',delta:answer},
    {type:'response.completed',response:{status:'completed',output:[],usage:{total_tokens:12,input_tokens:8,output_tokens:4,
      input_tokens_details:{cached_tokens:2},output_tokens_details:{reasoning_tokens:1}}}},
  ];
  return new Response(events.map(event=>'data: '+JSON.stringify(event)+'\n\n').join(''));
}

function streamedFunctionCall(name,args,callId='function-call-id') {
  return new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',
    output:[{type:'function_call',name,arguments:JSON.stringify(args),call_id:callId}],usage:{total_tokens:4}}})+'\n\n');
}

function makePool() {
  const sql=[];
  const client={async query(statement){
    sql.push(statement);
    if (statement.startsWith('SELECT coalesce(sum(requests)')) return {rows:[{n:'0'}]};
    if (statement.startsWith('INSERT INTO hambaft_agents.usage_days')) return {rows:[{requests:1}],rowCount:1};
    return {rows:[],rowCount:1};
  },release(){}};
  return {sql,async connect(){return client;},async query(statement){
    sql.push(statement);
    if (statement.startsWith('SELECT data FROM hambaft_agents.runs')) return {rows:[]};
    return {rows:[],rowCount:1};
  }};
}

test('completes the answer and saves a model-generated title for a new chat',async()=>{
  const pool=makePool(),events=[],savedTitles=[],requests=[];
  const store={
    async activeChatgpt(){return 'connection-id';},
    async list(_principal,kind){return kind==='settings' ? [{data:{workspaceContext:'تیم ما وظایف محصول را در جدول کارها پیگیری می‌کند.'}}] : [];},
    async active(){return true;},
    async event(_id,event){events.push(event);},
    async transition(_id,_from,status){events.push({type:'transition',status});return true;},
    async autoTitle(_principal,_runId,value){savedTitles.push(value);return true;},
  };
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){}},oauth:{async credentials(){return {token:'access-token'};}},
    codex:{async isActive(){return false;}},integrations:{},
    fetchImpl:async(_url,init)=>{
      const request=JSON.parse(init.body);
      requests.push(request);
      return request.stream ? streamedAnswer() : Response.json({
        output:[{content:[{type:'output_text',text:title}]}],usage:{total_tokens:7},
      });
    },
  });

  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',history:[],steps:0,autoTitle:true,
  }});

  assert.equal(requests.length,2);
  assert.equal(requests[0].model,'selected-model');
  assert.equal(requests[1].model,'selected-model');
  assert.equal(requests[1].store,false);
  assert.equal(requests[1].stream,false);
  assert.match(requests[0].instructions,/هم‌بافت/);
  assert.match(requests[0].instructions,/مدیریت کارها/);
  assert.match(requests[0].instructions,/تیم ما وظایف محصول/);
  assert.equal(requests[1].input[0].content[0].text,prompt);
  assert.deepEqual(savedTitles,[{title,candidates:[prompt]}]);
  assert.deepEqual(events.filter(event=>event.type==='usage'),[
    {type:'usage',tokens:12,inputTokens:8,outputTokens:4,cachedInputTokens:2,reasoningTokens:1},
    {type:'usage',tokens:7},
  ]);
  assert.deepEqual(events.filter(event=>['title','completed','transition'].includes(event.type)).map(event=>event.type),[
    'title','transition','completed',
  ]);
  assert.ok(pool.sql.some(statement=>statement.includes('tokens=tokens+$3')));
});

test('agent runs continue past legacy daily and monthly request caps',async()=>{
  const pool=makePool(),events=[];
  let requests=0;
  const store={
    async activeChatgpt(){return 'connection-id';},
    async list(_principal,kind){return kind==='settings' ? [{data:{dailyRequests:1,monthlyRequests:1}}] : [];},
    async active(){return true;},
    async event(_id,event){events.push(event);},
    async transition(){return true;},
  };
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){}},oauth:{async credentials(){return {token:'access-token'};}},
    codex:{async isActive(){return false;}},integrations:{},
    fetchImpl:async()=>{requests++;return streamedAnswer();},
  });

  for (const id of ['run-one','run-two']) await runtime.run({id,chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',history:[],steps:0,
  }});

  assert.equal(requests,2);
  assert.equal(pool.sql.filter(statement=>statement.startsWith('INSERT INTO hambaft_agents.usage_days')).length,2);
  assert.equal(pool.sql.some(statement=>statement.includes('sum(requests)')),false);
  assert.equal(pool.sql.some(statement=>statement.includes('usage_days.requests<')),false);
});

test('OAuth Responses requests expose workspace tools as callable functions and execute read calls',async()=>{
  const pool=makePool(),events=[],requests=[],cloudCalls=[];
  const store={
    async activeChatgpt(){return 'connection-id';},async list(){return [];},async active(){return true;},
    async event(_id,event){events.push(event);},async transition(_id,_from,status){events.push({type:'transition',status});return true;},
  };
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){return 'workspace-token';},async cloud(path){cloudCalls.push(path);return []; }},
    oauth:{async credentials(){return {token:'access-token'};}},
    codex:{async isActive(){return false;}},integrations:{},
    fetchImpl:async(_url,init)=>{
      const request=JSON.parse(init.body); requests.push(request);
      if (request.stream && requests.length===1) return streamedFunctionCall('list_databases',{});
      if (request.stream) return streamedAnswer();
      throw new Error('chat title generation should be disabled in this test');
    },
  });

  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt:'پایگاه‌های کاری موجود را بررسی کن',model:'selected-model',workspaceAccess:true,history:[],steps:0,
  }});

  const tools=requests[0].tools;
  assert.ok(tools.some(tool=>tool.name==='create_database'));
  assert.ok(tools.some(tool=>tool.name==='search_pages'));
  assert.ok(tools.some(tool=>tool.name==='print_template_create'));
  assert.match(requests[0].instructions,/appflowyFieldId/);
  assert.ok(tools.every(tool=>tool.type==='function' && !Array.isArray(tool.tools)));
  assert.match(requests[0].instructions,/پاسخ کلی دربارهٔ کارهایی که می‌توانید انجام دهید کافی نیست/);
  assert.deepEqual(cloudCalls,['/api/workspace/'+principal.workspace+'/database']);
  assert.ok(events.some(event=>event.type==='tool' && event.name==='list_databases'));
  assert.ok(events.some(event=>event.type==='tool_result' && event.name==='list_databases'));
  assert.ok(requests[1].input.some(item=>item.type==='function_call_output' && item.call_id==='function-call-id'));
  assert.ok(events.some(event=>event.type==='completed' && event.text===answer));
});

test('custom page agent runs recheck page access and expose no action tools',async()=>{
  const pool=makePool(),events=[],turns=[];
  const agent={id:'agent-id',version:1,data:{name:'Author',instructions:'Help the user',model:'selected-model',
    skills:[],connections:[],tools:['create_database'],sources:[],workspaceAccess:true,autoSkills:false,memoryEnabled:false}};
  const store={async get(){return agent;},async list(){return [];},async active(){return true;},
    async event(_id,event){events.push(event);},async transition(_id,_from,status){events.push({type:'transition',status});return true;}};
  let authorized=0;
  const runtime=makeRuntime({pool,store,auth:{async workspace(){}},oauth:{},
    authorizeWorkerDraft:async(_p,page)=>{assert.equal(page,'page-id');authorized++;},
    integrations:{async catalog(){return []; }},codex:{async isActive(){return true;},
      async turn(_principal,input){turns.push(input);return {text:answer};}}});
  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt:'Revise this',model:'selected-model',history:[],steps:0,
    workerDraft:{pageId:'page-id',package:{manifest:{name:'Previous'},files:{}}},
  }});
  assert.equal(authorized,1);
  assert.deepEqual(turns[0].tools,[]);
  assert.match(turns[0].instructions,/manifest\.kind must be exactly customPage/);
  assert.match(turns[0].history.at(-1).content,/Previous/);
  assert.ok(events.some(event=>event.type==='completed'));
});

test('a queued page draft run stops when page access has been revoked',async()=>{
  const events=[];
  let called=false;
  const store={async event(_id,event){events.push(event);},async active(){return true;},
    async transition(_id,_from,status){events.push({type:'transition',status});return true;}};
  const runtime=makeRuntime({pool:makePool(),store,auth:{async workspace(){}},oauth:{},integrations:{},
    authorizeWorkerDraft:async()=>{throw new Problem(403,'worker_denied');},
    codex:{async isActive(){called=true;return true;}}});
  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt:'Draft',model:'selected-model',history:[],steps:0,workerDraft:{pageId:'page-id',package:null},
  }});
  assert.equal(called,false);
  assert.ok(events.some(event=>event.type==='error' && event.code==='worker_denied'));
});

test('title generation failures never discard the completed assistant answer',async()=>{
  const pool=makePool(),events=[];
  const store={
    async activeChatgpt(){return 'connection-id';},async list(){return [];},async active(){return true;},
    async event(_id,event){events.push(event);},async transition(_id,_from,status){events.push({type:'transition',status});return true;},
    async autoTitle(){throw new Error('must not save a title after generation fails');},
  };
  const warn=console.warn;
  console.warn=()=>{};
  try {
    const runtime=makeRuntime({
      pool,store,auth:{async workspace(){}},oauth:{async credentials(){return {token:'access-token'};}},
      codex:{async isActive(){return false;}},integrations:{},
      fetchImpl:async(_url,init)=>JSON.parse(init.body).stream ? streamedAnswer() : new Response('',{status:503}),
    });
    await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
      principal,prompt,model:'selected-model',history:[],steps:0,autoTitle:true,
    }});
  } finally { console.warn=warn; }
  assert.ok(events.some(event=>event.type==='transition' && event.status==='completed'));
  assert.ok(events.some(event=>event.type==='completed' && event.text===answer));
});

test('uses the connected Codex account to name a chat without calling the Responses API',async()=>{
  const pool=makePool(),events=[],turns=[];
  const store={
    async list(){return [];},async active(){return true;},
    async event(_id,event){events.push(event);},async transition(_id,_from,status){events.push({type:'transition',status});return true;},
    async autoTitle(){return true;},
  };
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){}},oauth:{async credentials(){throw new Error('OAuth credentials should not be requested');}},
    codex:{async isActive(){return true;},async turn(_principal,input){
      turns.push(input);
      return {text:input.instructions.includes('Create a concise') ? title : answer};
    }},integrations:{},
    fetchImpl:async()=>{throw new Error('Responses API should not be called for Codex sessions');},
  });

  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',history:[],steps:0,autoTitle:true,
  }});

  assert.equal(turns.length,2);
  assert.equal(turns[1].model,'selected-model');
  assert.deepEqual(turns[1].tools,[]);
  assert.deepEqual(turns[1].history,[{role:'user',content:prompt}]);
  assert.ok(events.some(event=>event.type==='completed' && event.text===answer));
});

test('agent runs continue beyond the former 50-step cap until the model finishes',async()=>{
  const pool=makePool(),events=[];
  const agent={id:'agent-id',version:1,data:{
    name:'Long task',instructions:'Continue until done.',model:'selected-model',skills:[],connections:[],tools:['list_chats'],
    sources:[],workspaceAccess:true,autoSkills:false,memory:'',memoryEnabled:false,maxSteps:1,maxStepsVersion:2,
  }};
  const store={
    async get(_principal,kind){return kind==='agent' ? agent : null;},
    async list(){return [];},
    async active(){return true;},
    async event(_id,event){events.push(event);},
    async transition(_id,_from,status){events.push({type:'transition',status});return true;},
    async chats(){return [];},
  };
  let turns=0;
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){return 'workspace-token';}},oauth:{},
    codex:{
      async isActive(){return true;},
      async turn(){
        turns++;
        if (turns<=55) return {call:{type:'function_call',namespace:'hambast',name:'list_chats',
          arguments:JSON.stringify({offset:'0',limit:'1'}),call_id:'call-'+turns}};
        return {text:answer};
      },
    },
    integrations:{async catalog(){return []; }},
  });

  await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',history:[],steps:0,
  }});

  assert.equal(turns,56);
  assert.ok(events.some(event=>event.type==='completed' && event.text===answer));
  assert.ok(!events.some(event=>event.type==='error' && event.code==='step_limit'));
});

test('a chat with workspace access can read and edit allowed workspace data, with a one-run write grant',async()=>{
  const pool=makePool(),events=[],transitions=[],writes=[],chatId='00000000-0000-4000-8000-000000000033';
  const store={
    async list(){return [];},
    async active(){return true;},
    async event(_id,event){events.push(event);},
    async transition(_id,_from,status,data){transitions.push({status,data:structuredClone(data)});return true;},
    async renameChat(_principal,id,name){writes.push({id,name});return {id,name};},
  };
  let turns=0;
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){return 'workspace-token';}},oauth:{},integrations:{async catalog(){return []; }},
    codex:{async isActive(){return true;},async turn(_principal,args){
      assert.ok(args.tools.some(tool=>tool.name==='read_chat'));
      assert.ok(args.tools.some(tool=>tool.name==='database_fields'));
      turns++;
      if (turns<=2) return {call:{type:'function_call',name:'rename_chat',call_id:'call-'+turns,
        arguments:JSON.stringify({chat_id:chatId,name:'Updated '+turns})}};
      return {text:answer};
    }},
  });
  const row={id:'run-id',chat_id:chatId,agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',workspaceAccess:true,approvalMode:'ask',history:[],steps:0,
  }};

  await runtime.run(row);
  const approval=transitions.at(-1);
  assert.equal(approval.status,'approval');
  assert.equal(approval.data.pending.name,'rename_chat');
  assert.equal(writes.length,0);

  await runtime.run({...row,data:{...approval.data,decision:{digest:approval.data.pending.digest,approved:true,forRun:true}}});
  assert.deepEqual(writes.map(write=>write.name),['Updated 1','Updated 2']);
  assert.equal(transitions.at(-1).status,'completed');
  assert.ok(events.some(event=>event.type==='completed' && event.text===answer));
});

test('always-allow mode skips approval while preserving the workspace tool scope',async()=>{
  const pool=makePool(),transitions=[],writes=[];
  const store={
    async list(){return [];},
    async active(){return true;},
    async event(){},
    async transition(_id,_from,status){transitions.push(status);return true;},
    async renameChat(_principal,id,name){writes.push({id,name});return {id,name};},
  };
  const chatId='00000000-0000-4000-8000-000000000034';
  const runtime=makeRuntime({
    pool,store,auth:{async workspace(){return 'workspace-token';}},oauth:{},integrations:{async catalog(){return []; }},
    codex:{async isActive(){return true;},async turn(){
      if (!writes.length) return {call:{type:'function_call',name:'rename_chat',call_id:'call',
        arguments:JSON.stringify({chat_id:chatId,name:'Allowed'})}};
      return {text:answer};
    }},
  });

  await runtime.run({id:'run-id',chat_id:chatId,agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
    principal,prompt,model:'selected-model',workspaceAccess:true,approvalMode:'always',history:[],steps:0,
  }});

  assert.deepEqual(writes,[{id:chatId,name:'Allowed'}]);
  assert.ok(!transitions.includes('approval'));
  assert.equal(transitions.at(-1),'completed');
});

test('loads matching built-in guidance only when its required MCP tools are granted', async () => {
  const pool=makePool(), requests=[];
  const agent={id:'agent-id',version:1,data:{name:'Agent',instructions:'',skills:[],connections:['mcp'],
    tools:['mcp_search','mcp_describe','mcp_read','mcp_write'],
    sources:[],workspaceAccess:true,autoSkills:true,memoryEnabled:false}};
  const store={async get(_p,kind){return kind==='agent' ? agent : null;},async list(){return [];},
    async activeChatgpt(){return 'connection-id';},async active(){return true;},async event(){},async transition(){return true;}};
  const names=['get_database_schema','get_relation_schema','list_subtables','get_subtable_field',
    'create_subtable_field','set_subtable_relation','list_subtable_rows'];
  const run=async(available)=>{
    const runtime=makeRuntime({pool,store,auth:{async workspace(){}},oauth:{async credentials(){return {token:'access-token'};}},
      mcp:{async execute(){}},
      integrations:{async catalog(){return available.map((name,index)=>({name:'ext_'+index,remoteName:name,connection:'mcp',
        description:name,parameters:{type:'object',properties:{},required:[]},write:true}));}},
      codex:{async isActive(){return false;}},fetchImpl:async(_url,init)=>{requests.push(JSON.parse(init.body));return streamedAnswer();}});
    const data={principal,prompt:'طراحی زیرجدول برای محصولات',model:'test',history:[],steps:0};
    await runtime.run({id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',data});
    return data;
  };
  const withTools=await run(names);
  assert.match(requests.at(-1).instructions,/Skill ارتباط‌ها و زیرجدول‌ها/);
  assert.match(requests.at(-1).instructions,/When the user asks for a print layout/);
  assert.equal(withTools.builtinSkillVersions[0][0],'subtable-designer');
  const withoutTools=await run(names.slice(0,-1));
  assert.doesNotMatch(requests.at(-1).instructions,/Skill ارتباط‌ها و زیرجدول‌ها/);
  assert.deepEqual(withoutTools.builtinSkillVersions,[]);
});

test('worker tools require approval for the pinned version and reapprove changes on resume',async()=>{
  const id='11111111-1111-4111-8111-111111111111', name='worker_11111111111141118111111111111111';
  const database='22222222-2222-4222-8222-222222222222';
  const parameters={type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false};
  let version=1, turns=0;
  const transitions=[],events=[],executions=[];
  const agent={id:'agent-id',version:1,data:{name:'Agent',instructions:'Use the selected tool',model:'selected-model',
    skills:[],connections:[],tools:[name],sources:[database],workspaceAccess:false,approvalMode:'ask',
    workerBindings:{[name]:{customers:database}}}};
  const store={async get(){return agent;},async list(){return [];},async active(){return true;},
    async event(_id,event){events.push(event);},async transition(_id,_from,status,data){
      transitions.push({status,data:structuredClone(data)});return true;
    }};
  const runtime=makeRuntime({pool:makePool(),store,auth:{async workspace(){}},oauth:{},
    integrations:{async catalog(){return [];}},
    workers:{async toolCatalog(){return [{name,title:'Find customers',workerId:id,workerVersion:version,description:'Find customers',
      write:true,parameters,databases:{customers:'read'}}];},
    async executeAgentTool(_p,tool,args,bindings){executions.push({version:tool.workerVersion,args,bindings});return {count:1};}},
    codex:{async isActive(){return true;},async turn(_p,input){
      assert.ok(input.tools.some(tool=>tool.name===name));
      if (++turns===1) return {call:{type:'function_call',name,call_id:'call',arguments:'{"query":"Ada"}'}};
      return {text:answer};
    }}});
  const row={id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',
    data:{principal,prompt,history:[],steps:0}};
  await runtime.run(row);
  const first=transitions.at(-1);
  assert.equal(first.status,'approval'); assert.equal(executions.length,0);
  assert.equal(first.data.pending.title,'Find customers');
  version=2;
  await runtime.run({...row,data:{...first.data,decision:{digest:first.data.pending.digest,approved:true}}});
  const second=transitions.at(-1);
  assert.equal(second.status,'approval'); assert.notEqual(second.data.pending.digest,first.data.pending.digest);
  assert.equal(executions.length,0);
  await runtime.run({...row,data:{...second.data,decision:{digest:second.data.pending.digest,approved:true}}});
  assert.deepEqual(executions,[{version:2,args:{query:'Ada'},bindings:{customers:database}}]);
  assert.equal(transitions.at(-1).status,'completed');
  assert.ok(events.some(event=>event.type==='tool_result' && event.result==='{"count":1}'));
});

test('read-only worker tools execute without approval and are omitted when their sources are not allowed',async()=>{
  const name='worker_11111111111141118111111111111111',database='22222222-2222-4222-8222-222222222222';
  const parameters={type:'object',properties:{},required:[],additionalProperties:false};
  const agent={id:'agent-id',version:1,data:{name:'Agent',instructions:'Read',model:'selected-model',
    skills:[],connections:[],tools:[name],sources:[database],workspaceAccess:false,
    workerBindings:{[name]:{source:database}}}};
  let turns=0,executions=0;
  const transitions=[];
  const store={async get(){return agent;},async list(){return [];},async active(){return true;},async event(){},
    async transition(_id,_from,status){transitions.push(status);return true;}};
  const runtime=makeRuntime({pool:makePool(),store,auth:{async workspace(){}},oauth:{},integrations:{async catalog(){return [];}},
    workers:{async toolCatalog(){return [{name,workerId:'worker-id',workerVersion:1,description:'Read',
      write:false,parameters,databases:{source:'read'}}];},async executeAgentTool(){executions++;return 'ok';}},
    codex:{async isActive(){return true;},async turn(_p,input){
      if (++turns===1) { assert.ok(input.tools.some(tool=>tool.name===name));
        return {call:{type:'function_call',name,call_id:'read',arguments:'{}'}}; }
      if (turns===3) assert.ok(!input.tools.some(tool=>tool.name===name));
      return {text:answer};
    }}});
  const row={id:'run-id',chat_id:'chat-id',agent_id:'agent-id',created_at:'2026-12-17T10:00:00Z',
    data:{principal,prompt,history:[],steps:0}};
  await runtime.run(row);
  assert.equal(executions,1); assert.deepEqual(transitions,['completed']);
  agent.data.sources=[];
  await runtime.run({...row,data:{principal,prompt,history:[],steps:0}});
  assert.equal(executions,1); assert.deepEqual(transitions,['completed','completed']);
});
