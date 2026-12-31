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

test('Cloud retries only the exact expired permission proof response for read-only requests',async()=>{
  const busy={code:1079,message:'permission resolver is busy: permission proof expired while completing the batch; retry later'};
  let calls=0;
  const auth=makeAuth({cloudUrl:'http://cloud',fetchImpl:async()=>
    Response.json(++calls<3 ? busy : {code:0,data:{object_id:'database',collab_type:1,can_read:true}})});
  assert.deepEqual(await auth.cloud('/api/workspace/workspace/collab/database/permission?collab_type=1','token'),
    {object_id:'database',collab_type:1,can_read:true});
  assert.equal(calls,3);

  for (const [method,message] of [
    ['GET','permission resolver is busy for an unknown reason'],
    ['POST',busy.message],
  ]) {
    calls=0;
    const noRetry=makeAuth({cloudUrl:'http://cloud',fetchImpl:async()=>{calls++;return Response.json({code:1079,message});}});
    await assert.rejects(noRetry.cloud('/api/workspace/workspace/collab/database/permission?collab_type=1','token',{method}),
      {code:'cloud_unavailable',status:502});
    assert.equal(calls,1);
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
