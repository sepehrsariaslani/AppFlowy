import { validatePackage } from '../workers/sdk/contract.js';
import { Problem, requireId } from './security.js';

const invalid = () => { throw new Problem(400,'invalid_worker'); };
const missing = () => { throw new Problem(404,'worker_missing'); };
const conflict = () => { throw new Problem(409,'worker_conflict'); };
const record = value => value && typeof value==='object' && !Array.isArray(value);
const jsonSize = value => Buffer.byteLength(JSON.stringify(value));

function valueOf(input) {
  try {
    if (!record(input)) invalid();
    const pkg=validatePackage(input.package);
    const placements={customBlock:['block'],customView:['view','row'],customPage:['page']};
    if (!placements[pkg.manifest.kind]?.includes(input.placement) ||
        !pkg.manifest.placements.includes(input.placement) ||
        input.databaseId!==undefined && (pkg.manifest.kind!=='customView' || input.placement!=='view')) invalid();
    if (input.databaseId!==undefined) requireId(input.databaseId);
    const databaseBindings=input.databaseBindings===undefined
      ? input.databaseId ? {source:input.databaseId} : {} : input.databaseBindings;
    if (!record(databaseBindings) || Object.keys(databaseBindings).length>20 ||
        Object.entries(databaseBindings).some(([alias,databaseId])=>! /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(alias) ||
          !Object.hasOwn(pkg.manifest.databases,alias) || typeof databaseId!=='string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(databaseId)) ||
        input.databaseId!==undefined && databaseBindings.source!==input.databaseId) invalid();
    if (input.source!==undefined && input.source!==null && (!record(input.source) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.source.id) ||
        !Number.isSafeInteger(input.source.version) || input.source.version<1)) invalid();
    if (input.prompt!==undefined && (typeof input.prompt!=='string' || input.prompt.length>20000) ||
        input.model!==undefined && (typeof input.model!=='string' || !input.model || input.model.length>100)) invalid();
    const data={package:pkg,placement:input.placement,source:input.source ?? null,
      ...(Object.keys(databaseBindings).length ? {databaseBindings} : {}),
      ...(input.databaseId ? {databaseId:input.databaseId} : {}),
      ...(input.prompt!==undefined ? {prompt:input.prompt} : {}),
      ...(input.model!==undefined ? {model:input.model} : {})};
    if (jsonSize(data)>768*1024) invalid();
    return data;
  } catch (error) {
    if (error instanceof Problem) throw error;
    return invalid();
  }
}

// Drafts are scoped to the authenticated workspace and user. Every saved
// revision is immutable, so retries and review history survive MCP restarts.
export function makeWorkerMcpDrafts({pool,authorizeDatabase}) {
  return async (p,route,method,input={}) => {
    const [id,action,version]=route;
    if (route.length>3) invalid();
    if (id) requireId(id);
    if (method==='POST' && !id && !action) {
      const draftId=requireId(input.id), data=valueOf(input.data);
      if (data.databaseId) await authorizeDatabase(p,data.databaseId,false);
      for (const databaseId of new Set(Object.values(data.databaseBindings ?? {})))
        if (databaseId!==data.databaseId) await authorizeDatabase(p,databaseId,false);
      const saved=await pool.query(`WITH saved AS (
          INSERT INTO hambaft_workers.mcp_component_drafts
            (id,workspace_id,owner_id,database_id,revision,data)
          VALUES($1,$2,$3,$4,1,$5::jsonb) RETURNING id,revision,data,created_at,updated_at
        ), history AS (
          INSERT INTO hambaft_workers.mcp_component_draft_versions
            (draft_id,workspace_id,owner_id,revision,data,created_at)
          SELECT id,$2,$3,revision,data,created_at FROM saved
        ) SELECT * FROM saved`,[draftId,p.workspace,p.user,data.databaseId ?? Object.values(data.databaseBindings ?? {})[0] ?? null,JSON.stringify(data)]);
      return saved.rows[0] ?? missing();
    }
    if (!id) invalid();
    const current=(await pool.query(`SELECT id,workspace_id,owner_id,database_id,revision,data,created_at,updated_at
      FROM hambaft_workers.mcp_component_drafts WHERE id=$1 AND workspace_id=$2 AND owner_id=$3`,
    [id,p.workspace,p.user])).rows[0];
    if (!current) missing();
    if (current.database_id) await authorizeDatabase(p,current.database_id,false);
    for (const databaseId of new Set(Object.values(current.data?.databaseBindings ?? {})))
      if (databaseId!==current.database_id) await authorizeDatabase(p,databaseId,false);
    if (method==='GET' && !action) return current;
    if (method==='GET' && action==='versions') {
      if (version===undefined) return (await pool.query(`SELECT revision,created_at FROM hambaft_workers.mcp_component_draft_versions
        WHERE draft_id=$1 AND workspace_id=$2 AND owner_id=$3 ORDER BY revision DESC LIMIT 100`,
      [id,p.workspace,p.user])).rows;
      if (!/^[1-9]\d{0,8}$/.test(version)) invalid();
      return (await pool.query(`SELECT revision,data,created_at FROM hambaft_workers.mcp_component_draft_versions
        WHERE draft_id=$1 AND workspace_id=$2 AND owner_id=$3 AND revision=$4`,
      [id,p.workspace,p.user,Number(version)])).rows[0] ?? missing();
    }
    if (method!=='PUT' || action || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision<1) invalid();
    const data=valueOf(input.data);
    if (data.databaseId) await authorizeDatabase(p,data.databaseId,false);
    for (const databaseId of new Set(Object.values(data.databaseBindings ?? {})))
      if (databaseId!==data.databaseId) await authorizeDatabase(p,databaseId,false);
    const saved=await pool.query(`WITH saved AS (
        UPDATE hambaft_workers.mcp_component_drafts
        SET database_id=$4,data=$5::jsonb,revision=revision+1,updated_at=now()
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND revision=$6
        RETURNING id,revision,data,created_at,updated_at
      ), history AS (
        INSERT INTO hambaft_workers.mcp_component_draft_versions
          (draft_id,workspace_id,owner_id,revision,data,created_at)
        SELECT id,$2,$3,revision,data,updated_at FROM saved
      ) SELECT * FROM saved`,[id,p.workspace,p.user,data.databaseId ?? Object.values(data.databaseBindings ?? {})[0] ?? null,
      JSON.stringify(data),input.expectedRevision]);
    return saved.rows[0] ?? conflict();
  };
}
