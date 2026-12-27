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
    assert.deepEqual((await db.queryAll()).rows[0].cells,{title:'A',done:true});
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

test('database SDK exposes relations and collects every cursor page within a bound',async()=>{
  const calls=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{
    calls.push({method,args});
    if (method==='database.schema') return {properties:{title:'name-id'}};
    if (method==='database.query') {
      const start=args.cursor ? Number(args.cursor) : 0;
      const rows=Array.from({length:Math.min(args.limit,1000-start)},(_,index)=>({id:String(start+index),
        cells:{'name-id':'Feature '+(start+index)},relations:{'relation-id':['task-'+(start+index)]}}));
      const next=start+rows.length;
      return {rows,total:1000,has_more:next<1000,next_cursor:next<1000?String(next):null};
    }
    if (method==='database.get') return {id:args.rowId,cells:{'name-id':'One'},relations:{'relation-id':['task-1']}};
    return {ok:true};
  };
  try {
    const first=await databases.query('source',{limit:100,include_relations:true});
    assert.equal(first.rows[0].relations['relation-id'][0],'task-0');
    assert.equal(calls[0].args.include_relations,true);
    const row=await databases.get('source','one',{include_relations:true});
    assert.equal(row.relations['relation-id'][0],'task-1');
    const all=await databases.queryAll('source',{include_relations:true});
    assert.equal(all.rows.length,1000);
    assert.equal(all.total,1000);
    assert.equal(all.has_more,false);
    assert.equal(all.next_cursor,null);
    assert.equal(calls.filter(call=>call.method==='database.query').length,11);
    await assert.rejects(databases.queryAll('source',{},0),/worker_database_query_options_invalid/);
    globalThis.__hambaftWorkerBridge=async()=>({rows:[{id:'row',cells:{}}],total:2,has_more:true,next_cursor:4});
    await assert.rejects(databases.queryAll('source'),/worker_database_cursor_invalid/);
  } finally {delete globalThis.__hambaftWorkerBridge;}
});
