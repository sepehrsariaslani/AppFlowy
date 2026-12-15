import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { sealCredential, verifyIdentity } from './chatgpt-connect.mjs';
import { chatgptVmAccess, decryptChatgptFile, enrollChatgptVm, importChatgpt, selfHostedChatgpt } from './chatgpt.js';
import { hash, vault } from './security.js';

const pass='a long test passphrase';
const host='urn:uuid:'+randomUUID();
const env={AGENTS_CHATGPT_SELF_HOSTED_VM:'true',AGENTS_CHATGPT_HOST_ID:host};
const scope='openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';

test('personal VM enrollment is single-owner and requires the one-time code',async()=>{
  const code=randomBytes(32).toString('base64url'), config={...env,AGENTS_CHATGPT_ENROLLMENT_HASH:hash(code)};
  const owner={user:randomUUID()}, other={user:randomUUID()};
  let stored;
  const pool={query:async(sql,params)=>{
    if (sql.startsWith('INSERT')) { stored ??= params[0]; return {rows:[]}; }
    return {rows:stored ? [{owner_id:stored}] : []};
  }};
  assert.deepEqual(await chatgptVmAccess(pool,owner,config),{allowed:false,enrollment:true});
  await assert.rejects(enrollChatgptVm(pool,owner,config,'wrong'),e=>e.code==='access_denied');
  await enrollChatgptVm(pool,owner,config,code);
  assert.deepEqual(await chatgptVmAccess(pool,owner,config),{allowed:true,enrollment:false});
  await assert.rejects(enrollChatgptVm(pool,other,config,code),e=>e.code==='access_denied');
  assert.deepEqual(await chatgptVmAccess(pool,other,config),{allowed:false,enrollment:false});
});

test('local connector verifies signed identity, audience, expiry and nonce',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url');
  const claims={iss:'https://auth.openai.com',aud:'oaiapp_test',sub:'subject',nonce:'nonce',
    iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300};
  const token=payload=>{
    const body=header+'.'+Buffer.from(JSON.stringify(payload)).toString('base64url');
    return body+'.'+sign('sha256',Buffer.from(body),privateKey).toString('base64url');
  };
  const keys={keys:[{...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'}]};
  assert.equal(verifyIdentity(token(claims),'oaiapp_test','nonce',keys).sub,'subject');
  assert.throws(()=>verifyIdentity(token(claims),'other','nonce',keys));
  assert.throws(()=>verifyIdentity(token(claims),'oaiapp_test','other',keys));
  assert.throws(()=>verifyIdentity(token({...claims,exp:1}),'oaiapp_test','nonce',keys));
});

test('encrypted import validates identity and rotates the token before scoped storage',async()=>{
  const data={clientId:'oaiapp_test123',hostId:host,idToken:'signed-id-token',
    nonce:'nonce',subject:'subject',refreshToken:'old-refresh-token',scope};
  const file=JSON.stringify(sealCredential(data,pass));
  assert.deepEqual(await decryptChatgptFile(file,pass),data);
  await assert.rejects(decryptChatgptFile(file,'another long password'),e=>e.code==='invalid_chatgpt_file');
  assert.equal(selfHostedChatgpt({AGENTS_CHATGPT_SELF_HOSTED_VM:'true'}),false);
  const p={workspace:randomUUID(),user:randomUUID()};
  const box=vault(randomBytes(32).toString('base64'));
  let inserted;
  const options={file,passphrase:pass,p,env,vault:box,
    verify:async()=>({payload:{sub:'subject',nonce:'nonce',email:'test@example.com'}}),
    fetchImpl:async(url,init)=>{
      assert.equal(url,'https://auth.openai.com/api/accounts/oauth/token');
      assert.equal(init.body.get('client_id'),data.clientId);
      assert.equal(init.body.get('refresh_token'),data.refreshToken);
      return Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600,scope});
    },
    pool:{query:async(sql,params)=>{
      if (sql.startsWith('SELECT')) return {rows:[{owner_id:p.user}]};
      inserted=params;return {rows:[{id:params[0]}]};
    }}
  };
  const result=await importChatgpt(options);
  assert.equal(result.id,inserted[0]);
  assert.equal(inserted[1],p.workspace); assert.equal(inserted[2],p.user);
  const saved=box.open(inserted[3].secret,p.workspace+':'+p.user+':'+result.id);
  assert.equal(saved.refresh_token,'new-refresh'); assert.equal(saved.vmHostId,host);
  await assert.rejects(importChatgpt({...options,env:{}}),e=>e.code==='provider_unavailable');
  await assert.rejects(importChatgpt({...options,p:{...p,user:randomUUID()},
    pool:{query:async()=>({rows:[{owner_id:p.user}]})}}),e=>e.code==='provider_unavailable');
  const otherHost=JSON.stringify(sealCredential({...data,hostId:'urn:uuid:'+randomUUID()},pass));
  await assert.rejects(importChatgpt({...options,file:otherHost}),e=>e.code==='invalid_chatgpt_file');
  await assert.rejects(importChatgpt({...options,verify:async()=>({payload:{sub:'wrong',nonce:'nonce'}})}),
    e=>e.code==='invalid_chatgpt_identity');
  await assert.rejects(importChatgpt({...options,fetchImpl:async()=>new Response('',{status:401})}),
    e=>e.code==='provider_reconnect');
});
