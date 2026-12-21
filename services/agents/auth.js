import { verifyGoTrueToken, signGoTrueToken } from '../local-mcp/oauth.js';
import { Problem, requireId } from './security.js';

const memberRole = role => [1,2,'Owner','Member','owner','member'].includes(role);

export function makeAuth({pool,secret,cloudUrl,fetchImpl=fetch}) {
  async function cloud(path, token, options={}) {
    let response;
    try {
      response = await fetchImpl(new URL(path,cloudUrl), {
        method: options.method ?? 'GET', redirect:'error', signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+token,accept:'application/json',...(options.body ? {'content-type':'application/json'} : {}), ...(options.headers ?? {})},
        ...(options.body ? {body:JSON.stringify(options.body)} : {})
      });
    } catch { throw new Problem(502,'cloud_unavailable'); }
    if (response.status === 401) throw new Problem(401,'session_expired');
    if (response.status === 404 && options.notFoundCode) throw new Problem(501,options.notFoundCode);
    if ([403,404].includes(response.status)) throw new Problem(403,'access_denied');
    if (!response.ok) throw new Problem(502,'cloud_unavailable');
    const result = await response.json();
    if (![0,'Ok','OK'].includes(result.code)) throw new Problem(502,'cloud_unavailable');
    return result.data;
  }
  async function session(p) {
    // Check the actual GoTrue session on every use, including background jobs.
    const found = await pool.query(
      'SELECT email FROM hambaft_agents.valid_session($1::uuid,$2::uuid)',[p.session,p.user]);
    if (!found.rowCount) throw new Problem(401,'session_expired');
    return found.rows[0].email;
  }
  async function token(p) {
    const email = await session(p);
    return signGoTrueToken({userId:p.user,sessionId:p.session,email,secret,role:p.role,audience:p.audience,ttlSeconds:60});
  }
  async function workspace(p) {
    const access = await token(p);
    const list = await cloud('/api/workspace?include_role=true',access);
    const member = Array.isArray(list) && list.find(w => String(w.workspace_id ?? w.id).toLowerCase()===p.workspace.toLowerCase());
    if (!member || !memberRole(member?.role)) throw new Problem(403,'access_denied');
    return access;
  }
  async function identify(header,workspaceId) {
    requireId(workspaceId);
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) throw new Problem(401,'session_expired');
    let claims;
    try { claims=verifyGoTrueToken(header.slice(7),secret); } catch { throw new Problem(401,'session_expired'); }
    const p={user:claims.sub,session:claims.session_id,workspace:workspaceId,role:claims.role,audience:claims.aud};
    await session(p);
    return p;
  }
  async function authenticate(header,workspaceId) {
    const p=await identify(header,workspaceId);
    // Verify membership with the actual caller token first.
    const list = await cloud('/api/workspace?include_role=true',header.slice(7));
    const member = Array.isArray(list) && list.find(w => String(w.workspace_id ?? w.id).toLowerCase()===workspaceId.toLowerCase());
    if (!member || !memberRole(member.role)) throw new Problem(403,'access_denied');
    return p;
  }
  // Only for placement routes that independently check the host and every bound resource.
  async function authenticatePlacement(header,workspaceId) {
    return { ...await identify(header,workspaceId), placementOnly:true };
  }
  return {authenticate,authenticatePlacement,workspace,token,cloud,session};
}
