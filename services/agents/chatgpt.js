import { createDecipheriv, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Problem, hash, equal } from './security.js';

const derive = promisify(scrypt);
const issuer = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const jwks = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
const required = ['offline_access', 'resource.invoke', 'chatgpt.tokens.use.direct'];
const hostPattern = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function selfHostedChatgpt(env) {
  return env.AGENTS_CHATGPT_SELF_HOSTED_VM === 'true' && hostPattern.test(env.AGENTS_CHATGPT_HOST_ID ?? '');
}

export async function chatgptVmAccess(pool,p,env) {
  if (!selfHostedChatgpt(env)) return {allowed:false,enrollment:false};
  const owner=(await pool.query('SELECT owner_id FROM hambaft_agents.chatgpt_vm_owner WHERE singleton=true')).rows[0];
  return {allowed:owner?.owner_id===p.user,enrollment:!owner && /^[a-f0-9]{64}$/.test(env.AGENTS_CHATGPT_ENROLLMENT_HASH ?? '')};
}

export async function enrollChatgptVm(pool,p,env,code) {
  if (!selfHostedChatgpt(env) || typeof code!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(code) ||
      !/^[a-f0-9]{64}$/.test(env.AGENTS_CHATGPT_ENROLLMENT_HASH ?? '') ||
      !equal(hash(code),env.AGENTS_CHATGPT_ENROLLMENT_HASH)) throw new Problem(403,'access_denied');
  await pool.query(`INSERT INTO hambaft_agents.chatgpt_vm_owner(singleton,owner_id) VALUES(true,$1)
    ON CONFLICT(singleton) DO NOTHING`,[p.user]);
  if (!(await chatgptVmAccess(pool,p,env)).allowed) throw new Problem(403,'access_denied');
}

export async function decryptChatgptFile(file, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 12 || passphrase.length > 256 ||
      typeof file !== 'string' || file.length > 100000) throw new Problem(400, 'invalid_chatgpt_file');
  let envelope, salt, iv, tag, ciphertext, key;
  try {
    envelope = JSON.parse(file);
    if (envelope.version !== 1) throw new Error();
    salt = Buffer.from(envelope.salt, 'base64');
    iv = Buffer.from(envelope.iv, 'base64');
    tag = Buffer.from(envelope.tag, 'base64');
    ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || !ciphertext.length || ciphertext.length > 65536) throw new Error();
    key = await derive(passphrase, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
    const cipher = createDecipheriv('aes-256-gcm', key, iv);
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8'));
  } catch {
    throw new Problem(400, 'invalid_chatgpt_file');
  } finally { key?.fill(0); }
}

// The file is produced by the local connector after a fresh loopback OAuth
// exchange. Verify identity and refresh with OpenAI before storing anything.
export async function importChatgpt({file, passphrase, p, env, pool, vault, fetchImpl = fetch,
  verify = (token, clientId) => jwtVerify(token, jwks, {
    issuer, audience: clientId, algorithms: ['RS256', 'ES256'], requiredClaims:['exp','iat','sub','nonce']
  })}) {
  if (!(await chatgptVmAccess(pool,p,env)).allowed) throw new Problem(403, 'provider_unavailable');
  const data = await decryptChatgptFile(file, passphrase);
  const scopes = new Set(String(data.scope ?? '').split(/\s+/));
  const validString = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!validString(data.clientId, 200) || !/^[A-Za-z0-9_-]{8,200}$/.test(data.clientId) ||
      data.clientId === 'dynamic_agent_client' || !hostPattern.test(data.hostId ?? '') ||
      data.hostId !== env.AGENTS_CHATGPT_HOST_ID ||
      !validString(data.idToken, 20000) || !validString(data.nonce, 200) ||
      !validString(data.refreshToken, 20000) || !required.every(s => scopes.has(s))) {
    throw new Problem(400, 'invalid_chatgpt_file');
  }
  let claims;
  try {
    ({payload: claims} = await verify(data.idToken, data.clientId));
    if (!claims.sub || claims.nonce !== data.nonce || claims.sub !== data.subject) throw new Error();
  } catch { throw new Problem(401, 'invalid_chatgpt_identity'); }
  let response, tokens;
  try {
    response = await fetchImpl(issuer + '/api/accounts/oauth/token', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(20000),
      headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'refresh_token',client_id:data.clientId,
        refresh_token:data.refreshToken,resource})
    });
    if (!response.ok) throw new Error();
    tokens = await response.json();
  } catch { throw new Problem(401, 'provider_reconnect'); }
  if (!tokens || !validString(tokens.access_token, 20000) ||
      (tokens.refresh_token!==undefined && !validString(tokens.refresh_token, 20000)) ||
      (tokens.expires_in!==undefined && (!Number.isFinite(Number(tokens.expires_in)) || Number(tokens.expires_in)<=0 || Number(tokens.expires_in)>86400)) ||
      (tokens.scope && !required.every(s => String(tokens.scope).split(/\s+/).includes(s)))) {
    throw new Problem(403, 'plan_not_authorized');
  }
  const {randomUUID} = await import('node:crypto');
  const id = randomUUID(), context = p.workspace + ':' + p.user + ':' + id;
  const secret = vault.seal({
    ...tokens, refresh_token:tokens.refresh_token ?? data.refreshToken,
    expiresAt:Date.now() + Number(tokens.expires_in ?? 3600) * 1000,
    clientId:data.clientId, vmHostId:env.AGENTS_CHATGPT_HOST_ID,
    subject:claims.sub, scope:tokens.scope ?? data.scope
  }, context);
  const label = String(claims.email ?? claims.sub).slice(0, 160);
  const result = await pool.query(
    "INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4) RETURNING id",
    [id,p.workspace,p.user,{name:label,provider:'chatgpt',secret}]);
  return {id:result.rows[0].id};
}
