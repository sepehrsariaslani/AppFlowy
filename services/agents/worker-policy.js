import { Problem } from './security.js';

export function makeWorkerPolicy({ pool }) {
  async function status(workspace) {
    const row = (await pool.query(`SELECT enabled FROM hambaft_workers.workspace_policy
      WHERE workspace_id=$1`, [workspace])).rows[0];
    // Existing workspaces retain their current behavior until an owner changes it.
    return row?.enabled ?? true;
  }

  async function requireEnabled(p) {
    if (!await status(p.workspace)) throw new Problem(403, 'worker_workspace_disabled');
  }

  async function set(p, enabled) {
    await pool.query(`INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by)
      VALUES($1,$2,$3) ON CONFLICT(workspace_id) DO UPDATE
      SET enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=now()`, [p.workspace,enabled,p.user]);
    return { enabled };
  }

  return { status, requireEnabled, set };
}
