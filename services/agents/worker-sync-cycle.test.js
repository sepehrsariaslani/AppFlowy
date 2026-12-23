import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { advanceSyncCycle, syncPage } from './worker-sync-cycle.js';
import { Builder } from '../workers/sdk/index.js';

const upsert = key => ({ type:'upsert',key,properties:{ title:key } });
function fixture(mode, initial = []) {
  let saved = null, pages = [], fail = '', calls = [];
  const rows = new Map(initial.map(key => [key,{ key,rowId:randomUUID(),revision:'v1' }]));
  const options = {
    mode,allowDelete:true,
    execute:async cursor => { calls.push(cursor); if (fail === 'execute') throw new Error('offline'); return pages.shift(); },
    snapshot:async () => [...rows.values()].map(row => ({ ...row })),
    upsert:async records => {
      if (fail === 'upsert') throw new Error('offline');
      for (const row of records) if (!rows.has(row.key)) rows.set(row.key,{ key:row.key,rowId:randomUUID(),revision:'v1' });
      return { created:records.length,updated:0,removed:0 };
    },
    remove:async records => {
      if (fail === 'remove') throw new Error('offline');
      for (const row of records) {
        const current = rows.get(row.key);
        if (current && row.revision && (row.revision !== current.revision || row.rowId !== current.rowId)) throw new Error('conflict');
        rows.delete(row.key);
      }
    },
    save:async state => { if (fail === 'save') throw new Error('offline'); saved = structuredClone(state); },
  };
  return { rows,calls, get state() { return saved; }, set pages(value) { pages=value; }, set fail(value) { fail=value; },
    step:() => advanceSyncCycle({ ...options,state:saved }) };
}

test('validates every change and refuses destructive or unsupported changes before writing', () => {
  assert.throws(() => syncPage({ changes:[upsert('a'),upsert('a')],hasMore:false },'incremental',true));
  assert.throws(() => syncPage({ changes:[{type:'delete',key:'a'}],hasMore:false },'replace',true));
  assert.throws(() => syncPage({ changes:[{type:'delete',key:'a'}],hasMore:false },'incremental',false));
  assert.throws(() => syncPage({ changes:[{...upsert('a'),cover:'x'}],hasMore:false },'incremental',true));
  assert.throws(() => syncPage({ changes:[],hasMore:true },'incremental',true));
  assert.equal(syncPage({ changes:[upsert('a')],hasMore:false },'incremental',false).upserts[0].key,'a');
});

test('validates emoji and image metadata before writing any rows',()=>{
  const icon=Builder.emojiIcon('🧩'), cover=Builder.imageCover('https://example.com/image.jpg',0.5);
  const page=change=>syncPage({changes:[change],hasMore:false},'incremental',false).upserts[0];
  assert.deepEqual(page({...upsert('a'),icon,cover}),{key:'a',cells:{title:'a'},icon,cover});
  assert.deepEqual(page({...upsert('a'),icon:null,cover:null}),{key:'a',cells:{title:'a'},icon:null,cover:null});
  for (const metadata of [
    {icon:Builder.emojiIcon('plain text')}, {icon:{type:'notion',value:'document'}},
    {cover:Builder.imageCover('http://example.com/image.jpg')},
    {cover:Builder.imageCover('https://user:pass@example.com/image.jpg')},
    {cover:Builder.imageCover('https://example.com/image.jpg',2)},
  ]) assert.throws(()=>page({...upsert('a'),...metadata}),{code:'invalid_worker'});
});

test('requires explicit consent and validates every page body before writing',()=>{
  const page=change=>({changes:[change],hasMore:false});
  const change={...upsert('a'),pageContentMarkdown:'# عنوان\n\nمتن **مهم**'};
  assert.throws(()=>syncPage(page(change),'incremental',false),{code:'invalid_worker'});
  assert.equal(syncPage(page(change),'incremental',false,true).upserts[0].pageContentMarkdown,change.pageContentMarkdown);
  assert.equal(syncPage(page({...change,pageContentMarkdown:''}),'incremental',false,true).upserts[0].pageContentMarkdown,'');
  for (const body of [null,42,'x'.repeat(65537),'![image](https://example.com/image.png)','| a | b |\n| --- | --- |'])
    assert.throws(()=>syncPage(page({...change,pageContentMarkdown:body}),'incremental',false,true),{code:'invalid_worker'});
});

test('incremental pages checkpoint cursors and preserve the final watermark', async () => {
  const f=fixture('incremental',['old']);
  f.pages=[{changes:[upsert('a')],hasMore:true,nextState:{cursor:'p2'}},
    {changes:[{type:'delete',key:'old'}],hasMore:false,nextState:{watermark:42}},
    {changes:[],hasMore:false}];
  assert.equal((await f.step()).hasMore,true);
  assert.equal((await f.step()).hasMore,false);
  assert.deepEqual(f.state.cursor,{watermark:42});
  assert.deepEqual([...f.rows.keys()],['a']);
  await f.step();
  assert.deepEqual(f.calls,[null,{cursor:'p2'},{watermark:42}]);
});

test('replace sweeps only after the final page and only the original unchanged rows', async () => {
  const f=fixture('replace',['keep','old']);
  f.pages=[{changes:[upsert('new')],hasMore:true,nextState:'p2'},
    {changes:[upsert('keep')],hasMore:false}];
  await f.step();
  assert.deepEqual([...f.rows.keys()],['keep','old','new']);
  f.fail='execute'; await assert.rejects(f.step(),/offline/);
  assert.equal(f.state.phase,'pages'); assert.ok(f.rows.has('old'));
  f.fail=''; await f.step();
  assert.equal(f.state.phase,'sweep'); assert.ok(f.rows.has('old'));
  f.rows.get('old').revision='edited';
  await assert.rejects(f.step(),/conflict/); assert.equal(f.state.phase,'sweep');
  f.rows.get('old').revision='v1';
  assert.equal((await f.step()).hasMore,false);
  assert.deepEqual([...f.rows.keys()],['keep','new']);
});

test('failed writes and repeated cursors never advance or start a sweep', async () => {
  const f=fixture('replace',['old']);
  f.pages=[{changes:[upsert('a')],hasMore:true,nextState:'p2'}];
  f.fail='upsert'; await assert.rejects(f.step(),/offline/);
  assert.equal(f.state.pages,0); assert.ok(f.rows.has('old'));
  f.fail=''; f.pages=[{changes:[upsert('a')],hasMore:true,nextState:'p2'},
    {changes:[],hasMore:true,nextState:'p2'}];
  await f.step(); await assert.rejects(f.step());
  assert.equal(f.state.pages,1); assert.ok(f.rows.has('old'));
});

test('large replace sweeps in bounded batches and can resume after a failed delete', async () => {
  const f=fixture('replace',Array.from({length:43},(_,i) => 'k' + i));
  f.pages=[{changes:[],hasMore:false}];
  await f.step(); f.fail='remove'; await assert.rejects(f.step(),/offline/);
  f.fail=''; assert.equal((await f.step()).removed,20);
  assert.equal((await f.step()).removed,20);
  assert.equal((await f.step()).removed,3);
  assert.equal(f.rows.size,0); assert.equal(f.state.phase,'idle');
});

test('refuses a damaged replacement snapshot before any write',async()=>{
  let saved=false, writes=0;
  await assert.rejects(advanceSyncCycle({mode:'replace',snapshot:async()=>[{key:'a',rowId:'missing'}],
    save:async()=>{saved=true;},execute:async()=>{writes++;},upsert:async()=>{writes++;}}),{code:'worker_sync_conflict'});
  assert.equal(saved,false); assert.equal(writes,0);
});
