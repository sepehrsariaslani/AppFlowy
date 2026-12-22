import { Problem, requireId } from './security.js';

const invalid=()=>{ throw new Problem(400,'invalid_worker'); };
const missing=()=>{ throw new Problem(404,'worker_missing'); };
const conflict=()=>{ throw new Problem(409,'worker_conflict'); };
const denied=()=>{ throw new Problem(403,'worker_denied'); };
const kinds={
  worker:{ table:'definitions',grants:'worker_member_grants',key:'worker_id' },
  project:{ table:'projects',grants:'project_member_grants',key:'project_id' },
};

// Sharing is controlled by the owner. Source access is an independent decision.
export function makeWorkerSharing({pool,policy}) {
  function kind(type) { return kinds[type] ?? invalid(); }
  async function owned(p,type,id,db=pool,lock=false) {
    requireId(id);
    const spec=kind(type);
    const row=(await db.query(`SELECT id,share_revision FROM hambaft_workers.${spec.table}
      WHERE id=$1 AND workspace_id=$2 AND owner_id=$3${lock ? ' FOR UPDATE' : ''}`,
    [id,p.workspace,p.user])).rows[0];
    if (!row) missing();
    if (type==='worker' && (await db.query('SELECT project_id FROM hambaft_workers.project_capabilities WHERE worker_id=$1',[id])).rowCount)
      denied(); // Share the entire project through its own controls.
    return row;
  }
  async function get(p,type,id) {
    const row=await owned(p,type,id), spec=kind(type);
    const [members,grants]=await Promise.all([policy.members(p),pool.query(
      `SELECT user_id,level,source_access FROM hambaft_workers.${spec.grants} WHERE ${spec.key}=$1 ORDER BY user_id`,[id])]);
    const available=members.filter(member=>member.id!==p.user);
    const active=new Set(available.map(member=>member.id));
    return {revision:Number(row.share_revision),members:available,grants:grants.rows.filter(g=>active.has(g.user_id))};
  }
  async function set(p,type,id,input) {
    if (input.confirm!==true || !Number.isSafeInteger(input.revision) || input.revision<0 ||
        !Array.isArray(input.grants) || input.grants.length>500) invalid();
    const spec=kind(type);
    const grants=input.grants.map(g=>{
      if (!g || !['connect','manage'].includes(g.level) || typeof g.source_access!=='boolean') invalid();
      return {user_id:requireId(g.user_id).toLowerCase(),level:g.level,source_access:g.source_access};
    });
    if (new Set(grants.map(g=>g.user_id)).size!==grants.length) invalid();
    await owned(p,type,id);
    const members=new Set((await policy.members(p)).filter(m=>m.id!==p.user).map(m=>m.id));
    if (grants.some(g=>!members.has(g.user_id))) denied();
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const row=await owned(p,type,id,client,true);
      if (Number(row.share_revision)!==input.revision) conflict();
      await client.query(`DELETE FROM hambaft_workers.${spec.grants} WHERE ${spec.key}=$1`,[id]);
      for (const g of grants) await client.query(
        `INSERT INTO hambaft_workers.${spec.grants}(${spec.key},user_id,level,source_access) VALUES($1,$2,$3,$4)`,
        [id,g.user_id,g.level,g.source_access]);
      const updated=await client.query(`UPDATE hambaft_workers.${spec.table} SET share_revision=share_revision+1
        WHERE id=$1 RETURNING share_revision`,[id]);
      await client.query('COMMIT');
      return {revision:Number(updated.rows[0].share_revision)};
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
  async function projectAccess(p,id,db=pool,lock=false) {
    requireId(id);
    if (lock) {
      const locked=await db.query('SELECT id FROM hambaft_workers.projects WHERE id=$1 AND workspace_id=$2 FOR UPDATE',[id,p.workspace]);
      if (!locked.rowCount) missing();
    }
    // Read the grant after acquiring the parent lock.
    const row=(await db.query(`SELECT p.*,g.level,g.source_access FROM hambaft_workers.projects p
      LEFT JOIN hambaft_workers.project_member_grants g ON g.project_id=p.id AND g.user_id=$3
      WHERE p.id=$1 AND p.workspace_id=$2`,[id,p.workspace,p.user])).rows[0];
    if (!row || row.owner_id!==p.user && !row.level) missing();
    return {...row,can_manage:row.owner_id===p.user || row.level==='manage',
      can_read_source:row.owner_id===p.user || row.source_access===true};
  }
  return {get,set,projectAccess};
}
