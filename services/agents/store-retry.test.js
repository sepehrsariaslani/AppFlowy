import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.js';

const run='00000000-0000-4000-8000-000000000002';
const chat='00000000-0000-4000-8000-000000000001';
const principal={workspace:'workspace',user:'user'};

function fixture(status='failed',data={prompt:'دوباره امتحان کن',model:'model-1',effort:'low',attachments:[{name:'a.txt',mediaType:'text/plain',text:'فایل'}],history:[]}) {
  const queries=[];
  let inserted;
  const client={release(){},async query(sql,params) {
    queries.push([sql,params]);
    if (sql==='BEGIN' || sql==='COMMIT' || sql==='ROLLBACK') return {rows:[],rowCount:1};
    if (sql.startsWith('INSERT INTO hambaft_agents.runs')) { inserted=params[5]; return {rows:[],rowCount:1}; }
    if (sql.startsWith('INSERT INTO hambaft_agents.events')) return {rows:[],rowCount:1};
    return {rows:[],rowCount:1};
  }};
  const store=new Store({
    async query(sql,params) {
      queries.push([sql,params]);
      if (sql.startsWith('SELECT * FROM hambaft_agents.runs')) return {rows:[{
        id:run,chat_id:chat,agent_id:null,status,data,
      }]};
      return {rows:[],rowCount:1};
    },
    async connect() { return client; },
  });

  return {queries,store,getInserted:()=>inserted,status};
}

test('retry queues the original prompt and attachments for the same owner and chat',async()=>{
  const {store,getInserted,queries}=fixture();
  const result=await store.retryRun(principal,run,{model:'model-1',effort:'low'});

  assert.equal(result.status,'queued');
  assert.equal(getInserted().prompt,'دوباره امتحان کن');
  assert.deepEqual(getInserted().attachments,[{name:'a.txt',mediaType:'text/plain',text:'فایل'}]);
  assert.ok(queries.some(([sql,params])=>sql.startsWith('SELECT * FROM hambaft_agents.runs') && params[1]==='workspace' && params[2]==='user'));
  assert.ok(queries.some(([sql,params])=>sql.startsWith('INSERT INTO hambaft_agents.runs') && params[3]===chat));
});

test('retry refuses a run whose result may be uncertain or already completed',async()=>{
  for (const status of ['completed','uncertain','running']) {
    const {store}=fixture(status);

    await assert.rejects(store.retryRun(principal,run,{model:'model-1',effort:''}),{code:'retry_unavailable'});
  }
});

test('retry refuses a run after a side effect or any prior tool execution',async()=>{
  for (const data of [
    {prompt:'دوباره امتحان کن',sideEffects:true,history:[]},
    {prompt:'دوباره امتحان کن',history:[{type:'function_call_output',output:'{}'}]},
  ]) {
    const {store}=fixture('failed',data);

    await assert.rejects(store.retryRun(principal,run,{model:'model-1',effort:''}),{code:'retry_unavailable'});
  }
});
