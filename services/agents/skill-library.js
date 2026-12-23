import { randomUUID } from 'node:crypto';
import { Problem, requireId, textValue } from './security.js';

const sorts = {
  name: "lower(o.data->>'name')",
  category: "lower(coalesce(o.data->>'category',''))",
  updated: 'o.updated_at',
};
const layouts = ['table','gallery','board'];

function viewInput(input, updating=false) {
  const name=textValue(input?.name ?? '',80);
  const category=textValue(input?.category ?? '',80);
  if (!name || !layouts.includes(input?.layout) || typeof input?.sort!=='string' || !Object.hasOwn(sorts,input.sort) ||
      !['asc','desc'].includes(input?.direction) ||
      (updating && (!Number.isSafeInteger(input?.version) || input.version<1)))
    throw new Problem(400,'invalid_data');
  return {name,layout:input.layout,sort:input.sort,direction:input.direction,category};
}

export async function listSkills(pool,p,params) {
  const q=textValue(params.q ?? '',160), category=textValue(params.category ?? '',80);
  const sort=params.sort ?? 'updated', direction=params.direction ?? 'desc';
  const offset=Number(params.offset ?? 0);
  if (!Object.hasOwn(sorts,sort) || !['asc','desc'].includes(direction) ||
      !Number.isSafeInteger(offset) || offset<0 || offset>1000000) throw new Problem(400,'invalid_data');
  const args=[p.workspace,p.user,q,category];
  const where=`o.workspace_id=$1 AND o.owner_id=$2 AND o.kind='skill'
    AND ($3='' OR strpos(lower(coalesce(o.data->>'name','') || ' ' || coalesce(o.data->>'description','') || ' ' || coalesce(o.data->>'category','')),lower($3))>0)
    AND ($4='' OR lower(coalesce(o.data->>'category',''))=lower($4))`;
  const [items,count,categories]=await Promise.all([
    pool.query(`SELECT o.id,o.version,o.data,o.created_at,o.updated_at,coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.data->>'name') ORDER BY lower(a.data->>'name'),a.id)
      FROM hambaft_agents.objects a WHERE a.workspace_id=o.workspace_id AND a.owner_id=o.owner_id
        AND a.kind='agent' AND coalesce(a.data->'skills','[]'::jsonb) @> jsonb_build_array(o.id::text)
    ),'[]'::jsonb) AS agents FROM hambaft_agents.objects o WHERE ${where}
    ORDER BY ${sorts[sort]} ${direction==='asc' ? 'ASC' : 'DESC'},o.id LIMIT 50 OFFSET $5`,[...args,offset]),
    pool.query(`SELECT count(*) AS total FROM hambaft_agents.objects o WHERE ${where}`,args),
    pool.query(`SELECT DISTINCT data->>'category' AS category FROM hambaft_agents.objects
      WHERE workspace_id=$1 AND owner_id=$2 AND kind='skill' AND coalesce(data->>'category','')<>''
      ORDER BY category LIMIT 200`,[p.workspace,p.user]),
  ]);
  const total=Number(count.rows[0].total);
  return {items:items.rows,total,categories:categories.rows.map(row=>row.category),
    nextOffset:offset+items.rows.length<total ? offset+items.rows.length : null};
}

export async function skillOptions(pool,p,offsetValue) {
  const offset=Number(offsetValue ?? 0);
  if (!Number.isSafeInteger(offset) || offset<0 || offset>1000000) throw new Problem(400,'invalid_data');
  const rows=(await pool.query(`SELECT id,version,data,updated_at FROM hambaft_agents.objects
    WHERE workspace_id=$1 AND owner_id=$2 AND kind='skill'
    ORDER BY updated_at DESC,id LIMIT 201 OFFSET $3`,[p.workspace,p.user,offset])).rows;
  return {items:rows.slice(0,200),nextOffset:rows.length>200 ? offset+200 : null};
}
export async function findSkillNames(pool,p,value) {
  const name=textValue(value ?? '',160);
  if (!name) return [];
  return (await pool.query(`SELECT id,version,data,updated_at FROM hambaft_agents.objects
    WHERE workspace_id=$1 AND owner_id=$2 AND kind='skill' AND lower(data->>'name')=lower($3)
    ORDER BY id LIMIT 2`,[p.workspace,p.user,name])).rows;
}

export async function listSkillViews(pool,p) {
  return (await pool.query(`SELECT id,name,config,version FROM hambaft_agents.skill_views
    WHERE workspace_id=$1 AND owner_id=$2 ORDER BY created_at,id LIMIT 100`,[p.workspace,p.user])).rows;
}
export async function saveSkillView(pool,p,input,id) {
  const {name,...config}=viewInput(input,Boolean(id));
  try {
    if (!id) {
      // The advisory lock also keeps simultaneous creates within the personal limit.
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[p.workspace+':'+p.user+':skill_views']);
        const count=Number((await client.query('SELECT count(*) AS n FROM hambaft_agents.skill_views WHERE workspace_id=$1 AND owner_id=$2',[p.workspace,p.user])).rows[0].n);
        if (count>=100) throw new Problem(409,'view_limit');
        const row=(await client.query(`INSERT INTO hambaft_agents.skill_views(id,workspace_id,owner_id,name,config)
          VALUES($1,$2,$3,$4,$5) RETURNING id,name,config,version`,[randomUUID(),p.workspace,p.user,name,config])).rows[0];
        await client.query('COMMIT');
        return row;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    const row=(await pool.query(`UPDATE hambaft_agents.skill_views SET name=$1,config=$2,version=version+1
      WHERE id=$3 AND workspace_id=$4 AND owner_id=$5 AND version=$6 RETURNING id,name,config,version`,
    [name,config,requireId(id),p.workspace,p.user,input.version])).rows[0];
    if (!row) throw new Problem(409,'version_conflict');
    return row;
  } catch (error) {
    if (error.code==='23505') throw new Problem(409,'view_exists');
    throw error;
  }
}
export async function deleteSkillView(pool,p,id,input) {
  if (!Number.isSafeInteger(input?.version) || input.version<1) throw new Problem(400,'invalid_data');
  const result=await pool.query(`DELETE FROM hambaft_agents.skill_views
    WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND version=$4 RETURNING id`,
  [requireId(id),p.workspace,p.user,input.version]);
  if (!result.rowCount) throw new Problem(409,'version_conflict');
  return {ok:true};
}

export async function deleteSkill(pool,p,id,input) {
  if (!Number.isSafeInteger(input?.version) || input.version<1) throw new Problem(400,'invalid_data');
  requireId(id);
  const linked=`EXISTS (SELECT 1 FROM hambaft_agents.objects a WHERE a.workspace_id=$2 AND a.owner_id=$3
    AND a.kind='agent' AND coalesce(a.data->'skills','[]'::jsonb) @> jsonb_build_array($1::uuid::text))`;
  const result=await pool.query(`DELETE FROM hambaft_agents.objects WHERE id=$1::uuid AND workspace_id=$2
    AND owner_id=$3 AND kind='skill' AND version=$4 AND NOT ${linked} RETURNING id`,
  [id,p.workspace,p.user,input.version]);
  if (!result.rowCount) {
    const row=(await pool.query(`SELECT version,${linked} AS linked FROM hambaft_agents.objects
      WHERE id=$1::uuid AND workspace_id=$2 AND owner_id=$3 AND kind='skill'`,[id,p.workspace,p.user])).rows[0];

    if (row?.version===input.version && row.linked) throw new Problem(409,'skill_in_use');
    throw new Problem(409,'version_conflict');
  }
  return {ok:true};
}
