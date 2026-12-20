import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeRows, nextDaily, normalizeReport, sourceKey, makeSearchConsole } from './search-console.js';
import { providerConfig } from './oauth.js';
import { Problem } from './security.js';
import { makeAuth } from './auth.js';

test('reports an unavailable Cloud permission route without granting access',async()=>{
  const auth=makeAuth({cloudUrl:'http://cloud',fetchImpl:async()=>new Response(null,{status:404})});
  await assert.rejects(auth.cloud('/permission','token',{notFoundCode:'search_console_cloud_unsupported'}),
    e=>e.status===501 && e.code==='search_console_cloud_unsupported');
  await assert.rejects(auth.cloud('/other','token'),e=>e.code==='access_denied');
});

test('report validation, source identity and Tehran scheduling',()=>{
  assert.deepEqual(normalizeReport({type:'image',country:'IRN',device:'mobile'}),{
    type:'image',country:'irn',device:'MOBILE',window:'rolling'
  });
  for (const input of [{type:'invalid'},{country:'IR'},{device:'phone'},{window:'fixed',start:'2025-02-30',end:'2025-03-01'},
    {window:'fixed',start:'2025-03-02',end:'2025-03-01'}])
    assert.throws(()=>normalizeReport(input),Problem);
  assert.notEqual(sourceKey('query',['a']),sourceKey('page',['a']));
  assert.notEqual(sourceKey('pair',['a','b']),sourceKey('pair',['b','a']));
  assert.equal(nextDaily(new Date('2026-12-20T23:00:00Z')).toISOString(),'2026-12-20T23:30:00.000Z');
  assert.equal(nextDaily(new Date('2026-12-20T23:30:00Z')).toISOString(),'2026-12-21T23:30:00.000Z');
  assert.throws(()=>decodeRows([{keys:['x'],clicks:1}], 'query'),Problem);
  assert.equal(decodeRows([{keys:['x'],clicks:2,impressions:4,ctr:.5,position:1}], 'query')[0].sourceKey,sourceKey('query',['x']));
});
test('Google connection requests only Search Console read access',()=>{
  const config=providerConfig('google-search-console',{AGENTS_GOOGLE_CLIENT_ID:'id',AGENTS_GOOGLE_CLIENT_SECRET:'secret',
    AGENTS_PUBLIC_ORIGIN:'https://example.test'});
  assert.equal(config.scope,'openid email https://www.googleapis.com/auth/webmasters.readonly');
  assert.equal(config.redirect,'https://example.test/agent-api/oauth/callback');
});
test('preview checks the property, paginates and sends final-data filters',async()=>{
  const calls=[], connection='12345678-1234-4234-8234-123456789abc';
  const pool={query:async()=>({rows:[{provider:'google-search-console'}]})};
  const auth={workspace:async()=> 'workspace-token'};
  const oauth={credentials:async()=>({token:'google-token'})};
  const fetchImpl=async(url,options)=>{
    calls.push({url,options});
    if (url.endsWith('/sites')) return Response.json({siteEntry:[{siteUrl:'sc-domain:example.test',permissionLevel:'siteOwner'},
      {siteUrl:'sc-domain:other.test',permissionLevel:'siteUnverifiedUser'}]});
    const body=JSON.parse(options.body);
    assert.deepEqual(body.dimensions,['query','page']);
    assert.equal(body.dataState,'final');
    assert.equal(body.startRow,50);
    assert.deepEqual(body.dimensionFilterGroups[0].filters.map(f=>f.expression),['irn','MOBILE']);
    return Response.json({rows:Array.from({length:51},(_,i)=>({keys:['q'+i,'https://example.test/'+i],clicks:1,impressions:2,ctr:.5,position:3}))});
  };
  const service=makeSearchConsole({pool,auth,oauth,fetchImpl});
  const p={workspace:connection,user:connection};
  const report={window:'fixed',start:'2025-01-01',end:'2025-01-31',country:'IRN',device:'MOBILE'};
  const result=await service.preview(p,connection,{property:'sc-domain:example.test',report,kind:'pair',offset:50});
  assert.equal(result.rows.length,50); assert.equal(result.next,100);
  assert.match(calls[1].url,/sites\/sc-domain%3Aexample.test\/searchAnalytics\/query$/);
  await assert.rejects(service.preview(p,connection,{property:'sc-domain:other.test',report}),e=>e.code==='search_console_access');
});

test('Google OAuth binds reconnects to the same verified account and never stores tokens in clear',async()=>{
  const {makeOAuth}=await import('./oauth.js');
  const {vault}=await import('./security.js');
  const box=vault(Buffer.alloc(32,7).toString('base64')), pending=new Map(), objects=new Map();
  const p={workspace:'12345678-1234-4234-8234-123456789abc',user:'12345678-1234-4234-8234-123456789def'};
  const store={
    oauthPut:async(key,value)=>pending.set(key,value),
    oauthTake:async(key)=>{const v=pending.get(key);pending.delete(key);return v;},
    get:async(_p,_kind,id)=>objects.get(id)
  };
  const pool={query:async(sql,args)=>{
    if (sql.startsWith('INSERT')) objects.set(args[0],{data:args[3],version:1});
    else if (sql.startsWith('UPDATE')) objects.set(args[1],{data:args[0],version:args[4]+1});
    else throw new Error('Unexpected SQL');
    return {rowCount:1};
  }};
  let subject='google-subject';
  const fetchImpl=async(url)=>url==='https://oauth2.googleapis.com/token' ?
    Response.json({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600,
      scope:'openid email https://www.googleapis.com/auth/webmasters.readonly'}) :
    Response.json({sub:subject,email:'me@example.test',email_verified:true});
  const oauth=makeOAuth({store,pool,vault:box,fetchImpl,env:{AGENTS_GOOGLE_CLIENT_ID:'client',
    AGENTS_GOOGLE_CLIENT_SECRET:'secret',AGENTS_PUBLIC_ORIGIN:'https://example.test'}});
  const auth={workspace:async()=> 'token'};
  const first=await oauth.begin('google-search-console',p);
  const state=new URL(first.url).searchParams.get('state');
  await oauth.finish(state,first.browser,'code',auth);
  const [id,record]=[...objects][0];
  assert.equal(record.data.subject,subject);
  assert.doesNotMatch(JSON.stringify(record.data),/access-secret|refresh-secret/);
  const reconnect=await oauth.begin('google-search-console',p,id);
  subject='different-account';
  await assert.rejects(oauth.finish(new URL(reconnect.url).searchParams.get('state'),reconnect.browser,'code',auth),
    e=>e.code==='invalid_connection');
  assert.equal(objects.get(id).version,1);
});

test('Google OAuth reports safe causes for denied access and rejected authorization codes',async()=>{
  const {makeOAuth}=await import('./oauth.js');
  const {vault}=await import('./security.js');
  const box=vault(Buffer.alloc(32,8).toString('base64')), pending=new Map();
  const p={workspace:'12345678-1234-4234-8234-123456789abc',user:'12345678-1234-4234-8234-123456789def'};
  const store={oauthPut:async(key,value)=>pending.set(key,value),oauthTake:async(key)=>{const v=pending.get(key);pending.delete(key);return v;}};
  const oauth=makeOAuth({store,pool:{query:async()=>({rowCount:1})},vault:box,
    fetchImpl:async()=>Response.json({error:'invalid_grant'},{status:400}),
    env:{AGENTS_GOOGLE_CLIENT_ID:'client',AGENTS_GOOGLE_CLIENT_SECRET:'secret',AGENTS_PUBLIC_ORIGIN:'https://example.test'}});
  const auth={workspace:async()=> 'token'};
  const denied=await oauth.begin('google-search-console',p);
  await assert.rejects(oauth.finish(new URL(denied.url).searchParams.get('state'),denied.browser,null,auth,'access_denied'),
    e=>e.oauthFailure==='google_oauth_cancelled' && e.oauthDetail==='access_denied' && e.oauthWorkspace===p.workspace);
  const rejected=await oauth.begin('google-search-console',p);
  await assert.rejects(oauth.finish(new URL(rejected.url).searchParams.get('state'),rejected.browser,'expired-code',auth),
    e=>e.oauthFailure==='google_oauth_code' && e.oauthDetail==='invalid_grant' && e.oauthWorkspace===p.workspace);
});

test('Google OAuth identifies token and identity transport failures without exposing errors',async()=>{
  const {makeOAuth}=await import('./oauth.js');
  const {vault}=await import('./security.js');
  const box=vault(Buffer.alloc(32,9).toString('base64')), pending=new Map();
  const p={workspace:'12345678-1234-4234-8234-123456789abc',user:'12345678-1234-4234-8234-123456789def'};
  const store={oauthPut:async(key,value)=>pending.set(key,value),oauthTake:async(key)=>{const v=pending.get(key);pending.delete(key);return v;}};
  let tokenAvailable=false;
  const oauth=makeOAuth({store,pool:{},vault:box,fetchImpl:async(url)=>{
    if (tokenAvailable && url==='https://oauth2.googleapis.com/token')
      return Response.json({access_token:'test-token',refresh_token:'test-refresh'});
    throw new TypeError('sensitive transport details');
  },env:{AGENTS_GOOGLE_CLIENT_ID:'client',AGENTS_GOOGLE_CLIENT_SECRET:'secret',AGENTS_PUBLIC_ORIGIN:'https://example.test'}});
  for (const [available,detail] of [[false,'token_transport_error'],[true,'identity_transport_error']]) {
    tokenAvailable=available;
    const tx=await oauth.begin('google-search-console',p);
    await assert.rejects(oauth.finish(new URL(tx.url).searchParams.get('state'),tx.browser,'code',{workspace:async()=> 'token'}),
      e=>e.oauthDetail===detail && e.oauthFailure==='google_oauth_failed');
  }
});

test('disconnecting a Google connection preserves a grant shared with another connection',async()=>{
  const {makeOAuth}=await import('./oauth.js');
  for (const provider of ['google','google-mail','google-search-console']) {
    const queries=[];
    const client={
      async query(sql,args) {
        queries.push(sql);
        if (sql.startsWith('DELETE')) return {rows:[{data:{provider,name:'me@example.test'}}]};
        if (sql.startsWith('SELECT')) {
          assert.equal(args[0],'me@example.test');
          return {rowCount:1,rows:[{}]};
        }
        return {rowCount:1,rows:[]};
      },
      release() {}
    };
    const oauth=makeOAuth({pool:{connect:async()=>client},fetchImpl:async()=>{throw new Error('Unexpected revocation');}});
    assert.deepEqual(await oauth.disconnect({workspace:'workspace',user:'user'},'connection'),{revoked:false,sharedGrant:true});
    assert.equal(queries.some(sql=>sql.startsWith('UPDATE')),provider==='google-search-console');
  }
});
