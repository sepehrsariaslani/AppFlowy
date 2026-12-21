import { Problem } from './security.js';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const ownerRole = role => role === 1 || role === 'Owner' || String(role).toLowerCase() === 'owner';

function day(value) {
  if (typeof value !== 'string' || !dayPattern.test(value)) throw new Problem(400, 'invalid_date_range');
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new Problem(400, 'invalid_date_range');
  return value;
}

export function reportRange(from, to, now = new Date()) {
  const end = to === undefined ? now.toISOString().slice(0, 10) : day(to);
  const endDate = new Date(end + 'T00:00:00.000Z');
  const start = from === undefined
    ? new Date(endDate.getTime() - 29 * 86400000).toISOString().slice(0, 10)
    : day(from);
  const startDate = new Date(start + 'T00:00:00.000Z');
  const days = Math.floor((endDate - startDate) / 86400000) + 1;

  if (start > end || days > 366) throw new Problem(400, 'invalid_date_range');
  return { from: start, to: end };
}

export function makeSkillsAnalytics({ pool, auth }) {
  async function report(principal, query = {}) {
    const range = reportRange(query.from, query.to);
    const token = await auth.token(principal);
    const workspaces = await auth.cloud('/api/workspace?include_role=true', token);
    const member = Array.isArray(workspaces) && workspaces.find(workspace =>
      String(workspace.workspace_id ?? workspace.id).toLowerCase() === principal.workspace.toLowerCase());

    if (!member || !ownerRole(member.role)) throw new Problem(403, 'access_denied');

    const result = await pool.query(`WITH selected_runs AS (
      SELECT id,status,created_at,data
      FROM hambaft_agents.runs
      WHERE workspace_id=$1 AND created_at >= $2::date AND created_at < $3::date + interval '1 day'
    ), skill_uses AS (
      SELECT 'custom'::text AS kind,entry->>0 AS skill_id,entry->>1 AS version,
        run.status,run.created_at
      FROM selected_runs run
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(run.data->'skillVersions')='array' THEN run.data->'skillVersions' ELSE '[]'::jsonb END
      ) entry
      UNION ALL
      SELECT 'builtin'::text AS kind,entry->>0 AS skill_id,entry->>1 AS version,
        run.status,run.created_at
      FROM selected_runs run
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(run.data->'builtinSkillVersions')='array' THEN run.data->'builtinSkillVersions' ELSE '[]'::jsonb END
      ) entry
    )
    SELECT kind,skill_id,version,count(*)::integer AS uses,
      count(*) FILTER (WHERE status='completed')::integer AS completed,
      count(*) FILTER (WHERE status IN ('failed','cancelled','uncertain'))::integer AS failed,
      max(created_at) AS last_used_at
    FROM skill_uses
    WHERE skill_id IS NOT NULL AND version IS NOT NULL
    GROUP BY kind,skill_id,version
    ORDER BY uses DESC,kind,skill_id,version`, [principal.workspace, range.from, range.to]);

    const skills = result.rows.map(row => ({
      kind: row.kind,
      id: row.skill_id,
      version: row.version,
      uses: Number(row.uses),
      completed: Number(row.completed),
      failed: Number(row.failed),
      lastUsedAt: row.last_used_at,
    }));

    return {
      scope: 'workspace',
      range,
      generatedAt: new Date().toISOString(),
      totals: {
        skills: skills.length,
        uses: skills.reduce((total, skill) => total + skill.uses, 0),
        completed: skills.reduce((total, skill) => total + skill.completed, 0),
        failed: skills.reduce((total, skill) => total + skill.failed, 0),
      },
      skills,
    };
  }

  return { report };
}
