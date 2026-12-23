import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRuntime } from './runtime.js';
import { Problem } from './security.js';

test('runtime uses only enabled, approved notes with a currently accessible source',async()=>{
  const principal={workspace:'00000000-0000-4000-8000-000000000001',user:'00000000-0000-4000-8000-000000000002'};
  const agentId='00000000-0000-4000-8000-000000000003', chatId='00000000-0000-4000-8000-000000000004';
  for (const [enabled,accessible] of [[true,true],[true,false],[false,true]]) {
    const requests=[],statuses=[],events=[];
    const pool={
      async query(){return {rows:[],rowCount:1};},
      async connect(){return {async query(sql) {
        if (sql.startsWith('SELECT coalesce(sum(requests)')) return {rows:[{n:'0'}]};
        if (sql.startsWith('INSERT INTO hambaft_agents.usage_days')) return {rows:[{requests:1}],rowCount:1};
        return {rows:[],rowCount:1};
      },release(){}};},
    };
    const agent={id:agentId,version:1,data:{name:'Agent',instructions:'',memory:'',memoryEnabled:enabled,
      workspaceAccess:false,allTools:false,skills:[],connections:[],tools:[]}};
    const store={pool,
      async get(){return agent;},async list(){return [];},async getMany(){return [];},async activeChatgpt(){return 'connection-id';},
      async authorizeChatScopes(){if (!accessible) throw new Problem(403,'access_denied');},
      async active(){return true;},async event(_id,event){events.push(event);},async transition(_id,_from,status){statuses.push(status);return true;},
    };
    pool.query=async sql=>{
      if (sql.includes('FROM hambaft_agents.agent_memories'))
        return {rows:[{id:'note',source_run_id:'00000000-0000-4000-8000-000000000005',text:'Approved memory',version:1}]};
      if (sql.includes('FROM hambaft_agents.runs r JOIN'))
        return {rows:[{id:'00000000-0000-4000-8000-000000000005',chat_id:chatId}]};
      return {rows:[],rowCount:1};
    };
    const runtime=makeRuntime({pool,store,auth:{async workspace(){}},
      oauth:{async credentials(){return {token:'test'};}},codex:{async isActive(){return false;}},integrations:{},
      fetchImpl:async(_url,init)=>{
        requests.push(JSON.parse(init.body));
        return new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',output:[],usage:{total_tokens:1}}})+'\n\n');
      },
    });
    await runtime.run({id:'run',chat_id:chatId,agent_id:agentId,created_at:'2026-12-17T10:00:00Z',
      data:{principal,prompt:'Question',model:'test-model',history:[],steps:0}});
    assert.ok(statuses.includes('completed'),JSON.stringify({statuses,events}));
    assert.equal(requests[0].instructions.includes('Approved memory'),enabled && accessible);
  }
});
