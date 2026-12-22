import { randomUUID } from 'node:crypto';
import { Problem, requireId } from './security.js';

export function browserOrigin(value) {
  let url;
  try { url=new URL(value); } catch { throw new Problem(400,'invalid_browser_site'); }
  if (url.protocol!=='https:' || url.username || url.password || url.port || !url.hostname.includes('.') ||
      /^\[|^\d+(?:\.\d+){3}$/.test(url.hostname)) throw new Problem(400,'invalid_browser_site');
  return url.origin;
}
export function browserConfiguration(env) {
  if (!env.AGENTS_BROWSER_RUNNER_URL || !env.AGENTS_BROWSER_RUNNER_SECRET) return null;
  let url;
  try { url=new URL(env.AGENTS_BROWSER_RUNNER_URL); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || url.pathname!=='/' ||
      !(url.protocol==='https:' || url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname)) ||
      env.AGENTS_BROWSER_RUNNER_SECRET.length<32) return null;
  return {url:url.origin,secret:env.AGENTS_BROWSER_RUNNER_SECRET};
}
export const browserTool={
  name:'browser_use',title:'Browser',write:true,
  description:'Use an explicitly granted browser session. List of available profile IDs is in the instructions. Actions require approval. Never enter passwords, payment details or secrets. Use open, read, click, fill or press. Targets are reference IDs from the latest read. Only use text for fill or press.',
  parameters:{type:'object',properties:{profile_id:{type:'string'},action:{type:'string',enum:['open','read','click','fill','press']},
    target:{type:'string'},text:{type:'string'}},required:['profile_id','action','target','text'],additionalProperties:false}
};
export function makeStudioBrowser({pool,store,vault,env,fetchImpl=fetch}) {
  const config=browserConfiguration(env), sessions=new Map();
  const context=(p,agent,site)=>['studio-browser',p.workspace,p.user,agent,site].join(':');
  const publicProfile=r=>({id:r.id,agentId:r.agent_id,site:r.site,expires_at:r.expires_at,origins:r.origins,granted:true});
  async function remote(path,method='GET',body) {
    if (!config) throw new Problem(503,'browser_unavailable');
    let response;
    try {
      response=await fetchImpl(config.url+path,{method,redirect:'error',signal:AbortSignal.timeout(path==='/health' ? 5000 : 90000),
        headers:{authorization:'Bearer '+config.secret,'content-type':'application/json'},
        ...(body===undefined ? {} : {body:JSON.stringify(body)})});
      if (!response.ok) throw new Error();
      const raw=await response.text();
      if (raw.length>8*1024*1024) throw new Error();
      return JSON.parse(raw);
    } catch { throw new Problem(503,'browser_unavailable'); }
  }
  async function profiles(p) {
    return (await pool.query(`SELECT id,agent_id,site,origins,expires_at FROM hambaft_agents.studio_browser_profiles
      WHERE workspace_id=$1 AND owner_id=$2 AND expires_at>now() ORDER BY updated_at DESC`,[p.workspace,p.user])).rows.map(publicProfile);
  }
  async function profile(p,id,agentId) {
    const row=(await pool.query(`SELECT * FROM hambaft_agents.studio_browser_profiles WHERE workspace_id=$1 AND owner_id=$2
      AND id=$3 AND ($4::uuid IS NULL OR agent_id=$4) AND expires_at>now()`,[p.workspace,p.user,requireId(id),agentId ?? null])).rows[0];
    if (!row) throw new Problem(403,'browser_denied');
    return row;
  }
  async function login(p,id) {
    const row=(await pool.query(`SELECT * FROM hambaft_agents.studio_browser_logins WHERE workspace_id=$1 AND owner_id=$2
      AND id=$3 AND expires_at>now()`,[p.workspace,p.user,requireId(id)])).rows[0];
    if (!row) throw new Problem(404,'browser_session_expired');
    await store.get(p,'agent',row.agent_id);
    return row;
  }
  async function handle(p,method,path,input={}) {
    const [resource,id,action]=path;
    if (resource==='profiles' && !id && method==='GET') {
      const available=Boolean(config && (await remote('/health').catch(()=>null))?.status==='ok');
      return {available,profiles:await profiles(p)};
    }
    if (resource==='profiles' && id && method==='DELETE') {
      const row=await profile(p,id);
      await pool.query('DELETE FROM hambaft_agents.studio_browser_profiles WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',
        [row.id,p.workspace,p.user]);
      for (const [key,value] of sessions) if (value.profile===row.id) {
        sessions.delete(key); await remote('/sessions/'+value.id,'DELETE').catch(()=>{});
      }
      return {ok:true};
    }
    if (resource==='logins' && !id && method==='POST') {
      if (!config) throw new Problem(503,'browser_unavailable');
      const agent=await store.get(p,'agent',requireId(input.agentId));
      const site=browserOrigin(input.site);
      if (!Array.isArray(input.origins ?? []) || (input.origins ?? []).length>7) throw new Problem(400,'invalid_browser_site');
      const origins=[...new Set([site,...(input.origins ?? []).map(browserOrigin)])];
      const id=randomUUID();
      const result=await remote('/sessions','POST',{site,origins,mode:'login'});
      const runnerId=requireId(result.id);
      try {
        await pool.query(`INSERT INTO hambaft_agents.studio_browser_logins
          (id,workspace_id,owner_id,agent_id,site,origins,runner_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes')`,
          [id,p.workspace,p.user,agent.id,site,JSON.stringify(origins),runnerId]);
      } catch (e) { await remote('/sessions/'+runnerId,'DELETE').catch(()=>{}); throw e; }
      return {id,site,status:'login'};
    }
    if (resource==='logins' && id) {
      const row=await login(p,id), base='/sessions/'+requireId(row.runner_id);
      if (!action && method==='DELETE') {
        await pool.query('DELETE FROM hambaft_agents.studio_browser_logins WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',[id,p.workspace,p.user]);
        await remote(base,'DELETE').catch(()=>{}); return {ok:true};
      }
      if (action==='frame' && method==='GET') {
        const result=await remote(base+'/frame');
        if (typeof result.frame!=='string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(result.frame)) throw new Problem(502,'browser_unavailable');
        return {frame:result.frame};
      }
      if (action==='input' && method==='POST') {
        if (!['click','text','key'].includes(input.type)) throw new Problem(400,'invalid_browser_input');
        const value=input.type==='click' ? {x:Number(input.x),y:Number(input.y)} :
          {text:typeof input.text==='string' && input.text.length<=2000 ? input.text : null};
        if (input.type!=='click' && value.text===null) throw new Problem(400,'invalid_browser_input');
        if (input.type==='click' && (!Number.isInteger(value.x) || !Number.isInteger(value.y) ||
            value.x<0 || value.y<0 || value.x>4096 || value.y>4096)) throw new Problem(400,'invalid_browser_input');
        if (input.type==='key' && !['Enter','Tab','Backspace','Escape','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(value.text))
          throw new Problem(400,'invalid_browser_input');
        await remote(base+'/input','POST',{type:input.type,...value}); return {ok:true};
      }
      if (action==='save' && method==='POST') {
        // Export only to the backend. The browser state never crosses the UI bridge.
        const state=await remote(base+'/state','POST',{});
        if (!state || !Array.isArray(state.cookies) || !Array.isArray(state.origins) ||
            JSON.stringify(state).length>2*1024*1024) throw new Problem(502,'browser_unavailable');
        const sealed=vault.seal(state,context(p,row.agent_id,row.site));
        const result=(await pool.query(`INSERT INTO hambaft_agents.studio_browser_profiles
          (id,workspace_id,owner_id,agent_id,site,origins,sealed,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '7 days')
          ON CONFLICT(workspace_id,owner_id,agent_id,site) DO UPDATE SET origins=excluded.origins,sealed=excluded.sealed,
          expires_at=excluded.expires_at,revision=hambaft_agents.studio_browser_profiles.revision+1,updated_at=now() RETURNING id,agent_id,site,origins,expires_at`,
          [randomUUID(),p.workspace,p.user,row.agent_id,row.site,JSON.stringify(row.origins),sealed])).rows[0];
        await pool.query('DELETE FROM hambaft_agents.studio_browser_logins WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',[id,p.workspace,p.user]);
        await remote(base,'DELETE').catch(()=>{});
        return publicProfile(result);
      }
    }
    throw new Problem(404,'not_found');
  }
  async function instructions(p,agent) {
    if (!config || !agent?.data.tools.includes('browser_use')) return '';
    const grants=(await profiles(p)).filter(profile=>profile.agentId===agent.id);
    return 'Browser grants for this agent (site and profile_id): '+JSON.stringify(grants.map(({id,site})=>({id,site})));
  }
  async function use(p,agentId,args,runId,task) {
    if (!args || Object.keys(args).length!==4 || !['open','read','click','fill','press'].includes(args.action) ||
        typeof args.target!=='string' || args.target.length>2048 || typeof args.text!=='string' || args.text.length>4000)
      throw new Problem(400,'invalid_arguments');
    const row=await profile(p,args.profile_id,requireId(agentId));
    if (task?.role==='member') {
      const supervisor=(await pool.query(`SELECT origins FROM hambaft_agents.studio_browser_profiles
        WHERE workspace_id=$1 AND owner_id=$2 AND agent_id=$3 AND site=$4 AND expires_at>now()`,
        [p.workspace,p.user,task.supervisorId,row.site])).rows[0];
      if (!supervisor || row.origins.some(origin=>!supervisor.origins.includes(origin))) throw new Problem(403,'browser_denied');
    }
    const key=runId+':'+row.id;
    let session=sessions.get(key);
    if (session && session.revision!==row.revision) {
      sessions.delete(key); await remote('/sessions/'+session.id,'DELETE').catch(()=>{}); session=undefined;
    }
    if (!session) {
      const state=vault.open(row.sealed,context(p,agentId,row.site));
      const result=await remote('/sessions','POST',{site:row.site,origins:row.origins,state,mode:'agent'});
      session={id:requireId(result.id),profile:row.id,revision:row.revision}; sessions.set(key,session);
    }
    try {
      const result=await remote('/sessions/'+session.id+'/action','POST',args);
      // The runner returns only the bounded visible-text snapshot and opaque references.
      if (typeof result.text!=='string' || result.text.length>20000 || !Array.isArray(result.targets) ||
          result.targets.length>100) throw new Problem(502,'browser_unavailable');
      const state=await remote('/sessions/'+session.id+'/checkpoint','POST',{});
      if (!state || !Array.isArray(state.cookies) || !Array.isArray(state.origins) || JSON.stringify(state).length>2*1024*1024)
        throw new Problem(502,'browser_unavailable');
      const sealed=vault.seal(state,context(p,agentId,row.site));
      const saved=await pool.query(`UPDATE hambaft_agents.studio_browser_profiles
        SET sealed=$1,revision=revision+1,updated_at=now() WHERE id=$2 AND workspace_id=$3 AND owner_id=$4
        AND revision=$5 AND expires_at>now() RETURNING revision`,[sealed,row.id,p.workspace,p.user,session.revision]);
      if (!saved.rowCount) throw new Problem(409,'browser_denied');
      session.revision=saved.rows[0].revision;
      return {text:result.text,targets:result.targets.map(t=>({id:String(t.id).slice(0,20),label:String(t.label).slice(0,200)}))};
    } catch (e) {
      sessions.delete(key); await remote('/sessions/'+session.id,'DELETE').catch(()=>{}); throw e;
    }
  }
  async function release(runId) {
    for (const [key,value] of sessions) if (key.startsWith(runId+':')) {
      sessions.delete(key); await remote('/sessions/'+value.id,'DELETE').catch(()=>{});
    }
  }
  let nextSweep=0;
  async function sweep() {
    if (Date.now()<nextSweep) return;
    nextSweep=Date.now()+60000;
    try {
      await pool.query('DELETE FROM hambaft_agents.studio_browser_profiles WHERE expires_at<=now()');
      const expired=await pool.query('DELETE FROM hambaft_agents.studio_browser_logins WHERE expires_at<=now() RETURNING runner_id');
      if (config) await Promise.all(expired.rows.map(row=>remote('/sessions/'+requireId(row.runner_id),'DELETE').catch(()=>{})));
    } catch (e) {
      nextSweep=0;
      throw e;
    }
  }
  return {configured:Boolean(config),handle,instructions,use,release,sweep};
}
