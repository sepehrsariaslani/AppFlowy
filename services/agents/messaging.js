import { randomUUID } from 'node:crypto';
import { Problem, requireId, textValue, uuid } from './security.js';

const MAX_PAGE_SIZE = 50;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const REACTIONS = new Set(['👍', '❤️', '😂', '🙏', '🎉', '🤔', '🚀', '✅']);
const MEMBER_ROLES = new Set([1, 2, 'Owner', 'Member', 'owner', 'member']);
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function safeFileName(value) {
  if (typeof value !== 'string') throw new Problem(400, 'invalid_attachment');
  const name = value.replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim().slice(0, 128);
  if (!name || name === '.' || name === '..') throw new Problem(400, 'invalid_attachment');
  return name;
}

function decodeAttachment(input) {
  const base64 = input?.data_base64;
  if (typeof base64 !== 'string' || base64.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4 + 8) {
    throw new Problem(413, 'attachment_too_large');
  }
  const content = Buffer.from(base64, 'base64');
  if (!content.length || content.length > MAX_ATTACHMENT_BYTES || content.toString('base64') !== base64) {
    throw new Problem(400, 'invalid_attachment');
  }
  const requestedType = typeof input.mime_type === 'string' ? input.mime_type.toLowerCase() : '';
  let mimeType = 'application/octet-stream';
  if (requestedType === 'image/png' && content.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mimeType = requestedType;
  else if (requestedType === 'image/jpeg' && content[0] === 255 && content[1] === 216 && content[2] === 255) mimeType = requestedType;
  else if (requestedType === 'image/gif' && ['GIF87a', 'GIF89a'].includes(content.subarray(0, 6).toString())) mimeType = requestedType;
  else if (requestedType === 'image/webp' && content.subarray(0, 4).toString() === 'RIFF' && content.subarray(8, 12).toString() === 'WEBP') mimeType = requestedType;
  else if (requestedType === 'application/pdf' && content.subarray(0, 5).toString() === '%PDF-') mimeType = requestedType;
  else if (requestedType === 'text/plain' && !content.includes(0)) mimeType = requestedType;
  else if (requestedType === 'application/zip' && content.subarray(0, 4).toString('hex') === '504b0304') mimeType = requestedType;
  return { name: safeFileName(input.name), mimeType, content };
}

function normalizedMembers(rows) {
  if (!Array.isArray(rows)) throw new Problem(502, 'cloud_unavailable');

  return rows
    .filter((member) => member && MEMBER_ROLES.has(member.role) && !member.is_pending_invitation && uuid(member.uid))
    .map((member) => ({
      user_id: String(member.uid).toLowerCase(),
      name: typeof member.name === 'string' ? member.name.trim().slice(0, 160) : '',
      avatar_url: typeof member.avatar_url === 'string' ? member.avatar_url : null,
    }));
}

function messageFromRow(row, userId) {
  return {
    message_id: row.id,
    sender: {
      user_id: row.sender_id,
      name: row.sender_name,
      avatar_url: row.sender_avatar_url,
    },
    content: row.deleted_at ? '' : row.content,
    created_at: row.created_at,
    edited_at: row.edited_at,
    is_mine: row.sender_id === userId,
    read_by_peer: Boolean(row.read_by_peer),
    is_deleted: Boolean(row.deleted_at),
    parent_message_id: row.parent_message_id,
    reply_count: Number(row.reply_count ?? 0),
    reactions: row.reactions ?? [],
    attachments: row.attachments ?? [],
  };
}

export function makeMessaging({ pool, auth }) {
  const memberCache = new Map();
  async function workspaceMembers(principal, refresh = false) {
    const cached = memberCache.get(principal.workspace);
    if (!refresh && cached && cached.expiresAt > Date.now()) return cached.members;
    const token = await auth.token(principal);
    const rows = await auth.cloud(
      `/api/workspace/${encodeURIComponent(principal.workspace)}/member`,
      token
    );
    const members = normalizedMembers(rows);
    memberCache.set(principal.workspace, { members, expiresAt: Date.now() + 30000 });
    return members;
  }

  async function verifiedMembers(principal, ids) {
    if (!Array.isArray(ids) || ids.length > 99) {
      throw new Problem(400, 'invalid_members');
    }
    ids.forEach(requireId);
    const requested = [...new Set(ids.map((id) => id.toLowerCase()))];
    const available = new Map((await workspaceMembers(principal, true)).map((member) => [member.user_id, member]));

    if (requested.some((id) => !available.has(id))) throw new Problem(403, 'access_denied');
    return requested.map((id) => available.get(id));
  }

  async function withTransaction(run) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function insertParticipants(client, conversationId, principal, members) {
    await client.query(
      `INSERT INTO hambaft_agents.message_participants
       (conversation_id,workspace_id,user_id,role,display_name,avatar_url)
       SELECT $1,$2,member.user_id,member.role,member.display_name,member.avatar_url
       FROM unnest($3::uuid[],$4::text[],$5::text[],$6::text[])
         AS member(user_id,role,display_name,avatar_url)`,
      [
        conversationId,
        principal.workspace,
        members.map((member) => member.user_id),
        members.map((member) => member.user_id === principal.user.toLowerCase() ? 'owner' : 'member'),
        members.map((member) => member.name),
        members.map((member) => member.avatar_url),
      ]
    );
  }

  async function requireParticipant(principal, conversationId, queryable = pool) {
    requireId(conversationId);
    const result = await queryable.query(
      `SELECT c.id,c.kind,c.name,p.role
       FROM hambaft_agents.message_conversations c
       JOIN hambaft_agents.message_participants p ON p.conversation_id=c.id AND p.workspace_id=c.workspace_id
       WHERE c.id=$1 AND c.workspace_id=$2 AND p.user_id=$3`,
      [conversationId, principal.workspace, principal.user]
    );
    if (!result.rows[0]) throw new Problem(404, 'not_found');
    return result.rows[0];
  }

  async function createDirect(principal, recipientId) {
    requireId(recipientId);
    const recipient = (await verifiedMembers(principal, [recipientId]))[0];
    if (recipient.user_id === principal.user.toLowerCase()) throw new Problem(400, 'invalid_members');
    const members = [
      { user_id: principal.user.toLowerCase(), name: '', avatar_url: null },
      recipient,
    ].sort((a, b) => a.user_id.localeCompare(b.user_id));
    const directKey = members.map((member) => member.user_id).join(':');

    return withTransaction(async (client) => {
      const id = randomUUID();
      const inserted = await client.query(
        `INSERT INTO hambaft_agents.message_conversations(id,workspace_id,kind,direct_key,created_by)
         VALUES($1,$2,'direct',$3,$4)
         ON CONFLICT (workspace_id,direct_key) WHERE kind='direct' DO NOTHING RETURNING id`,
        [id, principal.workspace, directKey, principal.user]
      );
      const conversationId = inserted.rows[0]?.id ?? (await client.query(
        `SELECT id FROM hambaft_agents.message_conversations
         WHERE workspace_id=$1 AND direct_key=$2 AND kind='direct'`,
        [principal.workspace, directKey]
      )).rows[0]?.id;

      if (!conversationId) throw new Problem(503, 'unavailable');
      if (inserted.rowCount) {
        await insertParticipants(client, conversationId, principal, members);
      }
      return { conversation_id: conversationId };
    });
  }

  async function createGroup(principal, input) {
    const name = textValue(input?.name, 80);
    if (!name) throw new Problem(400, 'name_required');
    const ids = Array.isArray(input.member_ids) ? input.member_ids : [];
    if (ids.length < 2) throw new Problem(400, 'invalid_members');
    const members = await verifiedMembers(principal, ids);
    if (members.length < 2 || members.some((member) => member.user_id === principal.user.toLowerCase())) throw new Problem(400, 'invalid_members');

    return withTransaction(async (client) => {
      const conversationId = randomUUID();
      await client.query(
        `INSERT INTO hambaft_agents.message_conversations(id,workspace_id,kind,name,created_by)
         VALUES($1,$2,'group',$3,$4)`,
        [conversationId, principal.workspace, name, principal.user]
      );
      const allMembers = [
        { user_id: principal.user.toLowerCase(), name: '', avatar_url: null },
        ...members,
      ];
      await insertParticipants(client, conversationId, principal, allMembers);
      return { conversation_id: conversationId };
    });
  }

  async function listConversations(principal) {
    const members = new Map((await workspaceMembers(principal)).map((member) => [member.user_id, member]));
    const result = await pool.query(
      `SELECT c.id,c.kind,c.name,c.created_at,c.updated_at,
        (SELECT count(*)::int FROM hambaft_agents.message_participants pm WHERE pm.conversation_id=c.id) AS member_count,
        (SELECT json_build_object('user_id',po.user_id,'name',po.display_name,'avatar_url',po.avatar_url)
          FROM hambaft_agents.message_participants po
          WHERE po.conversation_id=c.id AND po.user_id<>$2 LIMIT 1) AS peer,
        latest.content AS last_message,latest.created_at AS last_message_at,
        (SELECT count(*)::int FROM hambaft_agents.messages m
          WHERE m.workspace_id=c.workspace_id AND m.conversation_id=c.id
            AND m.sender_id<>$2 AND m.deleted_at IS NULL AND m.created_at>p.read_at) AS unread_count,
        (SELECT m.id::text FROM hambaft_agents.messages m
          WHERE m.workspace_id=c.workspace_id AND m.conversation_id=c.id AND m.sender_id=$2
          ORDER BY m.id::text DESC LIMIT 1) AS peer_read_through_id
       FROM hambaft_agents.message_conversations c
       JOIN hambaft_agents.message_participants p ON p.conversation_id=c.id AND p.workspace_id=c.workspace_id
       LEFT JOIN LATERAL (
         SELECT m.content,m.created_at FROM hambaft_agents.messages m
         WHERE m.workspace_id=c.workspace_id AND m.conversation_id=c.id
         ORDER BY m.created_at DESC,m.id DESC LIMIT 1
       ) latest ON true
       WHERE c.workspace_id=$1 AND p.user_id=$2
       ORDER BY coalesce(latest.created_at,c.updated_at) DESC,c.id DESC`,
      [principal.workspace, principal.user]
    );

    return result.rows.map((row) => ({
      conversation_id: row.id,
      kind: row.kind,
      title: row.kind === 'group' ? row.name : members.get(row.peer?.user_id)?.name ?? row.peer?.name ?? '',
      peer: row.kind === 'direct' && row.peer ? {
        ...row.peer,
        ...members.get(row.peer.user_id),
      } : null,
      member_count: Number(row.member_count),
      last_message: row.last_message,
      last_message_at: row.last_message_at,
      unread_count: Number(row.unread_count),
      peer_read_through_id: row.peer_read_through_id ?? '0',
    }));
  }

  async function pageMessages(principal, conversationId, params = {}) {
    await requireParticipant(principal, conversationId);
    const beforeId = params.before_id ? requireId(params.before_id) : null;
    const parentId = params.parent_message_id ? requireId(params.parent_message_id) : null;
    if (parentId) {
      const parent = await pool.query(
        `SELECT id FROM hambaft_agents.messages
         WHERE id=$1 AND workspace_id=$2 AND conversation_id=$3 AND parent_message_id IS NULL`,
        [parentId, principal.workspace, conversationId]
      );
      if (!parent.rowCount) throw new Problem(404, 'not_found');
    }
    const result = await pool.query(
      `SELECT m.id,m.sender_id,m.parent_message_id,m.content,m.created_at,m.edited_at,m.deleted_at,
        sp.display_name AS sender_name,sp.avatar_url AS sender_avatar_url,
        CASE WHEN m.sender_id=$4 THEN
          (SELECT count(*)=count(*) FILTER (WHERE pp.read_at>=m.created_at)
           FROM hambaft_agents.message_participants pp WHERE pp.conversation_id=m.conversation_id AND pp.user_id<>$4)
        ELSE false END AS read_by_peer,
        (SELECT count(*)::int FROM hambaft_agents.messages r WHERE r.parent_message_id=m.id AND r.deleted_at IS NULL) AS reply_count,
        coalesce((SELECT json_agg(json_build_object('attachment_id',a.id,'name',a.name,'mime_type',a.mime_type,'size',a.size)
          ORDER BY a.created_at,a.id) FROM hambaft_agents.message_attachments a WHERE a.message_id=m.id),'[]'::json) AS attachments,
        coalesce((SELECT json_agg(json_build_object('emoji',g.emoji,'count',g.count,'reacted_by_me',g.reacted_by_me))
          FROM (SELECT mr.emoji,count(*)::int AS count,bool_or(mr.user_id=$4) AS reacted_by_me
            FROM hambaft_agents.message_reactions mr WHERE mr.message_id=m.id GROUP BY mr.emoji) g),'[]'::json) AS reactions
       FROM hambaft_agents.messages m
       JOIN hambaft_agents.message_participants sp ON sp.conversation_id=m.conversation_id AND sp.user_id=m.sender_id
       WHERE m.workspace_id=$1 AND m.conversation_id=$2
         AND (($3::uuid IS NULL AND m.parent_message_id IS NULL) OR m.parent_message_id=$3)
         AND ($5::uuid IS NULL OR (m.created_at,m.id)<(SELECT cursor.created_at,cursor.id FROM hambaft_agents.messages cursor WHERE cursor.id=$5 AND cursor.conversation_id=$2))
       ORDER BY m.created_at DESC,m.id DESC LIMIT $6`,
      [principal.workspace, conversationId, parentId, principal.user, beforeId, MAX_PAGE_SIZE + 1]
    );
    const hasMore = result.rows.length > MAX_PAGE_SIZE;
    const rows = result.rows.slice(0, MAX_PAGE_SIZE).reverse();
    const typing = await pool.query(
      `SELECT EXISTS(SELECT 1 FROM hambaft_agents.message_participants
        WHERE conversation_id=$1 AND user_id<>$2 AND typing_until>now()) AS peer_typing`,
      [conversationId, principal.user]
    );

    const messages = await decorateMessages(rows, principal);
    return { messages, has_more: hasMore, peer_typing: typing.rows[0].peer_typing };
  }

  async function decorateMessages(rows, principal) {
    const members = new Map((await workspaceMembers(principal)).map((member) => [member.user_id, member]));
    return rows.map((row) => {
      const message = messageFromRow(row, principal.user);
      const profile = members.get(message.sender.user_id);
      if (profile) message.sender = profile;
      return message;
    });
  }

  async function messageById(principal, conversationId, messageId) {
    const result = await pool.query(
      `SELECT m.id,m.sender_id,m.parent_message_id,m.content,m.created_at,m.edited_at,m.deleted_at,
        sp.display_name AS sender_name,sp.avatar_url AS sender_avatar_url,
        CASE WHEN m.sender_id=$4 THEN
          (SELECT count(*)=count(*) FILTER (WHERE pp.read_at>=m.created_at)
           FROM hambaft_agents.message_participants pp WHERE pp.conversation_id=m.conversation_id AND pp.user_id<>$4)
        ELSE false END AS read_by_peer,
        (SELECT count(*)::int FROM hambaft_agents.messages r WHERE r.parent_message_id=m.id AND r.deleted_at IS NULL) AS reply_count,
        coalesce((SELECT json_agg(json_build_object('attachment_id',a.id,'name',a.name,'mime_type',a.mime_type,'size',a.size)
          ORDER BY a.created_at,a.id) FROM hambaft_agents.message_attachments a WHERE a.message_id=m.id),'[]'::json) AS attachments,
        coalesce((SELECT json_agg(json_build_object('emoji',g.emoji,'count',g.count,'reacted_by_me',g.reacted_by_me))
          FROM (SELECT mr.emoji,count(*)::int AS count,bool_or(mr.user_id=$4) AS reacted_by_me
            FROM hambaft_agents.message_reactions mr WHERE mr.message_id=m.id GROUP BY mr.emoji) g),'[]'::json) AS reactions
       FROM hambaft_agents.messages m
       JOIN hambaft_agents.message_participants sp ON sp.conversation_id=m.conversation_id AND sp.user_id=m.sender_id
       WHERE m.id=$1 AND m.workspace_id=$2 AND m.conversation_id=$3`,
      [messageId, principal.workspace, conversationId, principal.user]
    );
    if (!result.rows[0]) throw new Problem(404, 'not_found');
    return (await decorateMessages(result.rows, principal))[0];
  }

  async function sendMessage(principal, conversationId, input) {
    await requireParticipant(principal, conversationId);
    const content = textValue(input?.content, 4000);
    const parentId = input?.parent_message_id ? requireId(input.parent_message_id) : null;
    const attachmentIds = input?.attachment_ids;
    if (attachmentIds !== undefined && (!Array.isArray(attachmentIds) || attachmentIds.length > 5)) throw new Problem(400, 'invalid_attachment');
    const attachmentIdsUnique = [...new Set((attachmentIds ?? []).map(requireId))];
    if (attachmentIdsUnique.length !== (attachmentIds ?? []).length) throw new Problem(400, 'invalid_attachment');
    if (!content && !attachmentIdsUnique.length) throw new Problem(400, 'empty_message');
    if (parentId) {
      const parent = await pool.query(
        `SELECT 1 FROM hambaft_agents.messages
         WHERE id=$1 AND workspace_id=$2 AND conversation_id=$3 AND parent_message_id IS NULL AND deleted_at IS NULL`,
        [parentId, principal.workspace, conversationId]
      );
      if (!parent.rowCount) throw new Problem(404, 'not_found');
    }
    const id = randomUUID();
    await withTransaction(async (client) => {
      if (attachmentIdsUnique.length) {
        const uploaded = await client.query(
          `SELECT id FROM hambaft_agents.message_attachments
           WHERE id=ANY($1::uuid[]) AND workspace_id=$2 AND conversation_id=$3 AND uploaded_by=$4
             AND message_id IS NULL FOR UPDATE`,
          [attachmentIdsUnique, principal.workspace, conversationId, principal.user]
        );
        if (uploaded.rowCount !== attachmentIdsUnique.length) throw new Problem(403, 'access_denied');
      }
      await client.query(
        `INSERT INTO hambaft_agents.messages(id,workspace_id,conversation_id,sender_id,parent_message_id,content)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [id, principal.workspace, conversationId, principal.user, parentId, content]
      );
      if (attachmentIdsUnique.length) {
        await client.query(
          `UPDATE hambaft_agents.message_attachments SET message_id=$1
           WHERE id=ANY($2::uuid[]) AND workspace_id=$3 AND conversation_id=$4 AND uploaded_by=$5 AND message_id IS NULL`,
          [id, attachmentIdsUnique, principal.workspace, conversationId, principal.user]
        );
      }
      await client.query('UPDATE hambaft_agents.message_conversations SET updated_at=now() WHERE id=$1',[conversationId]);
    });
    const page = await pageMessages(principal, conversationId, parentId ? { parent_message_id: parentId } : {});
    return page.messages.find((message) => message.message_id === id);
  }

  async function editMessage(principal, conversationId, messageId, input) {
    await requireParticipant(principal, conversationId);
    requireId(messageId);
    const content = textValue(input?.content, 4000);
    if (!content) throw new Problem(400, 'empty_message');
    const result = await pool.query(
      `UPDATE hambaft_agents.messages SET content=$1,edited_at=now()
       WHERE id=$2 AND workspace_id=$3 AND conversation_id=$4 AND sender_id=$5 AND deleted_at IS NULL RETURNING parent_message_id`,
      [content, messageId, principal.workspace, conversationId, principal.user]
    );
    if (!result.rowCount) throw new Problem(404, 'not_found');
    return messageById(principal, conversationId, messageId);
  }

  async function deleteMessage(principal, conversationId, messageId) {
    await requireParticipant(principal, conversationId);
    requireId(messageId);
    const result = await pool.query(
      `UPDATE hambaft_agents.messages SET content='',deleted_at=now()
       WHERE id=$1 AND workspace_id=$2 AND conversation_id=$3 AND sender_id=$4 AND deleted_at IS NULL RETURNING id`,
      [messageId, principal.workspace, conversationId, principal.user]
    );
    if (!result.rowCount) throw new Problem(404, 'not_found');
    return { ok: true };
  }

  async function markRead(principal, conversationId) {
    await requireParticipant(principal, conversationId);
    await pool.query(
      `UPDATE hambaft_agents.message_participants SET read_at=now(),typing_until=NULL
       WHERE conversation_id=$1 AND workspace_id=$2 AND user_id=$3`,
      [conversationId, principal.workspace, principal.user]
    );
    return { ok: true };
  }

  async function setTyping(principal, conversationId, typing) {
    await requireParticipant(principal, conversationId);
    if (typeof typing !== 'boolean') throw new Problem(400, 'invalid_typing');
    await pool.query(
      `UPDATE hambaft_agents.message_participants SET typing_until=CASE WHEN $1 THEN now()+interval '8 seconds' ELSE NULL END
       WHERE conversation_id=$2 AND workspace_id=$3 AND user_id=$4`,
      [typing, conversationId, principal.workspace, principal.user]
    );
    return { ok: true };
  }

  async function react(principal, conversationId, messageId, emoji, remove = false) {
    await requireParticipant(principal, conversationId);
    requireId(messageId);
    if (!REACTIONS.has(emoji)) throw new Problem(400, 'invalid_reaction');
    const message = await pool.query(
      `SELECT id,parent_message_id FROM hambaft_agents.messages
       WHERE id=$1 AND workspace_id=$2 AND conversation_id=$3 AND deleted_at IS NULL`,
      [messageId, principal.workspace, conversationId]
    );
    if (!message.rowCount) throw new Problem(404, 'not_found');
    if (remove) {
      await pool.query('DELETE FROM hambaft_agents.message_reactions WHERE message_id=$1 AND user_id=$2 AND emoji=$3',[messageId, principal.user, emoji]);
    } else {
      await pool.query(
        `INSERT INTO hambaft_agents.message_reactions(message_id,user_id,emoji) VALUES($1,$2,$3)
         ON CONFLICT(message_id,user_id,emoji) DO NOTHING`,
        [messageId, principal.user, emoji]
      );
    }
    return messageById(principal, conversationId, messageId);
  }

  async function uploadAttachment(principal, conversationId, input) {
    await requireParticipant(principal, conversationId);
    const file = decodeAttachment(input);
    await pool.query(`DELETE FROM hambaft_agents.message_attachments
      WHERE message_id IS NULL AND created_at<now()-interval '1 day'`);
    const id = randomUUID();
    const result = await pool.query(
      `INSERT INTO hambaft_agents.message_attachments
       (id,workspace_id,conversation_id,uploaded_by,name,mime_type,size,content)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,name,mime_type,size`,
      [id, principal.workspace, conversationId, principal.user, file.name, file.mimeType, file.content.length, file.content]
    );
    return { attachment_id: result.rows[0].id, name: result.rows[0].name, mime_type: result.rows[0].mime_type, size: result.rows[0].size };
  }

  async function getAttachment(principal, conversationId, attachmentId) {
    await requireParticipant(principal, conversationId);
    requireId(attachmentId);
    const result = await pool.query(
      `SELECT a.name,a.mime_type,a.size,a.content FROM hambaft_agents.message_attachments a
       WHERE a.id=$1 AND a.workspace_id=$2 AND a.conversation_id=$3 AND a.message_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM hambaft_agents.messages m WHERE m.id=a.message_id AND m.deleted_at IS NULL)`,
      [attachmentId, principal.workspace, conversationId]
    );
    const row = result.rows[0];
    if (!row) throw new Problem(404, 'not_found');
    return { ...row, inline: IMAGE_TYPES.has(row.mime_type) };
  }

  async function searchMessages(principal, query) {
    const text = textValue(query, 200);
    if (text.length < 2) return [];
    const pattern = '%' + text.replace(/[!%_]/g, '!$&') + '%';
    const result = await pool.query(
      `SELECT m.id,m.sender_id,m.parent_message_id,m.content,m.created_at,m.edited_at,m.deleted_at,
        sp.display_name AS sender_name,sp.avatar_url AS sender_avatar_url,c.id AS conversation_id,c.kind,c.name AS conversation_name,
        (SELECT count(*)::int FROM hambaft_agents.messages r WHERE r.parent_message_id=m.id AND r.deleted_at IS NULL) AS reply_count,
        '[]'::json AS reactions
       FROM hambaft_agents.messages m
       JOIN hambaft_agents.message_participants me ON me.conversation_id=m.conversation_id AND me.user_id=$2
       JOIN hambaft_agents.message_participants sp ON sp.conversation_id=m.conversation_id AND sp.user_id=m.sender_id
       JOIN hambaft_agents.message_conversations c ON c.id=m.conversation_id
       WHERE m.workspace_id=$1 AND m.deleted_at IS NULL AND m.content ILIKE $3 ESCAPE '!'
       ORDER BY m.created_at DESC,m.id DESC LIMIT 50`,
      [principal.workspace, principal.user, pattern]
    );
    return result.rows.map((row) => ({
      ...messageFromRow(row, principal.user),
      conversation_id: row.conversation_id,
      conversation_title: row.kind === 'group' ? row.conversation_name : null,
    }));
  }

  return { listMembers: principal => workspaceMembers(principal, true), createDirect, createGroup, listConversations, pageMessages, sendMessage, editMessage, deleteMessage, markRead, setTyping, react, uploadAttachment, getAttachment, searchMessages };
}
