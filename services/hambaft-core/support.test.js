import assert from 'node:assert/strict';
import test from 'node:test';

import {
  appendSupportMessage,
  createSupportTicket,
  listAdminSupportTickets,
  listUserSupportTickets,
  validateSupportMessage,
  validateSupportStatus,
  validateSupportTicketInput,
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
});

test('admin queue query only interpolates a validated status into fixed SQL', async () => {
  let call;
  const pool = { query: async (...args) => { call = args; return { rows: [] }; } };
  await listAdminSupportTickets(pool, 'in_progress');
  assert.match(call[0], /WHERE t\.status = \$1/);
  assert.deepEqual(call[1], ['in_progress']);
  await listUserSupportTickets(pool, 'user-id');
  assert.match(call[0], /WHERE t\.requester_id = \$1/);
  assert.deepEqual(call[1], ['user-id']);
});
