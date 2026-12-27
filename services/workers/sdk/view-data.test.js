import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeViewDatabase, viewQueryOptions, viewRows } from './view-data.js';
import { databases } from './index.js';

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

test('default views read more than a thousand rows without losing field IDs or Persian names',async()=>{
  const total=1101, calls=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{
    if (method==='database.schema') return {fields:[{id:'a',name:'نام قابلیت'}],properties:{title:'a'}};
    calls.push(args);
    const start=Number(args.cursor ?? 0), limit=args.limit ?? 50, end=Math.min(start+limit,total);
    return {rows:Array.from({length:end-start},(_,i)=>({id:String(start+i),cells:{a:'ردیف '+(start+i)}})),
      total,has_more:end<total,next_cursor:end<total ? String(end) : null};
  };
  let stop;
  try {
    const result=await new Promise((resolve,reject)=>{stop=subscribeViewDatabase('source',{},resolve,reject);});
    assert.equal(result.rows.length,total);
    assert.equal(result.total,total);
    assert.equal(result.rows[1100].cells.title,'ردیف 1100');
    assert.equal(result.rows[1100].cells['نام قابلیت'],'ردیف 1100');
    assert.ok(calls.length>10);
  } finally {stop?.();delete globalThis.__hambaftWorkerBridge;}
});

test('closing a view stops further page requests even while a page is in flight',async()=>{
  let resolvePage, queries=0;
  globalThis.__hambaftWorkerBridge=async method=>{
    if (method==='database.schema') return {fields:[]};
    queries++;
    return new Promise(resolve=>{resolvePage=resolve;});
  };
  const values=[];
  const stop=subscribeViewDatabase('source',{},value=>values.push(value));
  try {
    await new Promise(resolve=>setImmediate(resolve));
    stop();
    resolvePage({rows:[],has_more:true,next_cursor:'next'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(queries,1);
    assert.deepEqual(values,[]);
  } finally {stop();delete globalThis.__hambaftWorkerBridge;}
});

test('closing a view while schema is loading never starts a row query',async()=>{
  let resolveSchema,queries=0;
  globalThis.__hambaftWorkerBridge=async method=>{
    if (method==='database.schema') return new Promise(resolve=>{resolveSchema=resolve;});
    queries++;
    return {rows:[],has_more:false,next_cursor:null};
  };
  const stop=subscribeViewDatabase('source',{},()=>{});
  try {
    stop();
    resolveSchema({fields:[]});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(queries,0);
  } finally {stop();delete globalThis.__hambaftWorkerBridge;}
});

test('default views retain every row across large database pages',async()=>{
  const rows=Array.from({length:319},(_,id)=>({id:String(id),cells:{name:'قابلیت '+id}}));
  const cursors=[];
  globalThis.__hambaftWorkerBridge=async(method,args)=>{
    if (method==='database.schema') return {fields:[{id:'name',name:'نام قابلیت'}]};
    const offset=args.cursor ? Number(args.cursor) : 0;
    cursors.push(offset);
    const page=rows.slice(offset,offset+100), next=offset+page.length;
    return {rows:page,total:rows.length,has_more:next<rows.length,next_cursor:next<rows.length?String(next):null};
  };
  let stop, result;
  try {
    stop=subscribeViewDatabase('source',{},value=>{result=value;});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(result.rows.length,319);
    assert.equal(result.rows[318].cells['نام قابلیت'],'قابلیت 318');
    assert.deepEqual(cursors,[0,100,200,300]);
  } finally {stop?.();delete globalThis.__hambaftWorkerBridge;}
});

test('successful writes refresh matching views immediately and failures do not',async()=>{
  const events=new EventTarget();
  const names=['addEventListener','removeEventListener','dispatchEvent'];
  const originals=Object.fromEntries(names.map(name=>[name,globalThis[name]]));
  for (const name of names) globalThis[name]=events[name].bind(events);
  let value='before', reads=0;
  globalThis.__hambaftWorkerBridge=async(method,args)=>{
    if (method==='database.schema') return {fields:[{id:'a',name:'Name'}]};
    if (method==='database.query') {reads++;return {rows:[{id:'row',cells:{a:value}}]};}
    if (args.binding==='bad') throw new Error('denied');
    value=args.cells.a;return {ok:true};
  };
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  let stop, other;
  try {
    const snapshots=[];
    stop=subscribeViewDatabase('source',{},data=>snapshots.push(data));
    other=subscribeViewDatabase('other',{},()=>{});
    await settle();
    assert.equal(reads,2);
    await assert.rejects(databases.update('bad','row',{a:'no'},'revision'),/denied/);
    await settle(); assert.equal(reads,2);
    await databases.update('source','row',{a:'after'},'revision');
    await settle();
    assert.equal(reads,3);
    assert.equal(snapshots.at(-1).rows[0].cells.a,'after');
    await databases.create('source',{a:'created'});
    await settle();
    assert.equal(snapshots.at(-1).rows[0].cells.a,'created');
    stop();other();
    await databases.update('source','row',{a:'closed'},'revision');
    await settle(); assert.equal(reads,4);
  } finally {
    stop?.();other?.();delete globalThis.__hambaftWorkerBridge;
    for (const name of names) {
      if (originals[name]===undefined) delete globalThis[name];
      else globalThis[name]=originals[name];
    }
  }
});
