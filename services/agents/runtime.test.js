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

test('model-list rate limits use the usage-limit message',async()=>{
  const api=runtime(async()=>new Response('',{status:429}));
  await assert.rejects(api.models(principal),{code:'budget_exhausted',status:429});
});
