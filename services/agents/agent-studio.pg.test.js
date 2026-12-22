import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { vault } from './security.js';
import { makeAgentStudio } from './agent-studio.js';
import { makeStudioBrowser } from './agent-studio-browser.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('team orchestration, scoped access, cancellation and encrypted browser grants', {skip:!url,timeout:90000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:10});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()}, other={...p,user:randomUUID()};
  const box=vault(randomBytes(32).toString('base64')), store=new Store(pool);
  const sent=[], runnerId=randomUUID(), state={cookies:[{name:'session',value:'private-cookie',domain:'example.com',path:'/'}],origins:[]};
  const browser=makeStudioBrowser({pool,store,vault:box,env:{AGENTS_BROWSER_RUNNER_URL:'http://127.0.0.1:8040',
    AGENTS_BROWSER_RUNNER_SECRET:'x'.repeat(40)},fetchImpl:async(url,init)=>{
    sent.push({url,body:init.body ? JSON.parse(init.body) : null});
    if (url.endsWith('/sessions')) return Response.json({id:runnerId});
    if (url.endsWith('/state') || url.endsWith('/checkpoint')) return Response.json(state);
    if (url.endsWith('/action')) return Response.json({text:'Visible',targets:[]});
    return Response.json({ok:true});
  }});
  let wakes=0;
  const studio=makeAgentStudio({pool,store,browser,auth:{workspace:async()=>{}},runtime:{ensureChatAccount:async()=>{}},wake:()=>wakes++});
  const call=(who,path,method='GET',input={})=>studio.handle(who,method,path,input);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    for (const file of ['schema.sql','agent-studio-schema.sql','agent-studio-schema.sql'])
      await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));
    const data={name:'Agent',description:'',instructions:'Work',model:'test',tools:['browser_use'],skills:[],connections:[],
      sources:[],workspaceAccess:false,approvalMode:'ask',memory:'',memoryEnabled:false};
    const supervisor=await store.save(p,'agent',{...data,name:'Supervisor'});
    const members=await Promise.all(['One','Two','Three'].map(name=>store.save(p,'agent',{...data,name})));
    const member=members[0];
    const team=await call(p,['teams'],'POST',{name:'Team',supervisorId:supervisor.id,memberIds:members.map(m=>m.id)});
    await assert.rejects(call(other,['teams',team.id]),{code:'not_found'});
    const teamRun=await call(p,['team-runs'],'POST',{requestId:randomUUID(),teamId:team.id,prompt:'Do work'});
    await studio.tick();
    let view=await call(p,['team-runs',teamRun.id]);
    assert.equal(view.status,'planning'); assert.equal(view.runs.length,1);
    const plan=view.runs[0].id;
    await pool.query("UPDATE hambaft_agents.runs SET status='completed',data=jsonb_set(data,'{result}',$1::jsonb) WHERE id=$2",
      [JSON.stringify(JSON.stringify({tasks:members.map(m=>({agentId:m.id,prompt:'Member task'}))})),plan]);
    await studio.tick(); await studio.tick();
    view=await call(p,['team-runs',teamRun.id]); assert.equal(view.status,'working'); assert.equal(view.runs.length,4);
    assert.equal((await store.run(p,view.runs[1].id)).data.workspaceTask.supervisorId,supervisor.id);
    await pool.query("UPDATE hambaft_agents.runs SET status='completed',data=jsonb_set(data,'{result}','\"done\"') WHERE id=ANY($1::uuid[])",
      [view.runs.slice(1).map(r=>r.id)]);
    await studio.tick(); await studio.tick();
    view=await call(p,['team-runs',teamRun.id]); assert.equal(view.status,'summarizing'); assert.equal(view.runs.length,5);
    await pool.query("UPDATE hambaft_agents.runs SET status='completed',data=jsonb_set(data,'{result}','\"summary\"') WHERE id=$1",[view.runs[4].id]);
    await studio.tick();
    view=await call(p,['team-runs',teamRun.id]); assert.equal(view.status,'completed'); assert.equal(view.result,'summary');
    const cancelled=await call(p,['team-runs'],'POST',{requestId:randomUUID(),teamId:team.id,prompt:'Cancel work'});
    await studio.tick();
    await call(p,['team-runs',cancelled.id,'cancel'],'POST');
    assert.equal((await call(p,['team-runs',cancelled.id])).status,'cancelled');
    await assert.rejects(call(other,['team-runs',teamRun.id]),{code:'not_found'});
    const login=await call(p,['browser','logins'],'POST',{agentId:member.id,site:'https://example.com',origins:[]});
    await assert.rejects(call(other,['browser','logins',login.id,'frame']),{code:'browser_session_expired'});
    await call(p,['browser','logins',login.id,'input'],'POST',{type:'text',text:' secret with spaces '});
    assert.equal(sent.at(-1).body.text,' secret with spaces ');
    const profile=await call(p,['browser','logins',login.id,'save'],'POST');
    const sealed=(await pool.query('SELECT sealed FROM hambaft_agents.studio_browser_profiles WHERE id=$1',[profile.id])).rows[0].sealed;
    assert.ok(!sealed.includes('private-cookie'));
    assert.equal((await browser.use(p,member.id,{profile_id:profile.id,action:'read',target:'',text:''},randomUUID())).text,'Visible');
    await assert.rejects(browser.use(other,member.id,{profile_id:profile.id,action:'read',target:'',text:''},randomUUID()),{code:'browser_denied'});
    await call(p,['browser','profiles',profile.id],'DELETE');
    await assert.rejects(browser.use(p,member.id,{profile_id:profile.id,action:'read',target:'',text:''},randomUUID()),{code:'browser_denied'});
    const expired=await call(p,['browser','logins'],'POST',{agentId:member.id,site:'https://example.com'});
    await pool.query("UPDATE hambaft_agents.studio_browser_logins SET expires_at=now()-interval '1 second' WHERE id=$1",[expired.id]);
    await browser.sweep();
    await assert.rejects(call(p,['browser','logins',expired.id,'frame']),{code:'browser_session_expired'});
    assert.ok(wakes>0);
  } finally { await pool.end(); }
});
