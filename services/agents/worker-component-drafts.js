import { validatePackage } from '../workers/sdk/contract.js';
import { Problem, requireId } from './security.js';

const fail = (status,code) => { throw new Problem(status,code); };
const record = value => value && typeof value==='object' && !Array.isArray(value);
const strings = value => record(value) && Object.keys(value).length<=100 &&
  Object.entries(value).every(([key,item])=>key.length<=200 && typeof item==='string' && item.length<=200);

// Each placement has its own immutable history. Saving against a stale revision never overwrites it.
export function makeComponentDrafts({ pool, authorizePage }) {
  return async (p,route,method,input={}) => {
    const [page,encoded,action,version] = route;
    requireId(page);
    let key;
    try { key=decodeURIComponent(encoded); } catch { fail(400,'invalid_worker'); }
    if (!/^[A-Za-z0-9:_-]{1,200}$/.test(key ?? '') || route.length>4) fail(400,'invalid_worker');
    await authorizePage(p,page);
    const scope=[p.workspace,p.user,page,key];
    if (method==='GET' && !action) {
      return (await pool.query(`SELECT revision,data,created_at FROM hambaft_workers.component_draft_versions
        WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND target_key=$4 ORDER BY revision DESC LIMIT 1`,scope)).rows[0] ?? null;
    }
    if (method==='GET' && action==='versions') {
      if (version===undefined) return (await pool.query(`SELECT revision,created_at FROM hambaft_workers.component_draft_versions
        WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND target_key=$4 ORDER BY revision DESC LIMIT 100`,scope)).rows;
      if (!/^[1-9]\d{0,8}$/.test(version)) fail(400,'invalid_worker');
      const row=(await pool.query(`SELECT revision,data,created_at FROM hambaft_workers.component_draft_versions
        WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND target_key=$4 AND revision=$5`,[...scope,Number(version)])).rows[0];
      return row ?? fail(404,'worker_missing');
    }
    if (method!=='PUT' || action || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision<0)
      fail(400,'invalid_worker');
    const data=input.data;
    try {
      const pkg=validatePackage(JSON.parse(data.source));
      if (!['customBlock','customView'].includes(pkg.manifest.kind) ||
          !strings(data.bindings) || !strings(data.pages) || !record(data.properties) ||
          Object.keys(data.properties).length>100 || !Object.values(data.properties).every(strings) ||
          (data.model!==undefined && (typeof data.model!=='string' || data.model.length>100)) ||
          (data.prompt!==undefined && (typeof data.prompt!=='string' || data.prompt.length>20000)) ||
          Buffer.byteLength(JSON.stringify(data))>768*1024) throw new Error();
    } catch { fail(400,'invalid_worker'); }
    const result=await pool.query(`INSERT INTO hambaft_workers.component_draft_versions
      (workspace_id,owner_id,page_id,target_key,revision,data)
      SELECT $1,$2,$3,$4,$5+1,$6::jsonb WHERE COALESCE((SELECT MAX(revision)
      FROM hambaft_workers.component_draft_versions WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND target_key=$4),0)=$5
      ON CONFLICT DO NOTHING RETURNING revision,data,created_at`,[...scope,input.expectedRevision,JSON.stringify(data)]);
    return result.rows[0] ?? fail(409,'worker_conflict');
  };
}
