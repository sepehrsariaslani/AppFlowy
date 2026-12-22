import { createHash } from 'node:crypto';
import { hash, random, Problem } from './security.js';
import { publicWorkerUrl, workerFetch } from './worker-http.js';
import { isName } from '../workers/sdk/contract.js';

const fail = () => { throw new Problem(403,'worker_oauth_denied'); };
export function makeWorkerOAuth({ pool, auth, vault, env, requireEnabled }) {
  function config(name) {
    if (!isName(name)) fail();
    let value, callback;
    try {
      value = JSON.parse(env.WORKER_OAUTH_PROVIDERS ?? '{}')[name];
      callback = new URL(env.WORKER_OAUTH_CALLBACK_URL);
      if (!value || callback.protocol !== 'https:' || callback.username || callback.password || callback.search || callback.hash ||
          callback.pathname !== '/agent-api/worker-oauth/callback' ||
          env.AGENTS_PUBLIC_ORIGIN && callback.origin !== new URL(env.AGENTS_PUBLIC_ORIGIN).origin ||
          typeof value.clientId !== 'string' || !value.clientId || typeof value.clientSecret !== 'string' || !value.clientSecret ||
          !Array.isArray(value.scopes) || value.scopes.some(s => typeof s !== 'string' || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(s)) ||
          !Array.isArray(value.resourceOrigins) || !value.resourceOrigins.length) throw new Error();
      for (const origin of value.resourceOrigins) publicWorkerUrl(origin,[origin]);
      for (const endpoint of [value.authorizationUrl,value.tokenUrl]) {
        const url = new URL(endpoint);
        publicWorkerUrl(endpoint,[url.origin]);
      }
    } catch { throw new Problem(503,'worker_oauth_unavailable'); }
    return { ...value, callback:callback.href };
  }
  const context = (p,name) => [p.workspace,p.user,'oauth',name].join(':');
  async function connect(p,name,browser) {
    await requireEnabled?.(p);
    const c = config(name), state = random(), verifier = random();
    await auth.workspace(p);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    await pool.query(`INSERT INTO hambaft_workers.oauth_states
      (state_hash,workspace_id,user_id,provider,principal,verifier,browser_hash,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes')`,
      [hash(state),p.workspace,p.user,name,p,vault.seal(verifier,context(p,name)),hash(browser)]);
    const url = new URL(c.authorizationUrl);
    for (const [k,v] of Object.entries({ response_type:'code',client_id:c.clientId,redirect_uri:c.callback,
      scope:c.scopes.join(' '),state,code_challenge:challenge,code_challenge_method:'S256' })) url.searchParams.set(k,v);
    return { url:url.href };
  }
  async function exchange(c,params) {
    const url = new URL(c.tokenUrl);
    const body = new URLSearchParams({ ...params,client_id:c.clientId,client_secret:c.clientSecret }).toString();
    const response = await workerFetch(url.href,{ method:'POST',headers:{ 'content-type':'application/x-www-form-urlencoded' },body },[url.origin]);
    if (response.status < 200 || response.status >= 300) fail();
    let token;
    try { token = JSON.parse(response.body); } catch { fail(); }
    if (typeof token.access_token !== 'string' || !token.access_token || token.access_token.length > 16000 ||
        token.token_type && String(token.token_type).toLowerCase() !== 'bearer') fail();
    return { access:token.access_token, refresh:typeof token.refresh_token === 'string' ? token.refresh_token : null,
      expires: Number.isFinite(Number(token.expires_in)) && Number(token.expires_in)>0
        ? Date.now()+Math.min(Number(token.expires_in),31536000)*1000 : null };
  }
  async function callback(state,code,browser) {
    if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
        typeof browser !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(browser) || typeof code !== 'string' || !code || code.length > 8000) fail();
    const row = (await pool.query(`DELETE FROM hambaft_workers.oauth_states
      WHERE state_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING *`,[hash(state),hash(browser)])).rows[0];
    if (!row) fail();
    const p = row.principal, name = row.provider, c = config(name);
    await requireEnabled?.(p);
    await auth.workspace(p);
    const verifier = vault.open(row.verifier,context(p,name));
    const token = await exchange(c,{ grant_type:'authorization_code',code,redirect_uri:c.callback,code_verifier:verifier });
    await pool.query(`INSERT INTO hambaft_workers.oauth_tokens(workspace_id,user_id,provider,sealed) VALUES($1,$2,$3,$4)
      ON CONFLICT(workspace_id,user_id,provider) DO UPDATE SET sealed=EXCLUDED.sealed`,
      [p.workspace,p.user,name,vault.seal(token,context(p,name))]);
    return p.workspace;
  }
  async function access(p,name) {
    const c = config(name), client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = (await client.query(`SELECT sealed FROM hambaft_workers.oauth_tokens
        WHERE workspace_id=$1 AND user_id=$2 AND provider=$3 FOR UPDATE`,[p.workspace,p.user,name])).rows[0];
      if (!row) fail();
      let token = vault.open(row.sealed,context(p,name));
      if (token.expires && token.expires < Date.now()+30000) {
        if (!token.refresh) fail();
        const refreshed = await exchange(c,{ grant_type:'refresh_token',refresh_token:token.refresh });
        token = { ...refreshed,refresh:refreshed.refresh ?? token.refresh };
        await client.query(`UPDATE hambaft_workers.oauth_tokens SET sealed=$4
          WHERE workspace_id=$1 AND user_id=$2 AND provider=$3`,[p.workspace,p.user,name,vault.seal(token,context(p,name))]);
      }
      await client.query('COMMIT');
      return { token:token.access, origins:c.resourceOrigins };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async function request(p,manifest,args) {
    if (!manifest.oauth?.includes(args.provider)) fail();
    const { token,origins } = await access(p,args.provider);
    const url = publicWorkerUrl(args.url,origins.filter(o => manifest.origins.includes(o)));
    const headers = args.headers ?? {};
    if (Object.keys(headers).some(k => k.toLowerCase() === 'authorization')) fail();
    return workerFetch(url.href,{ ...args,headers:{ ...headers,authorization:'Bearer ' + token } },origins);
  }
  async function list(p) {
    return (await pool.query('SELECT provider FROM hambaft_workers.oauth_tokens WHERE workspace_id=$1 AND user_id=$2',
      [p.workspace,p.user])).rows.map(r => r.provider);
  }
  async function disconnect(p,name) {
    if (!isName(name)) fail();
    await pool.query('DELETE FROM hambaft_workers.oauth_tokens WHERE workspace_id=$1 AND user_id=$2 AND provider=$3',[p.workspace,p.user,name]);
    return { ok:true };
  }
  return { connect, callback, request, list, disconnect };
}
