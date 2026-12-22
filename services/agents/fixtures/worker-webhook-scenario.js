import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { makeWorkers } from '../workers.js';
import { vault } from '../security.js';

export async function verifyWorkerWebhooks(pool) {
  const workspace=randomUUID(), owner=randomUUID(), member=randomUUID();
  const a={workspace,user:owner,session:randomUUID()}, b={workspace,user:member,session:randomUUID()};
  let beforeWorkspace;
  const auth={token:async p=>p.user,workspace:async p=>{
    if (beforeWorkspace) { const action=beforeWorkspace; beforeWorkspace=undefined; await action(); }
    return p.user;
  },cloud:async()=>[
    {uid:owner,role:'Owner',name:'Owner'},{uid:member,role:'Member',name:'Member'}]};
  const box=vault(Buffer.alloc(32,7).toString('base64')), executions=[];
  let fail=false, verifyMode='normal';
  const verifications=[];
  const workers=makeWorkers({pool,auth,vault:box,env:{AGENTS_PUBLIC_ORIGIN:'https://workspace.example',
    WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
    fetchImpl:async(url,options)=>{
      if (url.endsWith('/build')) return new Response(JSON.stringify({bundle:'compiled'}));
      if (url.endsWith('/verify')) {
        const data=JSON.parse(options.body); verifications.push(data);
        if (verifyMode==='failed') return new Response('',{status:422});
        if (verifyMode==='unavailable') return new Response('',{status:503});
        if (verifyMode==='invalid') return new Response(JSON.stringify({result:{status:500}}));
        const {request,secrets}=data;
        const result=request.method==='GET' || request.method==='HEAD'
          ? {status:200,body:request.query.challenge,deliver:false}
          : {status:request.headers['x-signature']===secrets.customSecret ? 201 : 401};
        return new Response(JSON.stringify({result}));
      }
      const data=JSON.parse(options.body); executions.push(data.input);
      return fail ? new Response('',{status:503}) : new Response(JSON.stringify({result:'ok'}));
    }});
  const call=(p,path,method,input)=>workers.handle(p,path,method,input);
  const pkg={manifest:{name:'Events',kind:'webhook',entry:'index.ts',secrets:['signing'],
    webhook:{ratePerMinute:60,retrySafe:false,dedupeHeader:'x-delivery',
      signature:{header:'x-signature',secret:'signing',prefix:'sha256='}}},
    files:{'index.ts':'export default () => null'}};
  const secret='signing secret', raw=Buffer.from('{ "message": "سلام" }\n');
  const headers=(bytes=raw,key='one')=>({'x-delivery':key,
    'x-signature':'sha256='+createHmac('sha256',secret).update(bytes).digest('hex'),authorization:'Bearer hidden'});
  const request=(bytes=raw,h=headers())=>({method:'POST',headers:h,readBody:async()=>bytes});
  const create=async(id)=>call(a,['jobs'],'POST',{workerId:id,kind:'webhook',bindings:{},consent:true});
  const status=job=>call(a,['webhook-deliveries',job],'GET');
  try {
    const {id}=await call(a,['definitions'],'POST',pkg);
    await assert.rejects(create(id),{code:'webhook_secret_missing'});
    await call(a,['secret-scopes','worker',id,'signing'],'PUT',{value:secret});
    const job=await create(id), url=new URL(job.hookUrl);
    assert.equal(url.origin,'https://workspace.example');
    const token=url.pathname.split('/').at(-1);
    await assert.rejects(workers.webhook(job.id,token,{}),{code:'worker_denied'});
    await assert.rejects(workers.webhookRequest(job.id,token,{...request(),method:'GET'}),{code:'webhook_method'});
    await assert.rejects(workers.webhookRequest(job.id,token,request(raw,{'x-delivery':'one'})),{code:'webhook_signature_invalid'});
    await assert.rejects(workers.webhookRequest(job.id,token,request(raw,{'x-signature':headers()['x-signature']})),{code:'invalid_webhook'});
    const accepted=await workers.webhookRequest(job.id,token,request());
    assert.equal(accepted.accepted,true);
    assert.equal(executions.length,0);
    assert.equal((await status(job.id))[0].status,'pending');
    const stored=(await pool.query('SELECT sealed FROM hambaft_workers.webhook_deliveries WHERE id=$1',[accepted.deliveryId])).rows[0].sealed;
    assert.ok(!stored.includes('message'));
    const duplicate=await workers.webhookRequest(job.id,token,request());
    assert.equal(duplicate.deliveryId,accepted.deliveryId); assert.equal(duplicate.duplicate,true);
    const changed=Buffer.from('{"different":true}');
    await assert.rejects(workers.webhookRequest(job.id,token,request(changed,headers(changed))),{code:'worker_conflict'});
    await assert.rejects(call(b,['webhook-deliveries',job.id],'GET'),{code:'worker_denied'});
    assert.equal(await workers.tickWebhooks(),true);
    assert.equal(await workers.tickWebhooks(),false);
    assert.equal(executions.length,1);
    assert.equal(executions[0][0].deliveryId,accepted.deliveryId);
    assert.equal(executions[0][0].rawBody,raw.toString());
    assert.equal(executions[0][0].headers.authorization,undefined);
    assert.equal((await status(job.id))[0].status,'completed');
    await assert.rejects(call(a,['webhook-deliveries',job.id,accepted.deliveryId,'retry'],'POST',{confirm:true}),{code:'worker_conflict'});

    fail=true;
    const failed=await workers.webhookRequest(job.id,token,request(raw,headers(raw,'two')));
    await workers.tickWebhooks();
    const failedRow=(await status(job.id)).find(r=>r.id===failed.deliveryId);
    assert.equal(failedRow.status,'uncertain'); assert.ok(failedRow.run_id);
    await assert.rejects(call(a,['webhook-deliveries',job.id,failed.deliveryId,'retry'],'POST',{}),{code:'invalid_webhook'});
    fail=false;
    await call(a,['webhook-deliveries',job.id,failed.deliveryId,'retry'],'POST',{confirm:true});
    await workers.tickWebhooks();
    assert.equal((await status(job.id)).find(r=>r.id===failed.deliveryId).status,'completed');
    assert.equal(executions.at(-1)[0].deliveryId,failed.deliveryId);

    const paused=await workers.webhookRequest(job.id,token,request(raw,headers(raw,'three')));
    await call(a,['jobs',job.id],'POST',{enabled:false});
    assert.equal(await workers.tickWebhooks(),false);
    await assert.rejects(workers.webhookRequest(job.id,token,request()),{code:'worker_denied'});
    await call(a,['jobs',job.id],'POST',{enabled:true,consent:true});
    await workers.tickWebhooks();
    assert.equal((await status(job.id)).find(r=>r.id===paused.deliveryId).status,'completed');
    const interrupted=await workers.webhookRequest(job.id,token,request(raw,headers(raw,'four')));
    const before=executions.length;
    beforeWorkspace=()=>call(a,['jobs',job.id],'POST',{enabled:false});
    await workers.tickWebhooks();
    assert.equal(executions.length,before);
    assert.equal((await status(job.id)).find(r=>r.id===interrupted.deliveryId).status,'failed');
    await call(a,['jobs',job.id],'POST',{enabled:true,consent:true});

    const safe=await call(a,['definitions',id],'PUT',{...pkg,expectedVersion:1,
      manifest:{...pkg.manifest,webhook:{...pkg.manifest.webhook,retrySafe:true}}});
    const retryJob=await call(a,['jobs'],'POST',{workerId:id,version:safe.version,kind:'webhook',bindings:{},consent:true});
    const retryToken=new URL(retryJob.hookUrl).pathname.split('/').at(-1);
    const retry=await workers.webhookRequest(retryJob.id,retryToken,request());
    fail=true;
    for (let attempt=1;attempt<=3;attempt++) {
      await pool.query('UPDATE hambaft_workers.webhook_deliveries SET next_at=now() WHERE id=$1',[retry.deliveryId]);
      assert.equal(await workers.tickWebhooks(),true);
      const row=(await status(retryJob.id))[0];
      assert.equal(row.attempts,attempt); assert.equal(row.status,attempt<3 ? 'pending' : 'uncertain');
    }
    assert.equal(await workers.tickWebhooks(),false);
    fail=false;
    await pool.query("UPDATE hambaft_workers.webhook_deliveries SET status='running',lease_until=now()-interval '1 minute' WHERE id=$1",[retry.deliveryId]);
    await workers.tickWebhooks();
    assert.equal((await status(retryJob.id))[0].status,'uncertain');

    const custom=await call(a,['definitions'],'POST',{manifest:{name:'Custom',kind:'webhook',entry:'index.ts',
      secrets:['customSecret'],webhook:{ratePerMinute:60,retrySafe:false,verify:{secrets:['customSecret']}}},
      files:{'index.ts':'export function verify() { return {status:200}; } export default () => null;'}});
    await assert.rejects(create(custom.id),{code:'webhook_secret_missing'});
    await call(a,['secret-scopes','worker',custom.id,'customSecret'],'PUT',{value:'custom secret'});
    const customJob=await create(custom.id), customUrl=new URL(customJob.hookUrl);
    const customToken=customUrl.pathname.split('/').at(-1);
    const customRequest=(method,headers={},bytes=Buffer.alloc(0))=>({method,headers,
      path:customUrl.pathname+'?challenge=hello%20world',readBody:async()=>bytes});
    const customIngest=request=>workers.webhookRequest(customJob.id,customToken,request);
    const verification=(p,input)=>call(p,['webhook-deliveries',customJob.id,'verification'],
      input===undefined ? 'GET' : 'POST',input);
    const challenge=await customIngest(customRequest('GET',{authorization:'hidden'}));
    assert.deepEqual(challenge,{response:{status:200,body:'hello world',contentType:'text/plain',deliver:false}});
    assert.equal(verifications.at(-1).secrets.customSecret,'custom secret');
    assert.equal(verifications.at(-1).request.headers.authorization,undefined);
    assert.equal((await customIngest(customRequest('HEAD'))).response.deliver,false);
    assert.equal((await customIngest(customRequest('POST'))).response.status,401);
    assert.deepEqual(await status(customJob.id),[]);
    const admitted=await customIngest(customRequest('POST',{'x-signature':'custom secret'},raw));
    assert.equal(admitted.response.status,201);
    assert.equal((await status(customJob.id))[0].id,admitted.deliveryId);
    verifyMode='unavailable';
    await assert.rejects(customIngest(customRequest('POST')),{code:'webhook_verification_unavailable'});
    assert.deepEqual(await verification(a),{enabled:true,failures:0,blocked:false});
    verifyMode='failed';
    for (let i=0;i<4;i++) await assert.rejects(customIngest(customRequest('POST')),{code:'webhook_verification_failed'});
    verifyMode='invalid';
    await assert.rejects(customIngest(customRequest('POST')),{code:'webhook_verification_failed'});
    assert.deepEqual(await verification(a),{enabled:true,failures:5,blocked:true});
    await assert.rejects(customIngest(customRequest('GET')),{code:'webhook_verification_blocked'});
    await assert.rejects(verification(b),{code:'worker_denied'});
    await assert.rejects(verification(a,{enabled:false}),{code:'invalid_webhook'});
    await verification(a,{enabled:true,confirm:true});
    assert.deepEqual(await verification(a),{enabled:true,failures:0,blocked:false});
    await verification(a,{enabled:false,confirm:true});
    assert.deepEqual(await verification(a),{enabled:false,failures:0,blocked:false});
    const calls=verifications.length;
    assert.equal((await customIngest(customRequest('POST'))).accepted,true);
    assert.equal(verifications.length,calls);
    await assert.rejects(customIngest(customRequest('GET')),{code:'webhook_method'});
    await verification(a,{enabled:true,confirm:true});
    verifyMode='normal';
    await call(a,['jobs',customJob.id],'POST',{enabled:false});

    const limited=await call(a,['definitions',id],'PUT',{...pkg,expectedVersion:2,
      manifest:{...pkg.manifest,webhook:{ratePerMinute:1,retrySafe:false}}});
    const limitedJob=await call(a,['jobs'],'POST',{workerId:id,version:limited.version,kind:'webhook',bindings:{},consent:true});
    const limitedToken=new URL(limitedJob.hookUrl).pathname.split('/').at(-1);
    await workers.webhookRequest(limitedJob.id,limitedToken,request());
    await assert.rejects(workers.webhookRequest(limitedJob.id,limitedToken,request()),{code:'worker_rate_limited'});

    const shared=await call(a,['definitions'],'POST',{...pkg,manifest:{name:'Shared',kind:'webhook',
      entry:'index.ts',webhook:{ratePerMinute:60,retrySafe:false}}});
    const access=await call(a,['definitions',shared.id,'members'],'GET');
    const grant=await call(a,['definitions',shared.id,'members'],'POST',{revision:access.revision,confirm:true,
      grants:[{user_id:member,level:'connect',source_access:false}]});
    const sharedJob=await call(b,['jobs'],'POST',{workerId:shared.id,kind:'webhook',bindings:{},consent:true});
    const sharedToken=new URL(sharedJob.hookUrl).pathname.split('/').at(-1);
    const queued=await workers.webhookRequest(sharedJob.id,sharedToken,request());
    await call(a,['definitions',shared.id,'members'],'POST',{revision:grant.revision,confirm:true,grants:[]});
    await workers.tickWebhooks(); // The limited job may be claimed first.
    await workers.tickWebhooks();
    const revoked=(await call(b,['webhook-deliveries',sharedJob.id],'GET')).find(r=>r.id===queued.deliveryId);
    assert.equal(revoked.status,'failed');
    await assert.rejects(workers.webhookRequest(sharedJob.id,sharedToken,request()),{code:'worker_missing'});
  } finally {
    for (const table of ['jobs','runs','definitions','secrets','idempotency','workspace_policy'])
      await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[workspace]);
  }
}
