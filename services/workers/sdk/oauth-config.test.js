import test from 'node:test';
import assert from 'node:assert/strict';
import { oauthEndpoint, validateOAuthProviders } from './oauth-config.js';
const cfg={authorizationUrl:'https://identity.example.com/oauth/authorize',tokenUrl:'https://identity.example.com/oauth/token',
  clientIdSecret:'CLIENT_ID',clientSecret:'CLIENT_SECRET',scopes:['read:user'],resourceOrigins:['https://api.example.com'],
  authorizationParams:{prompt:'consent'},accessTokenExpireMs:3600000};
const valid=value=>validateOAuthProviders({github:value},['github'],['https://api.example.com']);
test('validates confidential and public clients with scoped secret references',()=>{
  assert.deepEqual(valid(cfg).github,cfg);
  const {clientSecret,...pub}=cfg;
  assert.deepEqual(valid({...pub,clientSecret:null}).github,pub);
});
test('rejects unsafe endpoints, invalid credential names and resource origins',()=>{
  for(const url of ['http://example.com/token','https://127.0.0.1/token','https://[::1]/token','https://localhost/token',
    'https://localhost.local/token','https://example.com:8443/token','https://user@example.com/token',
    'https://example.com/token?secret=1','https://example.com/token#x','https://example.internal/token'])
    assert.throws(()=>oauthEndpoint(url),TypeError,url);
  for(const change of [{clientIdSecret:'invalid name'},{clientSecret:''},{resourceOrigins:['https://evil.example.com']},
    {authorizationParams:{state:'overridden'}},{authorizationParams:{CLIENT_SECRET:'x'}},
    {scopes:['two scopes']},{accessTokenExpireMs:0},{tokenUrl:'https://example.com/?q=1'}])
    assert.throws(()=>valid({...cfg,...change}),TypeError);
  assert.throws(()=>validateOAuthProviders({other:cfg},['github'],['https://api.example.com']),TypeError);
});
