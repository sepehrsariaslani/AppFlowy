const CATEGORIES = new Set(['bug', 'question', 'billing', 'other']);
const STATUSES = new Set(['open', 'in_progress', 'resolved', 'closed']);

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
              t.category, t.subject, t.status, t.created_at, t.updated_at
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
  return { ...ticket, messages };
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
    await client.query('COMMIT');
    return nextStatus;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listAdminSupportTickets(pool, status) {
  const params = status && status !== 'all' ? [status] : [];
  const where = params.length ? 'WHERE t.status = $1' : '';
  const { rows } = await pool.query(
    `SELECT t.ticket_id, t.requester_id, t.requester_email, u.name AS requester_name,
            t.category, t.subject, t.status, t.created_at, t.updated_at,
            (SELECT left(m.body, 240) FROM hambaft_core.support_ticket_messages m
              WHERE m.ticket_id = t.ticket_id ORDER BY m.created_at DESC, m.message_id DESC LIMIT 1) AS latest_message
       FROM hambaft_core.support_tickets t
       JOIN hambaft_core.users u ON u.auth_subject = t.requester_id
       ${where}
      ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
               t.updated_at DESC, t.ticket_id DESC
      LIMIT 200`,
    params
  );
  return rows;
}

export async function updateAdminSupportTicketStatus(pool, ticketId, status) {
  const { rows } = await pool.query(
    `UPDATE hambaft_core.support_tickets SET status = $2, updated_at = now()
      WHERE ticket_id = $1
      RETURNING ticket_id, status, updated_at`,
    [ticketId, status]
  );
  return rows[0] ?? null;
}
