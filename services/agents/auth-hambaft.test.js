import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { makeAuth } from './auth.js';

async function hambaftToken(user, session) {
  return new SignJWT({session_id:session,role:'authenticated',aud:'authenticated'})
    .setProtectedHeader({alg:'HS256'})
    .setSubject(user)
    .setIssuer('https://app.hambaft.ir/hambaft-core/gotrue')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode('hambaft-test-signing-key-that-is-not-the-cloud-key'));
}

test('builder notifications accept a Hambaft token only for a workspace Core confirms',async()=>{
  const user=randomUUID(),session=randomUUID(),workspace=randomUUID(),other=randomUUID();
  const token=await hambaftToken(user,session);
  let calls=0;
  const auth=makeAuth({secret:'cloud-session-secret',cloudUrl:'http://cloud',hambaftCoreUrl:'http://hambaft_core:8080',
    fetchImpl:async(url,init)=>{
      calls++;
      assert.equal(String(url),'http://hambaft_core:8080/api/workspace');
      assert.equal(init.redirect,'error');
      assert.equal(init.headers.authorization,'Bearer '+token);
      return Response.json({code:0,data:[{workspace_id:workspace,role:'Member'}]});
    }});

  const principal=await auth.authenticateBuilderNotifications('Bearer '+token,workspace);

  assert.equal(calls,1);
  assert.deepEqual(principal,{user,session,workspace,role:'Member',audience:'authenticated',backend:'hambaft'});
  await assert.rejects(auth.authenticateBuilderNotifications('Bearer '+token,other),{status:403,code:'access_denied'});
  assert.equal(calls,2);
});

test('builder notification Hambaft fallback fails closed for invalid tokens or unavailable Core',async()=>{
  let calls=0;
  const auth=makeAuth({secret:'cloud-session-secret',cloudUrl:'http://cloud',hambaftCoreUrl:'http://hambaft_core:8080',
    fetchImpl:async()=>{calls++;return new Response(null,{status:503});}});
  const workspace=randomUUID();

  await assert.rejects(auth.authenticateBuilderNotifications(undefined,workspace),{status:401,code:'session_expired'});
  await assert.rejects(auth.authenticateBuilderNotifications('Bearer invalid',workspace),{status:502,code:'hambaft_core_unavailable'});
  assert.equal(calls,1);
});
