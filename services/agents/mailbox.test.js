import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMailbox, composeMessage, readMessage } from './mailbox.js';
import { makeOAuth, providerConfig } from './oauth.js';
import { vault } from './security.js';

const principal={workspace:'workspace',user:'user'};
const encoded=s=>Buffer.from(s).toString('base64url');
const message={id:'m1',threadId:'t1',internalDate:'1000',labelIds:['INBOX','UNREAD'],payload:{
  headers:[{name:'From',value:'a@example.com'},{name:'Subject',value:'سلام'}],mimeType:'multipart/mixed',parts:[
    {mimeType:'text/plain',body:{data:encoded('متن پیام')}},
    {filename:'file.pdf',mimeType:'application/pdf',body:{attachmentId:'a1',size:10}},
  ]}};

test('reads nested messages and preserves attachments without interpreting HTML',()=>{
  const result=readMessage(message);
  assert.equal(result.body,'متن پیام');
  assert.deepEqual(result.attachments,[{name:'file.pdf',id:'a1',size:10,data:null}]);
  const html=readMessage({...message,payload:{mimeType:'text/html',body:{data:encoded('<b>سلام</b>')}}});
  assert.equal(html.html,'<b>سلام</b>');
});

test('compose encodes Persian and rejects header injection',()=>{
  const raw=Buffer.from(composeMessage('a@example.com','سلام','متن'),'base64url').toString();
  assert.match(raw,/Content-Transfer-Encoding: base64/);
  assert.equal(Buffer.from(raw.split('\r\n\r\n')[1],'base64').toString(),'متن');
  assert.throws(()=>composeMessage('a@example.com\r\nBcc: b@example.com','',''));
  assert.throws(()=>composeMessage('a@example.com','x\r\ny',''));
  assert.doesNotThrow(()=>composeMessage('','','',true));
});

test('mailbox binds every request to the selected owned Google Mail connection',async()=>{
  const calls=[];
  const mailbox=makeMailbox({oauth:{credentials:async(p,id)=>{
    assert.deepEqual(p,principal);
    return {provider:id==='mail' ? 'google-mail' : 'google',token:'token'};
  }},fetchImpl:async(url,init)=>{
    calls.push({url,init});
    return Response.json(url.includes('/messages?') ? {messages:[{id:'m1'}],nextPageToken:'next'} : message);
  }});
  await assert.rejects(mailbox.handle(principal,'drive','list',{}));
  assert.equal(calls.length,0);
  const result=await mailbox.handle(principal,'mail','list',{query:'in:inbox',page:'cursor'});
  assert.equal(result.messages[0].id,'m1'); assert.equal(result.nextPage,'next');
  assert.match(calls[0].url,/pageToken=cursor/);
  assert.equal(calls[0].init.headers.authorization,'Bearer token');
  await assert.rejects(mailbox.handle(principal,'mail','modify',{id:'../bad',operation:'trash'}));
  await assert.rejects(mailbox.handle(principal,'mail','modify',{id:'m1',operation:'delete'}));
});

test('modification, draft update and send use Gmail endpoints and protect existing attachments',async()=>{
  const calls=[];
  const mailbox=makeMailbox({oauth:{credentials:async()=>({provider:'google-mail',token:'token'})},fetchImpl:async(url,init)=>{
    calls.push({url,init}); return Response.json(url.includes('/drafts/d1?') ? {message} : {});
  }});
  await mailbox.handle(principal,'mail','modify',{id:'m1',operation:'archive'});
  assert.deepEqual(JSON.parse(calls[0].init.body),{addLabelIds:[],removeLabelIds:['INBOX']});
  await assert.rejects(mailbox.handle(principal,'mail','draft',{draftId:'d1',to:'a@example.com',subject:'s',body:'b'}));
  assert.equal(calls.length,2);
  await mailbox.handle(principal,'mail','send',{to:'a@example.com',subject:'s',body:'b'});
  assert.match(calls.at(-1).url,/\/messages\/send$/);
});

test('mail OAuth requests only mail permission and selects an account',async()=>{
  const env={AGENTS_PUBLIC_ORIGIN:'https://example.com',AGENTS_GOOGLE_CLIENT_ID:'id',AGENTS_GOOGLE_CLIENT_SECRET:'secret'};
  const config=providerConfig('google-mail',env);
  assert.match(config.scope,/gmail.modify/); assert.doesNotMatch(config.scope,/drive/);
  const oauth=makeOAuth({env,store:{oauthPut:async()=>{}},vault:vault(Buffer.alloc(32,1).toString('base64'))});
  const {url}=await oauth.begin('google-mail',principal);
  const params=new URL(url).searchParams;
  assert.match(params.get('prompt'),/select_account/);
  assert.equal(params.get('access_type'),'offline');
  assert.equal(params.get('redirect_uri'),'https://example.com/agent-api/oauth/callback');
});

test('OAuth stores a verified mail account for the original principal and rejects missing scope',async()=>{
  const env={AGENTS_PUBLIC_ORIGIN:'https://example.com',AGENTS_GOOGLE_CLIENT_ID:'id',AGENTS_GOOGLE_CLIENT_SECRET:'secret'};
  const box=vault(Buffer.alloc(32,2).toString('base64')), records=new Map(), inserts=[];
  let scope='https://www.googleapis.com/auth/gmail.modify';
  const oauth=makeOAuth({env,vault:box,store:{oauthPut:async(k,v)=>records.set(k,v),oauthTake:async k=>{const v=records.get(k);records.delete(k);return v;}},
    pool:{query:async(sql,args)=>{inserts.push(args);return {rows:[]};}},fetchImpl:async url=>url.includes('oauth2.googleapis.com')
      ? Response.json({access_token:'access',refresh_token:'refresh',scope}) : Response.json({email:'person@example.com',email_verified:true})});
  const first=await oauth.begin('google-mail',principal);
  const state=new URL(first.url).searchParams.get('state');
  assert.deepEqual(await oauth.finish(state,first.browser,'code',{workspace:async p=>assert.deepEqual(p,principal)}),
    {workspace:'workspace',provider:'google-mail'});
  assert.equal(inserts[0][1],principal.workspace); assert.equal(inserts[0][2],principal.user);
  assert.equal(inserts[0][3].name,'person@example.com'); assert.ok(inserts[0][3].secret);
  scope='openid email';
  const second=await oauth.begin('google-mail',principal);
  await assert.rejects(oauth.finish(new URL(second.url).searchParams.get('state'),second.browser,'code',{workspace:async()=>{}}));
  assert.equal(inserts.length,1);
});

test('multipart composition preserves recipients and attachments',()=>{
  const raw=Buffer.from(composeMessage('a@example.com, b@example.com','سلام','متن',false,{
    cc:'c@example.com',bcc:'d@example.com',files:[{name:'فایل.txt',data:Buffer.from('content').toString('base64')}],
  }),'base64url').toString();
  assert.match(raw,/Cc: c@example.com/); assert.match(raw,/Bcc: d@example.com/);
  assert.match(raw,/multipart\/mixed/); assert.match(raw,/Y29udGVudA==/);
  assert.throws(()=>composeMessage('a@example.com','s','b',false,{files:[{name:'x\r\ny',data:'YQ=='}]}));
});

test('forward copies source attachments and reply keeps thread headers with attachments',async()=>{
  const calls=[];
  const source={...message,payload:{...message.payload,headers:[...message.payload.headers,{name:'Message-ID',value:'<m1@example.com>'}]}};
  const mailbox=makeMailbox({oauth:{credentials:async()=>({provider:'google-mail',token:'token'})},fetchImpl:async(url,init)=>{
    calls.push({url,init});
    if(url.includes('/attachments/')) return Response.json({data:encoded('file content')});
    if(url.includes('/messages/m1?')) return Response.json(source);
    return Response.json({id:'sent'});
  }});
  await mailbox.handle(principal,'mail','send',{forwardId:'m1',to:'a@example.com',subject:'Fwd',body:'text'});
  const forwarded=JSON.parse(calls.at(-1).init.body);
  assert.match(Buffer.from(forwarded.raw,'base64url').toString(),/multipart\/mixed/);
  assert.ok(calls.some(c=>c.url.includes('/attachments/a1')));
  await mailbox.handle(principal,'mail','reply',{id:'m1',to:'a@example.com',body:'reply',cc:'c@example.com',files:[{name:'a.txt',data:'YQ=='}]});
  const reply=JSON.parse(calls.at(-1).init.body), raw=Buffer.from(reply.raw,'base64url').toString();
  assert.equal(reply.threadId,'t1'); assert.match(raw,/In-Reply-To: <m1@example.com>/);
  assert.match(raw,/Cc: c@example.com/); assert.match(raw,/multipart\/mixed/);
});
