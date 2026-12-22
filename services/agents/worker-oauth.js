import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { hash, random, Problem, requireId } from './security.js';
import { publicWorkerUrl, workerFetch } from './worker-http.js';
import { isName } from '../workers/sdk/contract.js';
import { validateOAuthProviders } from '../workers/sdk/oauth-config.js';

const fail = () => { throw new Problem(403,'worker_oauth_denied'); };
const unavailable = () => { throw new Problem(503,'worker_oauth_unavailable'); };

export function makeWorkerOAuth({ pool, auth, vault, env, requireEnabled, resolveDefinition, secretStore, fetchWorker=workerFetch }) {
  function callbackUrl() {
    try {
      const callback=new URL(env.WORKER_OAUTH_CALLBACK_URL);
      if (callback.protocol!=='https:' || callback.username || callback.password || callback.search || callback.hash ||
          callback.pathname!=='/agent-api/worker-oauth/callback' ||
          env.AGENTS_PUBLIC_ORIGIN && callback.origin!==new URL(env.AGENTS_PUBLIC_ORIGIN).origin) throw new Error();
      return callback.href;
    } catch { return unavailable(); }
  }
  function globalConfig(name) {
    if (!isName(name)) fail();
    let value;
    try {
      value=JSON.parse(env.WORKER_OAUTH_PROVIDERS || '{}')[name];
      if (!value || typeof value.clientId!=='string' || !value.clientId ||
          typeof value.clientSecret!=='string' || !value.clientSecret ||
          !Array.isArray(value.scopes) || value.scopes.some(s=>typeof s!=='string' || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(s)) ||
          !Array.isArray(value.resourceOrigins) || !value.resourceOrigins.length) throw new Error();
      for (const origin of value.resourceOrigins) publicWorkerUrl(origin,[origin]);
      for (const endpoint of [value.authorizationUrl,value.tokenUrl]) {
        const url=new URL(endpoint);
        publicWorkerUrl(endpoint,[url.origin]);
      }
    } catch { return unavailable(); }
    return {...value,callback:callbackUrl()};
  }
  async function definition(p,id) {
    if (!resolveDefinition || !secretStore) fail();
    const def=await resolveDefinition(p,requireId(id));
    if (def.workspace_id!==p.workspace) fail();
    return def;
  }
  async function scopedConfig(p,name,id,expected) {
    if (!isName(name)) fail();
    const def=await definition(p,id), raw=def.manifest.oauthProviders?.[name];
    if (!def.manifest.oauth?.includes(name) || !raw) fail();
    let config;
    try { config=validateOAuthProviders({[name]:raw},def.manifest.oauth,def.manifest.origins)[name]; }
    catch { return unavailable(); }
    if (expected && !isDeepStrictEqual(expected,config)) fail();
    const credentials=await secretStore.providerCredentials(def,name);
    if (typeof credentials.clientId!=='string' || !credentials.clientId || credentials.clientId.length>2000 ||
        /[\r\n\0]/.test(credentials.clientId) ||
        credentials.clientSecret!==undefined && (typeof credentials.clientSecret!=='string' ||
          !credentials.clientSecret || /[\r\n\0]/.test(credentials.clientSecret))) fail();
    const scope=def.project_id ?? def.id;
    const revision=(await pool.query(`SELECT revision FROM hambaft_workers.oauth_scopes
      WHERE workspace_id=$1 AND scope_id=$2`,[p.workspace,scope])).rows[0]?.revision ?? '0';
    const fingerprint=hash(JSON.stringify([config,credentials.revision,revision]));
    return {...config,...credentials,callback:callbackUrl(),scope,fingerprint,workerId:def.id};
  }
  const globalContext=(p,name)=>[p.workspace,p.user,'oauth',name].join(':');
  const scopedContext=(p,name,c,purpose)=>[p.workspace,p.user,'worker-oauth',c.scope,name,c.fingerprint,purpose].join(':');
  async function connect(p,name,browser,workerId) {
    await requireEnabled?.(p);
    await auth.workspace(p);
    const c=workerId ? await scopedConfig(p,name,workerId) : globalConfig(name);
    const state=random(), verifier=random(), challenge=createHash('sha256').update(verifier).digest('base64url');
    if (workerId) {
      await pool.query(`INSERT INTO hambaft_workers.oauth_states
        (state_hash,workspace_id,user_id,provider,principal,verifier,browser_hash,expires_at,worker_id,scope_id,config_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes',$8,$9,$10)`,
      [hash(state),p.workspace,p.user,name,p,vault.seal(verifier,scopedContext(p,name,c,'verifier')),hash(browser),
        c.workerId,c.scope,c.fingerprint]);
    } else {
      await pool.query(`INSERT INTO hambaft_workers.oauth_states
        (state_hash,workspace_id,user_id,provider,principal,verifier,browser_hash,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes')`,
      [hash(state),p.workspace,p.user,name,p,vault.seal(verifier,globalContext(p,name)),hash(browser)]);
    }
    const url=new URL(c.authorizationUrl);
    for (const [k,v] of Object.entries({...c.authorizationParams,response_type:'code',client_id:c.clientId,
      redirect_uri:c.callback,scope:c.scopes.join(' '),state,code_challenge:challenge,code_challenge_method:'S256'}))
      url.searchParams.set(k,v);
    return {url:url.href};
  }
  async function exchange(c,params) {
    const url=new URL(c.tokenUrl);
    const body=new URLSearchParams({...params,client_id:c.clientId,
      ...(c.clientSecret ? {client_secret:c.clientSecret} : {})}).toString();
    const response=await fetchWorker(url.href,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body},[url.origin]);
    if (response.status<200 || response.status>=300) fail();
    let token;
    try { token=JSON.parse(response.body); } catch { fail(); }
    const validToken=value=>typeof value==='string' && value.length>0 && value.length<=16000 && !/[\r\n\0]/.test(value);
    if (!validToken(token.access_token) || token.refresh_token!==undefined && !validToken(token.refresh_token) ||
        token.token_type && String(token.token_type).toLowerCase()!=='bearer') fail();
    const ttl=Number.isFinite(Number(token.expires_in)) && Number(token.expires_in)>0
      ? Math.min(Number(token.expires_in),31536000)*1000 : c.accessTokenExpireMs;
    return {access:token.access_token,refresh:token.refresh_token ?? null,expires:ttl ? Date.now()+ttl : null};
  }
  async function callback(state,code,browser) {
    if (typeof state!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
        typeof browser!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(browser) || typeof code!=='string' || !code || code.length>8000) fail();
    const row=(await pool.query(`DELETE FROM hambaft_workers.oauth_states
      WHERE state_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING *`,[hash(state),hash(browser)])).rows[0];
    if (!row) fail();
    const p=row.principal,name=row.provider;
    await requireEnabled?.(p);
    await auth.workspace(p);
    if (row.worker_id) {
      const c=await scopedConfig(p,name,row.worker_id);
      if (c.scope!==row.scope_id || c.fingerprint!==row.config_hash) fail();
      const verifier=vault.open(row.verifier,scopedContext(p,name,c,'verifier'));
      const token=await exchange(c,{grant_type:'authorization_code',code,redirect_uri:c.callback,code_verifier:verifier});
      await pool.query(`INSERT INTO hambaft_workers.oauth_scoped_tokens
        (workspace_id,user_id,scope_id,provider,config_hash,sealed) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(workspace_id,user_id,scope_id,provider)
        DO UPDATE SET config_hash=EXCLUDED.config_hash,sealed=EXCLUDED.sealed`,
      [p.workspace,p.user,c.scope,name,c.fingerprint,vault.seal(token,scopedContext(p,name,c,'token'))]);
    } else {
      const c=globalConfig(name),verifier=vault.open(row.verifier,globalContext(p,name));
      const token=await exchange(c,{grant_type:'authorization_code',code,redirect_uri:c.callback,code_verifier:verifier});
      await pool.query(`INSERT INTO hambaft_workers.oauth_tokens(workspace_id,user_id,provider,sealed) VALUES($1,$2,$3,$4)
        ON CONFLICT(workspace_id,user_id,provider) DO UPDATE SET sealed=EXCLUDED.sealed`,
      [p.workspace,p.user,name,vault.seal(token,globalContext(p,name))]);
    }
    return p.workspace;
  }
  async function access(p,name,c,scoped) {
    const client=await pool.connect(), context=scoped ? scopedContext(p,name,c,'token') : globalContext(p,name);
    try {
      await client.query('BEGIN');
      const args=scoped ? [p.workspace,p.user,c.scope,name,c.fingerprint] : [p.workspace,p.user,name];
      const select=scoped
        ? `SELECT sealed FROM hambaft_workers.oauth_scoped_tokens
          WHERE workspace_id=$1 AND user_id=$2 AND scope_id=$3 AND provider=$4 AND config_hash=$5 FOR UPDATE`
        : `SELECT sealed FROM hambaft_workers.oauth_tokens
          WHERE workspace_id=$1 AND user_id=$2 AND provider=$3 FOR UPDATE`;
      const row=(await client.query(select,args)).rows[0];
      if (!row) fail();
      let token=vault.open(row.sealed,context);
      if (token.expires && token.expires<Date.now()+30000) {
        if (!token.refresh) fail();
        const refreshed=await exchange(c,{grant_type:'refresh_token',refresh_token:token.refresh});
        token={...refreshed,refresh:refreshed.refresh ?? token.refresh};
        const update=scoped
          ? `UPDATE hambaft_workers.oauth_scoped_tokens SET sealed=$6
            WHERE workspace_id=$1 AND user_id=$2 AND scope_id=$3 AND provider=$4 AND config_hash=$5`
          : `UPDATE hambaft_workers.oauth_tokens SET sealed=$4 WHERE workspace_id=$1 AND user_id=$2 AND provider=$3`;
        await client.query(update,[...args,vault.seal(token,context)]);
      }
      await client.query('COMMIT');
      return token.access;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async function request(p,def,args) {
    const manifest=def.manifest;
    if (!manifest.oauth?.includes(args.provider)) fail();
    let c,scoped=false;
    if (manifest.oauthProviders?.[args.provider]) {
      await auth.workspace(p);
      c=await scopedConfig(p,args.provider,def.id,manifest.oauthProviders[args.provider]);
      scoped=true;
    } else c=globalConfig(args.provider);
    const origins=c.resourceOrigins.filter(origin=>manifest.origins.includes(origin));
    const url=publicWorkerUrl(args.url,origins), headers=args.headers ?? {};
    if (Object.keys(headers).some(k=>k.toLowerCase()==='authorization')) fail();
    const token=await access(p,args.provider,c,scoped);
    return fetchWorker(url.href,{...args,headers:{...headers,authorization:'Bearer '+token}},origins);
  }
  async function list(p,workerId) {
    const global=(await pool.query('SELECT provider FROM hambaft_workers.oauth_tokens WHERE workspace_id=$1 AND user_id=$2',
      [p.workspace,p.user])).rows.map(r=>r.provider);
    if (!workerId) return global;
    await auth.workspace(p);
    const def=await definition(p,workerId),scope=def.project_id ?? def.id;
    const rows=(await pool.query(`SELECT provider,config_hash FROM hambaft_workers.oauth_scoped_tokens
      WHERE workspace_id=$1 AND user_id=$2 AND scope_id=$3`,[p.workspace,p.user,scope])).rows;
    const names=global.filter(name=>def.manifest.oauth?.includes(name) && !def.manifest.oauthProviders?.[name]);
    for (const row of rows) {
      if (!def.manifest.oauthProviders?.[row.provider]) continue;
      try {
        const c=await scopedConfig(p,row.provider,workerId);
        if (c.fingerprint===row.config_hash) names.push(row.provider);
      } catch (error) { if (error?.code!=='worker_oauth_credentials_missing') throw error; }
    }
    return names;
  }
  async function disconnect(p,name,workerId) {
    if (!isName(name)) fail();
    if (workerId) {
      await auth.workspace(p);
      const def=await definition(p,workerId);
      if (!def.manifest.oauth?.includes(name)) fail();
      if (def.manifest.oauthProviders?.[name]) {
        await pool.query(`DELETE FROM hambaft_workers.oauth_scoped_tokens
          WHERE workspace_id=$1 AND user_id=$2 AND scope_id=$3 AND provider=$4`,
        [p.workspace,p.user,def.project_id ?? def.id,name]);
        return {ok:true};
      }
    }
    await pool.query('DELETE FROM hambaft_workers.oauth_tokens WHERE workspace_id=$1 AND user_id=$2 AND provider=$3',[p.workspace,p.user,name]);
    return {ok:true};
  }
  async function invalidate(client,workspace,scope) {
    // A revision prevents old tokens from becoming valid if settings are restored later.
    await client.query(`INSERT INTO hambaft_workers.oauth_scopes(workspace_id,scope_id,revision)
      VALUES($1,$2,1) ON CONFLICT(workspace_id,scope_id)
      DO UPDATE SET revision=hambaft_workers.oauth_scopes.revision+1`,[workspace,scope]);
    await client.query('DELETE FROM hambaft_workers.oauth_scoped_tokens WHERE workspace_id=$1 AND scope_id=$2',[workspace,scope]);
    await client.query('DELETE FROM hambaft_workers.oauth_states WHERE workspace_id=$1 AND scope_id=$2',[workspace,scope]);
  }
  return {connect,callback,request,list,disconnect,invalidate};
}
