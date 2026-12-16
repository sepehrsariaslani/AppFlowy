import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.js';

const chat='00000000-0000-4000-8000-000000000001';
const run='00000000-0000-4000-8000-000000000002';
const principal={workspace:'workspace',user:'user'};

function fixture(authorized) {
  const calls=[];
  const client={release(){calls.push(['release']);},async query(sql,params) {
    calls.push([sql,params]);
    if (sql.startsWith('SELECT data FROM')) return {rows:authorized ? [{data:{name:'Chat',agentId:null}}] : []};
    if (sql.startsWith('SELECT created_at::text')) return {rows:authorized ? [{created_at:'2026-01-02T00:00:00Z'}] : []};
    if (sql.includes('SELECT data,created_at')) return {rows:[{data:{prompt:'Before',result:'Answer'},created_at:'2026-01-01T00:00:00Z'}]};
    return {rows:[],rowCount:1};
  }};
  return {calls,store:new Store({connect:async()=>client})};
}

test('fork copies completed text in the owner scope and queues the new prompt atomically',async()=>{
  const {store,calls}=fixture(true);
  const result=await store.forkChat(principal,chat,run,{prompt:'Edited',model:'model',name:'Branch'});
  assert.ok(result.id && result.runId);
  assert.deepEqual(calls[1][1],[chat,'workspace','user']);
  assert.deepEqual(calls[2][1],[run,chat,'workspace','user']);
  assert.match(calls[3][0],/INSERT INTO .*objects/);
  const copied=calls.filter(([sql])=>sql?.startsWith('INSERT INTO hambaft_agents.runs'));
  assert.equal(copied[0][1][5].result,'Answer');
  assert.equal(copied[1][1][5].prompt,'Edited');
  assert.equal(calls.at(-2)[0],'COMMIT');
});

test('fork rejects an inaccessible source and rolls back',async()=>{
  const {store,calls}=fixture(false);
  await assert.rejects(store.forkChat(principal,chat,run,{prompt:'Edited'}),{code:'not_found'});
  assert.equal(calls.at(-2)[0],'ROLLBACK');
  assert.ok(!calls.some(([sql])=>sql?.startsWith('INSERT')));
});
