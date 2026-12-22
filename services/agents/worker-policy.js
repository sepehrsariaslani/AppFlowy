import { Problem, requireId, uuid } from './security.js';

const role = value => String(value).toLowerCase();
const isOwner = value => value === 1 || role(value) === 'owner';
const isMember = value => value === 2 || role(value) === 'member' || isOwner(value);

export function makeWorkerPolicy({ pool, auth }) {
  async function status(workspace,db=pool) {
    const row = (await db.query(`SELECT enabled FROM hambaft_workers.workspace_policy
      WHERE workspace_id=$1`, [workspace])).rows[0];
    // Existing workspaces retain their current behavior until an owner changes it.
    return row?.enabled ?? true;
  }

  async function requireEnabled(p,db=pool) {
    if (!await status(p.workspace,db)) throw new Problem(403, 'worker_workspace_disabled');
  }

  async function set(p, enabled) {
    await pool.query(`INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by)
      VALUES($1,$2,$3) ON CONFLICT(workspace_id) DO UPDATE
      SET enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=now()`, [p.workspace,enabled,p.user]);
    return { enabled };
  }

  async function owner(p) {
    const token = await auth.token(p);
    const workspaces = await auth.cloud('/api/workspace?include_role=true', token);
    const member = Array.isArray(workspaces) && workspaces.find(workspace =>
      String(workspace.workspace_id ?? workspace.id).toLowerCase() === p.workspace.toLowerCase());
    return Boolean(member && isOwner(member.role));
  }

  async function members(p) {
    const token = await auth.token(p);
    const rows = await auth.cloud('/api/workspace/' + encodeURIComponent(p.workspace) + '/member', token);
    if (!Array.isArray(rows)) throw new Problem(502, 'cloud_unavailable');
    const unique = new Map();
    for (const member of rows) {
      if (!member || !isMember(member.role) || member.is_pending_invitation || !uuid(member.uid)) continue;
      const id = member.uid.toLowerCase();
      unique.set(id, { id, name:typeof member.name === 'string' ? member.name.trim().slice(0, 160) : '', owner:isOwner(member.role) });
    }
    return [...unique.values()];
  }

  async function creationAccess(p, db = pool) {
    const row = (await db.query(`SELECT
      coalesce((SELECT creation_restricted FROM hambaft_workers.workspace_policy WHERE workspace_id=$1),false) AS restricted,
      EXISTS(SELECT 1 FROM hambaft_workers.creation_grants WHERE workspace_id=$1 AND user_id=$2) AS allowed`,
    [p.workspace,p.user])).rows[0];
    if (!row || typeof row.restricted !== 'boolean' || typeof row.allowed !== 'boolean')
      throw new Problem(503, 'worker_policy_unavailable');
    return { canCreate:!row.restricted || row.allowed || await owner(p) };
  }

  async function requireCreate(p, db = pool) {
    if (!(await creationAccess(p,db)).canCreate) throw new Problem(403, 'worker_creation_denied');
  }

  async function lockCreation(db, workspace) {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['worker-creation:' + workspace.toLowerCase()]);
  }

  async function creationSettings(p) {
    const [settings, available] = await Promise.all([
      pool.query(`SELECT creation_restricted,creation_revision,
        ARRAY(SELECT user_id FROM hambaft_workers.creation_grants WHERE workspace_id=$1 ORDER BY user_id) AS user_ids
        FROM hambaft_workers.workspace_policy WHERE workspace_id=$1`, [p.workspace]),
      members(p),
    ]);
    const row = settings.rows[0];
    const active = new Set(available.filter(member => !member.owner).map(member => member.id));
    return { restricted:row?.creation_restricted ?? false, revision:Number(row?.creation_revision ?? 0),
      userIds:(row?.user_ids ?? []).filter(id => active.has(id)), members:available };
  }

  async function setCreation(p, input) {
    if (input.confirm !== true || typeof input.restricted !== 'boolean' || !Number.isSafeInteger(input.revision) ||
        input.revision < 0 || !Array.isArray(input.userIds) || input.userIds.length > 500)
      throw new Problem(400, 'invalid_worker');
    const ids = [...new Set(input.userIds.map(id => requireId(id).toLowerCase()))];
    const available = new Set((await members(p)).filter(member => !member.owner).map(member => member.id));
    if (ids.some(id => !available.has(id))) throw new Problem(403, 'access_denied');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await lockCreation(client,p.workspace);
      await client.query(`INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by)
        VALUES($1,true,$2) ON CONFLICT DO NOTHING`, [p.workspace,p.user]);
      const updated = await client.query(`UPDATE hambaft_workers.workspace_policy SET creation_restricted=$2,
        creation_revision=creation_revision+1,updated_by=$3,updated_at=now()
        WHERE workspace_id=$1 AND creation_revision=$4 RETURNING creation_revision`,
      [p.workspace,input.restricted,p.user,input.revision]);
      if (!updated.rowCount) throw new Problem(409, 'worker_conflict');
      await client.query('DELETE FROM hambaft_workers.creation_grants WHERE workspace_id=$1', [p.workspace]);
      await client.query(`INSERT INTO hambaft_workers.creation_grants(workspace_id,user_id)
        SELECT $1,unnest($2::uuid[])`, [p.workspace,ids]);
      await client.query('COMMIT');
      return { restricted:input.restricted, userIds:ids, revision:Number(updated.rows[0].creation_revision) };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  return { status, requireEnabled, set, owner, members, creationAccess, requireCreate, lockCreation, creationSettings, setCreation };
}
