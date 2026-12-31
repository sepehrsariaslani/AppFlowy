import { decodeJwt } from 'jose';
import { verifyGoTrueToken, signGoTrueToken } from '../local-mcp/oauth.js';
import { Problem, requireId } from './security.js';

const memberRole = role => [1,2,'Owner','Member','owner','member'].includes(role);

export function makeAuth({pool,secret,cloudUrl,hambaftCoreUrl,fetchImpl=fetch,logger}) {
  async function cloud(path, token, options={}) {
    const method=options.method ?? 'GET', signal=AbortSignal.timeout(20000);
    const attempts=method==='GET' ? 3 : 1;
    let reason='network', status, code;
    for (let attempt=0;attempt<attempts;attempt++) {
      code=undefined;
      if (attempt) await new Promise(resolve=>setTimeout(resolve,attempt===1 ? 150 : 450));
      if (signal.aborted) break;
      let response;
      try {
        response=await fetchImpl(new URL(path,cloudUrl), {
          method,redirect:'error',signal,
          headers:{authorization:'Bearer '+token,accept:'application/json',...(options.body ? {'content-type':'application/json'} : {}), ...(options.headers ?? {})},
          ...(options.body ? {body:JSON.stringify(options.body)} : {})
        });
      } catch { reason='network'; status=undefined; continue; }
      status=response.status;
      if (!response.ok) {
        reason='http';
        await response.body?.cancel().catch(()=>{});
        if (status===401) throw new Problem(401,'session_expired');
        if (status===404 && options.notFoundCode) throw new Problem(501,options.notFoundCode);
        if ([403,404].includes(status)) throw new Problem(403,'access_denied');
        if ([500,502,503,504].includes(status)) continue;
        break;
      }
      let result;
      try { result=await response.json(); } catch { reason='invalid_json'; continue; }
      if ([0,'Ok','OK'].includes(result?.code)) return result.data;
      reason='application';
      code=typeof result?.code==='number' ? result.code : undefined;
      // Cloud uses -5 while a database restore is being finalized.
      if (result?.code===-5) continue;
      // Cloud can expire a permission proof while resolving a read-only permission batch.
      // Retry only this exact transient response; unknown 1079 errors still fail closed.
      if (method==='GET' && result?.code===1079 &&
          result.message==='permission resolver is busy: permission proof expired while completing the batch; retry later') continue;
      break;
    }
    const resource=['collab','database','folder','workspace'].find(name=>
      path.split('?')[0].split('/').includes(name)) ?? 'other';
    logger?.warn?.('Cloud request unavailable',{method,resource,reason,status,code});
    throw new Problem(502,'cloud_unavailable');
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
  async function authenticateBuilderNotifications(header,workspaceId) {
    try { return await authenticate(header,workspaceId); }
    catch (error) {
      if (!(error instanceof Problem) || error.status!==401 || !hambaftCoreUrl) throw error;
    }

    requireId(workspaceId);
    if (typeof header!=='string' || !header.startsWith('Bearer ')) throw new Problem(401,'session_expired');
    const bearer=header.slice(7);
    let response;
    try {
      response=await fetchImpl(new URL('/api/workspace',hambaftCoreUrl),{
        redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{authorization:'Bearer '+bearer,accept:'application/json'}
      });
    } catch {
      throw new Problem(502,'hambaft_core_unavailable');
    }
    if (response.status===401) throw new Problem(401,'session_expired');
    if (response.status===403) throw new Problem(403,'access_denied');
    if (!response.ok) {
      await response.body?.cancel().catch(()=>{});
      throw new Problem(502,'hambaft_core_unavailable');
    }
    let payload;
    try { payload=await response.json(); } catch { throw new Problem(502,'hambaft_core_unavailable'); }
    if (payload?.code!==0 || !Array.isArray(payload.data)) throw new Problem(502,'hambaft_core_unavailable');
    const member=payload.data.find(w=>String(w?.workspace_id ?? w?.id).toLowerCase()===workspaceId.toLowerCase());
    if (!member || !memberRole(member.role)) throw new Problem(403,'access_denied');

    // Hambaft Core has validated this exact bearer token and the workspace
    // membership above. Its signed subject is therefore safe to use as the
    // notification owner without granting the token access to other Agent APIs.
    let claims;
    try { claims=decodeJwt(bearer); } catch { throw new Problem(401,'session_expired'); }
    const user=requireId(claims.sub);
    return {user,session:typeof claims.session_id==='string' ? claims.session_id : null,
      workspace:workspaceId,role:member.role,audience:claims.aud,backend:'hambaft'};
  }
  // Only for placement routes that independently check the host and every bound resource.
  async function authenticatePlacement(header,workspaceId) {
    return { ...await identify(header,workspaceId), placementOnly:true };
  }
  return {authenticate,authenticateBuilderNotifications,authenticatePlacement,workspace,token,cloud,session};
}
