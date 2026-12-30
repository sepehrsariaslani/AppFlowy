import { randomUUID } from 'node:crypto';

const CATEGORIES = new Set(['bug', 'question', 'billing', 'other']);
const STATUSES = new Set(['open', 'in_progress', 'resolved', 'closed']);
const PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const SUPPORT_QUEUE_PAGE_SIZE = 50;

function normalizedText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > maxLength) return null;
  return text;
}

export function validateSupportTicketInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const subject = normalizedText(value.subject, 160);
  const message = normalizedText(value.message, 8000);
  const category = value.category ?? 'bug';
  if (!subject || subject.length < 3 || !message || message.length < 10 || !CATEGORIES.has(category)) return null;
  return { subject, message, category };
}

export function validateSupportMessage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = normalizedText(value.message, 8000);
  return body && body.length >= 2 ? body : null;
}

export function validateSupportStatus(value) {
  return typeof value === 'string' && STATUSES.has(value) ? value : null;
}

export function validateSupportPriority(value) {
  return typeof value === 'string' && PRIORITIES.has(value) ? value : null;
}

export function validateSupportQueuePage(value) {
  if (value === null || value === undefined || value === '') return 1;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 && page <= 1_000_000 ? page : null;
}

export function validateSupportQueueSearch(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return null;
  const search = value.trim();
  if (search.length > 120 || /[\u0000-\u001f\u007f]/.test(search)) return null;
  return search;
}

export async function createSupportTicket(pool, { ticketId, messageId, requesterId, requesterEmail, subject, category, message }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO hambaft_core.support_tickets
         (ticket_id, requester_id, requester_email, category, subject)
       VALUES ($1, $2, lower($3), $4, $5)
       RETURNING ticket_id, requester_id, requester_email, category, subject, status, created_at, updated_at`,
      [ticketId, requesterId, requesterEmail, category, subject]
    );
    await client.query(
      `INSERT INTO hambaft_core.support_ticket_messages
         (message_id, ticket_id, sender_type, sender_id, sender_email, body)
       VALUES ($1, $2, 'user', $3, lower($4), $5)`,
      [messageId, ticketId, requesterId, requesterEmail, message]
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

export async function listUserSupportTickets(pool, requesterId) {
  const { rows } = await pool.query(
    `SELECT t.ticket_id, t.category, t.subject, t.status, t.created_at, t.updated_at,
            (SELECT left(m.body, 240) FROM hambaft_core.support_ticket_messages m
              WHERE m.ticket_id = t.ticket_id ORDER BY m.created_at DESC, m.message_id DESC LIMIT 1) AS latest_message
       FROM hambaft_core.support_tickets t
      WHERE t.requester_id = $1
      ORDER BY t.updated_at DESC, t.ticket_id DESC
      LIMIT 100`,
    [requesterId]
  );
  return rows;
}

async function readTicket(pool, ticketId, requesterId = null) {
  const ticketResult = requesterId
    ? await pool.query(
      `SELECT t.ticket_id, t.requester_id, t.requester_email, u.name AS requester_name,
              t.category, t.subject, t.status, t.created_at, t.updated_at
         FROM hambaft_core.support_tickets t
         JOIN hambaft_core.users u ON u.auth_subject = t.requester_id
        WHERE t.ticket_id = $1 AND t.requester_id = $2`,
      [ticketId, requesterId]
    )
    : await pool.query(
      `SELECT t.ticket_id, t.requester_id, t.requester_email, u.name AS requester_name,
              t.category, t.subject, t.status, t.priority, t.assigned_to, t.assigned_email,
              t.created_at, t.updated_at
         FROM hambaft_core.support_tickets t
         JOIN hambaft_core.users u ON u.auth_subject = t.requester_id
        WHERE t.ticket_id = $1`,
      [ticketId]
    );
  const ticket = ticketResult.rows[0];
  if (!ticket) return null;
  const { rows: messages } = await pool.query(
    `SELECT message_id, sender_type, sender_email, body, created_at
       FROM (
         SELECT message_id, sender_type, sender_email, body, created_at
           FROM hambaft_core.support_ticket_messages
          WHERE ticket_id = $1
          ORDER BY created_at DESC, message_id DESC
          LIMIT 300
       ) recent_messages
      ORDER BY created_at ASC, message_id ASC`,
    [ticketId]
  );
  if (requesterId) return { ...ticket, messages };
  const { rows: updates } = await pool.query(
    `SELECT update_id, update_type, actor_email, old_value, new_value, created_at
       FROM hambaft_core.support_ticket_updates
      WHERE ticket_id = $1
      ORDER BY created_at ASC, update_id ASC
      LIMIT 200`,
    [ticketId]
  );
  return { ...ticket, messages, updates };
}

export function readUserSupportTicket(pool, ticketId, requesterId) {
  return readTicket(pool, ticketId, requesterId);
}

export function readAdminSupportTicket(pool, ticketId) {
  return readTicket(pool, ticketId);
}

export async function appendSupportMessage(pool, { ticketId, messageId, senderId, senderEmail, senderType, requesterId = null, body }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT status FROM hambaft_core.support_tickets
        WHERE ticket_id = $1 AND ($2::uuid IS NULL OR requester_id = $2)
        FOR UPDATE`,
      [ticketId, requesterId]
    );
    const ticket = rows[0];
    if (!ticket) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query(
      `INSERT INTO hambaft_core.support_ticket_messages
         (message_id, ticket_id, sender_type, sender_id, sender_email, body)
       VALUES ($1, $2, $3, $4, lower($5), $6)`,
      [messageId, ticketId, senderType, senderId, senderEmail, body]
    );
    const nextStatus = senderType === 'user' && ['resolved', 'closed'].includes(ticket.status)
      ? 'open'
      : senderType === 'admin' && ticket.status === 'open'
        ? 'in_progress'
        : ticket.status;
    await client.query(
      `UPDATE hambaft_core.support_tickets SET status = $2, updated_at = now() WHERE ticket_id = $1`,
      [ticketId, nextStatus]
    );
    if (nextStatus !== ticket.status) {
      await client.query(
        `INSERT INTO hambaft_core.support_ticket_updates
           (update_id, ticket_id, actor_id, actor_email, update_type, old_value, new_value)
         VALUES ($1, $2, $3, lower($4), 'status', $5, $6)`,
        [randomUUID(), ticketId, senderId, senderEmail, ticket.status, nextStatus]
      );
    }
    await client.query('COMMIT');
    return nextStatus;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listAdminSupportTickets(pool, { status = 'all', search = '', page = 1 } = {}) {
  const conditions = [];
  const params = [];
  if (status !== 'all') {
    params.push(status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (search) {
    params.push(search);
    const searchParameter = `$${params.length}`;
    conditions.push(`(
      strpos(lower(t.subject), lower(${searchParameter})) > 0
      OR strpos(lower(t.requester_email), lower(${searchParameter})) > 0
      OR strpos(lower(u.name), lower(${searchParameter})) > 0
      OR EXISTS (
        SELECT 1 FROM hambaft_core.support_ticket_messages searched_message
         WHERE searched_message.ticket_id = t.ticket_id
           AND strpos(lower(searched_message.body), lower(${searchParameter})) > 0
      )
    )`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: countRows } = await pool.query(
    `SELECT count(*)::BIGINT AS total_count
       FROM hambaft_core.support_tickets t
       JOIN hambaft_core.users u ON u.auth_subject = t.requester_id
       ${where}`,
    params
  );
  const totalCount = Number(countRows[0]?.total_count ?? 0);
  const pageCount = Math.max(1, Math.ceil(totalCount / SUPPORT_QUEUE_PAGE_SIZE));
  const boundedPage = Math.min(page, pageCount);
  const dataParams = [...params, SUPPORT_QUEUE_PAGE_SIZE, (boundedPage - 1) * SUPPORT_QUEUE_PAGE_SIZE];
  const { rows } = await pool.query(
    `SELECT t.ticket_id, t.requester_id, t.requester_email, u.name AS requester_name,
            t.category, t.subject, t.status, t.priority, t.assigned_to, t.assigned_email,
            t.created_at, t.updated_at,
            (SELECT left(m.body, 240) FROM hambaft_core.support_ticket_messages m
              WHERE m.ticket_id = t.ticket_id ORDER BY m.created_at DESC, m.message_id DESC LIMIT 1) AS latest_message
       FROM hambaft_core.support_tickets t
       JOIN hambaft_core.users u ON u.auth_subject = t.requester_id
       ${where}
      ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
               CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
               t.updated_at DESC, t.ticket_id DESC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );
  return { tickets: rows, page: boundedPage, page_size: SUPPORT_QUEUE_PAGE_SIZE, total_count: totalCount, total_pages: pageCount };
}

async function updateAdminSupportTicketField(pool, ticketId, field, value, actor) {
  const column = field === 'status' ? 'status' : 'priority';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT ticket_id, status, priority, assigned_to, assigned_email, updated_at
         FROM hambaft_core.support_tickets WHERE ticket_id = $1 FOR UPDATE`,
      [ticketId]
    );
    const ticket = rows[0];
    if (!ticket) {
      await client.query('ROLLBACK');
      return null;
    }
    const oldValue = ticket[column];
    if (oldValue === value) {
      await client.query('COMMIT');
      return ticket;
    }
    const updated = await client.query(
      `UPDATE hambaft_core.support_tickets SET ${column} = $2, updated_at = now()
        WHERE ticket_id = $1
        RETURNING ticket_id, status, priority, assigned_to, assigned_email, updated_at`,
      [ticketId, value]
    );
    await client.query(
      `INSERT INTO hambaft_core.support_ticket_updates
         (update_id, ticket_id, actor_id, actor_email, update_type, old_value, new_value)
       VALUES ($1, $2, $3, lower($4), $5, $6, $7)`,
      [randomUUID(), ticketId, actor.id, actor.email, field, oldValue, value]
    );
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function updateAdminSupportTicketStatus(pool, ticketId, status, actor) {
  return updateAdminSupportTicketField(pool, ticketId, 'status', status, actor);
}

export function updateAdminSupportTicketPriority(pool, ticketId, priority, actor) {
  return updateAdminSupportTicketField(pool, ticketId, 'priority', priority, actor);
}

export async function assignAdminSupportTicketToSelf(pool, ticketId, actor) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT ticket_id, status, priority, assigned_to, assigned_email, updated_at
         FROM hambaft_core.support_tickets WHERE ticket_id = $1 FOR UPDATE`,
      [ticketId]
    );
    const ticket = rows[0];
    if (!ticket) {
      await client.query('ROLLBACK');
      return null;
    }
    const assignedEmail = actor.email.trim().toLowerCase();
    if (ticket.assigned_to === actor.id && ticket.assigned_email === assignedEmail) {
      await client.query('COMMIT');
      return ticket;
    }
    const updated = await client.query(
      `UPDATE hambaft_core.support_tickets
          SET assigned_to = $2, assigned_email = $3, updated_at = now()
        WHERE ticket_id = $1
        RETURNING ticket_id, status, priority, assigned_to, assigned_email, updated_at`,
      [ticketId, actor.id, assignedEmail]
    );
    await client.query(
      `INSERT INTO hambaft_core.support_ticket_updates
         (update_id, ticket_id, actor_id, actor_email, update_type, old_value, new_value)
       VALUES ($1, $2, $3, $4, 'assignment', $5, $6)`,
      [randomUUID(), ticketId, actor.id, assignedEmail, ticket.assigned_email ?? '', assignedEmail]
    );
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
