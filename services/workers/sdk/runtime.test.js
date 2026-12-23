import test from 'node:test';
import assert from 'node:assert/strict';
import { databases, pages, rows, navigation, users } from './index.js';

test('semantic keys map reads, writes and query filters to field IDs',async()=>{
  const calls = [];
  globalThis.__hambaftWorkerBridge = async (method,args) => {
    calls.push({method,args});
    if (method === 'database.schema') return {properties:{title:'abc',done:'def'}};
    if (method === 'database.query') return {rows:[{id:'row',cells:{abc:'A',def:true,other:1}}]};
    if (method === 'database.get') return {id:'row',cells:{abc:'A'},revision:'rev'};
    return {ok:true};
  };
  try {
    const db = await databases.byKey('source');
    const result = await db.query({sorts:[{field_id:'title',direction:'asc'}]});
    assert.deepEqual(result.rows[0].cells,{title:'A',done:true});
    assert.equal(calls[1].args.sorts[0].field_id,'abc');
    assert.deepEqual((await db.get('row')).cells,{title:'A'});
    await db.update('row',{done:false},'rev');
    assert.deepEqual(calls.at(-1).args.cells,{def:false});
    assert.throws(()=>db.create({unknown:1}),/worker_property_missing/);
    await pages.rename('guide','Title'); await rows.current(); await navigation.openPage('guide');
    await navigation.openRow('source','row-1');
    assert.deepEqual(calls.slice(-4).map(c=>c.method),['page.rename','row.get','navigation.open','navigation.open']);
    assert.deepEqual(calls.at(-1).args,{resource:'row',binding:'source',rowId:'row-1'});
    await users.viewer({includeEmail:true}); await users.get('user-1'); await users.list({limit:20,cursor:'next'});
    await navigation.openExternalUrl('https://example.com/a');
    assert.deepEqual(calls.slice(-4),[
      {method:'user.get',args:{includeEmail:true,userId:'current'}},
      {method:'user.get',args:{userId:'user-1'}},
      {method:'user.list',args:{limit:20,cursor:'next'}},
      {method:'navigation.open',args:{resource:'external',url:'https://example.com/a'}},
    ]);
  } finally { delete globalThis.__hambaftWorkerBridge; }
});
