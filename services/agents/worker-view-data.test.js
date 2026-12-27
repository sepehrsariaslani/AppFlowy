import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseBindingSchemaInstructions, readsLiveViewData, viewSchemaInstructions } from './worker-view-data.js';
import { workerDraftInstructions } from './worker-generation.js';

test('custom views must use the live SDK and declare a database',()=>{
  const pkg={manifest:{databases:{source:'read'}},files:{'index.tsx':
    "import {useDatabase} from '@hambaft/workers/react'; const data=useDatabase('source');"}};
  assert.equal(readsLiveViewData(pkg),true);
  assert.equal(readsLiveViewData({...pkg,manifest:{databases:{}}}),false);
  assert.equal(readsLiveViewData({...pkg,files:{'index.tsx':"const rows=['رقیب ۱'];"}}),false);
  assert.equal(readsLiveViewData({...pkg,files:{'index.ts':"import {databases} from '@hambaft/workers'; databases.query('source');"}}),true);
  assert.equal(readsLiveViewData({...pkg,files:{'index.ts':"import {databases} from '@hambaft/workers'; databases.queryAll('source');"}}),true);
});

test('view generation receives the selected schema and instructions to reuse it',async()=>{
  const {componentDatabaseContext}=await import('./runtime.js');
  const context=componentDatabaseContext({databaseId:'database'},[
    {id:'name',name:'نام رقیب',field_type:'RichText'},
    {id:'risk',name:'تهدیدها',field_type:'RichText'},
  ]);
  assert.match(context.instructions,/نام رقیب/);
  assert.match(context.instructions,/row.cells/);
  assert.match(context.instructions,/Never replace database values/);
  assert.match(context.instructions,/databases.source as write/);
});

test('repairs receive the selected schema without database contents',()=>{
  const text=viewSchemaInstructions('database',[{id:'risk',name:'تهدیدها',field_type:'RichText',value:'private'}]);
  assert.match(text,/تهدیدها/);
  assert.match(text,/row.cells/);
  assert.doesNotMatch(text,/private/);
  assert.match(text,/pass its revision to update/);
  assert.match(workerDraftInstructions('customView','view'),/Use useWorkerContext\(\).readOnly/);
  assert.doesNotMatch(workerDraftInstructions('customBlock','block'),/databases.source as write/);
});

test('semantic database-binding instructions expose field schema but never row values',()=>{
  const text=databaseBindingSchemaInstructions('followUps','database',[{id:'date',name:'پیگیری بعدی',
    field_type:'DateTime',value:'2027-01-01'}]);
  assert.match(text,/semantic binding followUps/);
  assert.match(text,/databases\.queryAll/);
  assert.match(text,/include_relations: true/);
  assert.match(text,/پیگیری بعدی/);
  assert.doesNotMatch(text,/2027-01-01/);
});
