import { Problem, requireId } from './security.js';

export function makeWorkerAdmin({ pool, auth, policy }) {
  async function requireOwner(p) {
    const token = await auth.token(p);
    const workspaces = await auth.cloud('/api/workspace?include_role=true', token);
    const member = Array.isArray(workspaces) && workspaces.find(workspace =>
      String(workspace.workspace_id ?? workspace.id).toLowerCase() === p.workspace.toLowerCase());
    if (!member || !(member.role === 1 || String(member.role).toLowerCase() === 'owner'))
      throw new Problem(403, 'access_denied');
  }

  async function handle(p, route, method, input = {}) {
    const [resource, id, action] = route;
    const summary = route.length === 0 && method === 'GET';
    const access = route.length === 1 && resource === 'access' && method === 'GET';
    const jobs = route.length === 1 && resource === 'jobs' && method === 'GET';
    const policyChange = route.length === 1 && resource === 'policy' && method === 'POST';
    const change = route.length === 3 && resource === 'jobs' && ['pause','release'].includes(action) && method === 'POST';
    if (!summary && !access && !jobs && !change && !policyChange) throw new Problem(404, 'not_found');
    await requireOwner(p);
    if (access) return { allowed: true };
    if (policyChange) {
      if (input.confirm !== true || typeof input.enabled !== 'boolean') throw new Problem(400, 'invalid_worker');
      return policy.set(p,input.enabled);
    }

    if (summary) {
      const [definitions, runs, schedules, enabled] = await Promise.all([
        pool.query(`SELECT kind,count(*) AS count,count(*) FILTER (WHERE shared) AS shared
          FROM hambaft_workers.definitions WHERE workspace_id=$1 GROUP BY kind ORDER BY kind`, [p.workspace]),
        pool.query(`SELECT status,count(*) AS count,coalesce(sum(call_count),0) AS calls
          FROM hambaft_workers.runs WHERE workspace_id=$1 AND created_at >= now() - interval '30 days'
          GROUP BY status ORDER BY status`, [p.workspace]),
        pool.query(`SELECT count(*) FILTER (WHERE enabled) AS enabled,count(*) FILTER (WHERE NOT enabled) AS paused
          FROM hambaft_workers.jobs WHERE workspace_id=$1`, [p.workspace]),
        policy.status(p.workspace),
      ]);
      return {
        enabled,
        definitions: definitions.rows.map(row => ({ kind: row.kind, count: Number(row.count), shared: Number(row.shared) })),
        runs: runs.rows.map(row => ({ status: row.status, count: Number(row.count), calls: Number(row.calls) })),
        jobs: { enabled: Number(schedules.rows[0].enabled), paused: Number(schedules.rows[0].paused) },
      };
    }
    if (jobs) {
      const before = input.before === undefined ? null : requireId(input.before);
      const rows = (await pool.query(`SELECT j.id,j.kind,j.enabled,j.admin_paused,j.next_at,j.last_error IS NOT NULL AS has_error,
        CASE WHEN d.shared OR d.owner_id=$2 THEN d.name ELSE NULL END AS worker_name
        FROM hambaft_workers.jobs j JOIN hambaft_workers.definitions d
        ON d.id=j.worker_id AND d.workspace_id=j.workspace_id
        WHERE j.workspace_id=$1 AND ($3::uuid IS NULL OR j.id < $3::uuid)
        ORDER BY j.id DESC LIMIT 51`, [p.workspace, p.user, before])).rows;
      return { jobs: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null };
    }
    requireId(id);
    if (input.confirm !== true) throw new Problem(400, 'invalid_worker');
    // Pausing prevents future claims. An execution already in progress may finish.
    const result = await pool.query(`UPDATE hambaft_workers.jobs SET enabled=false,admin_paused=$3
      WHERE workspace_id=$1 AND id=$2 AND ($3 OR admin_paused) RETURNING id`, [p.workspace, id, action === 'pause']);
    if (!result.rowCount) throw new Problem(404, 'worker_missing');
    return { ok: true };
  }

  return { handle };
}
