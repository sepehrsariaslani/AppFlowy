import { hash, Problem, requireId } from './security.js';

const fail=code=>{throw new Problem(code==='invalid_worker' ? 400 : code==='worker_conflict' ? 409 : 403,code);};
const denied=()=>fail('worker_denied');

export function makeWorkerSecretAccess({pool,policy,auth}) {
  async function canExecute(p,def,workspaceVerified=false) {
    if (def.owner_id===p.user || !def.manifest.secrets.length) return true;
    if (!workspaceVerified) await auth.workspace(p);
    const row=(await pool.query(`SELECT 1 FROM hambaft_workers.worker_secret_access g
      JOIN hambaft_workers.definitions d ON d.id=g.worker_id
      LEFT JOIN hambaft_workers.project_capabilities c ON c.worker_id=d.id
      LEFT JOIN hambaft_workers.projects pr ON pr.id=c.project_id
      LEFT JOIN hambaft_workers.worker_member_grants w ON w.worker_id=d.id AND w.user_id=$4
      LEFT JOIN hambaft_workers.project_member_grants m ON m.project_id=pr.id AND m.user_id=$4
      JOIN hambaft_workers.secret_scopes s ON s.workspace_id=d.workspace_id AND s.owner_id=d.owner_id
        AND s.scope_id=COALESCE(pr.id,d.id)
      WHERE d.workspace_id=$1 AND d.id=$2 AND g.version=$3 AND g.user_id=$4
        AND g.share_revision=COALESCE(pr.share_revision,d.share_revision)
        AND ((pr.id IS NOT NULL AND m.user_id IS NOT NULL) OR (pr.id IS NULL AND w.user_id IS NOT NULL))
        AND NOT EXISTS (SELECT 1 FROM unnest($5::text[]) AS n(name)
          WHERE NOT EXISTS (SELECT 1 FROM hambaft_workers.scoped_secrets v
            WHERE v.workspace_id=d.workspace_id AND v.owner_id=d.owner_id AND v.scope_id=s.scope_id AND v.name=n.name))`,
    [p.workspace,def.id,def.version,p.user,def.manifest.secrets])).rows[0];
    return Boolean(row);
  }
  async function parent(db,p,def,lock=false) {
    if (def.owner_id!==p.user) denied();
    const table=def.project_id ? 'projects' : 'definitions', id=def.project_id ?? def.id;
    const row=(await db.query(`SELECT share_revision FROM hambaft_workers.${table}
      WHERE workspace_id=$1 AND owner_id=$2 AND id=$3${lock ? ' FOR UPDATE' : ''}`,
    [p.workspace,p.user,id])).rows[0];
    if (!row) denied();
    return String(row.share_revision);
  }
  async function state(db,p,def,shareRevision) {
    const members=(await db.query(def.project_id
      ? 'SELECT user_id FROM hambaft_workers.project_member_grants WHERE project_id=$1 ORDER BY user_id'
      : 'SELECT user_id FROM hambaft_workers.worker_member_grants WHERE worker_id=$1 ORDER BY user_id',
    [def.project_id ?? def.id])).rows.map(row=>row.user_id);
    const grants=(await db.query(`SELECT user_id FROM hambaft_workers.worker_secret_access
      WHERE worker_id=$1 AND version=$2 AND share_revision=$3 ORDER BY user_id`,
    [def.id,def.version,shareRevision])).rows.map(row=>row.user_id).filter(id=>members.includes(id));
    const revision=hash(JSON.stringify([def.id,def.version,shareRevision,grants]));
    return {members,grants,revision};
  }
  async function get(p,def) {
    const revision=await parent(pool,p,def);
    const saved=await state(pool,p,def,revision);
    const available=await policy.members(p);
    const members=available.filter(m=>saved.members.includes(m.id));
    return {...saved,members,grants:saved.grants.filter(id=>members.some(m=>m.id===id)),names:def.manifest.secrets};
  }
  async function set(p,def,input) {
    if (input.confirm!==true || typeof input.revision!=='string' || !Array.isArray(input.users) || input.users.length>500)
      fail('invalid_worker');
    const users=input.users.map(id=>requireId(id).toLowerCase()).sort();
    if (new Set(users).size!==users.length) fail('invalid_worker');
    if (def.owner_id!==p.user) denied();
    const available=new Set(users.length ? (await policy.members(p)).filter(m=>m.id!==p.user).map(m=>m.id) : []);
    if (users.some(id=>!available.has(id))) denied();
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const shareRevision=await parent(client,p,def,true);
      const saved=await state(client,p,def,shareRevision);
      if (saved.revision!==input.revision) fail('worker_conflict');
      if (users.some(id=>!saved.members.includes(id))) denied();
      if (users.length) {
        const scope=def.project_id ?? def.id;
        const present=(await client.query(`SELECT name FROM hambaft_workers.scoped_secrets
          WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3 AND name=ANY($4::text[])`,
        [p.workspace,p.user,scope,def.manifest.secrets])).rows;
        if (!def.manifest.secrets.length || present.length!==def.manifest.secrets.length) denied();
      }
      await client.query('DELETE FROM hambaft_workers.worker_secret_access WHERE worker_id=$1 AND version=$2',[def.id,def.version]);
      for (const id of users) await client.query(`INSERT INTO hambaft_workers.worker_secret_access
        (worker_id,version,user_id,share_revision) VALUES($1,$2,$3,$4)`,[def.id,def.version,id,shareRevision]);
      await client.query('COMMIT');
      return {revision:hash(JSON.stringify([def.id,def.version,shareRevision,users]))};
    } catch (error) {await client.query('ROLLBACK');throw error;}
    finally {client.release();}
  }
  return {canExecute,get,set};
}
