import { randomUUID } from 'node:crypto';

const STATUSES = new Set(['investigating', 'identified', 'monitoring', 'resolved']);
const SEVERITIES = new Set(['minor', 'major', 'critical']);
const AFFECTED_SERVICES = new Set([
  'appflowy_web',
  'appflowy_cloud',
  'gotrue',
  'appflowy_agent',
  'hambaft_core',
  'minio',
  'console',
  'other',
]);

function normalizedText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}

export function validateIncidentStatus(value) {
  return typeof value === 'string' && STATUSES.has(value) ? value : null;
}

export function validateIncidentSeverity(value) {
  return typeof value === 'string' && SEVERITIES.has(value) ? value : null;
}

export function validateIncidentFilters(searchParams) {
  const status = searchParams.get('status') ?? 'all';
  const severity = searchParams.get('severity') ?? 'all';
  if ((status !== 'all' && !validateIncidentStatus(status)) || (severity !== 'all' && !validateIncidentSeverity(severity))) {
    return null;
  }
  return { status, severity };
}

export function validateIncidentInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const title = normalizedText(value.title, 160);
  const description = normalizedText(value.description, 8000);
  const severity = validateIncidentSeverity(value.severity);
  const affectedServices = value.affected_services;
  if (!title || title.length < 3 || !description || description.length < 10 || !severity) return null;
  if (!Array.isArray(affectedServices) || affectedServices.length < 1 || affectedServices.length > 8) return null;
  if (affectedServices.some((service) => typeof service !== 'string' || !AFFECTED_SERVICES.has(service))) return null;
  if (new Set(affectedServices).size !== affectedServices.length) return null;
  return { title, description, severity, affectedServices };
}

export function validateIncidentUpdate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  let status;
  let severity;
  let message;
  if (value.status !== undefined && value.status !== null) {
    status = validateIncidentStatus(value.status);
    if (!status) return null;
  }
  if (value.severity !== undefined && value.severity !== null) {
    severity = validateIncidentSeverity(value.severity);
    if (!severity) return null;
  }
  if (value.message !== undefined && value.message !== null) {
    message = normalizedText(value.message, 8000);
    if (!message || message.length < 2) return null;
  }
  if (status === undefined && severity === undefined && message === undefined) return null;
  return { status, severity, message };
}

export async function listAdminIncidents(pool, { status = 'all', severity = 'all' } = {}) {
  const { rows } = await pool.query(
    `SELECT i.incident_id, i.title, i.status, i.severity, i.affected_services,
            i.assigned_to, i.assigned_email, i.created_by, i.created_by_email,
            i.created_at, i.updated_at, i.resolved_at,
            (SELECT u.message FROM hambaft_core.incident_updates u
              WHERE u.incident_id = i.incident_id AND u.message IS NOT NULL
              ORDER BY u.created_at DESC, u.update_id DESC LIMIT 1) AS latest_update
       FROM hambaft_core.incidents i
      WHERE ($1::text = 'all' OR i.status = $1)
        AND ($2::text = 'all' OR i.severity = $2)
      ORDER BY CASE i.status WHEN 'investigating' THEN 0 WHEN 'identified' THEN 1 WHEN 'monitoring' THEN 2 ELSE 3 END,
               CASE i.severity WHEN 'critical' THEN 0 WHEN 'major' THEN 1 ELSE 2 END,
               i.updated_at DESC, i.incident_id DESC
      LIMIT 200`,
    [status, severity]
  );
  return rows;
}

export async function readAdminIncident(pool, incidentId) {
  const { rows } = await pool.query(
    `SELECT incident_id, title, description, status, severity, affected_services,
            assigned_to, assigned_email, created_by, created_by_email,
            created_at, updated_at, resolved_at
       FROM hambaft_core.incidents
      WHERE incident_id = $1`,
    [incidentId]
  );
  const incident = rows[0];
  if (!incident) return null;
  const { rows: updates } = await pool.query(
    `SELECT update_id, update_type, actor_id, actor_email, message, status, severity,
            assigned_to, assigned_email, created_at
       FROM (
         SELECT update_id, update_type, actor_id, actor_email, message, status, severity,
                assigned_to, assigned_email, created_at
           FROM hambaft_core.incident_updates
          WHERE incident_id = $1
          ORDER BY created_at DESC, update_id DESC
          LIMIT 300
       ) recent_updates
      ORDER BY created_at ASC, update_id ASC`,
    [incidentId]
  );
  return { ...incident, updates };
}

export async function createAdminIncident(pool, { incidentId = randomUUID(), actorId, actorEmail, title, description, severity, affectedServices }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO hambaft_core.incidents
         (incident_id, title, description, status, severity, affected_services,
          assigned_to, assigned_email, created_by, created_by_email)
       VALUES ($1, $2, $3, 'investigating', $4, $5, $6, lower($7), $6, lower($7))
       RETURNING incident_id, title, description, status, severity, affected_services,
                 assigned_to, assigned_email, created_by, created_by_email,
                 created_at, updated_at, resolved_at`,
      [incidentId, title, description, severity, affectedServices, actorId, actorEmail]
    );
    await client.query(
      `INSERT INTO hambaft_core.incident_updates
         (update_id, incident_id, update_type, actor_id, actor_email, status, severity)
       VALUES ($1, $2, 'created', $3, lower($4), 'investigating', $5)`,
      [randomUUID(), incidentId, actorId, actorEmail, severity]
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateAdminIncident(pool, incidentId, { actorId, actorEmail, status, severity, message }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT status, severity FROM hambaft_core.incidents WHERE incident_id = $1 FOR UPDATE`,
      [incidentId]
    );
    const current = rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return null;
    }
    const nextStatus = status ?? current.status;
    const nextSeverity = severity ?? current.severity;
    const changedStatus = nextStatus === current.status ? null : nextStatus;
    const changedSeverity = nextSeverity === current.severity ? null : nextSeverity;
    if (!changedStatus && !changedSeverity && !message) {
      await client.query('COMMIT');
      return readAdminIncident(client, incidentId);
    }
    await client.query(
      `UPDATE hambaft_core.incidents
          SET status = $2,
              severity = $3,
              updated_at = now(),
              resolved_at = CASE WHEN $2 = 'resolved' THEN COALESCE(resolved_at, now()) ELSE NULL END
        WHERE incident_id = $1
        RETURNING incident_id, title, description, status, severity, affected_services,
                  assigned_to, assigned_email, created_by, created_by_email,
                  created_at, updated_at, resolved_at`,
      [incidentId, nextStatus, nextSeverity]
    );
    if (changedStatus || changedSeverity || message) {
      await client.query(
        `INSERT INTO hambaft_core.incident_updates
           (update_id, incident_id, update_type, actor_id, actor_email, message, status, severity)
         VALUES ($1, $2, 'update', $3, lower($4), $5, $6, $7)`,
        [randomUUID(), incidentId, actorId, actorEmail, message ?? null, changedStatus, changedSeverity]
      );
    }
    await client.query('COMMIT');
    return readAdminIncident(client, incidentId);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function assignAdminIncidentToSelf(pool, incidentId, { actorId, actorEmail }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT assigned_to, assigned_email FROM hambaft_core.incidents WHERE incident_id = $1 FOR UPDATE`,
      [incidentId]
    );
    const current = rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return null;
    }
    const email = actorEmail.trim().toLowerCase();
    if (current.assigned_to !== actorId || current.assigned_email !== email) {
      await client.query(
        `UPDATE hambaft_core.incidents SET assigned_to = $2, assigned_email = lower($3), updated_at = now()
          WHERE incident_id = $1`,
        [incidentId, actorId, email]
      );
      await client.query(
        `INSERT INTO hambaft_core.incident_updates
           (update_id, incident_id, update_type, actor_id, actor_email, assigned_to, assigned_email)
         VALUES ($1, $2, 'assignment', $3, lower($4), $3, lower($4))`,
        [randomUUID(), incidentId, actorId, email]
      );
    }
    await client.query('COMMIT');
    return readAdminIncident(client, incidentId);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
