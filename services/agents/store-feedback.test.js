import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.js';

const run='00000000-0000-4000-8000-000000000002';
const principal={workspace:'workspace',user:'user'};

function fixture(updateRows,runRows=[{status:'completed'}]) {
  const calls=[];
  const store=new Store({async query(sql,params) {
    calls.push([sql,params]);
    if (sql.startsWith('UPDATE hambaft_agents.runs')) return {rows:updateRows};
    if (sql.startsWith('SELECT * FROM hambaft_agents.runs')) return {rows:runRows};
    throw new Error('Unexpected query: '+sql);
  }});

  return {calls,store};
}

test('stores response feedback only on the owner-scoped completed run',async()=>{
  const {calls,store}=fixture([{id:run,feedback:'positive'}]);

  assert.deepEqual(await store.setFeedback(principal,run,'positive'),{id:run,feedback:'positive'});
  assert.match(calls[0][0],/workspace_id=\$3 AND owner_id=\$4 AND status='completed'/);
  assert.deepEqual(calls[0][1],['positive',run,'workspace','user']);
});

test('clears response feedback without changing the owner scope',async()=>{
  const {calls,store}=fixture([{id:run,feedback:null}]);

  assert.deepEqual(await store.setFeedback(principal,run,null),{id:run,feedback:null});
  assert.match(calls[0][0],/workspace_id=\$2 AND owner_id=\$3 AND status='completed'/);
  assert.deepEqual(calls[0][1],[run,'workspace','user']);
});

test('does not expose feedback for a run outside the owner scope',async()=>{
  const {store}=fixture([],[]);

  await assert.rejects(store.setFeedback(principal,run,'negative'),{code:'not_found'});
});

test('rejects feedback for a run that has not completed',async()=>{
  const {store}=fixture([],[{status:'running'}]);

  await assert.rejects(store.setFeedback(principal,run,'negative'),{code:'feedback_unavailable'});
});
