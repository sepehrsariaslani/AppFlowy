import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMessaging } from './messaging.js';
import { Problem } from './security.js';

const workspace = '10000000-0000-4000-8000-000000000001';
const user = '20000000-0000-4000-8000-000000000001';
const peer = '20000000-0000-4000-8000-000000000002';
const guest = '20000000-0000-4000-8000-000000000003';
const principal = { workspace, user };

function makeService({ query = async () => ({ rows: [], rowCount: 0 }), members } = {}) {
  const calls = [];
  const pool = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return query(sql, params);
    },
    connect: async () => ({
      query: async (sql, params) => {
        calls.push({ sql, params });
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        return query(sql, params);
      },
      release() {},
    }),
  };
  const auth = {
    token: async () => 'workspace-scoped-token',
    cloud: async (path, token) => {
      assert.equal(path, `/api/workspace/${workspace}/member`);
      assert.equal(token, 'workspace-scoped-token');
      return members ?? [
        { uid: user, name: 'Current user', role: 1 },
        { uid: peer, name: 'Peer', role: 2, avatar_url: 'https://example.test/peer.png' },
        { uid: guest, name: 'Guest', role: 0 },
      ];
    },
  };

  return { service: makeMessaging({ pool, auth }), calls };
}

test('direct chats reject self, guest and non-member recipients before writing', async () => {
  const { service, calls } = makeService();
  await assert.rejects(service.createDirect(principal, user), (error) => error instanceof Problem && error.code === 'invalid_members');
  await assert.rejects(service.createDirect(principal, guest), (error) => error instanceof Problem && error.code === 'access_denied');
  await assert.rejects(service.createDirect(principal, '30000000-0000-4000-8000-000000000001'), (error) => error instanceof Problem && error.code === 'access_denied');
  assert.equal(calls.length, 0);
});

test('group creation requires a name and two distinct workspace members', async () => {
  const { service, calls } = makeService();
  await assert.rejects(service.createGroup(principal, { name: '', member_ids: [peer, guest] }), (error) => error.code === 'name_required');
  await assert.rejects(service.createGroup(principal, { name: 'Team', member_ids: [peer] }), (error) => error.code === 'invalid_members');
  await assert.rejects(service.createGroup(principal, { name: 'Team', member_ids: [peer, guest] }), (error) => error.code === 'access_denied');
  assert.equal(calls.length, 0);
});

test('empty messages, invalid reactions and unassigned typing values are rejected', async () => {
  const { service, calls } = makeService({
    query: async (sql) => sql.includes('SELECT c.id,c.kind,c.name,p.role')
      ? { rows: [{ id: '40000000-0000-4000-8000-000000000001', kind: 'direct', role: 'member' }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
  });
  const conversationId = '40000000-0000-4000-8000-000000000001';
  await assert.rejects(service.sendMessage(principal, conversationId, { content: '   ' }), (error) => error.code === 'empty_message');
  await assert.rejects(service.setTyping(principal, conversationId, 'true'), (error) => error.code === 'invalid_typing');
  await assert.rejects(service.react(principal, conversationId, '50000000-0000-4000-8000-000000000001', 'not-an-emoji'), (error) => error.code === 'invalid_reaction');
  assert.equal(calls.filter(({ sql }) => /INSERT INTO hambaft_agents.messages|UPDATE hambaft_agents.message_participants SET typing_until|INSERT INTO hambaft_agents.message_reactions/.test(sql)).length, 0);
});

test('search escapes SQL wildcard characters and returns nothing for a one-character query', async () => {
  const { service, calls } = makeService();
  assert.deepEqual(await service.searchMessages(principal, 'x'), []);
  assert.equal(calls.length, 0);
  await service.searchMessages(principal, '50%_off');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params[2], '%50!%!_off%');
  assert.match(calls[0].sql, /JOIN hambaft_agents\.message_participants me/);
  assert.match(calls[0].sql, /ILIKE \$3 ESCAPE '!'/);
});

test('attachments are private to conversation members and their declared media type is verified', async () => {
  const conversationId = '40000000-0000-4000-8000-000000000001';
  const attachmentId = '50000000-0000-4000-8000-000000000001';
  let stored;
  const { service, calls } = makeService({
    query: async (sql, params = []) => {
      if (sql.includes('SELECT c.id,c.kind,c.name,p.role')) {
        return { rows: [{ id: conversationId, kind: 'direct', role: 'member' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO hambaft_agents.message_attachments')) {
        stored = { params, content: params[7] };
        return { rows: [{ id: attachmentId, name: params[4], mime_type: params[5], size: params[6] }], rowCount: 1 };
      }
      if (sql.includes('SELECT a.name,a.mime_type,a.size,a.content FROM hambaft_agents.message_attachments')) {
        assert.match(sql, /m\.deleted_at IS NULL/);
        return { rows: [{ name: 'note.txt', mime_type: 'text/plain', size: 5, content: Buffer.from('hello') }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  });

  const uploaded = await service.uploadAttachment(principal, conversationId, {
    name: 'note.txt',
    mime_type: 'image/png',
    data_base64: Buffer.from('hello').toString('base64'),
  });
  assert.deepEqual(uploaded, { attachment_id: attachmentId, name: 'note.txt', mime_type: 'application/octet-stream', size: 5 });
  assert.equal(stored.content.toString(), 'hello');
  assert.equal(stored.params[5], 'application/octet-stream');
  assert.deepEqual(await service.getAttachment(principal, conversationId, attachmentId), {
    name: 'note.txt', mime_type: 'text/plain', size: 5, content: Buffer.from('hello'), inline: false,
  });

  const denied = makeService({ query: async () => ({ rows: [], rowCount: 0 }) }).service;
  await assert.rejects(denied.getAttachment(principal, conversationId, attachmentId), (error) => error.code === 'not_found');
  assert.ok(calls.some(({ sql }) => sql.includes('DELETE FROM hambaft_agents.message_attachments')));
});
