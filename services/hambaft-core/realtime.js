import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import protobuf from 'protobufjs';
import * as Y from 'yjs';
import { WebSocket, WebSocketServer } from 'ws';

import { assertDatabaseRowIdentity, extractDatabaseRowIds, setDatabaseRowHasDocument } from './database-state.js';
import { createInitialDocumentState, extractDocumentPlainText, mergeDocumentUpdate, readDocumentState } from './document-state.js';
import { resolveDatabaseRowDocument } from './database-row-document-access.js';
import { databaseRowDocumentId } from './database-row-meta.js';

const MAX_UPDATE_BYTES = 16 * 1024 * 1024;
const MAX_SOCKET_PAYLOAD_BYTES = MAX_UPDATE_BYTES + 1024 * 1024;
const NOTIFY_CHANNEL = 'hambaft_core_updates';
const proto = protobuf.loadSync(fileURLToPath(new URL('./collab-sync.proto', import.meta.url))).resolveAll();
const RealtimeMessage = proto.lookupType('collab.RealtimeMessage');

function writeUint32(bytes, value) {
  bytes.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

function writeUint64(bytes, value) {
  writeUint32(bytes, value >>> 0);
  writeUint32(bytes, Math.floor(value / 0x100000000) >>> 0);
}

function writeVarUint(bytes, value) {
  let rest = value;
  while (rest > 0x7f) {
    bytes.push((rest & 0x7f) | 0x80);
    rest = Math.floor(rest / 0x80);
  }
  bytes.push(rest & 0x7f);
}

/** Matches the web client's canonical delete-set digest. */
export function deleteSetDigest(doc) {
  const clients = Array.from(Y.snapshot(doc).ds.clients).sort(([left], [right]) => left - right);
  const bytes = [];
  writeUint64(bytes, clients.length);
  for (const [clientId, ranges] of clients) {
    const encodedRanges = [];
    writeVarUint(encodedRanges, ranges.length);
    for (const range of ranges) {
      writeVarUint(encodedRanges, range.clock);
      writeVarUint(encodedRanges, range.len);
    }
    writeUint64(bytes, clientId);
    writeUint64(bytes, encodedRanges.length);
    for (const byte of encodedRanges) bytes.push(byte);
  }
  return createHash('sha256').update(Buffer.from(bytes)).digest();
}

function isEmptyUpdate(update) {
  return update.byteLength === 2 && update[0] === 0 && update[1] === 0;
}

function decodeUpdate(update) {
  const payload = Buffer.from(update.payload ?? []);
  if (update.flags === 0) return payload;
  if (update.flags !== 1) throw new Error('Unsupported Yjs update encoding');

  const doc = new Y.Doc();
  try {
    Y.applyUpdateV2(doc, payload);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Yjs update has missing dependencies');
    return Buffer.from(Y.encodeStateAsUpdate(doc));
  } finally {
    doc.destroy();
  }
}

function writeError(socket, status, message) {
  if (socket.destroyed) return;
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

const DOCUMENT_ACCESS_QUERY = `
  WITH RECURSIVE page_path AS (
    SELECT page.view_id, page.parent_view_id, page.is_private, 0 AS depth
      FROM hambaft_core.pages page
     WHERE page.workspace_id = $1 AND page.view_id = $2 AND page.deleted_at IS NULL
    UNION ALL
    SELECT parent.view_id, parent.parent_view_id, parent.is_private, child.depth + 1
      FROM hambaft_core.pages parent
      JOIN page_path child ON child.parent_view_id = parent.view_id
     WHERE parent.workspace_id = $1 AND parent.deleted_at IS NULL AND child.depth < 64
  )
  SELECT document.doc_state, document.revision, document.collab_version, document.updated_at,
         page.is_locked, member.role
    FROM hambaft_core.page_documents document
    JOIN hambaft_core.pages page
      ON page.view_id = document.view_id AND page.workspace_id = document.workspace_id
    JOIN hambaft_core.workspace_members member ON member.workspace_id = document.workspace_id
   WHERE document.workspace_id = $1 AND document.view_id = $2 AND member.user_id = $3
     AND page.deleted_at IS NULL
     AND (member.role = 'Owner' OR (
       NOT EXISTS (SELECT 1 FROM page_path WHERE is_private)
       AND NOT EXISTS (
         SELECT 1 FROM page_path
         JOIN hambaft_core.spaces space
           ON space.space_id = page_path.parent_view_id AND space.workspace_id = $1
          WHERE space.visibility <> 'public'
       )
     ))
   LIMIT 1
   FOR UPDATE OF document, page`;

const DATABASE_ACCESS_QUERY = `
  WITH RECURSIVE page_path(root_view_id, view_id, parent_view_id, is_private, root_is_locked, depth) AS (
    SELECT page.view_id, page.view_id, page.parent_view_id, page.is_private, page.is_locked, 0
      FROM hambaft_core.pages page
     WHERE page.workspace_id = $1 AND page.extra->>'database_id' = $2::uuid::text AND page.deleted_at IS NULL
    UNION ALL
    SELECT child.root_view_id, parent.view_id, parent.parent_view_id, parent.is_private, child.root_is_locked, child.depth + 1
      FROM hambaft_core.pages parent
      JOIN page_path child ON child.parent_view_id = parent.view_id
     WHERE parent.workspace_id = $1 AND parent.deleted_at IS NULL AND child.depth < 64
  ), accessible_database_pages AS (
    SELECT DISTINCT page.root_view_id, page.root_is_locked
      FROM page_path page
     WHERE EXISTS (
       SELECT 1 FROM hambaft_core.workspace_members owner_member
        WHERE owner_member.workspace_id = $1 AND owner_member.user_id = $3 AND owner_member.role = 'Owner'
     ) OR (NOT EXISTS (
       SELECT 1 FROM page_path private_page
        WHERE private_page.root_view_id = page.root_view_id AND private_page.is_private
     )
       AND NOT EXISTS (
         SELECT 1 FROM page_path ancestor
         JOIN hambaft_core.spaces space
           ON space.space_id = ancestor.parent_view_id AND space.workspace_id = $1
          WHERE ancestor.root_view_id = page.root_view_id
            AND (space.visibility <> 'public' OR (
              EXISTS (
                SELECT 1 FROM hambaft_core.workspace_members access_member
                 WHERE access_member.workspace_id = $1 AND access_member.user_id = $3 AND access_member.role = 'Guest'
              ) AND space.permission_settings->'security'->>'disable_guests' = 'true'
            ))
       )
  ))
  SELECT collaboration.doc_state, collaboration.revision, collaboration.collab_version,
         collaboration.updated_at, member.role,
         COALESCE((SELECT bool_and(accessible.root_is_locked) FROM accessible_database_pages accessible), false) AS is_locked
    FROM hambaft_core.database_collaborations collaboration
    JOIN hambaft_core.workspace_members member
      ON member.workspace_id = collaboration.workspace_id AND member.user_id = $3
    JOIN hambaft_core.workspaces workspace ON workspace.workspace_id = collaboration.workspace_id
   WHERE collaboration.workspace_id = $1 AND collaboration.database_id = $2
     AND (workspace.database_storage_id = collaboration.database_id OR member.role = 'Owner' OR EXISTS (SELECT 1 FROM accessible_database_pages))
   LIMIT 1
   FOR UPDATE OF collaboration`;

export class RealtimeGateway {
  constructor({ server, pool, allowedOrigins, verifyAccessToken, publicBasePath = '' }) {
    this.server = server;
    this.pool = pool;
    this.allowedOrigins = allowedOrigins;
    this.verifyAccessToken = verifyAccessToken;
    this.publicBasePath = publicBasePath.replace(/\/+$/, '');
    this.wss = new WebSocketServer({ noServer: true, maxPayload: MAX_SOCKET_PAYLOAD_BYTES, perMessageDeflate: false });
    this.subscribers = new Map();
    this.socketSubscriptions = new WeakMap();
    this.socketUsers = new WeakMap();
    this.documentQueues = new Map();
    this.listener = null;
    this.onUpgrade = (request, socket, head) => { void this.handleUpgrade(request, socket, head); };
    this.server.on('upgrade', this.onUpgrade);
    this.wss.on('connection', (socket, request, context) => this.handleConnection(socket, request, context));
  }

  async start() {
    const listener = await this.pool.connect();
    this.listener = listener;
    listener.on('notification', (message) => {
      if (message.channel !== NOTIFY_CHANNEL) return;
      let payload;
      try { payload = JSON.parse(message.payload ?? ''); } catch { return; }
      const collabType = Number(payload?.collab_type ?? 0);
      const objectId = payload?.object_id ?? payload?.view_id;
      if (!payload || ![0, 1, 4].includes(collabType) || !/^[0-9a-f-]{36}$/i.test(payload.workspace_id ?? '') || !/^[0-9a-f-]{36}$/i.test(objectId ?? '')) return;
      void this.enqueueDocument(payload.workspace_id, objectId, collabType, () => this.broadcastDocument(payload.workspace_id, objectId, collabType))
        .catch(() => process.stderr.write('Hambaft Core realtime notification failed.\n'));
    });
    listener.on('error', () => process.stderr.write('Hambaft Core realtime listener connection failed.\n'));
    await listener.query(`LISTEN ${NOTIFY_CHANNEL}`);
  }

  async handleUpgrade(request, socket, head) {
    let url;
    try { url = new URL(request.url ?? '/', 'http://localhost'); } catch { return writeError(socket, 400, 'Bad Request'); }
    const path = this.publicBasePath && (url.pathname === this.publicBasePath || url.pathname.startsWith(`${this.publicBasePath}/`))
      ? url.pathname.slice(this.publicBasePath.length) || '/'
      : url.pathname;
    const match = /^\/ws\/v2\/([0-9a-f-]{36})\/?$/i.exec(path);
    if (!match) return writeError(socket, 404, 'Not Found');
    const origin = request.headers.origin;
    if (origin && this.allowedOrigins.size > 0 && !this.allowedOrigins.has(origin)) return writeError(socket, 403, 'Forbidden');
    const token = url.searchParams.get('token') ?? '';
    if (!token || token.length > 8192) return writeError(socket, 401, 'Unauthorized');
    const claims = await this.verifyAccessToken(token);
    if (!claims) return writeError(socket, 401, 'Unauthorized');
    const { rows } = await this.pool.query(
      `SELECT role FROM hambaft_core.workspace_members WHERE workspace_id = $1 AND user_id = $2`,
      [match[1], claims.sub]
    );
    if (!rows[0]) return writeError(socket, 404, 'Not Found');

    this.wss.handleUpgrade(request, socket, head, (webSocket) => {
      this.wss.emit('connection', webSocket, request, { workspaceId: match[1], userId: claims.sub, role: rows[0].role });
    });
  }

  handleConnection(socket, _request, context) {
    this.socketUsers.set(socket, context);
    this.socketSubscriptions.set(socket, new Map());
    socket.on('message', (data, isBinary) => {
      if (!isBinary) {
        if (data.toString() === 'echo' && socket.readyState === WebSocket.OPEN) socket.send('echo');
        return;
      }
      void this.handleBinaryMessage(socket, data).catch(() => {
        if (socket.readyState === WebSocket.OPEN) socket.close(1011, 'Realtime operation failed');
      });
    });
    socket.on('close', () => this.removeSocket(socket));
    socket.on('error', () => this.removeSocket(socket));
  }

  async handleBinaryMessage(socket, data) {
    const message = RealtimeMessage.decode(data);
    const collabMessage = message.collabMessage;
    if (!collabMessage) return;
    const context = this.socketUsers.get(socket);
    if (!context) return socket.close(1008, 'Authentication required');
    if (![0, 1, 4].includes(collabMessage.collabType) || !/^[0-9a-f-]{36}$/i.test(collabMessage.objectId ?? '')) {
      return this.sendCollab(socket, {
        objectId: collabMessage.objectId ?? '',
        collabType: collabMessage.collabType ?? 0,
        accessChanged: { canRead: false, canWrite: false, reason: 0 },
      });
    }

    const objectId = collabMessage.objectId;
    const workspaceId = context.workspaceId;
    const collabType = collabMessage.collabType;
    const queueKey = `${workspaceId}:${collabType}:${objectId}`;
    if (collabMessage.syncRequest) {
      const stateVector = Buffer.from(collabMessage.syncRequest.stateVector ?? []);
      this.subscribe(socket, queueKey, { objectId, workspaceId, collabType, stateVector });
      await this.enqueueDocument(workspaceId, objectId, collabType, () => this.syncSocket(socket, objectId, stateVector, collabType));
      return;
    }
    if (collabMessage.update) {
      await this.enqueueDocument(workspaceId, objectId, collabType, () => this.persistUpdate(socket, collabMessage));
      return;
    }
    if (collabMessage.awarenessUpdate) {
      this.broadcastAwareness(socket, queueKey, collabMessage);
    }
  }

  subscribe(socket, key, subscription) {
    const current = this.socketSubscriptions.get(socket);
    if (!current) return;
    current.set(key, subscription);
    let sockets = this.subscribers.get(key);
    if (!sockets) {
      sockets = new Set();
      this.subscribers.set(key, sockets);
    }
    sockets.add(socket);
  }

  removeSocket(socket) {
    const current = this.socketSubscriptions.get(socket);
    if (!current) return;
    for (const key of current.keys()) {
      const sockets = this.subscribers.get(key);
      sockets?.delete(socket);
      if (sockets?.size === 0) this.subscribers.delete(key);
    }
    current.clear();
    this.socketSubscriptions.delete(socket);
    this.socketUsers.delete(socket);
  }

  async getDocument(client, workspaceId, objectId, userId) {
    const { rows } = await client.query(DOCUMENT_ACCESS_QUERY, [workspaceId, objectId, userId]);
    return rows[0] ?? null;
  }

  async getCollaboration(client, workspaceId, objectId, userId, collabType = 0) {
    if (collabType === 0) {
      const pageDocument = await this.getDocument(client, workspaceId, objectId, userId);
      if (pageDocument) return pageDocument;
      const row = await resolveDatabaseRowDocument(client, workspaceId, objectId);
      if (!row) return null;
      const databaseAccess = await client.query(DATABASE_ACCESS_QUERY, [workspaceId, row.database_id, userId]);
      if (!databaseAccess.rows[0]) return null;
      await client.query(
        `INSERT INTO hambaft_core.database_row_documents
           (workspace_id, database_id, row_id, document_id, doc_state)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (workspace_id, database_id, row_id) DO NOTHING`,
        [workspaceId, row.database_id, row.row_id, objectId, createInitialDocumentState(objectId)]
      );
      const { rows } = await client.query(
        `SELECT doc_state, revision, collab_version, updated_at
           FROM hambaft_core.database_row_documents
          WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3
          FOR UPDATE`,
        [workspaceId, row.database_id, row.row_id]
      );
      if (!rows[0]) return null;
      return {
        ...rows[0],
        database_id: row.database_id,
        row_id: row.row_id,
        role: databaseAccess.rows[0].role,
        is_locked: databaseAccess.rows[0].is_locked,
        is_row_document: true,
      };
    }
    if (collabType === 4) {
      const { rows: mappings } = await client.query(
        `SELECT database_id FROM hambaft_core.database_collaboration_rows
          WHERE workspace_id = $1 AND row_id = $2 ORDER BY database_id`,
        [workspaceId, objectId]
      );
      if (mappings.length !== 1) return null;
      const databaseId = mappings[0].database_id;
      const databaseAccess = await client.query(DATABASE_ACCESS_QUERY, [workspaceId, databaseId, userId]);
      if (!databaseAccess.rows[0]) return null;
      const { rows } = await client.query(
        `SELECT doc_state, revision, collab_version, updated_at
           FROM hambaft_core.database_row_collaborations
          WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3
          FOR UPDATE`,
        [workspaceId, databaseId, objectId]
      );
      return rows[0] ? {
        ...rows[0],
        database_id: databaseId,
        role: databaseAccess.rows[0].role,
        is_locked: databaseAccess.rows[0].is_locked,
      } : null;
    }
    if (collabType !== 1) return null;
    const { rows } = await client.query(DATABASE_ACCESS_QUERY, [workspaceId, objectId, userId]);
    return rows[0] ?? null;
  }

  async syncDatabaseRowIndex(client, workspaceId, databaseId, docState) {
    const rowIds = extractDatabaseRowIds(docState);
    if (!rowIds.length) {
      await client.query(
        `DELETE FROM hambaft_core.database_collaboration_rows
          WHERE workspace_id = $1 AND database_id = $2`,
        [workspaceId, databaseId]
      );
      return;
    }
    await client.query(
      `DELETE FROM hambaft_core.database_collaboration_rows
        WHERE workspace_id = $1 AND database_id = $2 AND row_id <> ALL($3::uuid[])`,
      [workspaceId, databaseId, rowIds]
    );
    await client.query(
      `INSERT INTO hambaft_core.database_collaboration_rows (workspace_id, database_id, row_id, document_id)
       SELECT $1, $2, ids.row_id, docs.document_id
         FROM unnest($3::uuid[]) WITH ORDINALITY AS ids(row_id, ord)
         JOIN unnest($4::uuid[]) WITH ORDINALITY AS docs(document_id, ord) USING (ord)
       ON CONFLICT (workspace_id, database_id, row_id) DO UPDATE SET document_id = EXCLUDED.document_id`,
      [workspaceId, databaseId, rowIds, rowIds.map(databaseRowDocumentId)]
    );
  }

  async syncSocket(socket, objectId, clientStateVector, collabType = 0) {
    if (socket.readyState !== WebSocket.OPEN) return;
    const context = this.socketUsers.get(socket);
    if (!context) return;
    const state = await this.getCollaboration(this.pool, context.workspaceId, objectId, context.userId, collabType);
    if (!state) return this.denyRead(socket, objectId, collabType);
    const { doc } = readDocumentState(state.doc_state);
    try {
      const serverStateVector = Y.encodeStateVector(doc);
      const version = state.collab_version ?? '';
      const revision = Number(state.revision);
      const messageId = { timestamp: state.updated_at.getTime(), counter: revision % 4294967296 };
      this.sendCollab(socket, {
        objectId,
        collabType,
        syncRequest: {
          lastMessageId: messageId,
          stateVector: serverStateVector,
          version,
          deleteSet: { digest: deleteSetDigest(doc) },
        },
      });
      const missingUpdate = Y.encodeStateAsUpdate(doc, clientStateVector.length ? clientStateVector : undefined);
      if (!isEmptyUpdate(missingUpdate)) {
        this.sendCollab(socket, {
          objectId,
          collabType,
          update: { messageId, flags: 0, payload: missingUpdate, version },
        });
      }
      const subscription = this.socketSubscriptions.get(socket)?.get(`${context.workspaceId}:${collabType}:${objectId}`);
      if (subscription) subscription.stateVector = serverStateVector;
      if (state.role === 'Guest' || state.is_locked) {
        this.sendCollab(socket, { objectId, collabType, accessChanged: { canRead: true, canWrite: false, reason: 0 } });
      }
    } finally {
      doc.destroy();
    }
  }

  async persistUpdate(socket, collabMessage) {
    const context = this.socketUsers.get(socket);
    if (!context) return this.denyRead(socket, collabMessage.objectId, collabMessage.collabType);
    const update = decodeUpdate(collabMessage.update);
    if (update.byteLength > MAX_UPDATE_BYTES) return socket.close(1009, 'Update is too large');
    if (isEmptyUpdate(update)) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const collabType = collabMessage.collabType;
      const state = await this.getCollaboration(client, context.workspaceId, collabMessage.objectId, context.userId, collabType);
      if (!state) {
        await client.query('ROLLBACK');
        return this.denyRead(socket, collabMessage.objectId, collabMessage.collabType);
      }
      if (state.role === 'Guest' || state.is_locked) {
        await client.query('ROLLBACK');
        this.sendCollab(socket, { objectId: collabMessage.objectId, collabType, accessChanged: { canRead: true, canWrite: false, reason: 0 } });
        return;
      }
      if (collabMessage.update.version && collabMessage.update.version !== (state.collab_version ?? '')) {
        await client.query('ROLLBACK');
        const stateVector = this.socketSubscriptions.get(socket)?.get(`${context.workspaceId}:${collabType}:${collabMessage.objectId}`)?.stateVector ?? Buffer.alloc(0);
        return this.syncSocket(socket, collabMessage.objectId, stateVector, collabType);
      }
      const beforeStateVector = collabMessage.update.beforeStateVector?.length
        ? Buffer.from(collabMessage.update.beforeStateVector)
        : undefined;
      const merged = mergeDocumentUpdate(state.doc_state, update, beforeStateVector);
      if (collabType === 1) {
        await client.query(
          `UPDATE hambaft_core.database_collaborations
              SET doc_state = $3, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2`,
          [context.workspaceId, collabMessage.objectId, merged.docState]
        );
        await this.syncDatabaseRowIndex(client, context.workspaceId, collabMessage.objectId, merged.docState);
      } else if (collabType === 4) {
        assertDatabaseRowIdentity(merged.docState, collabMessage.objectId, state.database_id);
        await client.query(
          `UPDATE hambaft_core.database_row_collaborations
              SET doc_state = $4, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
          [context.workspaceId, state.database_id, collabMessage.objectId, merged.docState]
        );
      } else if (state.is_row_document) {
        await client.query(
          `UPDATE hambaft_core.database_row_documents
              SET doc_state = $4, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
          [context.workspaceId, state.database_id, state.row_id, merged.docState]
        );
        const { rows: rowCollabs } = await client.query(
          `SELECT doc_state FROM hambaft_core.database_row_collaborations
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 FOR UPDATE`,
          [context.workspaceId, state.database_id, state.row_id]
        );
        if (rowCollabs[0]) {
          const hasDocument = extractDocumentPlainText(merged.docState).length > 0;
          const rowState = setDatabaseRowHasDocument(rowCollabs[0].doc_state, state.row_id, state.database_id, hasDocument);
          await client.query(
            `UPDATE hambaft_core.database_row_collaborations
                SET doc_state = $4, revision = revision + 1, updated_at = now()
              WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
            [context.workspaceId, state.database_id, state.row_id, rowState]
          );
          await client.query(
            'SELECT pg_notify($1, $2)',
            [NOTIFY_CHANNEL, JSON.stringify({ workspace_id: context.workspaceId, object_id: state.row_id, collab_type: 4 })]
          );
        }
      } else {
        await client.query(
          `UPDATE hambaft_core.page_documents
              SET doc_state = $3, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND view_id = $2`,
          [context.workspaceId, collabMessage.objectId, merged.docState]
        );
      }
      await client.query(
        'SELECT pg_notify($1, $2)',
        [NOTIFY_CHANNEL, JSON.stringify({
          workspace_id: context.workspaceId,
          object_id: collabMessage.objectId,
          collab_type: collabType,
          ...(collabType === 0 ? { view_id: collabMessage.objectId } : {}),
        })]
      );
      await client.query('COMMIT');
      const subscription = this.socketSubscriptions.get(socket)?.get(`${context.workspaceId}:${collabType}:${collabMessage.objectId}`);
      if (subscription) subscription.stateVector = merged.stateVector;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async broadcastDocument(workspaceId, objectId, collabType = 0) {
    const key = `${workspaceId}:${collabType}:${objectId}`;
    const sockets = this.subscribers.get(key);
    if (!sockets?.size) return;
    await Promise.all(Array.from(sockets, (socket) => {
      const subscription = this.socketSubscriptions.get(socket)?.get(key);
      if (!subscription) return Promise.resolve();
      return this.syncSocket(socket, objectId, subscription.stateVector, collabType).catch(() => {
        if (socket.readyState === WebSocket.OPEN) socket.close(1011, 'Realtime sync failed');
      });
    }));
  }

  broadcastAwareness(source, key, collabMessage) {
    const payload = RealtimeMessage.encode({ collabMessage }).finish();
    for (const socket of this.subscribers.get(key) ?? []) {
      if (socket !== source && socket.readyState === WebSocket.OPEN) socket.send(payload, { binary: true });
    }
  }

  denyRead(socket, objectId, collabType = 0) {
    this.unsubscribe(socket, objectId, collabType);
    this.sendCollab(socket, { objectId, collabType, accessChanged: { canRead: false, canWrite: false, reason: 0 } });
  }

  unsubscribe(socket, objectId, collabType = 0) {
    const context = this.socketUsers.get(socket);
    if (!context) return;
    const key = `${context.workspaceId}:${collabType}:${objectId}`;
    this.socketSubscriptions.get(socket)?.delete(key);
    const sockets = this.subscribers.get(key);
    sockets?.delete(socket);
    if (sockets?.size === 0) this.subscribers.delete(key);
  }

  sendCollab(socket, collabMessage) {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(RealtimeMessage.encode({ collabMessage }).finish(), { binary: true });
  }

  enqueueDocument(workspaceId, objectId, collabType, operation) {
    const key = `${workspaceId}:${collabType}:${objectId}`;
    const previous = this.documentQueues.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(operation);
    this.documentQueues.set(key, current);
    return current.finally(() => {
      if (this.documentQueues.get(key) === current) this.documentQueues.delete(key);
    });
  }

  async close() {
    this.server.off('upgrade', this.onUpgrade);
    for (const socket of this.wss.clients) socket.close(1001, 'Server shutting down');
    await new Promise((resolve) => this.wss.close(() => resolve()));
    if (this.listener) {
      const listener = this.listener;
      this.listener = null;
      listener.release();
    }
  }
}
