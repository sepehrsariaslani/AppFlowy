import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.js';

const workspace='00000000-0000-4000-8000-000000000001';
const user='00000000-0000-4000-8000-000000000002';
const chat='00000000-0000-4000-8000-000000000003';
const principal={workspace,user};

test('lists only chats owned by the signed-in workspace member',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    if (sql.startsWith('SELECT count(*) AS total FROM hambaft_agents.objects')) return {rows:[{total:'1'}]};
    return {rows:[{id:chat,name:'پژوهش',agent_id:null}]};
  }});

  assert.deepEqual(await store.chats(principal),{chats:[{id:chat,name:'پژوهش',agent_id:null}],next_offset:null});
  assert.match(calls[0][0],/workspace_id=\$1 AND owner_id=\$2 AND kind='chat'/);
  assert.deepEqual(calls[0][1],[workspace,user]);
  assert.match(calls[1][0],/workspace_id=\$1 AND owner_id=\$2 AND kind='chat'/);
  assert.deepEqual(calls[1][1],[workspace,user,50,0]);
  assert.match(calls[1][0],/LIMIT \$3 OFFSET \$4/);
});

test('reads a bounded chat transcript using owner and workspace scope',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    if (sql.startsWith('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects'))
      return {rows:[{id:chat,version:1,data:{name:'پژوهش'}}]};
    if (sql.startsWith('SELECT count(*) AS total FROM hambaft_agents.runs')) return {rows:[{total:'1'}]};
    if (sql.startsWith('SELECT id,status,created_at,data->>'))
      return {rows:[{id:'run-1',status:'completed',prompt:'سلام',response:'درود'}]};
    throw new Error('Unexpected query: '+sql);
  }});

  assert.deepEqual(await store.chatTranscript(principal,chat),{
    id:chat,name:'پژوهش',agent_id:null,
    messages:[{id:'run-1',status:'completed',prompt:'سلام',response:'درود'}],next_offset:null,
  });
  assert.deepEqual(calls.map(([,params])=>params),[[workspace,user,'chat',chat],[workspace,user,chat],[workspace,user,chat,40,0]]);
  assert.match(calls[2][0],/LIMIT \$4 OFFSET \$5/);
});
