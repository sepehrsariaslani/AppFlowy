import assert from 'node:assert/strict';
import test from 'node:test';
import { signAgentRequest, verifyAgentRequest, isReadOperation } from './agent-bridge.js';
import { signGoTrueToken } from './oauth.js';
import { createLocalMcpServer } from './server.js';

const secret='test-secret-with-at-least-thirty-two-characters';
const workspace='12345678-1234-4234-8234-123456789abc';
const user='12345678-1234-4234-8234-123456789def';
const session='12345678-1234-4234-8234-123456789bbb';

test('agent signatures bind the body and expire',()=>{
  const now=Date.now(), timestamp=String(now), body='{"action":"search"}';
  const signature=signAgentRequest(secret,timestamp,body);
  assert.equal(verifyAgentRequest(secret,timestamp,body,signature,now),true);
  assert.equal(verifyAgentRequest(secret,timestamp,body+' ',signature,now),false);
  assert.equal(verifyAgentRequest(secret,timestamp,body,signature,now+30001),false);
  assert.equal(verifyAgentRequest(secret,timestamp,body,'bad',now),false);
  assert.equal(isReadOperation({requiredScope:'read',destructive:true}),false);
  assert.equal(isReadOperation({requiredScope:'read',requiredScopes:['read','write']}),false);
});

test('signed bridge checks membership and separates reads from approved writes',async t=>{
  let member=true;
  const server=createLocalMcpServer({config:{origin:'https://app.example.test',jwtSecret:secret,cloudBaseUrl:'http://cloud'},
    store:{},fetchImpl:async url=>{
      const data=url.pathname==='/api/workspace' ? (member ? [{workspace_id:workspace,role:'Owner'}] : [])
        : url.pathname.endsWith('/database') ? [] : {view_id:workspace,children:[]};
      return Response.json({code:0,data});
    }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/internal/agent-tools';
  const token=signGoTrueToken({userId:user,sessionId:session,email:'user@example.test',secret});
  async function send(input,signed=true) {
    const body=JSON.stringify({workspaceId:workspace,token,...input}), time=String(Date.now());
    return fetch(url,{method:'POST',headers:{'content-type':'application/json','x-agent-time':time,
      'x-agent-signature':signed ? signAgentRequest(secret,time,body) : 'invalid'},body});
  }
  assert.equal((await send({action:'search'},false)).status,403);
  assert.equal((await send({action:'search',token:'invalid'})).status,401);
  const search=await (await send({action:'search',query:'database',offset:0})).json();
  assert.ok(search.tools.some(tool=>tool.name==='get_database' && tool.readOnly));
  const description=await (await send({action:'describe',name:'create_database_field'})).json();
  assert.equal(description.readOnly,false);
  assert.ok(description.parameters.properties);
  assert.equal((await send({action:'read',name:'create_database_field',arguments:{}})).status,403);
  assert.equal((await send({action:'write',name:'create_database_field',arguments:{},approved:false})).status,403);
  const read=await (await send({action:'read',name:'list_databases',arguments:{}})).json();
  assert.deepEqual(read.result,[]);
  member=false;
  assert.equal((await send({action:'search'})).status,403);
});
