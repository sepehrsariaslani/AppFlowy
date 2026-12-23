import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { previewHost } from './preview.js';

test('local preview forwards profile calls and only external navigation through the protected route',async()=>{
  const probe=createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const calls=[];
  const host=previewHost({port,call:async (...args)=>{calls.push(args);return {ok:true};}});
  await host.listen();
  try {
    host.update('preview','customPage','',{});
    const base='http://127.0.0.1:'+port, html=await (await fetch(base)).text();
    const nonce=JSON.parse(html.match(/const nonce=("[^"]+")/)[1]);
    const post=(method,args,token=nonce)=>fetch(base+'/call',{method:'POST',headers:{'content-type':'application/json',
      'x-worker-preview':token},body:JSON.stringify({previewId:'preview',method,args})});
    assert.equal((await post('user.list',{},'wrong')).status,403);
    assert.equal((await post('user.list',{limit:5})).status,200);
    assert.equal((await post('navigation.open',{resource:'external',url:'https://example.com'})).status,200);
    assert.equal((await post('navigation.open',{resource:'page',binding:'page'})).status,403);
    assert.equal(calls.length,2);
    assert.equal(calls[0][2].method,'user.list');
  } finally {host.close();}
});
