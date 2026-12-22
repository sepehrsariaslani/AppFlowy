import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

import { createAgentServer } from './server.js';
import { vault } from './security.js';
import { signGoTrueToken } from '../local-mcp/oauth.js';

const url=process.env.AGENTS_PAGE_TEST_DATABASE_URL;

test('page chat persists, resumes and checks access through the HTTP API', {skip:!url,timeout:60000},async(t)=>{
  const pool=new pg.Pool({connectionString:url});
  let app;
  t.after(async()=>{
    if (app) {
      await app.stopWorker();
      await new Promise(resolve=>app.server.close(resolve));
      app.closeCodex();
    }
    await pool.end();
  });
  const db=(await pool.query('SELECT current_database() AS name')).rows[0].name;
  assert.match(db,/^hambaft_agents_test_/,'Use a dedicated test database');
  await pool.query(`CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false);
    CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz DEFAULT now(),not_after timestamptz)`);
  for (const file of ['schema.sql','workers-schema.sql'])
    await pool.query(await readFile(new URL('./'+file,import.meta.url),'utf8'));

  const workspace=randomUUID(),user=randomUUID(),session=randomUUID(),page=randomUUID(),connection=randomUUID();
  const secret='isolated-test-secret',key=randomBytes(32).toString('base64');
  await pool.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[user,'page-test@example.com']);
  await pool.query('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)',[session,user]);
  const sealed=vault(key).seal({access_token:'test-token',expiresAt:Date.now()+3600000},workspace+':'+user+':'+connection);
  await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",
    [connection,workspace,user,{name:'test',provider:'chatgpt',secret:sealed}]);
  const pkg={manifest:{name:'Sales',kind:'customPage',entry:'index.tsx',placements:['page'],databases:{}},
    files:{'index.tsx':'export default function Page() { return null; }'}};
  let responsePackage=pkg;
  const modelRequests=[];
  let allowed=true;
  const fetchImpl=async(input,init={})=>{
    const target=new URL(input);
    if (target.hostname==='cloud') {
      const path=target.pathname;

      if (path==='/api/workspace') return Response.json({code:0,data:[{workspace_id:workspace,role:2}]});
      if (path.endsWith('/permission')) return Response.json({code:0,data:{object_id:page,collab_type:0,can_read:true,can_write:allowed}});
      if (path.endsWith('/folder')) return Response.json({code:0,data:{view_id:page,is_locked:false}});
      throw new Error('Unexpected Cloud request');
    }
    if (target.pathname==='/v1/models') return Response.json({data:[{id:'test-model'}]});
    if (target.pathname==='/v1/responses') {
      modelRequests.push(JSON.parse(init.body));
      const text=JSON.stringify({message:'صفحه آماده است',package:responsePackage});
      const events=[{type:'response.output_text.delta',delta:text},
        {type:'response.completed',response:{status:'completed',output:[],usage:{total_tokens:1}}}];

      return new Response(events.map(event=>'data: '+JSON.stringify(event)+'\n\n').join(''));
    }
    throw new Error('Unexpected request');
  };
  app=createAgentServer({pool,env:{AGENTS_VAULT_KEY:key,AGENTS_PUBLIC_ORIGIN:'https://example.test',
    APPFLOWY_GOTRUE_JWT_SECRET:secret,APPFLOWY_CLOUD_BASE_URL:'http://cloud',
    AGENTS_CHATGPT_HOSTED_APPROVED:'true',AGENTS_CHATGPT_CLIENT_ID:'test-client'},fetchImpl});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  app.startWorker();
  const token=signGoTrueToken({userId:user,sessionId:session,email:'page-test@example.com',secret});
  const base='http://127.0.0.1:'+app.server.address().port+'/agent-api/w/'+workspace+'/';
  const request=async(path,method='GET',data)=>fetch(base+path,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    ...(data ? {body:JSON.stringify(data)} : {})});
  const api=async(...args)=>{
    const response=await request(...args);

    assert.ok(response.ok,await response.clone().text());
    return response.json();
  };
  const complete=async id=>{
    for (let i=0;i<100;i++) {
      const run=await api('runs/'+id);

      if (run.status==='completed') return;
      if (run.status==='failed') throw new Error('Page generation failed');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('Page generation timed out');
  };
  const chat=await api('objects/chat','POST',{name:'Page',workspaceAccess:false,pageBuilderId:page});
  assert.deepEqual(await api('objects/chat'),[]);
  assert.equal((await request('objects/chat/'+chat.id)).status,404);
  await api('workers/page-drafts/'+page,'PUT',{expectedRevision:0,data:{chatId:chat.id}});
  const first={pageId:page,requestId:randomUUID(),prompt:'صفحه فروش بساز',model:'test-model'};
  const run=await api('chats/'+chat.id+'/page-draft','POST',first);
  assert.equal((await api('chats/'+chat.id+'/page-draft','POST',first)).id,run.id);
  assert.equal((await request('chats/'+chat.id+'/page-draft','POST',{...first,prompt:'درخواست دیگر'})).status,409);
  await complete(run.id);
  const reply=await api('runs/'+run.id+'/page-draft?pageId='+page);

  assert.equal(reply.message,'صفحه آماده است');
  assert.equal(reply.package.manifest.kind,'customPage');
  assert.deepEqual(modelRequests[0].tools,[]);
  assert.equal(modelRequests.length,1);
  const second=await api('chats/'+chat.id+'/page-draft','POST',{
    ...first,requestId:randomUUID(),prompt:'عنوان را عوض کن',package:pkg,
  });

  await complete(second.id);
  assert.equal(modelRequests.length,2);
  assert.ok(modelRequests[1].input.some(item=>item.role==='assistant' && item.content==='صفحه آماده است'));
  assert.match(JSON.stringify(modelRequests[1].input),/عنوان را عوض کن/);
  allowed=false;
  assert.equal((await request('runs/'+run.id+'/page-draft?pageId='+page)).status,403);
  assert.equal((await request('chats/'+chat.id+'/page-draft','POST',{...first,requestId:randomUUID()})).status,403);
  allowed=true;
  responsePackage={...pkg,manifest:{...pkg.manifest,kind:'customView',placements:['view'],databases:{source:'read'}}};
  const componentChat=await api('objects/chat','POST',{name:'View',workspaceAccess:false,pageBuilderId:page});
  const componentRequest={pageId:page,requestId:randomUUID(),prompt:'نمای فروش بساز',model:'test-model',
    kind:'customView',placement:'view'};
  const componentRun=await api('chats/'+componentChat.id+'/component-draft','POST',componentRequest);
  assert.equal((await api('chats/'+componentChat.id+'/component-draft','POST',componentRequest)).id,componentRun.id);
  await complete(componentRun.id);
  const componentReply=await api('runs/'+componentRun.id+'/page-draft?pageId='+page);
  assert.equal(componentReply.package.manifest.kind,'customView');
  assert.deepEqual(componentReply.package.manifest.databases,{source:'read'});
  assert.equal((await request('chats/'+componentChat.id+'/component-draft','POST',{
    ...componentRequest,requestId:randomUUID(),placement:'row',package:responsePackage,
  })).status,400);
  const revision=await api('chats/'+componentChat.id+'/component-draft','POST',{
    ...componentRequest,requestId:randomUUID(),prompt:'عنوان را تغییر بده',package:responsePackage,
  });
  await complete(revision.id);
  assert.ok(modelRequests.at(-1).input.some(item=>item.role==='assistant' && item.content==='صفحه آماده است'));
  const normalChat=await api('objects/chat','POST',{name:'گفتگوی من'});
  const normalRun=await api('chats/'+normalChat.id+'/run','POST',{prompt:'رقبا را بررسی کن',model:'test-model'});
  await complete(normalRun.id);
  const shared=await api('chats/'+normalChat.id+'/component-draft','POST',{
    ...componentRequest,requestId:randomUUID(),prompt:'نمای SWOT بساز',
  });
  await complete(shared.id);
  assert.ok(modelRequests.at(-1).input.some(item=>item.role==='user' && item.content==='رقبا را بررسی کن'));
  assert.ok((await api('runs?chatId='+normalChat.id)).some(item=>item.id===shared.id));
  const savedPage=await api('workers/page-drafts/'+page);
  await api('workers/page-drafts/'+page,'PUT',{expectedRevision:savedPage.revision,data:{chatId:normalChat.id}});
  responsePackage=pkg;
  const sharedPage=await api('chats/'+normalChat.id+'/page-draft','POST',{
    ...first,requestId:randomUUID(),prompt:'صفحه سفارشی بساز',
  });
  await complete(sharedPage.id);
  assert.equal((await api('runs/'+sharedPage.id+'/page-draft?pageId='+page)).package.manifest.kind,'customPage');
  allowed=false;
  assert.equal((await request('runs/'+componentRun.id+'/page-draft?pageId='+page)).status,403);
  assert.equal((await request('runs?chatId='+normalChat.id)).status,403);
  assert.equal((await request('runs/'+shared.id)).status,403);
  assert.equal((await request('chats/'+normalChat.id+'/run','POST',{prompt:'ادامه بده',model:'test-model'})).status,403);

});
