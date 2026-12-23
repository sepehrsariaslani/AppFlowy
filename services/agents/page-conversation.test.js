import test from 'node:test';
import assert from 'node:assert/strict';

import { pageConversationInstructions, parsePageConversation } from './page-conversation.js';
import { Store } from './store.js';
import { validateObject } from './security.js';
import { makeRuntime } from './runtime.js';

const pkg={manifest:{name:'Sales',kind:'customPage',entry:'index.tsx',placements:['page'],databases:{}},
  files:{'index.tsx':'export default function Page() {}'}};

test('page conversations support clarification and validated page drafts',()=>{
  assert.deepEqual(parsePageConversation('{"message":"Which database?"}'),{message:'Which database?'});
  const result=parsePageConversation(JSON.stringify({message:'The page is ready.',package:pkg}));

  assert.equal(result.package.manifest.kind,'customPage');
  assert.equal(result.package.files['index.tsx'],pkg.files['index.tsx']);
  assert.match(pageConversationInstructions(),/clarification/);
});

test('rejects invalid packages, missing messages and source code in messages',()=>{
  for (const value of [{}, {message:''}, {message:'```js\ncode\n```'},
    {message:'Ready',package:{...pkg,manifest:{...pkg.manifest,kind:'customBlock'}}},
    {message:'Ready',package:{...pkg,manifest:{...pkg.manifest,placements:['block']}}}]) {
    assert.throws(()=>parsePageConversation(JSON.stringify(value)),{code:'invalid_output'});
  }
});

test('a repeated page request returns the same run and rejects changed input',async()=>{
  const rows=new Map(), events=[];
  const client={
    async query(sql,args) {
      if (sql.startsWith('SELECT 1')) return {rowCount:0,rows:[]};
      if (sql.startsWith('INSERT INTO hambaft_agents.runs')) {
        const [id,workspace,user,chat,,data]=args;
        if (rows.has(id)) return {rowCount:0,rows:[]};
        rows.set(id,{workspace,user,chat,data,status:'queued'});
        return {rowCount:1,rows:[{id}]};
      }
      if (sql.startsWith('SELECT status,data')) {
        const [id,workspace,user,chat]=args, row=rows.get(id);
        return {rows:row && row.workspace===workspace && row.user===user && row.chat===chat ? [row] : []};
      }
      if (sql.startsWith('INSERT INTO hambaft_agents.events')) events.push(args);
      return {rowCount:1,rows:[]};
    },
    release() {},
  };
  const store=new Store({connect:async()=>client});
  const p={workspace:'workspace',user:'user'};
  const input={chatId:'chat',prompt:'Build',model:'model',requestId:'11111111-1111-4111-8111-111111111111',requestHash:'one'};

  const first=await store.createRun(p,input), second=await store.createRun(p,input);

  assert.deepEqual(first,second);
  assert.equal(events.length,1);
  await assert.rejects(store.createRun(p,{...input,requestHash:'two'}),{code:'request_conflict'});
  await assert.rejects(store.createRun({...p,user:'another'},input),{code:'request_conflict'});
});

test('page conversations retain their page scope and cannot be read as regular chats',async()=>{
  const pageId='11111111-1111-4111-8111-111111111111';
  const data=validateObject('chat',{name:'صفحه',workspaceAccess:false,pageBuilderId:pageId});
  assert.equal(data.pageBuilderId,pageId);
  const store=new Store({async query(sql){
    if (sql.includes('FROM hambaft_agents.objects') && sql.includes('kind=$3 AND id=$4'))
      return {rows:[{id:pageId,data}]};
    throw new Error('Unexpected query: '+sql);
  }});
  await assert.rejects(store.chatTranscript({},pageId),{code:'not_found'});
  await assert.rejects(store.renameChat({},pageId,'نام دیگر'),{code:'not_found'});
});

test('page runs validate results and expose only the message in events',async()=>{
  for (const valid of [true,false]) {
    const events=[], transitions=[], requests=[];
    const client={async query(sql){
      if (sql.startsWith('SELECT coalesce(sum(requests)')) return {rows:[{n:'0'}]};
      return {rows:[{requests:1}],rowCount:1};
    },release(){}};
    const pool={async connect(){return client;},async query(){return {rows:[],rowCount:1};}};
    const store={async list(){return [];},async active(){return true;},
      async event(_id,event){events.push(event);},
      async transition(_id,_from,status){transitions.push(status);return true;}};
    const runtime=makeRuntime({pool,store,auth:{async workspace(){}},oauth:{},integrations:{async catalog(){return []; }},
      authorizeWorkerDraft:async()=>{},codex:{async isActive(){return true;},async turn(_p,input){
        requests.push(input);
        const text=valid ? JSON.stringify({message:'صفحه آماده است',package:pkg}) : 'invalid';
        await input.onDelta(text);
        return {text};
      }}});
    await runtime.run({id:'run',chat_id:'chat',agent_id:null,created_at:'2026-12-17T10:00:00Z',data:{
      principal:{workspace:'workspace',user:'user'},prompt:'ساخت صفحه',model:'model',history:[],steps:0,
      workerDraft:{pageId:'page',conversation:true},
    }});
    assert.deepEqual(requests[0].tools,[]);
    assert.equal(events.some(event=>event.type==='delta'),false);
    assert.deepEqual(transitions,[valid ? 'completed' : 'failed']);
    if (valid) assert.equal(events.find(event=>event.type==='completed').text,'صفحه آماده است');
    else assert.ok(events.some(event=>event.type==='error' && event.code==='invalid_output'));
  }
});

test('component conversations validate the requested view and row placement',()=>{
  const view={...pkg,manifest:{...pkg.manifest,kind:'customView',placements:['row'],databases:{source:'read'}}};
  assert.match(pageConversationInstructions('customView','row'),/customView/);
  const expected={kind:'customView',placement:'row'};
  const parsed=parsePageConversation(JSON.stringify({message:'نمای آماده',package:view}),expected).package;
  assert.equal(parsed.manifest.kind,'customView');
  assert.deepEqual(parsed.manifest.databases,{source:'read'});
  assert.deepEqual(parsed.files,view.files);
  assert.throws(()=>parsePageConversation(JSON.stringify({message:'Ready',package:view}),
    {kind:'customView',placement:'view'}),{code:'invalid_output'});
  assert.deepEqual(parsePageConversation('{"message":"کدام پایگاه؟"}',expected),{message:'کدام پایگاه؟'});
});

test('clarification choices are bounded and cannot include a package or code',()=>{
  const expected={message:'یک گزینه را انتخاب کنید',questions:[{question:'نوع نمایش؟',options:['جدول','کارت']}]};
  assert.deepEqual(parsePageConversation(JSON.stringify(expected)),expected);
  assert.match(pageConversationInstructions(),/questions/);
  for (const value of [
    {...expected,package:pkg},
    {...expected,questions:[{question:'نوع؟',options:['جدول','جدول']}]},
    {...expected,questions:[{question:'```code',options:['A','B']}]},
    {...expected,questions:[]},
    {...expected,questions:[{question:'نوع؟',options:['A']}]},
  ]) assert.throws(()=>parsePageConversation(JSON.stringify(value)),{code:'invalid_output'});
});
