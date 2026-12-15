import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGmailReply } from './gmail-reply.js';
import { makeIntegrations } from './integrations.js';

const original = {threadId:'thread_1',payload:{headers:[
  {name:'Message-ID',value:'<original@example.com>'},
  {name:'References',value:'<previous@example.com>'},
  {name:'Subject',value:'سلام'},
]}};

test('builds a UTF-8 reply with thread and original message references', () => {
  const result=makeGmailReply(original,'person@example.com','سلام\nپاسخ');
  const mime=Buffer.from(result.raw,'base64url').toString('utf8');
  assert.equal(result.threadId,'thread_1');
  assert.match(mime,/In-Reply-To: <original@example.com>\r\n/);
  assert.match(mime,/References: <previous@example.com>\r\n <original@example.com>\r\n/);
  assert.match(mime,/Subject: =\?UTF-8\?B\?/);
  assert.equal(Buffer.from(mime.split('\r\n\r\n')[1],'base64').toString('utf8'),'سلام\nپاسخ');
});

test('rejects injected or missing reply headers and recipients', () => {
  for (const to of ['a@example.com\r\nBcc: b@example.com','a@example.com, b@example.com']) {
    assert.throws(()=>makeGmailReply(original,to,'body'));
  }
  for (const value of ['<x>\r\nBcc: a@example.com','', 'not-an-id']) {
    assert.throws(()=>makeGmailReply({...original,payload:{headers:[{name:'Message-ID',value}]}},'a@example.com','body'));
  }
  assert.throws(()=>makeGmailReply({...original,threadId:''},'a@example.com','body'));
});

test('reply tool is a write and sends only after reading the selected account message', async () => {
  const calls=[];
  const p={workspace:'workspace',user:'user'};
  const integration=makeIntegrations({
    store:{get:async()=>({data:{provider:'google'}})},
    oauth:{credentials:async(principal,id)=>{ assert.deepEqual(principal,p); assert.equal(id,'account'); return {provider:'google',token:'secret'}; }},
    fetchImpl:async(url,options)=>{
      calls.push({url,options});
      return {ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>calls.length===1 ? original : {id:'sent'}};
    },
  });
  const tool=(await integration.catalog(p,['account'])).find(t=>t.remoteName==='gmail_reply');
  assert.equal(tool.write,true);
  assert.deepEqual(await integration.execute(p,tool,{id:'message_1',to:'person@example.com',body:'پاسخ'}),{id:'sent'});
  assert.match(calls[0].url,/messages\/message_1\?format=metadata/);
  assert.match(calls[1].url,/messages\/send$/);
  assert.equal(JSON.parse(calls[1].options.body).threadId,'thread_1');
});
