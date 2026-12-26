import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRuntime } from './runtime.js';

const principal={workspace:'workspace-id',user:'user-id'};
function runtime(fetchImpl) {
  return makeRuntime({
    store:{async activeChatgpt(){return 'connection-id';}},
    oauth:{async credentials(_principal,id){assert.equal(id,'connection-id'); return {token:'private-access-token'};}},
    fetchImpl
  });
}

test('model catalog reads the standard OpenAI data list and uses model IDs as labels',async()=>{
  let request;
  const api=runtime(async(url,init)=>{
    request={url,init};
    return Response.json({object:'list',data:[
      {id:'gpt-6'},
      {id:'gpt-4.1',display_name:'GPT-4.1'},
      {id:'gpt-6'},
      {object:'model',owned_by:'openai'},
    ]});
  });

  assert.deepEqual(await api.models(principal),[
    {id:'gpt-6',name:'gpt-6'},
    {id:'gpt-4.1',name:'GPT-4.1'},
  ]);
  assert.equal(request.url,'https://api.openai.com/v1/models');
  assert.equal(request.init.headers.authorization,'Bearer private-access-token');
});

test('model catalog keeps compatibility with the legacy ChatGPT model shape',async()=>{
  const api=runtime(async()=>Response.json({models:[
    {slug:'visible-model',display_name:'Visible model',visibility:'list'},
    {slug:'hidden-model',display_name:'Hidden model',visibility:'private'},
  ]}));

  assert.deepEqual(await api.models(principal),[
    {id:'visible-model',name:'Visible model'},
  ]);
});

test('malformed model catalog is reported as unavailable',async()=>{
  const api=runtime(async()=>Response.json({items:[]}));
  await assert.rejects(api.models(principal),{code:'model_unavailable',status:502});
});

test('rejected model-list credentials ask the user to reconnect',async()=>{
  const api=runtime(async()=>new Response('',{status:401}));
  await assert.rejects(api.models(principal),{code:'provider_reconnect',status:401});
});

test('model-list rate limits are distinguished from provider quota exhaustion',async()=>{
  const api=runtime(async()=>new Response('',{status:429}));
  await assert.rejects(api.models(principal),{code:'provider_rate_limited',status:429});
});

test('provider quota errors identify the connected model account',async()=>{
  const api=runtime(async()=>Response.json({error:{code:'insufficient_quota'}},{status:429}));
  await assert.rejects(api.models(principal),{code:'provider_quota_exhausted',status:429});
});

test('model context errors explain the provider context limit',async()=>{
  const api=makeRuntime({
    pool:{async query(){return {rowCount:1,rows:[]};}},
    store:{async activeChatgpt(){return 'connection-id';}},
    oauth:{async credentials(){return {token:'private-access-token'};}},
    auth:{async workspace(){}},
    fetchImpl:async url=>url.endsWith('/models') ? Response.json({data:[{id:'gpt-4.1'}]})
      : Response.json({error:{code:'context_length_exceeded'}},{status:400}),
  });
  await assert.rejects(api.generateContent(principal,{model:'gpt-4.1',prompt:'hello',signal:new AbortController().signal}),
    {code:'context_too_large',status:413});
});

test('agent usage is recorded without daily or monthly request caps',async()=>{
  const statements=[];
  let recorded=0;
  const api=makeRuntime({
    pool:{async query(sql,args){statements.push(sql); if(sql.includes('INSERT INTO hambaft_agents.usage_days')) recorded++;
      return {rowCount:1,rows:[]};}},
    store:{async activeChatgpt(){return 'connection-id';},async list(){return [{data:{dailyRequests:1,monthlyRequests:1}}];}},
    oauth:{async credentials(){return {token:'private-access-token'};}},
    auth:{async workspace(){return 'authorized-workspace';}},
    fetchImpl:async url=>{
      if(url.endsWith('/models')) return Response.json({data:[{id:'gpt-4.1'}]});
      return Response.json({status:'completed',output_text:'ok',usage:{total_tokens:3,input_tokens:2,output_tokens:1}});
    },
  });
  for(let i=0;i<2;i++) await api.generateContent(principal,{model:'gpt-4.1',prompt:'hello',
    signal:new AbortController().signal});
  assert.equal(recorded,2);
  assert.equal(statements.some(sql=>sql.includes('sum(requests)')),false);
  assert.equal(statements.some(sql=>sql.includes('WHERE hambaft_agents.usage_days.requests<')),false);
});

test('worker draft generation uses the active AI account and sends its model and instructions',async()=>{
  const requests=[];
  const account={token:'connected-account-token'};
  const pool={
    async connect(){
      return {async query(sql){
        if(sql.includes('sum(requests)')) return {rows:[{n:0}]};
        if(sql.includes('INSERT INTO hambaft_agents.usage_days')) return {rowCount:1};
        return {rows:[]};
      },release(){}};
    },
    async query(){return {rows:[],rowCount:1};},
  };
  const api=makeRuntime({pool,store:{async activeChatgpt(){return 'connected-account';},async list(){return []; }},
    oauth:{async credentials(_principal,id){assert.equal(id,'connected-account');return account;}},
    auth:{async workspace(){return 'authorized-workspace';}},
    fetchImpl:async(url,init={})=>{
      requests.push({url,init});
      if(url.endsWith('/models')) return Response.json({data:[{id:'gpt-4.1'}]});
      return Response.json({status:'completed',output_text:'{"manifest":{},"files":{}}',usage:{total_tokens:12}});
    }});

  const result=await api.generateContent(principal,{model:'gpt-4.1',prompt:'یک بلوک فارسی بساز',
    instructions:'فقط بستهٔ معتبر برگردان',signal:new AbortController().signal});
  assert.equal(result,'{"manifest":{},"files":{}}');
  const request=JSON.parse(requests[1].init.body);
  assert.equal(requests[1].init.headers.authorization,'Bearer connected-account-token');
  assert.equal(request.model,'gpt-4.1');
  assert.equal(request.store,false);
  assert.equal(request.instructions,'فقط بستهٔ معتبر برگردان');
  assert.equal(request.input[0].content[0].text,'یک بلوک فارسی بساز');
});

test('worker generation accepts a bounded per-call model deadline',async()=>{
  const api=makeRuntime({
    pool:{async query(){return {rowCount:1,rows:[]};}},
    store:{async activeChatgpt(){return 'connection-id';}},
    oauth:{async credentials(){return {token:'private-access-token'};}},
    auth:{async workspace(){}},
    fetchImpl:async(url,init={})=>{
      if(url.endsWith('/models')) return Response.json({data:[{id:'gpt-4.1'}]});
      return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true}));
    },
  });
  await assert.rejects(api.generateContent(principal,{model:'gpt-4.1',prompt:'hello',
    signal:new AbortController().signal,timeoutMs:5}),error=>error.name==='TimeoutError');
});
