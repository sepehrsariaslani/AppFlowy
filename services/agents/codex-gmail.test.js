import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { makeGmailStore } from './codex-gmail-store.js';
import { makeCodexGmailOAuth } from './codex-gmail-oauth.js';
import { makeCodexGmailTools } from './codex-gmail-mcp.js';
import { hash } from './security.js';

async function temporary(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'codex-gmail-test-'));
  await fs.chmod(dir,0o700);
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.writeFile(path.join(dir,'client.json'),JSON.stringify({installed:{client_id:'client',client_secret:'secret'}}),{mode:0o600});
  return {dir,store:makeGmailStore(dir)};
}

test('connects separate accounts with state and PKCE, encrypts tokens and refreshes independently',async t=>{
  const {dir,store}=await temporary(t);
  let challenge, refreshes=0;
  const oauth=makeCodexGmailOAuth({store,port:0,fetchImpl:async(url,init)=>{
    if (url.includes('/token')) {
      const p=init.body;
      if (p.get('grant_type')==='authorization_code') {
        assert.equal(Buffer.from(hash(p.get('code_verifier')),'hex').toString('base64url'),challenge);
        const id=p.get('code');
        return Response.json({access_token:'access-'+id,refresh_token:'refresh-'+id,expires_in:3600,scope:'openid email https://www.googleapis.com/auth/gmail.modify'});
      }
      refreshes++; return Response.json({access_token:'refreshed',expires_in:3600});
    }
    const id=init.headers.authorization.slice('Bearer access-'.length);
    return Response.json({sub:id,email:id+'@example.com',email_verified:true});
  }});
  t.after(()=>oauth.close());
  for (const id of ['one','two']) {
    const flow=await oauth.begin(), url=new URL(flow.url);
    challenge=url.searchParams.get('code_challenge');
    const callback=new URL(url.searchParams.get('redirect_uri'));
    callback.searchParams.set('state','wrong'); callback.searchParams.set('code',id);
    assert.equal((await fetch(callback)).status,400);
    callback.searchParams.set('state',url.searchParams.get('state'));
    assert.equal((await fetch(callback)).status,200);
    assert.equal(await flow.completion,'connected');
  }
  assert.deepEqual(await oauth.accounts(),[{id:'one',email:'one@example.com'},{id:'two',email:'two@example.com'}]);
  assert.equal((await oauth.credentials(null,'two@example.com')).token,'access-two');
  await store.locked(async()=>{const a=await store.read();a[0].tokens.expiresAt=0;await store.write(a);});
  assert.equal((await oauth.credentials(null,'one')).token,'refreshed'); assert.equal(refreshes,1);
  const encrypted=await fs.readFile(path.join(dir,'accounts.enc'),'utf8');
  assert.doesNotMatch(encrypted,/refresh-one|access-two|one@example/);
  assert.equal((await fs.stat(path.join(dir,'accounts.enc'))).mode & 0o077,0);
  await assert.rejects(oauth.credentials(null,'other'));
});

test('tool routing requires explicit account and validates writes',async()=>{
  const calls=[];
  const app=makeCodexGmailTools({oauth:{accounts:async()=>[{id:'a',email:'a@example.com'},{id:'b',email:'b@example.com'}],close(){}},
    mailbox:{handle:async(_p,id,action,args)=>{calls.push({id,action,args});return {messages:[{id, date:1}],nextPage:''};}}});
  const inbox=await app.call('gmail_inbox'); assert.equal(inbox.messages.length,2);
  await app.call('gmail_reply',{account:'b',id:'m',to:'x@example.com',body:'reply'});
  assert.equal(calls.at(-1).id,'b'); assert.equal(calls.at(-1).action,'reply');
  await assert.rejects(app.call('gmail_send',{to:'x@example.com',subject:'s',body:'b'}));
  await assert.rejects(app.call('gmail_disconnect',{account:'a',confirm:false}));
});

test('stdio MCP server advertises tools and returns an empty account list without credentials',async t=>{
  const {dir}=await temporary(t);
  const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('./codex-gmail-mcp.js',import.meta.url))],
    env:{...process.env,CODEX_GMAIL_HOME:dir}});
  const client=new Client({name:'test',version:'1'});
  t.after(()=>client.close());
  await client.connect(transport);
  const {tools}=await client.listTools(); assert.ok(tools.some(t=>t.name==='gmail_reply'));
  const result=await client.callTool({name:'gmail_accounts',arguments:{}});
  assert.deepEqual(JSON.parse(result.content[0].text),[]);
});

test('setup installs a private desktop client and never replaces an existing client',async t=>{
  const {dir}=await temporary(t);
  const home=path.join(dir,'private'), store=makeGmailStore(home);
  await store.installClient(path.join(dir,'client.json'));
  assert.deepEqual(await store.client(),{id:'client',secret:'secret'});
  assert.equal((await fs.stat(path.join(home,'client.json'))).mode & 0o077,0);
  await assert.rejects(store.installClient(path.join(dir,'client.json')));
});
