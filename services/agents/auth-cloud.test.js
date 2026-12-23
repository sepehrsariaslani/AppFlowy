import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAuth } from './auth.js';

test('Cloud reads recover from temporary network, HTTP and restore failures',async()=>{
  for (const failure of [
    ()=>{throw new Error('connection reset');},
    ()=>new Response(null,{status:502}),
    ()=>Response.json({code:-5}),
    ()=>new Response('incomplete JSON')
  ]) {
    let calls=0;
    const auth=makeAuth({cloudUrl:'http://cloud',fetchImpl:async()=>++calls===1 ? failure() : Response.json({code:0,data:['ok']})});
    assert.deepEqual(await auth.cloud('/api/workspace','token'),['ok']);
    assert.equal(calls,2);
  }
});

test('Cloud never retries permission failures or writes',async()=>{
  for (const [status,method,code] of [[401,'GET','session_expired'],[403,'GET','access_denied'],
    [404,'GET','access_denied'],[502,'POST','cloud_unavailable']]) {
    let calls=0;
    const auth=makeAuth({cloudUrl:'http://cloud',fetchImpl:async()=>{calls++;return new Response(null,{status});}});
    await assert.rejects(auth.cloud('/api/workspace','token',{method}),{code});
    assert.equal(calls,1);
  }
});

test('exhausted Cloud reads fail closed without logging tokens or paths',async()=>{
  let calls=0,diagnostic;
  const auth=makeAuth({cloudUrl:'http://cloud',logger:{warn:(...args)=>{diagnostic=args;}},
    fetchImpl:async()=>{calls++;return new Response(null,{status:503});}});
  await assert.rejects(auth.cloud('/private/secret','secret-token'),{code:'cloud_unavailable',status:502});
  assert.equal(calls,3);
  assert.doesNotMatch(JSON.stringify(diagnostic),/secret|private/);
});
