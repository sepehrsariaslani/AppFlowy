import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { WEBHOOK_BODY_LIMIT, webhookEvent, webhookOrigin, verifyWebhookSignature,
  webhookVerificationRequest, webhookVerificationResponse } from './worker-webhooks.js';
import { validatePackage } from '../workers/sdk/contract.js';

test('webhook events preserve signed UTF-8 and filter credentials and proxy headers',()=>{
  const bytes=Buffer.from('{ "name": "سلام", "n": 1 }\n');
  const event=webhookEvent('POST',{'Content-Type':'application/json','X-GitHub-Delivery':'abc',
    Authorization:'Bearer secret',Cookie:'session=secret','X-Api-Key':'secret','X-Forwarded-For':'127.0.0.1',
    'X-Hub-Signature-256':'sha256=abc','sec-fetch-mode':'cors'},bytes,'delivery');
  assert.deepEqual(event.body,{name:'سلام',n:1});
  assert.equal(event.rawBody,bytes.toString());
  assert.deepEqual(event.headers,{'content-type':'application/json','x-github-delivery':'abc','x-hub-signature-256':'sha256=abc'});
  assert.deepEqual(webhookEvent('POST',{},Buffer.from('hello'),'id').body,{});
  assert.deepEqual(webhookEvent('POST',{},Buffer.from('[1,2]'),'id').body,{});
  assert.throws(()=>webhookEvent('POST',{},Buffer.alloc(WEBHOOK_BODY_LIMIT+1),'id'),{code:'invalid_webhook'});
  assert.throws(()=>webhookEvent('POST',{},Buffer.from([0xff]),'id'),{code:'invalid_webhook'});
  assert.throws(()=>webhookEvent('POST',{'x-test':'a\r\nb'},bytes,'id'),{code:'invalid_webhook'});
  assert.throws(()=>webhookEvent('GET',{},bytes,'id'),{code:'invalid_webhook'});
});
test('signature verification uses exact bytes and constant-length comparison',()=>{
  const bytes=Buffer.from('{ "ok": true }'), secret='test secret';
  const signature={header:'x-hub-signature-256',prefix:'sha256='};
  const value=signature.prefix+createHmac('sha256',secret).update(bytes).digest('hex');
  assert.doesNotThrow(()=>verifyWebhookSignature(signature,{[signature.header]:value},bytes,secret));
  assert.throws(()=>verifyWebhookSignature(signature,{[signature.header]:value},Buffer.from('{"ok":true}'),secret),
    {code:'webhook_signature_invalid'});
  assert.throws(()=>verifyWebhookSignature(signature,{},bytes,secret),{code:'webhook_signature_invalid'});
  assert.throws(()=>verifyWebhookSignature(signature,{},bytes,''),{code:'worker_denied'});
});
test('webhook origin accepts only secure origins and local development',()=>{
  assert.equal(webhookOrigin('https://example.com'),'https://example.com');
  assert.equal(webhookOrigin('http://127.0.0.1:8003'),'http://127.0.0.1:8003');
  for (const value of [undefined,'http://example.com','https://user@example.com','https://example.com/path',
    'https://example.com/?secret=x','https://example.com/#x'])
    assert.throws(()=>webhookOrigin(value),{code:'webhook_origin_unavailable'});
});
test('custom verification supports bounded challenges and never exposes stored secrets',()=>{
  const event=webhookEvent('GET',{authorization:'Bearer secret','x-provider':'yes'},Buffer.alloc(0),'id');
  const input=webhookVerificationRequest(event,'/agent-api/worker-hooks/id/token?challenge=hello%20world',
    'https://example.com');
  assert.deepEqual(input,{method:'GET',url:'https://example.com/agent-api/worker-hooks/id/token?challenge=hello%20world',
    query:{challenge:'hello world'},headers:{'x-provider':'yes'},rawBody:''});
  assert.deepEqual(webhookVerificationResponse({status:200,body:'challenge',deliver:false}),
    {status:200,body:'challenge',contentType:'text/plain',deliver:false});
  assert.equal(webhookVerificationResponse({status:201}).deliver,true);
  assert.equal(webhookVerificationResponse({status:401}).deliver,false);
  assert.equal(webhookVerificationResponse({status:401,deliver:true}).deliver,true);
  for (const value of [null,{}, {status:302},{status:500},{status:200,body:'x'.repeat(8193)},
    {status:200,body:'private secret'}, {status:204,body:'x'}, {status:200,contentType:'text/html'},
    {status:200,deliver:'yes'}, {status:200,headers:{}}])
    assert.throws(()=>webhookVerificationResponse(value,{signing:'private secret'}),{code:'invalid_webhook'});
  assert.throws(()=>webhookVerificationRequest(event,'https://evil.example','https://example.com'),{code:'invalid_webhook'});
  assert.throws(()=>webhookVerificationRequest(event,'/agent-api/worker-hooks/id/token?' +
    Array.from({length:65},(_,i)=>'a'+i+'=x').join('&'),'https://example.com'),{code:'invalid_webhook'});
  assert.equal(webhookEvent('HEAD',{},Buffer.alloc(0),'id').method,'HEAD');
});
test('webhook contract is opt-in and validates signing and deduplication',()=>{
  const pkg={manifest:{name:'Events',kind:'webhook',entry:'index.ts',secrets:['signing']},
    files:{'index.ts':'export default () => null'}};
  assert.equal(validatePackage(pkg).manifest.webhook,undefined);
  pkg.manifest.webhook={ratePerMinute:30,retrySafe:false,dedupeHeader:'x-github-delivery',
    signature:{header:'x-hub-signature-256',secret:'signing',prefix:'sha256='}};
  assert.deepEqual(validatePackage(pkg).manifest.webhook,pkg.manifest.webhook);
  for (const change of [
    m=>{m.kind='tool';},m=>{m.webhook.ratePerMinute=601;},m=>{m.webhook.retrySafe=1;},
    m=>{m.webhook.signature.secret='missing';},m=>{m.webhook.signature.header='authorization';},
    m=>{m.webhook.dedupeHeader='x-api-key';},m=>{m.webhook.dedupeHeader=m.webhook.signature.header;},
    m=>{m.webhook.signature.prefix='hmac=';},m=>{m.webhook.extra=true;},
  ]) {
    const copy=structuredClone(pkg); change(copy.manifest); assert.throws(()=>validatePackage(copy));
  }
});
test('custom verification requires unique declared secrets and excludes built-in signing',()=>{
  const pkg={manifest:{name:'Events',kind:'webhook',entry:'index.ts',secrets:['signing'],
    webhook:{ratePerMinute:60,retrySafe:false,verify:{secrets:['signing']}}},
    files:{'index.ts':'export default () => null'}};
  assert.deepEqual(validatePackage(pkg).manifest.webhook.verify,{secrets:['signing']});
  for (const verify of [{secrets:['missing']},{secrets:['signing','signing']},{secrets:[] ,extra:true},{}]) {
    assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,webhook:{...pkg.manifest.webhook,verify}}}));
  }
  assert.throws(()=>validatePackage({...pkg,manifest:{...pkg.manifest,webhook:{...pkg.manifest.webhook,
    signature:{header:'x-signature',secret:'signing',prefix:''}}}}));
});
