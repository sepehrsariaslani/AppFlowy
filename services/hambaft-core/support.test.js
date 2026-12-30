import assert from 'node:assert/strict';
import test from 'node:test';

import {
  appendSupportMessage,
  assignAdminSupportTicketToSelf,
  createSupportTicket,
  listAdminSupportTickets,
  listUserSupportTickets,
  validateSupportMessage,
  validateSupportPriority,
  validateSupportQueuePage,
  validateSupportQueueSearch,
  validateSupportStatus,
  validateSupportTicketInput,
  updateAdminSupportTicketPriority,
  updateAdminSupportTicketStatus,
} from './support.js';

test('support ticket input accepts bounded fields and rejects unknown categories', () => {
  assert.deepEqual(validateSupportTicketInput({
    subject: 'صفحه باز نمی‌شود',
    category: 'bug',
    message: 'هنگام بازکردن صفحه خطا می‌بینم.',
    ignored: 'untrusted extra field',
  }), {
    subject: 'صفحه باز نمی‌شود',
    category: 'bug',
    message: 'هنگام بازکردن صفحه خطا می‌بینم.',
  });
  assert.equal(validateSupportTicketInput({ subject: 'ab', category: 'bug', message: 'متن کافی است.' }), null);
  assert.equal(validateSupportTicketInput({ subject: 'عنوان معتبر', category: 'admin', message: 'متن کافی است.' }), null);
  assert.equal(validateSupportMessage({ message: 'x' }), null);
  assert.equal(validateSupportMessage({ message: 'پاسخ معتبر' }), 'پاسخ معتبر');
  assert.equal(validateSupportStatus('in_progress'), 'in_progress');
  assert.equal(validateSupportStatus('delete'), null);
  assert.equal(validateSupportPriority('urgent'), 'urgent');
  assert.equal(validateSupportPriority('immediate'), null);
  assert.equal(validateSupportQueuePage('3'), 3);
  assert.equal(validateSupportQueuePage('0'), null);
  assert.equal(validateSupportQueuePage('1.5'), null);
  assert.equal(validateSupportQueueSearch('  دعوت  '), 'دعوت');
  assert.equal(validateSupportQueueSearch('x'.repeat(121)), null);
});

test('ticket creation stores the authenticated requester and first message in one transaction', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/INSERT INTO hambaft_core\.support_tickets/.test(args[0])) {
        return { rows: [{ ticket_id: 'ticket-id', requester_id: 'user-id' }] };
      }
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const ticket = await createSupportTicket({ connect: async () => client }, {
    ticketId: 'ticket-id',
    messageId: 'message-id',
    requesterId: 'user-id',
    requesterEmail: 'Person@Example.test',
    subject: 'Unable to open a page',
    category: 'bug',
    message: 'The page displays an error after I open it.',
  });
  assert.deepEqual(ticket, { ticket_id: 'ticket-id', requester_id: 'user-id' });
  assert.match(calls[1][0], /lower\(\$3\)/);
  assert.match(calls[2][0], /sender_type, sender_id, sender_email, body/);
  assert.deepEqual(calls.at(-2), ['COMMIT']);
  assert.deepEqual(calls.at(-1), ['release']);
});

test('user reply query is scoped to the requester and reopens resolved tickets', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT status FROM/.test(args[0])) return { rows: [{ status: 'resolved' }] };
      return { rows: [] };
    },
    release: () => {},
  };
  const status = await appendSupportMessage({ connect: async () => client }, {
    ticketId: 'ticket-id',
    messageId: 'message-id',
    senderId: 'user-id',
    senderEmail: 'person@example.test',
    senderType: 'user',
    requesterId: 'user-id',
    body: 'It is still happening.',
  });
  assert.equal(status, 'open');
  assert.match(calls[1][0], /requester_id = \$2/);
  assert.deepEqual(calls[1][1], ['ticket-id', 'user-id']);
  assert.deepEqual(calls[3][1], ['ticket-id', 'open']);
  assert.match(calls[4][0], /INSERT INTO hambaft_core\.support_ticket_updates/);
  assert.deepEqual(calls[4][1].slice(1), ['ticket-id', 'user-id', 'person@example.test', 'resolved', 'open']);
});

test('admin support queue searches real ticket fields and pages with bound values', async () => {
  const calls = [];
  const pool = { query: async (...args) => {
    calls.push(args);
    return /count\(\*\)/.test(args[0]) ? { rows: [{ total_count: '73' }] } : { rows: [{ ticket_id: 'ticket-id' }] };
  } };
  const result = await listAdminSupportTickets(pool, { status: 'in_progress', search: 'دعوت', page: 2 });
  assert.match(calls[0][0], /t\.status = \$1/);
  assert.match(calls[0][0], /strpos\(lower\(t\.subject\), lower\(\$2\)\)/);
  assert.match(calls[0][0], /searched_message\.body/);
  assert.deepEqual(calls[0][1], ['in_progress', 'دعوت']);
  assert.match(calls[1][0], /CASE t\.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1/);
  assert.match(calls[1][0], /LIMIT \$3 OFFSET \$4/);
  assert.deepEqual(calls[1][1], ['in_progress', 'دعوت', 50, 50]);
  assert.deepEqual(result, { tickets: [{ ticket_id: 'ticket-id' }], page: 2, page_size: 50, total_count: 73, total_pages: 2 });
  await listUserSupportTickets(pool, 'user-id');
  assert.match(calls.at(-1)[0], /WHERE t\.requester_id = \$1/);
  assert.deepEqual(calls.at(-1)[1], ['user-id']);
});

test('admin status and priority changes are locked, audited, and skip unchanged updates', async () => {
  const calls = [];
  let current = { ticket_id: 'ticket-id', status: 'open', priority: 'normal', assigned_to: null, assigned_email: null };
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT ticket_id, status, priority/.test(args[0])) return { rows: [current] };
      if (/UPDATE hambaft_core\.support_tickets/.test(args[0])) {
        current = { ...current, [args[0].includes('SET status') ? 'status' : 'priority']: args[1][1], updated_at: 'now' };
        return { rows: [current] };
      }
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const pool = { connect: async () => client };
  const actor = { id: 'admin-id', email: 'Admin@Example.test' };

  const status = await updateAdminSupportTicketStatus(pool, 'ticket-id', 'in_progress', actor);
  assert.equal(status.status, 'in_progress');
  assert.match(calls[1][0], /FOR UPDATE/);
  const statusAudit = calls.find(([sql]) => typeof sql === 'string' && /INSERT INTO hambaft_core\.support_ticket_updates/.test(sql));
  assert.deepEqual(statusAudit[1].slice(1), ['ticket-id', 'admin-id', 'Admin@Example.test', 'status', 'open', 'in_progress']);
  assert.ok(calls.some(([sql]) => sql === 'COMMIT'));

  calls.length = 0;
  const unchanged = await updateAdminSupportTicketStatus(pool, 'ticket-id', 'in_progress', actor);
  assert.equal(unchanged.status, 'in_progress');
  assert.equal(calls.some(([sql]) => typeof sql === 'string' && /UPDATE hambaft_core\.support_tickets/.test(sql)), false);
  assert.equal(calls.some(([sql]) => typeof sql === 'string' && /support_ticket_updates/.test(sql)), false);

  calls.length = 0;
  const priority = await updateAdminSupportTicketPriority(pool, 'ticket-id', 'urgent', actor);
  assert.equal(priority.priority, 'urgent');
  const priorityAudit = calls.find(([sql]) => typeof sql === 'string' && /INSERT INTO hambaft_core\.support_ticket_updates/.test(sql));
  assert.equal(priorityAudit[1][4], 'priority');
  assert.deepEqual(priorityAudit[1].slice(5), ['normal', 'urgent']);
});

test('admin can assign a support ticket to self once and audit the change', async () => {
  const calls = [];
  let current = { ticket_id: 'ticket-id', status: 'open', priority: 'high', assigned_to: null, assigned_email: null };
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT ticket_id, status, priority/.test(args[0])) return { rows: [current] };
      if (/UPDATE hambaft_core\.support_tickets/.test(args[0])) {
        current = { ...current, assigned_to: args[1][1], assigned_email: args[1][2], updated_at: 'now' };
        return { rows: [current] };
      }
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const pool = { connect: async () => client };
  const assigned = await assignAdminSupportTicketToSelf(pool, 'ticket-id', { id: 'admin-id', email: 'Admin@Example.test' });
  assert.equal(assigned.assigned_to, 'admin-id');
  assert.equal(assigned.assigned_email, 'admin@example.test');
  const audit = calls.find(([sql]) => typeof sql === 'string' && /INSERT INTO hambaft_core\.support_ticket_updates/.test(sql));
  assert.deepEqual(audit[1].slice(1), ['ticket-id', 'admin-id', 'admin@example.test', '', 'admin@example.test']);

  calls.length = 0;
  await assignAdminSupportTicketToSelf(pool, 'ticket-id', { id: 'admin-id', email: 'admin@example.test' });
  assert.equal(calls.some(([sql]) => typeof sql === 'string' && /INSERT INTO hambaft_core\.support_ticket_updates/.test(sql)), false);
});
