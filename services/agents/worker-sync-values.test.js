import test from 'node:test';
import assert from 'node:assert/strict';
import { Builder } from '../workers/sdk/index.js';
import { resolveSyncPeople } from './worker-sync-values.js';

test('builds native sync values and validates scalar types',()=>{
  assert.equal(Builder.title('عنوان'),'عنوان');
  assert.equal(Builder.richText('متن'),'متن');
  assert.equal(Builder.number(0),0);
  assert.equal(Builder.checkbox(false),false);
  assert.deepEqual(Builder.multiSelect('A','B'),['A','B']);
  assert.deepEqual(Builder.dateRange('2026-01-01','2026-01-02'),
    {start:'2026-01-01',end:'2026-01-02',include_time:false});
  assert.equal(Builder.dateTimeRange('a','b').include_time,true);
  assert.equal(Builder.relation('upstream-key'),'upstream-key');
  assert.throws(()=>Builder.number(NaN));
  assert.throws(()=>Builder.checkbox('false'));
  assert.throws(()=>Builder.select(123));
});

test('resolves only unique, invited-false workspace members',async()=>{
  const id='12345678-1234-4234-8234-123456789abc';
  let calls=0;
  let persons=[{person_id:id,email:'member@example.com',invited:false},
    {person_id:'12345678-1234-4234-8234-123456789def',email:'invited@example.com',invited:true}];
  const cloud=async(path,token)=>{
    calls++;assert.equal(path,'/workspace/mentionable-person');assert.equal(token,'token');
    return {persons};
  };
  const run=value=>resolveSyncPeople([{key:'a',cells:{owner:value}}],cloud,'token','/workspace');
  assert.deepEqual(await run('plain'),[{key:'a',cells:{owner:'plain'}}]);assert.equal(calls,0);
  assert.deepEqual(await run(Builder.people('MEMBER@example.com')),[{key:'a',cells:{owner:[id]}}]);
  await assert.rejects(run(Builder.people('invited@example.com')),{code:'worker_denied'});
  await assert.rejects(run(Builder.people('member@example.com','MEMBER@example.com')),{code:'invalid_worker'});
  await assert.rejects(run({type:'people',emails:['not an email']}),{code:'invalid_worker'});
  persons=[...persons,{person_id:id,email:'member@example.com',invited:false}];
  await assert.rejects(run(Builder.people('member@example.com')),{code:'worker_denied'});
});
