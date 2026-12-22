import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createAgentServer } from '../server.js';
import { signGoTrueToken } from '../../local-mcp/oauth.js';
import { WEBHOOK_BODY_LIMIT } from '../worker-webhooks.js';

// Exercise the HTTP boundary with a dedicated test workspace and a simulated Cloud.
export async function verifyWorkerWebhookHttp(pool) {
  const workspace=randomUUID(), user=randomUUID(), session=randomUUID();
  const jwtSecret='j'.repeat(40), secret='provider signing secret';
  const env={AGENTS_PUBLIC_ORIGIN:'http://127.0.0.1:8003',AGENTS_VAULT_KEY:Buffer.alloc(32,8).toString('base64'),
    APPFLOWY_GOTRUE_JWT_SECRET:jwtSecret,APPFLOWY_CLOUD_BASE_URL:'https://cloud.example',
    WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)};
  // Keep the HTTP server's background ticker away from unrelated test jobs.
  const query=async(sql,params=[])=>{
    if (sql.includes('hambaft_agents.valid_session')) return {rows:[{email:'owner@example.com'}],rowCount:1};
    if (/UPDATE hambaft_workers\.jobs SET\s+next_at=now\(\)/.test(sql) ||
        /UPDATE hambaft_workers\.webhook_deliveries d SET\s+status='running'/.test(sql) ||
        /UPDATE hambaft_workers\.webhook_deliveries SET status='uncertain'/.test(sql) ||
        /DELETE FROM hambaft_workers\.webhook_deliveries WHERE status IN/.test(sql)) return {rows:[],rowCount:0};
    return pool.query(sql,params);
  };
  const adapter={query,connect:()=>pool.connect()};
  let verificationFails=false;
  const fetchImpl=async(url,options)=>{
    const target=new URL(url);
    if (target.hostname==='cloud.example') return new Response(JSON.stringify({code:0,data:[{workspace_id:workspace,role:'Owner'}]}));
    if (target.hostname==='runner.example' && target.pathname==='/build') return new Response('{"bundle":"compiled"}');
    if (target.hostname==='runner.example' && target.pathname==='/verify') {
      if (verificationFails) return new Response('',{status:422});
      const {request,secrets}=JSON.parse(options.body);
      assert.equal(secrets.signing,secret);
      const result=request.method==='GET' || request.method==='HEAD'
        ? {status:200,body:request.query.challenge,deliver:false,contentType:'text/plain'}
        : {status:request.headers['x-signature']===secret ? 200 : 401};
      return new Response(JSON.stringify({result}));
    }
    throw new Error('Unexpected outbound request');
  };
  const app=createAgentServer({pool:adapter,env,fetchImpl});
  const token=signGoTrueToken({userId:user,sessionId:session,email:'owner@example.com',secret:jwtSecret});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.server.address().port;
  const api=async(path,method,body)=>{
    const response=await fetch(base+'/agent-api/w/'+workspace+'/workers/'+path,{method,
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})});
    assert.equal(response.status,200,await response.clone().text());
    return response.json();
  };
  try {
    const {id}=await api('definitions','POST',{manifest:{name:'HTTP',kind:'webhook',entry:'index.ts',secrets:['signing'],
      webhook:{ratePerMinute:60,retrySafe:false,signature:{header:'x-signature',secret:'signing',prefix:'sha256='}}},
      files:{'index.ts':'export default () => null'}});
    await api('secret-scopes/worker/'+id+'/signing','PUT',{value:secret});
    const job=await api('jobs','POST',{workerId:id,kind:'webhook',bindings:{},consent:true});
    const path=new URL(job.hookUrl).pathname;
    const raw=Buffer.from('{ "test": "سلام" }\n');
    const signature='sha256='+createHmac('sha256',secret).update(raw).digest('hex');
    const send=(body,headers={})=>fetch(base+path,{method:'POST',body,headers});
    assert.equal((await fetch(base+path)).status,405);
    assert.equal((await send(raw)).status,401);
    assert.equal((await send(Buffer.alloc(WEBHOOK_BODY_LIMIT+1),{'x-signature':signature})).status,413);
    const chunkedStatus=await new Promise((resolve,reject)=>{
      const req=httpRequest(base+path,{method:'POST',headers:{'x-signature':signature}},res=>{
        res.resume(); res.on('end',()=>resolve(res.statusCode));
      });
      req.on('error',reject);
      req.write(Buffer.alloc(WEBHOOK_BODY_LIMIT)); req.end(Buffer.alloc(1));
    });
    assert.equal(chunkedStatus,413);
    const response=await send(raw,{'x-signature':signature,'content-type':'application/json'});
    assert.equal(response.status,202);
    const accepted=await response.json(); assert.equal(accepted.accepted,true);
    const rows=await api('webhook-deliveries/'+job.id,'GET');
    assert.equal(rows[0].id,accepted.deliveryId); assert.equal(rows[0].status,'pending');

    const custom=await api('definitions','POST',{manifest:{name:'Custom HTTP',kind:'webhook',entry:'index.ts',
      secrets:['signing'],webhook:{ratePerMinute:60,retrySafe:false,verify:{secrets:['signing']}}},
      files:{'index.ts':'export function verify() { return {status:200}; } export default () => null'}});
    await api('secret-scopes/worker/'+custom.id+'/signing','PUT',{value:secret});
    const customJob=await api('jobs','POST',{workerId:custom.id,kind:'webhook',bindings:{},consent:true});
    const customPath=new URL(customJob.hookUrl).pathname;
    const challenge=await fetch(base+customPath+'?challenge=hello%20world');
    assert.equal(challenge.status,200); assert.equal(await challenge.text(),'hello world');
    assert.match(challenge.headers.get('content-type'),/^text\/plain/);
    const head=await fetch(base+customPath+'?challenge=hello',{method:'HEAD'});
    assert.equal(head.status,200); assert.equal(await head.text(),'');
    assert.equal((await fetch(base+customPath,{method:'POST',body:raw})).status,401);
    assert.deepEqual(await api('webhook-deliveries/'+customJob.id,'GET'),[]);
    assert.equal((await fetch(base+customPath,{method:'POST',body:raw,headers:{'x-signature':secret}})).status,200);
    assert.equal((await api('webhook-deliveries/'+customJob.id,'GET')).length,1);
    verificationFails=true;
    for (let i=0;i<5;i++) assert.equal((await fetch(base+customPath,{method:'POST'})).status,400);
    const blocked=await fetch(base+customPath,{method:'POST'});
    assert.equal(blocked.status,503); assert.equal(blocked.headers.get('retry-after'),'5');
    assert.deepEqual(await api('webhook-deliveries/'+customJob.id+'/verification','GET'),
      {enabled:true,failures:5,blocked:true});
    await api('webhook-deliveries/'+customJob.id+'/verification','POST',{enabled:true,confirm:true});
    verificationFails=false;
    assert.equal((await fetch(base+customPath+'?challenge=ok')).status,200);
  } finally {
    await app.stopWorker();
    await new Promise(resolve=>app.server.close(resolve));
    for (const table of ['jobs','runs','definitions','secrets','secret_scopes','idempotency','workspace_policy'])
      await pool.query(`DELETE FROM hambaft_workers.${table} WHERE workspace_id=$1`,[workspace]);
  }
}
