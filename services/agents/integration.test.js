import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { createAgentServer } from './server.js';
import { makeAuth } from './auth.js';
import { hash, vault } from './security.js';
import { signGoTrueToken } from '../local-mcp/oauth.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('private agent, approval, execution, persistence and revoked session', {skip:!url,timeout:60000},async(t)=>{
  const pool=new pg.Pool({connectionString:url});
  const db=(await pool.query('SELECT current_database() AS name')).rows[0].name;
  assert.match(db,/^hambaft_agents_test_/,'Use a dedicated test database');
  await pool.query(`CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false);
    CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz DEFAULT now(),not_after timestamptz)`);
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await t.test('session validation works with GoTrue RLS and a restricted runtime role',async sub=>{
    const client=await pool.connect();
    try {
      const {rows:[privileges]}=await client.query(
        'SELECT rolsuper OR rolcreaterole AS allowed FROM pg_roles WHERE rolname=current_user');
      if (!privileges.allowed) { sub.skip('Requires a test database role with CREATEROLE'); return; }
      const role='agent_test_'+randomBytes(8).toString('hex');
      const user=randomUUID(),session=randomUUID(),workspace=randomUUID(),secret='test-rls-secret';
      await client.query('BEGIN');
      await client.query(`CREATE ROLE ${role} NOLOGIN;
        GRANT ${role} TO CURRENT_USER;
        ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;
        ALTER TABLE auth.sessions ENABLE ROW LEVEL SECURITY;
        GRANT USAGE ON SCHEMA auth,hambaft_agents TO ${role};
        GRANT SELECT(id) ON auth.users,auth.sessions TO ${role};
        GRANT EXECUTE ON FUNCTION hambaft_agents.valid_session(uuid,uuid) TO ${role}`);
      await client.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[user,'rls@example.com']);
      await client.query('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)',[session,user]);
      await client.query('SET LOCAL ROLE '+role);
      assert.equal((await client.query('SELECT id FROM auth.users WHERE id=$1',[user])).rowCount,0);
      assert.equal((await client.query('SELECT id FROM auth.sessions WHERE id=$1',[session])).rowCount,0);
      const auth=makeAuth({pool:client,secret,cloudUrl:'http://cloud',fetchImpl:async()=>
        Response.json({code:0,data:[{workspace_id:workspace,role:2}]})});
      const token=signGoTrueToken({userId:user,sessionId:session,email:'rls@example.com',secret});
      assert.equal((await auth.authenticate('Bearer '+token,workspace)).user,user);
      assert.equal((await client.query('SELECT email FROM hambaft_agents.valid_session($1,$2)',[session,randomUUID()])).rowCount,0);
      await client.query('RESET ROLE');
      await client.query('UPDATE auth.users SET banned_until=now()+interval \'1 hour\' WHERE id=$1',[user]);
      await client.query('SET LOCAL ROLE '+role);
      await assert.rejects(auth.authenticate('Bearer '+token,workspace),e=>e.code==='session_expired');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
  const user=randomUUID(),session=randomUUID(),workspace=randomUUID(),other=randomUUID(),otherSession=randomUUID(),teammate=randomUUID(),teammateSession=randomUUID(),page=randomUUID(),connection=randomUUID();
  await pool.query('INSERT INTO auth.users(id,email) VALUES($1,$2),($3,$4),($5,$6)',[user,'test@example.com',other,'other@example.com',teammate,'teammate@example.com']);
  await pool.query('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2),($3,$4),($5,$6)',[session,user,otherSession,other,teammateSession,teammate]);
  const secret='test-gotrue-secret',key=randomBytes(32).toString('base64');
  const box=vault(key);
  await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",
    [connection,workspace,user,{name:'test',provider:'chatgpt',secret:box.seal({access_token:'test-model-token',expiresAt:Date.now()+3600000},workspace+':'+user+':'+connection)}]);
  let mutations=0,modelCalls=0,revocations=0,documentText='first';
  const fetchImpl=async(input,init={})=>{
    const u=new URL(input);
    if (u.hostname==='auth.openai.com' && u.pathname==='/api/accounts/oauth/revoke') {
      assert.equal(init.body.get('client_id'),'oaiapp_test123');
      assert.equal(init.body.get('token'),'test-refresh');
      assert.equal(init.body.get('token_type_hint'),'refresh_token');
      revocations++; return new Response('',{status:200});
    }
    if (u.hostname==='github.com' && u.pathname==='/login/oauth/access_token') return Response.json({access_token:'github-test-token'});
    if (u.hostname==='api.github.com' && u.pathname==='/user') return Response.json({login:'test-github'});
    if (u.hostname==='cloud') {
      if (u.pathname==='/api/workspace') return Response.json({code:0,data:[{workspace_id:workspace,role:2}]});
      if (u.pathname==='/api/workspace/'+workspace+'/member') return Response.json({code:0,data:[
        {uid:user,name:'Current user',role:1},
        {uid:other,name:'Peer',role:2,avatar_url:'https://example.test/peer.png'},
        {uid:teammate,name:'Teammate',role:2},
      ]});
      if (u.pathname.endsWith('/page-view') && init.method==='POST') { mutations++; return Response.json({code:0,data:{view_id:randomUUID()}}); }
      if (u.pathname.endsWith('/json')) return Response.json({code:0,data:{collab:{text:documentText}}});
      if (u.pathname.includes('/page-view/')) return Response.json({code:0,data:{view:{view_id:page}}});
      return Response.json({code:0,data:{}});
    }
    if (u.pathname==='/v1/responses') {
      modelCalls++;
      const output=modelCalls===1 ? [{type:'function_call',name:'create_page',namespace:'hambast',call_id:'call-1',arguments:JSON.stringify({parent_id:page,name:'Test',body:'Hello'})}]
        : [{type:'message',role:'assistant',content:[{type:'output_text',text:'Done'}]}];
      const events=modelCalls===1 ? [] : [{type:'response.output_text.delta',delta:'Done'}];
      events.push({type:'response.completed',response:{status:'completed',output,usage:{total_tokens:12}}});
      return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
    }
    throw new Error('Unexpected request');
  };
  const activation=randomBytes(32).toString('base64url'),host='urn:uuid:'+randomUUID();
  const oauthLogs=[];
  const app=createAgentServer({pool,env:{AGENTS_VAULT_KEY:key,AGENTS_PUBLIC_ORIGIN:'https://example.test',APPFLOWY_GOTRUE_JWT_SECRET:secret,APPFLOWY_CLOUD_BASE_URL:'http://cloud',AGENTS_GITHUB_CLIENT_ID:'test-client',AGENTS_GITHUB_CLIENT_SECRET:'test-secret',AGENTS_GOOGLE_CLIENT_ID:'google-test-client',AGENTS_GOOGLE_CLIENT_SECRET:'google-test-secret',AGENTS_CHATGPT_HOSTED_APPROVED:'true',AGENTS_CHATGPT_CLIENT_ID:'test-client',AGENTS_CHATGPT_SELF_HOSTED_VM:'true',AGENTS_CHATGPT_HOST_ID:host,AGENTS_CHATGPT_ENROLLMENT_HASH:hash(activation)},fetchImpl,logger:{warn:(...args)=>oauthLogs.push(args)}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  app.startWorker();
  const base='http://127.0.0.1:'+app.server.address().port+'/agent-api/w/'+workspace+'/';
  const token=signGoTrueToken({userId:user,sessionId:session,email:'test@example.com',secret});
  const otherToken=signGoTrueToken({userId:other,sessionId:otherSession,email:'other@example.com',secret});
  const teammateToken=signGoTrueToken({userId:teammate,sessionId:teammateSession,email:'teammate@example.com',secret});
  const req=async(path,method='GET',data,access=token)=>fetch(base+path,{method,headers:{authorization:'Bearer '+access,'content-type':'application/json'},...(data ? {body:JSON.stringify(data)} : {})});
  const api=async(...args)=>{ const r=await req(...args); assert.ok(r.ok,await r.clone().text()); return r.json(); };
  const wait=async(id,status)=>{
    for (let i=0;i<100;i++) { const r=await api('runs/'+id); if (r.status===status) return r; await new Promise(r=>setTimeout(r,150)); }
    throw new Error('Timed out waiting for '+status);
  };
  try {
    assert.equal((await fetch('http://127.0.0.1:'+app.server.address().port+'/health')).status,200);
    const direct=await api('messaging/conversations','POST',{recipient_uid:other});
    assert.ok(direct.conversation_id);
    assert.deepEqual(await api('messaging/conversations','POST',{recipient_uid:user},otherToken),direct);
    const sent=await api('messaging/conversations/'+direct.conversation_id+'/messages','POST',{content:'سلام از پیام‌رسان workspace'});
    assert.equal(sent.is_mine,true);
    assert.equal(sent.content,'سلام از پیام‌رسان workspace');
    const uploaded=await api('messaging/conversations/'+direct.conversation_id+'/attachments','POST',{
      name:'گزارش.txt',mime_type:'text/plain',data_base64:Buffer.from('گزارش').toString('base64'),
    });
    assert.equal(uploaded.size,Buffer.byteLength('گزارش'));
    const attached=await api('messaging/conversations/'+direct.conversation_id+'/messages','POST',{
      content:'',attachment_ids:[uploaded.attachment_id],
    });
    assert.equal(attached.attachments[0].name,'گزارش.txt');
    const attachmentResponse=await req('messaging/conversations/'+direct.conversation_id+'/attachments/'+uploaded.attachment_id,'GET',undefined,otherToken);
    assert.equal(attachmentResponse.status,200);
    assert.equal(attachmentResponse.headers.get('content-type'),'text/plain');
    assert.equal(await attachmentResponse.text(),'گزارش');
    assert.equal((await req('messaging/conversations/'+direct.conversation_id+'/attachments/'+uploaded.attachment_id,'GET',undefined,teammateToken)).status,404);
    const received=await api('messaging/conversations/'+direct.conversation_id+'/messages','GET',undefined,otherToken);
    const receivedText=received.messages.find(message=>message.message_id===sent.message_id);
    const receivedFile=received.messages.find(message=>message.message_id===attached.message_id);
    assert.equal(receivedText.is_mine,false);
    assert.equal(receivedText.sender.name,'Current user');
    assert.equal(receivedFile.attachments[0].attachment_id,uploaded.attachment_id);
    await api('messaging/conversations/'+direct.conversation_id+'/read','POST',{},otherToken);
    assert.equal((await api('messaging/conversations'))[0].unread_count,0);
    const reply=await api('messaging/conversations/'+direct.conversation_id+'/messages','POST',{
      content:'پاسخ رشته‌ای',parent_message_id:sent.message_id,
    },otherToken);
    assert.equal(reply.parent_message_id,sent.message_id);
    assert.equal((await api('messaging/conversations/'+direct.conversation_id+'/messages?parent_message_id='+sent.message_id)).messages[0].content,'پاسخ رشته‌ای');
    const reacted=await api('messaging/conversations/'+direct.conversation_id+'/messages/'+sent.message_id+'/reactions','POST',{emoji:'👍'},otherToken);
    assert.deepEqual(reacted.reactions,[{emoji:'👍',count:1,reacted_by_me:false}]);
    assert.equal((await api('messaging/messages/search?q='+encodeURIComponent('پیام‌رسان')))[0].message_id,sent.message_id);
    assert.equal((await req('messaging/conversations/'+direct.conversation_id+'/messages','GET',undefined,teammateToken)).status,404);
    const group=await api('messaging/groups','POST',{name:'گروه آزمایشی',member_ids:[other,teammate]});
    const groupRow=(await api('messaging/conversations')).find(item=>item.conversation_id===group.conversation_id);
    assert.equal(groupRow.kind,'group');
    assert.equal(groupRow.title,'گروه آزمایشی');
    assert.equal(groupRow.member_count,3);
    const connector=await fetch('http://127.0.0.1:'+app.server.address().port+'/agent-api/chatgpt/connector');
    assert.equal(connector.status,200);
    const script=await connector.text();
    assert.ok(script.includes("const assignedVmHostId='"+host+"'"));
    assert.ok(!script.includes('__HAMBAFT_VM_HOST_ID__'));
    assert.equal((await api('status')).chatgptEnrollmentAvailable,true);
    assert.equal((await req('chatgpt/enroll','POST',{code:'wrong'})).status,403);
    await api('chatgpt/enroll','POST',{code:activation});
    assert.equal((await api('status')).chatgptImportAvailable,true);
    assert.equal((await api('status', 'GET', undefined, otherToken)).chatgptImportAvailable,false);
    assert.equal((await req('chatgpt/enroll','POST',{code:activation},otherToken)).status,403);
    const personal=randomUUID();
    await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",
      [personal,workspace,user,{name:'Personal',provider:'chatgpt',secret:box.seal(
        {clientId:'oaiapp_test123',vmHostId:host,refresh_token:'test-refresh'},workspace+':'+user+':'+personal)}]);
    assert.equal((await api('objects/connection/'+personal,'DELETE')).revoked,true);
    assert.equal(revocations,1);
    const begin=await req('oauth/github','POST',{});
    assert.equal(begin.status,200);
    const authUrl=new URL((await begin.json()).url), state=authUrl.searchParams.get('state');
    const cookie=begin.headers.get('set-cookie').split(';')[0];
    const callback='http://127.0.0.1:'+app.server.address().port+'/agent-api/oauth/callback?state='+state+'&code=test';
    const finish=await fetch(callback,{headers:{cookie},redirect:'manual'});
    assert.equal(finish.status,303);
    assert.match(finish.headers.get('location'),/agents=connections$/);
    assert.equal((await fetch(callback,{headers:{cookie},redirect:'manual'})).status,400);
    const denied=await req('oauth/github','POST',{});
    const deniedState=new URL((await denied.json()).url).searchParams.get('state');
    const deniedResponse=await fetch('http://127.0.0.1:'+app.server.address().port+'/agent-api/oauth/callback?state='+deniedState+'&error=access_denied',
      {headers:{cookie:denied.headers.get('set-cookie').split(';')[0]},redirect:'manual'});
    assert.match(deniedResponse.headers.get('location'),/connectionError=1$/);
    const googleBegin=await req('oauth/google-search-console','POST',{});
    const googleState=new URL((await googleBegin.json()).url).searchParams.get('state');
    const googleDenied=await fetch('http://127.0.0.1:'+app.server.address().port+'/agent-api/oauth/callback?state='+googleState+'&error=access_denied',
      {headers:{cookie:googleBegin.headers.get('set-cookie').split(';')[0]},redirect:'manual'});
    const googleHtml=await googleDenied.text();
    assert.equal(googleDenied.status,200);
    assert.match(googleHtml,/"error":"google_oauth_cancelled"/);
    assert.deepEqual(oauthLogs.at(-1),['Google Search Console OAuth callback failed',
      {failure:'google_oauth_cancelled',detail:'access_denied'}]);
    const connections=await api('objects/connection');
    assert.equal(connections.find(c=>c.data.provider==='github').data.secret,undefined);
    await api('chatgpt/select','POST',{id:connection});
    assert.equal((await api('status')).activeChatgptId,connection);
    assert.equal((await req('chatgpt/select','POST',{id:connection},otherToken)).status,404);
    const github=connections.find(c=>c.data.provider==='github');
    assert.equal((await req('chatgpt/select','POST',{id:github.id})).status,400);
    const agent=await api('objects/agent','POST',{name:'Writer',instructions:'Create a page',model:'test-model',tools:['create_page'],sources:[page]});
    const chat=await api('objects/chat','POST',{name:'Chat',agentId:agent.id});
    assert.equal((await req('objects/agent/'+agent.id,'GET',undefined,otherToken)).status,404);
    const run=await api('chats/'+chat.id+'/run','POST',{prompt:'Create page'});
    await wait(run.id,'approval');
    assert.equal(mutations,0);
    const stream=await (await req('runs/'+run.id+'/events')).text();
    const events=stream.split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
    const approval=events.find(e=>e.type==='approval');
    assert.ok(approval?.digest);
    assert.equal((await req('runs/'+run.id+'/approval','POST',{approved:true,digest:'wrong'})).status,409);
    await api('runs/'+run.id+'/approval','POST',{approved:true,digest:approval.digest});
    await wait(run.id,'completed');
    const completedStream=await (await req('runs/'+run.id+'/events')).text();
    assert.ok(completedStream.split('\n').filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6))).some(event=>event.type==='tool_result'));
    assert.equal(mutations,1); assert.equal(modelCalls,2);
    assert.equal((await api('usage'))[0].requests,2);
    assert.deepEqual(await api('runs/'+run.id+'/feedback','POST',{feedback:'positive'}),{id:run.id,feedback:'positive'});
    assert.equal((await api('runs?chatId='+chat.id)).find(item=>item.id===run.id).feedback,'positive');
    assert.equal((await req('runs/'+run.id+'/feedback','POST',{feedback:'negative'},otherToken)).status,404);
    assert.equal((await req('runs/'+run.id+'/feedback','POST',{feedback:'invalid'})).status,400);
    await api('runs/'+run.id+'/feedback','POST',{feedback:null});
    await pool.query("UPDATE hambaft_agents.runs SET status='failed' WHERE id=$1",[run.id]);
    assert.equal((await api('runs?chatId='+chat.id)).find(item=>item.id===run.id).retryable,false);
    assert.equal((await req('runs/'+run.id+'/retry','POST',{model:'test-model',effort:''})).status,409);
    const retrySource=randomUUID();
    await pool.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data) VALUES($1,$2,$3,$4,$5,'failed',$6)",
      [retrySource,workspace,user,chat.id,agent.id,{principal:{workspace,user},prompt:'Retry safely',model:'test-model',history:[],steps:0}]);
    const retried=await api('runs/'+retrySource+'/retry','POST',{model:'test-model',effort:''});
    assert.ok(retried.id); assert.equal(retried.status,'queued');
    assert.equal((await req('runs/'+retrySource+'/retry','POST',{model:'test-model',effort:''},otherToken)).status,404);
    await api('runs/'+retried.id+'/cancel','POST',{});
    const trigger=await api('objects/trigger','POST',{name:'Daily',agentId:agent.id,type:'interval',minutes:60,prompt:'Review'});
    await api('schedules/'+trigger.id,'POST',{enabled:true,confirm:true});
    const triggered=async triggerId=>{
      for (let i=0;i<100;i++) {
        const row=(await pool.query("SELECT id,status FROM hambaft_agents.runs WHERE data->>'triggerId'=$1",[triggerId])).rows[0];
        if (row?.status==='completed') return row;
        await new Promise(resolve=>setTimeout(resolve,150));
      }
      throw new Error('Scheduled run did not complete');
    };
    await triggered(trigger.id);
    await api('schedules/'+trigger.id,'POST',{enabled:false,confirm:true});
    const change=await api('objects/trigger','POST',{name:'Change',agentId:agent.id,type:'change',objectType:'document',objectId:page,prompt:'Review change'});
    await api('schedules/'+change.id,'POST',{enabled:true,confirm:true});
    for (let i=0;i<100;i++) {
      const row=(await pool.query('SELECT fingerprint FROM hambaft_agents.schedules WHERE trigger_id=$1',[change.id])).rows[0];
      if (row?.fingerprint) break;
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    documentText='second';
    await pool.query('UPDATE hambaft_agents.schedules SET next_at=now() WHERE trigger_id=$1',[change.id]);
    await triggered(change.id);
    await api('schedules/'+change.id,'POST',{enabled:false,confirm:true});
    await pool.query('DELETE FROM auth.sessions WHERE id=$1',[session]);
    assert.equal((await req('objects/agent')).status,401);
  } finally {
    app.stopWorker();
    await new Promise(resolve=>app.server.close(resolve));
    await pool.end();
  }
});
