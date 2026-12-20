import { createRemoteJWKSet, jwtVerify } from 'jose';
import { hash, random, equal, Problem } from './security.js';
import { chatgptVmAccess } from './chatgpt.js';

const providers = {
  chatgpt: {
    authorize:'https://auth.openai.com/api/accounts/authorize', token:'https://auth.openai.com/api/accounts/oauth/token',
    revoke:null, scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    resource:'https://api.openai.com/v1'
  },
  google: {
    authorize:'https://accounts.google.com/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token',
    revoke:'https://oauth2.googleapis.com/revoke',
    scope:'openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file'
  },
  'google-mail': {
    authorize:'https://accounts.google.com/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token',
    revoke:'https://oauth2.googleapis.com/revoke',
    scope:'openid email https://www.googleapis.com/auth/gmail.modify'
  },
  'google-search-console': {
    authorize:'https://accounts.google.com/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token',
    revoke:'https://oauth2.googleapis.com/revoke',
    scope:'openid email https://www.googleapis.com/auth/webmasters.readonly'
  },
  slack: {
    authorize:'https://slack.com/oauth/v2/authorize', token:'https://slack.com/api/oauth.v2.access',
    revoke:null, scope:'chat:write,channels:read,groups:read'
  },
  github: {
    authorize:'https://github.com/login/oauth/authorize', token:'https://github.com/login/oauth/access_token',
    revoke:null, scope:'read:user user:email repo'
  }
};
const googleOAuthErrorCodes=new Set(['access_denied','invalid_client','unauthorized_client','invalid_grant','invalid_scope',
  'invalid_request','unsupported_grant_type','temporarily_unavailable','server_error']);
function googleOAuthFailure(detail) {
  if (detail==='access_denied') return 'google_oauth_cancelled';
  if (detail==='invalid_client' || detail==='unauthorized_client') return 'google_oauth_config';
  if (detail==='invalid_grant') return 'google_oauth_code';
  if (detail==='invalid_scope' || detail==='missing_search_console_scope') return 'google_oauth_scope';
  if (detail==='missing_refresh_token') return 'google_oauth_refresh';
  if (detail==='unverified_email') return 'google_oauth_email';
  return 'google_oauth_failed';
}
function markGoogleOAuthFailure(error,detail) {
  const safeDetail=googleOAuthErrorCodes.has(detail) || /^token_http_[1-5]\d\d$/.test(detail) ||
    /^identity_http_[1-5]\d\d$/.test(detail) || ['missing_refresh_token','missing_search_console_scope','unverified_email',
      'incomplete_identity','invalid_token_response','token_transport_error','identity_transport_error','provider_error'].includes(detail) ? detail : 'provider_error';
  error.oauthFailure=googleOAuthFailure(safeDetail);
  error.oauthDetail=safeDetail;
  return error;
}
const jwks=createRemoteJWKSet(new URL('https://auth.openai.com/.well-known/jwks.json'));
export function providerConfig(name,env) {
  const base=providers[name], prefix='AGENTS_'+(['google-mail','google-search-console'].includes(name) ? 'GOOGLE' : name.toUpperCase());
  if (!base || (name==='chatgpt' && env.AGENTS_CHATGPT_HOSTED_APPROVED!=='true') || !env[prefix+'_CLIENT_ID']) throw new Problem(503,'provider_unavailable');
  if (name!=='chatgpt' && !env[prefix+'_CLIENT_SECRET']) throw new Problem(503,'provider_unavailable');
  const origin=new URL(env.AGENTS_PUBLIC_ORIGIN);
  if (origin.protocol!=='https:' && !(origin.protocol==='http:' && origin.hostname==='127.0.0.1')) throw new Problem(503,'provider_unavailable');
  return {...base,clientId:env[prefix+'_CLIENT_ID'],secret:env[prefix+'_CLIENT_SECRET'],redirect:origin.origin+'/agent-api/oauth/callback'};
}
export function makeOAuth({store,pool,vault,env,fetchImpl=fetch}) {
  async function begin(name,p,reconnectId) {
    if (reconnectId) {
      if (name!=='google-search-console' || (await store.get(p,'connection',reconnectId)).data.provider!==name)
        throw new Problem(403,'invalid_connection');
    }
    const config=providerConfig(name,env), state=random(), verifier=random(), nonce=random(), browser=random();
    const params=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirect,scope:config.scope,state});
    if (name!=='slack') {
      params.set('response_type','code');
      params.set('code_challenge',Buffer.from(hash(verifier),'hex').toString('base64url'));
      params.set('code_challenge_method','S256');
    }
    if (name==='chatgpt') { params.set('nonce',nonce); params.set('resource',config.resource); }
    if (['google','google-mail','google-search-console'].includes(name)) { params.set('access_type','offline'); params.set('prompt','consent select_account'); params.set('nonce',nonce); }
    const data={name,p,verifier,nonce,browser:hash(browser),reconnectId};
    await store.oauthPut(hash(state),vault.seal(data,'oauth:'+hash(state)));
    return {url:config.authorize+'?'+params,browser};
  }
  async function tokenRequest(config,params,providerName) {
    const body=new URLSearchParams({...params,client_id:config.clientId,...(config.secret ? {client_secret:config.secret} : {}),
      ...(config.resource ? {resource:config.resource} : {})});
    let r;
    try {
      r=await fetchImpl(config.token,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body});
    } catch (error) {
      if (providerName==='google-search-console')
        throw markGoogleOAuthFailure(new Problem(401,'provider_reconnect'),'token_transport_error');
      throw error;
    }
    let t;
    try { t=await r.json(); } catch { t={}; }
    if (!r.ok) {
      const detail=typeof t.error==='string' && googleOAuthErrorCodes.has(t.error) ? t.error : 'token_http_'+r.status;
      const error=new Problem(401,'provider_reconnect');
      throw providerName==='google-search-console' ? markGoogleOAuthFailure(error,detail) : error;
    }
    if (!t.access_token || t.ok===false) {
      const error=new Problem(401,'provider_reconnect');
      throw providerName==='google-search-console' ? markGoogleOAuthFailure(error,'invalid_token_response') : error;
    }
    return t;
  }
  async function finish(state,browser,code,auth,providerError) {
    if (!state || !browser || state.length>256) throw new Problem(400,'invalid_oauth');
    const sealed=await store.oauthTake(hash(state));
    if (!sealed) throw new Problem(400,'invalid_oauth');
    const tx=vault.open(sealed,'oauth:'+hash(state));
    if (!equal(tx.browser,hash(browser))) throw new Problem(400,'invalid_oauth');
    try {
      if (tx.name==='google-search-console' && providerError) {
        const detail=googleOAuthErrorCodes.has(providerError) ? providerError : 'provider_error';
        throw markGoogleOAuthFailure(new Problem(401,'provider_reconnect'),detail);
      }
      if (!code) throw new Problem(400,'invalid_oauth');
    await auth.workspace(tx.p);
    const config=providerConfig(tx.name,env);
    const t=await tokenRequest(config,tx.name==='slack' ? {code,redirect_uri:config.redirect} :
      {grant_type:'authorization_code',code,code_verifier:tx.verifier,redirect_uri:config.redirect},tx.name);
    let label, subject;
    if (tx.name==='chatgpt') {
      if (!String(t.scope ?? '').split(/\s+/).includes('chatgpt.tokens.use.direct') || !t.id_token) throw new Problem(403,'plan_not_authorized');
      let claims;
      try {
        ({payload:claims}=await jwtVerify(t.id_token,jwks,{issuer:'https://auth.openai.com',audience:config.clientId}));
      } catch { throw new Problem(401,'invalid_oauth'); }
      if (!claims.sub || !equal(claims.nonce,tx.nonce)) throw new Problem(401,'invalid_oauth');
      label=typeof claims.email==='string' ? claims.email : claims.sub;
    } else if (tx.name==='slack') {
      if (t.token_type!=='bot' || !t.team?.id || !t.team?.name ||
          !['chat:write','channels:read','groups:read'].every(scope=>String(t.scope ?? '').split(',').includes(scope)))
        throw new Problem(403,'provider_reconnect');
      label=t.team.name;
      subject=t.team.id;
    } else {
      const url=['google','google-mail','google-search-console'].includes(tx.name) ? 'https://openidconnect.googleapis.com/v1/userinfo' : 'https://api.github.com/user';
      let response;
      try {
        response=await fetchImpl(url,{headers:{authorization:'Bearer '+t.access_token,accept:'application/json','user-agent':'Hambaft-Agents'},redirect:'error',signal:AbortSignal.timeout(20000)});
      } catch (error) {
        if (tx.name==='google-search-console')
          throw markGoogleOAuthFailure(new Problem(401,'provider_reconnect'),'identity_transport_error');
        throw error;
      }
      if (!response.ok) {
        const error=new Problem(401,'provider_reconnect');
        throw tx.name==='google-search-console' ? markGoogleOAuthFailure(error,'identity_http_'+response.status) : error;
      }
      const me=await response.json();
      if (tx.name==='google-mail' && (!me.email || me.email_verified!==true || !t.refresh_token || !String(t.scope ?? '').split(/\s+/).includes('https://www.googleapis.com/auth/gmail.modify'))) throw new Problem(403,'provider_reconnect');
      if (tx.name==='google-search-console') {
        if (!me.sub || !me.email) throw markGoogleOAuthFailure(new Problem(403,'provider_reconnect'),'incomplete_identity');
        if (me.email_verified!==true) throw markGoogleOAuthFailure(new Problem(403,'provider_reconnect'),'unverified_email');
        if (!t.refresh_token) throw markGoogleOAuthFailure(new Problem(403,'provider_reconnect'),'missing_refresh_token');
        if (!String(t.scope ?? '').split(/\s+/).includes('https://www.googleapis.com/auth/webmasters.readonly'))
          throw markGoogleOAuthFailure(new Problem(403,'provider_reconnect'),'missing_search_console_scope');
        subject=me.sub;
      }
      label=me.email ?? me.login ?? me.sub;
    }
    const {randomUUID}=await import('node:crypto');
    const id=tx.reconnectId ?? randomUUID(), context=tx.p.workspace+':'+tx.p.user+':'+id;
    const data={name:String(label ?? tx.name).slice(0,160),provider:tx.name,...(subject ? {subject} : {}),secret:vault.seal({...t,expiresAt:tx.name==='slack' && !t.expires_in ? Number.MAX_SAFE_INTEGER : Date.now()+Number(t.expires_in ?? (tx.name==='github' ? 3153600000 : 3600))*1000},context)};
    if (tx.reconnectId) {
      const existing=await store.get(tx.p,'connection',id);
      if (existing.data.provider!==tx.name || existing.data.subject!==subject) throw new Problem(403,'invalid_connection');
      const updated=await pool.query("UPDATE hambaft_agents.objects SET data=$1,version=version+1,updated_at=now() WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND kind='connection' AND version=$5",
        [data,id,tx.p.workspace,tx.p.user,existing.version]);
      if (!updated.rowCount) throw new Problem(409,'version_conflict');
    } else await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",[id,tx.p.workspace,tx.p.user,data]);
      return {workspace:tx.p.workspace,provider:tx.name};
    } catch (error) {
      // Only a browser that proved possession of the transaction cookie can
      // receive the workspace redirect.
      if (tx.name==='google-search-console' && !error.oauthFailure)
        markGoogleOAuthFailure(error,typeof error.code==='string' ? error.code : 'provider_error');
      error.oauthWorkspace=tx.p.workspace;
      error.oauthProvider=tx.name;
      throw error;
    }
  }
  async function credentials(p,id) {
    // Serialize rotating refresh tokens across worker processes.
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const row=(await client.query("SELECT data FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind='connection' FOR UPDATE",[id,p.workspace,p.user])).rows[0];
      if (!row?.data?.secret) throw new Problem(404,'connection_missing');
      const context=p.workspace+':'+p.user+':'+id, data=row.data;
      let t=vault.open(data.secret,context);
      if (data.provider==='chatgpt') {
        if (t.clientId) {
          if (!(await chatgptVmAccess(client,p,env)).allowed || t.vmHostId!==env.AGENTS_CHATGPT_HOST_ID) throw new Problem(403,'provider_unavailable');
        } else providerConfig('chatgpt',env);
      }
      if (t.expiresAt<Date.now()+60000) {
        if (!t.refresh_token) throw new Problem(401,'provider_reconnect');
        let config;
        if (data.provider==='chatgpt' && t.clientId) {
          config={...providers.chatgpt,clientId:t.clientId};
        } else config=providerConfig(data.provider,env);
        const next=await tokenRequest(config,{grant_type:'refresh_token',refresh_token:t.refresh_token},data.provider);
        if (data.provider==='chatgpt' && next.scope && !String(next.scope).split(/\s+/).includes('chatgpt.tokens.use.direct')) throw new Problem(403,'plan_not_authorized');
        t={...t,...next,refresh_token:next.refresh_token ?? t.refresh_token,expiresAt:Date.now()+Number(next.expires_in ?? 3600)*1000};
        data.secret=vault.seal(t,context);
        await client.query("UPDATE hambaft_agents.objects SET data=$1,updated_at=now() WHERE id=$2",[data,id]);
      }
      await client.query('COMMIT');
      return {provider:data.provider,token:t.access_token};
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  async function disconnect(p,id) {
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const row=(await client.query("DELETE FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind='connection' RETURNING data",[id,p.workspace,p.user])).rows[0];
      let sharedGoogleGrant=false, sharedSlackGrant=false;
      if (row?.data.provider==='google-search-console') {
        await client.query("UPDATE hambaft_agents.search_console_jobs SET enabled=false,requested=false,paused_reason='connection_missing',updated_at=now() WHERE connection_id=$1 AND workspace_id=$2 AND owner_id=$3",
          [id,p.workspace,p.user]);
      }
      if (row?.data.provider==='slack' && row.data.subject) {
        const other=await client.query("SELECT 1 FROM hambaft_agents.objects WHERE kind='connection' AND data->>'provider'='slack' AND data->>'subject'=$1 LIMIT 1",[row.data.subject]);
        sharedSlackGrant=other.rowCount>0;
      }
      if (['google','google-mail','google-search-console'].includes(row?.data.provider)) {
        const other=await client.query(`SELECT 1 FROM hambaft_agents.objects WHERE kind='connection'
          AND data->>'provider' IN ('google','google-mail','google-search-console')
          AND lower(data->>'name')=lower($1) LIMIT 1`,[row.data.name]);
        sharedGoogleGrant=other.rowCount>0;
      }
      await client.query('COMMIT');
      if (!row) throw new Problem(404,'connection_missing');
      // Google revocation can remove the app's entire grant for this account.
      if (sharedGoogleGrant) return {revoked:false,sharedGrant:true};
      if (row.data.provider==='slack' && row.data.secret) {
        if (sharedSlackGrant) return {revoked:false,sharedGrant:true};
        const t=vault.open(row.data.secret,p.workspace+':'+p.user+':'+id);
        try {
          const r=await fetchImpl('https://slack.com/api/auth.revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
            headers:{authorization:'Bearer '+t.access_token}});
          return {revoked:r.ok && (await r.json()).ok===true};
        } catch { return {revoked:false}; }
      }
      if (row.data.provider==='chatgpt' && row.data.secret) {
        const t=vault.open(row.data.secret,p.workspace+':'+p.user+':'+id);
        if (t.clientId && t.refresh_token) {
          for (let attempt=0;attempt<2;attempt++) {
            try {
              const r=await fetchImpl('https://auth.openai.com/api/accounts/oauth/revoke',{
                method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
                headers:{'content-type':'application/x-www-form-urlencoded'},
                body:new URLSearchParams({token:t.refresh_token,token_type_hint:'refresh_token',client_id:t.clientId})
              });
              if (r.ok) return {revoked:true};
              if (r.status<500) break;
            } catch {}
            if (!attempt) await new Promise(resolve=>setTimeout(resolve,250));
          }
          return {revoked:false};
        }
      }
      if (row.data.secret && providers[row.data.provider]?.revoke) {
        const t=vault.open(row.data.secret,p.workspace+':'+p.user+':'+id);
        try {
          const r=await fetchImpl(providers[row.data.provider].revoke,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:t.refresh_token ?? t.access_token})});
          return {revoked:r.ok};
        } catch { return {revoked:false}; }
      }
      return {revoked:false};
    } catch(e) { try { await client.query('ROLLBACK'); } catch {} throw e; } finally { client.release(); }
  }
  return {begin,finish,credentials,disconnect};
}
