import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { deleteMemory, listMemories, memoryInstructions, memorySources, saveMemory } from './agent-memory.js';
import { Problem } from './security.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('approved memory stays bound to its owner, agent and accessible source', {skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url}), store=new Store(pool);
  const p={workspace:randomUUID(),user:randomUUID()}, other={...p,user:randomUUID()};
  const agent=randomUUID(), otherAgent=randomUUID(), chat=randomUUID(), blockedChat=randomUUID();
  const run=randomUUID(), blocked=randomUUID(), task=randomUUID();
  let denied=false;
  store.authorizeChatScopes=async(_,id)=>{ if (denied && id===chat || id===blockedChat) throw new Problem(403,'access_denied'); };
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    for (const [id,kind] of [[agent,'agent'],[otherAgent,'agent'],[chat,'chat'],[blockedChat,'chat']])
      await pool.query('INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,$4,$5)',
        [id,p.workspace,p.user,kind,{name:kind}]);
    for (const [id,chatId,data] of [[run,chat,{}],[blocked,blockedChat,{}],[task,chat,{workspaceTask:{}}]])
      await pool.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data) VALUES($1,$2,$3,$4,$5,'completed',$6)",
        [id,p.workspace,p.user,chatId,agent,{prompt:'Question',result:'Answer',...data}]);
    assert.deepEqual((await memorySources(store,p,agent)).sources.map(s=>s.id),[run]);
    await assert.rejects(memorySources(store,other,agent),{status:404});
    await assert.rejects(saveMemory(store,p,otherAgent,{sourceRunId:run,text:'note',approved:true}),{status:404});
    await assert.rejects(saveMemory(store,p,agent,{sourceRunId:run,text:'note'}),{status:400});
    await assert.rejects(saveMemory(store,p,agent,{sourceRunId:blocked,text:'note',approved:true}),{status:403});
    await assert.rejects(saveMemory(store,p,agent,{sourceRunId:task,text:'note',approved:true}),{status:404});
    const {id}=await saveMemory(store,p,agent,{sourceRunId:run,text:'Approved note',approved:true});
    await assert.rejects(saveMemory(store,p,agent,{sourceRunId:run,text:'duplicate',approved:true}),{status:409});
    assert.match(await memoryInstructions(store,p,agent),/Approved note/);
    await assert.rejects(saveMemory(store,p,agent,{text:'changed',approved:true,version:2},id),{status:409});
    await saveMemory(store,p,agent,{text:'Changed note',approved:true,version:1},id);
    denied=true;
    assert.deepEqual(await listMemories(store,p,agent),[{id,version:2,unavailable:true}]);
    assert.equal(await memoryInstructions(store,p,agent),'');
    await assert.rejects(saveMemory(store,p,agent,{text:'edit',approved:true,version:2},id),{status:403});
    await assert.rejects(deleteMemory(store,other,agent,id,{version:2}),{status:404});
    await deleteMemory(store,p,agent,id,{version:2});
    assert.deepEqual(await listMemories(store,p,agent),[]);
  } finally { await pool.end(); }
});
