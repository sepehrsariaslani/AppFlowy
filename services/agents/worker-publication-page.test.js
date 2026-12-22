import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLICATION_PAGE_SIZE, publicationCursor, publicationPage } from './worker-publication-page.js';

test('publication cursors preserve integer precision and reject invalid input',()=>{
  const max=9223372036854775807n;
  assert.equal(publicationCursor(undefined,max),null);
  assert.equal(publicationCursor(String(max),max),String(max));
  for (const value of [null,1,'','0','01','-1','1.0','1e2',' 1','9223372036854775808'])
    assert.throws(()=>publicationCursor(value,max),{code:'invalid_worker'});
});

test('publication pages expose a cursor only when another row exists',()=>{
  const rows=Array.from({length:PUBLICATION_PAGE_SIZE+1},(_,index)=>({id:String(100-index)}));
  assert.deepEqual(publicationPage([], 'id'),{events:[],nextCursor:null});
  assert.equal(publicationPage(rows.slice(0,50),'id').nextCursor,null);
  const page=publicationPage(rows,'id');
  assert.equal(page.events.length,50);
  assert.equal(page.nextCursor,'51');
  assert.equal(rows.length,51);
});
