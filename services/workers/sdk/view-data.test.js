import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeViewDatabase, viewQueryOptions, viewRows } from './view-data.js';

test('views expose live cells by field ID, unique name and configured key',()=>{
  const aliases=new Map([['نام رقیب','a'],['threats','b'],['a','a'],['b','b']]);
  const result=viewRows({rows:[{id:'row',cells:{a:'شرکت',b:'رقابت'}}],next_cursor:null},aliases);
  assert.equal(result.rows[0]['نام رقیب'],'شرکت');
  assert.deepEqual(result.rows[0].cells,{'نام رقیب':'شرکت',threats:'رقابت',a:'شرکت',b:'رقابت'});
  assert.deepEqual(viewQueryOptions({sorts:[{field_id:'threats',direction:'asc'}]},aliases),
    {sorts:[{field_id:'b',direction:'asc'}]});
  assert.throws(()=>viewRows({rows:{}},aliases),/worker_database_rows_invalid/);
});

test('subscriptions refresh real rows and schema and do not guess duplicate names',async()=>{
  let cells={a:'اول',b:'دوم',c:'تهدید'}, timer;
  const original=globalThis.setTimeout,clear=globalThis.clearTimeout;
  globalThis.setTimeout=callback=>{timer=callback;return 1;};
  globalThis.clearTimeout=()=>{};
  globalThis.__hambaftWorkerBridge=async method=>method==='database.schema'
    ? {fields:[{id:'a',name:'نام'},{id:'b',name:'نام'},{id:'c',name:'تهدید'}],properties:{risk:'c'}}
    : {rows:[{id:'row',cells}]};
  const snapshots=[];
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  let stop;
  try {
    stop=subscribeViewDatabase('source',{},value=>snapshots.push(value));
    await settle();
    assert.equal(snapshots[0].rows[0].cells.risk,'تهدید');
    assert.equal(Object.hasOwn(snapshots[0].rows[0].cells,'نام'),false);
    cells={...cells,c:'تهدید تازه'};
    await timer(); await settle();
    assert.equal(snapshots[1].rows[0].cells['تهدید'],'تهدید تازه');
    stop();
    await timer(); await settle();
    assert.equal(snapshots.length,2);
  } finally {stop?.();globalThis.setTimeout=original;globalThis.clearTimeout=clear;delete globalThis.__hambaftWorkerBridge;}
});

test('default views read all pages while explicit limits retain the cursor',async()=>{
  const calls=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{
    if (method==='database.schema') return {fields:[{id:'a',name:'نام'}]};
    calls.push(args);
    return args.cursor ? {rows:[{id:'2',cells:{a:'دوم'}}],next_cursor:null,has_more:false}
      : {rows:[{id:'1',cells:{a:'اول'}}],next_cursor:'next',has_more:true};
  };
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  let stop, stopLimited;
  try {
    let all, limited;
    stop=subscribeViewDatabase('source',{},value=>{all=value;});
    stopLimited=subscribeViewDatabase('source',{limit:1},value=>{limited=value;});
    await settle();
    assert.deepEqual(all.rows.map(row=>row.cells['نام']),['اول','دوم']);
    assert.equal(limited.rows.length,1);
    assert.equal(limited.next_cursor,'next');
    assert.equal(calls.filter(call=>call.cursor==='next').length,1);
  } finally {stop?.();stopLimited?.();delete globalThis.__hambaftWorkerBridge;}
});
