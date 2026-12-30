import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { jwtVerify } from 'jose';
import pg from 'pg';
import protobuf from 'protobufjs';
import * as Y from 'yjs';

import {
  authorizeConsoleAdmin,
  pruneAnalytics,
  readAnalyticsSummary,
  recordAnalyticsEvent,
  validateAnalyticsEvent,
  validateAnalyticsQuery,
} from './analytics.js';
import {
  appendSupportMessage,
  createSupportTicket,
  listAdminSupportTickets,
  listUserSupportTickets,
  readAdminSupportTicket,
  readUserSupportTicket,
  updateAdminSupportTicketStatus,
  updateAdminSupportTicketPriority,
  assignAdminSupportTicketToSelf,
  validateSupportMessage,
  validateSupportPriority,
  validateSupportQueuePage,
  validateSupportQueueSearch,
  validateSupportStatus,
  validateSupportTicketInput,
} from './support.js';
import {
  assignAdminIncidentToSelf,
  createAdminIncident,
  listAdminIncidents,
  readAdminIncident,
  updateAdminIncident,
  validateIncidentFilters,
  validateIncidentInput,
  validateIncidentUpdate,
} from './incidents.js';
import { handleBundledErrorCatalogRequest } from './error-catalog.js';
import { AtomicDocumentError, createAtomicDocument } from './atomic-document.js';
import { AtomicDatabaseError, createAtomicDatabase, validateDefaultDatabaseRequest } from './atomic-database.js';
import {
  AtomicDatabaseViewError,
  createAtomicDatabaseView,
  validateDefaultDatabaseViewRequest,
} from './atomic-database-view.js';
import { createAuthHandler, rateLimit } from './auth.js';
import { createInitialDocumentState, extractDocumentPlainText, mergeDocumentUpdate, readDocumentState } from './document-state.js';
import {
  appendDatabaseField,
  DatabaseMutationError,
  legacyUpsertRowId,
  mapLegacyCellsToFieldIds,
  validateLegacyFieldRequest,
  validateLegacyRowRequest,
} from './database-mutations.js';
import {
  assertDatabaseRowIdentity,
  extractDatabaseFields,
  extractDatabaseRowDetail,
  extractDatabaseRowIds,
  extractInlineDatabaseRowIds,
  setDatabaseRowHasDocument,
} from './database-state.js';
import {
  appendDefaultRowToDatabase,
  createDefaultRowCollaboration,
  encodeCreatedRowCollaboration,
  emptyRestoreId,
  validateDefaultRowRequest,
} from './database-row-creation.js';
import { databaseRowDocumentId } from './database-row-meta.js';
import { resolveDatabaseRowDocument } from './database-row-document-access.js';
import { fileIdForContent, fileMetadata, parseFileStorageRoute, validFileId, validFileType, validMultipartParts, validParentDir } from './file-storage.js';
import { RealtimeGateway } from './realtime.js';

const { Pool } = pg;
const databaseUrl = process.env.HAF_DATABASE_URL;
const jwtSecret = process.env.HAF_AUTH_JWT_SECRET;
const port = Number(process.env.PORT ?? 8080);
const publicBasePath = (process.env.HAF_PUBLIC_BASE_PATH ?? '').trim().replace(/\/+$/, '');
let nextAnalyticsCleanupAt = 0;
const maxBodyBytes = 32 * 1024;
const maxFileSizeBytes = Number(process.env.HAF_FILE_MAX_BYTES ?? 100 * 1024 * 1024);
const allowedOrigins = new Set(
  (process.env.HAF_WEB_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);
const mailerAutoconfirm = process.env.HAF_MAILER_AUTOCONFIRM === 'true';

if (!databaseUrl) throw new Error('HAF_DATABASE_URL is required');
if (!jwtSecret || jwtSecret.length < 32) throw new Error('HAF_AUTH_JWT_SECRET must be at least 32 characters');
if (publicBasePath && !/^\/[A-Za-z0-9._~/-]+$/.test(publicBasePath)) {
  throw new Error('HAF_PUBLIC_BASE_PATH must be an absolute URL path without query or fragment');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');
if (!Number.isSafeInteger(maxFileSizeBytes) || maxFileSizeBytes < 1 || maxFileSizeBytes > 2 ** 31) throw new Error('HAF_FILE_MAX_BYTES must be between 1 and 2147483648');

const pool = new Pool({ connectionString: databaseUrl, max: Number(process.env.HAF_DATABASE_POOL_SIZE ?? 20) });
const jwtKey = new TextEncoder().encode(jwtSecret);
const collabProto = protobuf.loadSync(fileURLToPath(new URL('./collab-sync.proto', import.meta.url))).resolveAll();
const CollabBatchSyncRequest = collabProto.lookupType('collab.CollabBatchSyncRequest');
const CollabBatchSyncResponse = collabProto.lookupType('collab.CollabBatchSyncResponse');
const CollabDocStateParams = collabProto.lookupType('collab.CollabDocStateParams');
const maxBinaryBodyBytes = 50 * 1024 * 1024;
const databaseViewLayouts = new Set([1, 2, 3, 5, 6, 7, 8, 9, 10, 11]);

function setCorsHeaders(response, origin) {
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
}

function sendJson(response, status, payload, origin) {
  setCorsHeaders(response, origin);

  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(payload));
}

function sendBinary(response, status, payload, origin) {
  setCorsHeaders(response, origin);
  response.writeHead(status, {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(payload);
}

function success(data) {
  return { code: 0, data, message: 'Operation completed successfully.' };
}

function failure(code, message) {
  return { code, data: null, message };
}

function localeName(request, persian, english) {
  return /^en(?:-|,|$)/i.test(request.headers['accept-language'] ?? '') ? english : persian;
}

function sendFileError(request, response, status, code, persian, english, origin) {
  return sendJson(response, status, failure(code, localeName(request, persian, english)), origin);
}

function sendFileBlob(request, response, row, origin) {
  const content = Buffer.from(row.content);
  const etag = `"${createHash('sha256').update(content).digest('hex')}"`;
  const modifiedAt = new Date(row.modified_at);
  const modifiedHeader = modifiedAt.toUTCString();
  const commonHeaders = {
    'Content-Type': row.file_type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
    'ETag': etag,
    'Last-Modified': modifiedHeader,
    'X-Content-Type-Options': 'nosniff',
  };
  const ifNoneMatch = request.headers['if-none-match'];
  const ifModifiedSince = Date.parse(request.headers['if-modified-since'] ?? '');
  if (ifNoneMatch === etag || (!ifNoneMatch && Number.isFinite(ifModifiedSince) && modifiedAt.getTime() <= ifModifiedSince)) {
    setCorsHeaders(response, origin);
    response.writeHead(304, commonHeaders);
    return response.end();
  }

  const range = request.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    let start;
    let end;
    if (match && content.length > 0) {
      if (match[1] === '') {
        const suffixLength = Number(match[2]);
        if (suffixLength > 0) {
          start = Math.max(0, content.length - suffixLength);
          end = content.length - 1;
        }
      } else {
        start = Number(match[1]);
        end = match[2] === '' ? content.length - 1 : Math.min(Number(match[2]), content.length - 1);
      }
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= content.length) {
      setCorsHeaders(response, origin);
      response.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${content.length}` });
      return response.end();
    }
    const part = content.subarray(start, end + 1);
    setCorsHeaders(response, origin);
    response.writeHead(206, {
      ...commonHeaders,
      'Content-Length': part.length,
      'Content-Range': `bytes ${start}-${end}/${content.length}`,
    });
    return response.end(part);
  }

  setCorsHeaders(response, origin);
  response.writeHead(200, { ...commonHeaders, 'Content-Length': content.length });
  return response.end(content);
}

const databaseViewErrorMessages = {
  INVALID_REQUEST: ['درخواست ساخت نمای پایگاه داده معتبر نیست.', 'The database view request is invalid.'],
  DATABASE_LAYOUT_NOT_IMPLEMENTED: ['ساخت این چیدمان نمای پایگاه داده هنوز پشتیبانی نمی‌شود.', 'This database view layout is not supported yet.'],
  REQUEST_TOO_LARGE: ['درخواست ساخت نمای پایگاه داده بیش از حد بزرگ است.', 'The database view request is too large.'],
  DATABASE_VIEW_CREATION_CONFLICT: ['وضعیت نمای پایگاه داده تغییر کرده است؛ دوباره تلاش کنید.', 'The database view changed while this request was running.'],
  DATABASE_VIEW_NOT_FOUND: ['نمای منبع پایگاه داده در دسترس نیست.', 'The source database view is not available.'],
  DATABASE_STATE_INVALID: ['وضعیت پایگاه داده قابل استفاده نیست.', 'The database state is not available.'],
  DATABASE_RESTORE_UNSUPPORTED: ['این نسخهٔ بازگردانی پایگاه داده هنوز پشتیبانی نمی‌شود.', 'This database restore generation is not supported yet.'],
  DATABASE_NOT_FOUND: ['پایگاه داده در دسترس نیست.', 'The database is not available.'],
};

function databaseViewFailure(request, code, fallback) {
  const [persian, english] = databaseViewErrorMessages[code] ?? [fallback, fallback];
  return failure(code, localeName(request, persian, english));
}

function databaseMutationFailure(request, error) {
  const messages = {
    INVALID_REQUEST: ['درخواست تغییر پایگاه داده معتبر نیست.', 'The database mutation request is invalid.'],
    DATABASE_MUTATION_CONFLICT: ['پایگاه داده هنگام ذخیره تغییر کرده است؛ دوباره تلاش کنید.', 'The database changed while saving. Please retry.'],
    DATABASE_NOT_FOUND: ['پایگاه داده در دسترس نیست.', 'Database not found.'],
    DATABASE_COLLAB_NOT_FOUND: ['محتوای پایگاه داده در دسترس نیست.', 'Database content not found.'],
    WORKSPACE_NOT_FOUND: ['فضای کاری در دسترس نیست.', 'Workspace not found.'],
    DATABASE_VIEW_NOT_FOUND: ['نمای قابل‌ویرایش پایگاه داده در دسترس نیست.', 'No accessible database view is available.'],
    ROW_CREATION_CONFLICT: ['ساخت یا به‌روزرسانی ردیف با وضعیت فعلی پایگاه داده سازگار نیست.', 'The row operation conflicts with the current database state.'],
    PAGE_LOCKED: ['نمای پایگاه داده قفل است.', 'This database view is locked.'],
    ROW_DOCUMENTS_NOT_IMPLEMENTED: ['متن سند ردیف هنوز در این سرویس پشتیبانی نمی‌شود.', 'Row document content is not available in this backend yet.'],
  };
  const [persian, english] = messages[error.code] ?? [error.message, error.message];
  return failure(error.code ?? 'DATABASE_MUTATION_FAILED', localeName(request, persian, english));
}

async function readJson(request, { allowArray = false, maxBytes = maxBodyBytes } = {}) {
  const chunks = [];
  let bytes = 0;

  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      const error = new Error('Request body is too large');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  if (!bytes) return {};

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must be valid JSON');
    error.status = 400;
    throw error;
  }
  if (!body || typeof body !== 'object' || (!allowArray && Array.isArray(body))) {
    const error = new Error('Request body must be a JSON object');
    error.status = 400;
    throw error;
  }
  return body;
}

async function readBytes(request, maxBytes = maxBinaryBodyBytes) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      const error = new Error('Request body is too large');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function authenticate(request) {
  const match = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
  if (!match) return null;

  return verifyAccessToken(match[1]);
}

async function verifyAccessToken(token) {
  try {
    const options = { algorithms: ['HS256'] };
    if (process.env.HAF_AUTH_JWT_ISSUER) options.issuer = process.env.HAF_AUTH_JWT_ISSUER;
    if (process.env.HAF_AUTH_JWT_AUDIENCE) options.audience = process.env.HAF_AUTH_JWT_AUDIENCE;

    const { payload } = await jwtVerify(token, jwtKey, options);
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.sub)) return null;

    return payload;
  } catch {
    return null;
  }
}

async function upsertUser(claims) {
  const metadata = claims.user_metadata && typeof claims.user_metadata === 'object' && !Array.isArray(claims.user_metadata)
    ? claims.user_metadata
    : {};
  const preferredName = [metadata.full_name, metadata.name, claims.email.split('@')[0]]
    .find((value) => typeof value === 'string' && value.trim())
    ?? 'Member';
  const name = preferredName.trim().slice(0, 120);
  const avatarUrl = typeof metadata.avatar_url === 'string' ? metadata.avatar_url.slice(0, 2048) : null;
  const inserted = await pool.query(
    `INSERT INTO hambaft_core.users (auth_subject, email, name, avatar_url, metadata)
     VALUES ($1, lower($2), $3, $4, $5::jsonb)
     ON CONFLICT (auth_subject) DO NOTHING
     RETURNING auth_subject, uid::text AS uid, email, name, avatar_url, metadata, latest_workspace_id, updated_at`,
    [claims.sub, claims.email, name, avatarUrl, JSON.stringify(metadata)]
  );

  if (inserted.rows[0]) return { ...inserted.rows[0], is_new: true };

  const updated = await pool.query(
    `UPDATE hambaft_core.users
        SET email = lower($2), updated_at = now()
      WHERE auth_subject = $1
      RETURNING auth_subject, uid::text AS uid, email, name, avatar_url, metadata, latest_workspace_id, updated_at`,
    [claims.sub, claims.email]
  );
  if (!updated.rows[0]) throw new Error('Authenticated identity conflicts with an existing user account');
  return { ...updated.rows[0], is_new: false };
}

const authHandler = createAuthHandler({
  pool,
  jwtKey,
  jwtIssuer: process.env.HAF_AUTH_JWT_ISSUER,
  jwtAudience: process.env.HAF_AUTH_JWT_AUDIENCE,
  mailerAutoconfirm,
  allowedOrigins,
  authenticate,
  sendJson,
  readJson,
});

async function workspaceSummaries(queryable, userId) {
  const { rows } = await queryable.query(
    `SELECT w.workspace_id, w.owner_user_id, owner.uid::text AS owner_uid,
            owner.name AS owner_name, w.workspace_name, w.icon,
            w.created_at, w.database_storage_id,
            count(member.user_id)::integer AS member_count,
            current_member.role
       FROM hambaft_core.workspace_members current_member
       JOIN hambaft_core.workspaces w ON w.workspace_id = current_member.workspace_id
       JOIN hambaft_core.users owner ON owner.auth_subject = w.owner_user_id
       JOIN hambaft_core.workspace_members member ON member.workspace_id = w.workspace_id
      WHERE current_member.user_id = $1
      GROUP BY w.workspace_id, owner.uid, owner.name, current_member.role
      ORDER BY w.created_at, w.workspace_id`,
    [userId]
  );

  return rows.map((row) => ({
    workspace_id: row.workspace_id,
    owner_uid: row.owner_uid,
    owner_name: row.owner_name,
    workspace_name: row.workspace_name,
    icon: row.icon,
    created_at: row.created_at.toISOString(),
    member_count: row.member_count,
    database_storage_id: row.database_storage_id,
    role: row.role,
  }));
}

async function workspacePeople(workspaceId) {
  const { rows } = await pool.query(
    `SELECT member.user_id, member.role, member.joined_at,
            person.uid::text AS uid, person.email,
            COALESCE(profile.name, person.name) AS name,
            COALESCE(profile.avatar_url, person.avatar_url) AS avatar_url,
            profile.cover_image_url, profile.custom_image_url, profile.description,
            profile.last_mentioned_at
       FROM hambaft_core.workspace_members member
       JOIN hambaft_core.users person ON person.auth_subject = member.user_id
       LEFT JOIN hambaft_core.workspace_member_profiles profile
         ON profile.workspace_id = member.workspace_id AND profile.user_id = member.user_id
      WHERE member.workspace_id = $1
      ORDER BY member.joined_at, person.uid`,
    [workspaceId]
  );
  return rows;
}

function mentionablePerson(person) {
  return {
    uid: person.uid,
    avatar_url: person.avatar_url ?? null,
    cover_image_url: person.cover_image_url ?? null,
    custom_image_url: person.custom_image_url ?? null,
    description: person.description ?? null,
    email: person.email,
    name: person.name,
    role: person.role === 'Guest' ? 2 : 1,
    person_id: person.user_id,
    invited: false,
    last_mentioned_at: person.last_mentioned_at?.toISOString() ?? null,
  };
}

async function createWorkspace(queryable, user, name) {
  const workspaceId = randomUUID();
  const storageId = randomUUID();
  const spaceId = randomUUID();

  await queryable.query(
    `INSERT INTO hambaft_core.workspaces
       (workspace_id, owner_user_id, workspace_name, database_storage_id)
     VALUES ($1, $2, $3, $4)`,
    [workspaceId, user.auth_subject, name, storageId]
  );
  await queryable.query(
    `INSERT INTO hambaft_core.workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'Owner')`,
    [workspaceId, user.auth_subject]
  );
  await queryable.query(
    `INSERT INTO hambaft_core.workspace_member_profiles (workspace_id, user_id, name, avatar_url)
     VALUES ($1, $2, $3, $4)`,
    [workspaceId, user.auth_subject, user.name || user.email.split('@')[0], user.avatar_url ?? null]
  );
  await queryable.query(
    `INSERT INTO hambaft_core.spaces (space_id, workspace_id, name, visibility, position)
     VALUES ($1, $2, $3, 'public', 0)`,
    [spaceId, workspaceId, localeName(user.request, 'فضای اصلی', 'Main space')]
  );
  const firstView = randomUUID();
  await queryable.query(
    `INSERT INTO hambaft_core.pages
       (workspace_id, view_id, parent_view_id, layout, name, created_by, last_edited_by)
     VALUES ($1, $2, $3, 0, $4, $5, $5)`,
    [workspaceId, firstView, spaceId, localeName(user.request, 'اولین یادداشت من', 'My first note'), user.auth_subject]
  );
  await queryable.query(
    `INSERT INTO hambaft_core.page_documents (workspace_id, view_id, doc_state) VALUES ($1, $2, $3)`,
    [workspaceId, firstView, createInitialDocumentState(firstView)]
  );

  return workspaceId;
}

async function ensureWorkspace(user, request) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { rows: lockedUsers } = await client.query(
      `SELECT auth_subject, uid::text, email, name, avatar_url, metadata, latest_workspace_id
         FROM hambaft_core.users WHERE auth_subject = $1 FOR UPDATE`,
      [user.auth_subject]
    );
    const lockedUser = lockedUsers[0];
    const summaries = await workspaceSummaries(client, user.auth_subject);

    if (summaries.length === 0) {
      const details = lockedUser.metadata?.hambaft_onboarding;
      const requestedName = details?.version === 1 && typeof details.workspace_name === 'string'
        ? details.workspace_name.trim() : '';
      const onboard = Boolean(requestedName && requestedName.length <= 100 && !lockedUser.metadata.hambaft_onboarding_complete);
      const workspaceId = await createWorkspace(client, { ...lockedUser, request },
        onboard ? requestedName : localeName(request, 'فضای کار من', 'My workspace'));
      await client.query(
        `UPDATE hambaft_core.users SET latest_workspace_id = $2,
          metadata = CASE WHEN $3 THEN metadata || '{"hambaft_onboarding_complete":true}'::jsonb ELSE metadata END
          WHERE auth_subject = $1`, [user.auth_subject, workspaceId, onboard]
      );
    } else if (!summaries.some((workspace) => workspace.workspace_id === lockedUser.latest_workspace_id)) {
      await client.query(
        'UPDATE hambaft_core.users SET latest_workspace_id = $2 WHERE auth_subject = $1',
        [user.auth_subject, summaries[0].workspace_id]
      );
    }

    const { rows: latestRows } = await client.query(
      'SELECT latest_workspace_id FROM hambaft_core.users WHERE auth_subject = $1',
      [user.auth_subject]
    );
    const latestWorkspaceId = latestRows[0].latest_workspace_id;
    const workspaces = await workspaceSummaries(client, user.auth_subject);
    const visitingWorkspace = workspaces.find((workspace) => workspace.workspace_id === latestWorkspaceId);

    await client.query('COMMIT');
    return { latestWorkspaceId, workspaces, visitingWorkspace };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function requireWorkspaceMembership(userId, workspaceId) {
  const { rows } = await pool.query(
    `SELECT w.workspace_id, w.owner_user_id, w.workspace_name, w.icon, w.database_storage_id,
            w.created_at, member.role
       FROM hambaft_core.workspace_members member
       JOIN hambaft_core.workspaces w ON w.workspace_id = member.workspace_id
      WHERE member.user_id = $1 AND w.workspace_id = $2`,
    [userId, workspaceId]
  );
  return rows[0] ?? null;
}

async function listSpaces(workspaceId) {
  const { rows } = await pool.query(
    `SELECT space_id, name, icon, icon_color, visibility, permission_settings, created_at
       FROM hambaft_core.spaces WHERE workspace_id = $1
      ORDER BY position, created_at, space_id`,
    [workspaceId]
  );
  return rows;
}

async function listPages(workspaceId, userId) {
  const { rows } = await pool.query(
    `SELECT page.view_id, page.workspace_id, page.parent_view_id, page.layout, page.name,
            page.icon, page.extra, page.is_published, page.is_private, page.is_locked,
            page.position, page.created_at, page.last_edited_time,
            creator.uid::text AS created_by_uid, editor.uid::text AS last_edited_by_uid,
            EXISTS (
              SELECT 1 FROM hambaft_core.page_favorites favorite
               WHERE favorite.user_id = $2 AND favorite.view_id = page.view_id
            ) AS is_favorite,
            COALESCE((SELECT favorite.is_pinned FROM hambaft_core.page_favorites favorite
                       WHERE favorite.user_id = $2 AND favorite.view_id = page.view_id), false) AS is_pinned
       FROM hambaft_core.pages page
       JOIN hambaft_core.users creator ON creator.auth_subject = page.created_by
       JOIN hambaft_core.users editor ON editor.auth_subject = page.last_edited_by
      WHERE page.workspace_id = $1 AND page.deleted_at IS NULL
      ORDER BY page.position, page.created_at, page.view_id`,
    [workspaceId, userId]
  );
  return rows;
}

function workspaceAccessLevel(workspace) {
  if (workspace.role === 'Owner') return 50;
  if (workspace.role === 'Member') return 30;
  return 10;
}

function pageView(row, children, accessLevel) {
  return {
    view_id: row.view_id,
    parent_view_id: row.parent_view_id,
    name: row.name,
    icon: row.icon,
    layout: Number(row.layout),
    extra: row.extra,
    children,
    has_children: children.length > 0,
    is_space: false,
    is_published: row.is_published,
    is_private: row.is_private,
    is_favorite: row.is_favorite === true,
    is_pinned: row.is_pinned ?? false,
    is_locked: row.is_locked,
    created_at: row.created_at.toISOString(),
    last_edited_time: row.last_edited_time.toISOString(),
    created_by: row.created_by_uid,
    last_edited_by: row.last_edited_by_uid,
    access_level: accessLevel,
    workspace_id: row.workspace_id,
  };
}

function spaceView(row, workspaceId, children, accessLevel) {
  return {
    view_id: row.space_id,
    parent_view_id: workspaceId,
    name: row.name,
    icon: row.icon ? { ty: 0, value: row.icon } : null,
    layout: 0,
    extra: {
      is_space: true,
      space_created_at: Math.floor(row.created_at.getTime() / 1000),
      space_icon: row.icon,
      space_icon_color: row.icon_color,
      space_permission: row.visibility === 'private' ? 1 : 0,
    },
    children,
    has_children: children.length > 0,
    is_space: true,
    is_published: false,
    is_private: row.visibility === 'private',
    is_favorite: false,
    created_at: row.created_at.toISOString(),
    access_level: accessLevel,
    workspace_id: workspaceId,
  };
}

async function getWorkspaceView(workspace, userId, requestedViewId, depth) {
  const [spaces, pages] = await Promise.all([
    listSpaces(workspace.workspace_id),
    listPages(workspace.workspace_id, userId),
  ]);
  const pagesById = new Map(pages.map((page) => [page.view_id, page]));
  const pagesByParent = new Map();
  for (const page of pages) {
    const siblings = pagesByParent.get(page.parent_view_id) ?? [];
    siblings.push(page);
    pagesByParent.set(page.parent_view_id, siblings);
  }

  const accessLevel = workspaceAccessLevel(workspace);
  const visibleSpaces = spaces.filter((space) => canAccessSpace(space, workspace.role));
  const visibleRootPages = (pagesByParent.get(workspace.workspace_id) ?? [])
    .filter((page) => workspace.role === 'Owner' || !page.is_private);
  const buildPages = (parentId, remaining) => {
    const siblings = (pagesByParent.get(parentId) ?? []).filter((page) => workspace.role === 'Owner' || !page.is_private);
    return siblings.map((page) => pageView(
      page,
      remaining > 0 ? buildPages(page.view_id, remaining - 1) : [],
      accessLevel
    ));
  };
  const buildSpace = (space, remaining) => spaceView(
    space,
    workspace.workspace_id,
    remaining > 0 ? buildPages(space.space_id, remaining - 1) : [],
    accessLevel
  );
  const boundedDepth = Number.isInteger(depth) ? Math.min(Math.max(depth, 0), 50) : 6;

  if (requestedViewId === workspace.workspace_id) {
    return {
      view_id: workspace.workspace_id,
      name: workspace.workspace_name,
      icon: null,
      layout: 0,
      extra: { is_space: false },
      children: [
        ...visibleSpaces.map((space) => buildSpace(space, boundedDepth)),
        ...buildPages(workspace.workspace_id, boundedDepth),
      ],
      has_children: visibleSpaces.length > 0 || visibleRootPages.length > 0,
      is_space: false,
      is_published: false,
      is_private: false,
      is_favorite: false,
      workspace_id: workspace.workspace_id,
    };
  }
  const space = visibleSpaces.find((item) => item.space_id === requestedViewId);
  if (space) return buildSpace(space, boundedDepth);
  const page = pagesById.get(requestedViewId);
  if (page) {
    const ancestors = await pageAncestors(workspace.workspace_id, page);
    if (!ancestors || (workspace.role !== 'Owner' && (page.is_private || ancestors.some((ancestor) =>
      (ancestor.kind === 'space' && (ancestor.visibility !== 'public' ||
        (workspace.role === 'Guest' && ancestor.permission_settings?.security?.disable_guests === true))) ||
      (ancestor.kind === 'page' && ancestor.is_private)
    )))) return null;
    return pageView(page, buildPages(page.view_id, boundedDepth), accessLevel);
  }
  return null;
}

async function pageAncestors(workspaceId, startingPage) {
  const ancestors = [];
  let parentId = startingPage.parent_view_id;
  for (let depth = 0; depth < 64; depth += 1) {
    if (parentId === workspaceId) return ancestors;
    const { rows: spaces } = await pool.query(
      `SELECT visibility, permission_settings FROM hambaft_core.spaces
        WHERE space_id = $1 AND workspace_id = $2`,
      [parentId, workspaceId]
    );
    if (spaces[0]) return [...ancestors, {
      kind: 'space',
      visibility: spaces[0].visibility,
      permission_settings: spaces[0].permission_settings,
    }];
    const { rows: pages } = await pool.query(
      `SELECT view_id, parent_view_id, is_private FROM hambaft_core.pages
        WHERE view_id = $1 AND workspace_id = $2 AND deleted_at IS NULL`,
      [parentId, workspaceId]
    );
    if (!pages[0]) return null;
    ancestors.push({ kind: 'page', is_private: pages[0].is_private });
    parentId = pages[0].parent_view_id;
  }
  return null;
}

async function requirePage(userId, workspaceId, viewId) {
  const workspace = await requireWorkspaceMembership(userId, workspaceId);
  if (!workspace) return null;
  const { rows } = await pool.query(
    `SELECT page.view_id, page.workspace_id, page.parent_view_id, page.layout, page.name,
            page.icon, page.extra, page.is_published, page.is_private, page.is_locked,
            page.position, page.created_at, page.last_edited_time,
            creator.uid::text AS created_by_uid, editor.uid::text AS last_edited_by_uid,
            EXISTS (
              SELECT 1 FROM hambaft_core.page_favorites favorite
               WHERE favorite.user_id = $3 AND favorite.view_id = page.view_id
            ) AS is_favorite,
            COALESCE((SELECT favorite.is_pinned FROM hambaft_core.page_favorites favorite
                       WHERE favorite.user_id = $3 AND favorite.view_id = page.view_id), false) AS is_pinned
       FROM hambaft_core.pages page
       JOIN hambaft_core.users creator ON creator.auth_subject = page.created_by
       JOIN hambaft_core.users editor ON editor.auth_subject = page.last_edited_by
      WHERE page.view_id = $1 AND page.workspace_id = $2 AND page.deleted_at IS NULL`,
    [viewId, workspaceId, userId]
  );
  const page = rows[0];
  if (!page) return null;
  if (!await canReadPage(workspace, page)) return null;
  return { workspace, page, accessLevel: workspaceAccessLevel(workspace) };
}

async function requireDatabase(userId, workspaceId, databaseId) {
  const workspace = await requireWorkspaceMembership(userId, workspaceId);
  if (!workspace) return null;
  if (workspace.database_storage_id === databaseId) {
    return { workspace, page: null, accessLevel: workspaceAccessLevel(workspace) };
  }
  const { rows } = await pool.query(
    `SELECT view_id, workspace_id, parent_view_id, layout, name, extra,
            is_private, is_locked, position, created_at, last_edited_time
       FROM hambaft_core.pages
      WHERE workspace_id = $1 AND extra->>'database_id' = $2 AND deleted_at IS NULL
      ORDER BY CASE WHEN extra->>'is_database_container' = 'true' THEN 1 ELSE 0 END,
               is_locked, position, created_at, view_id`,
    [workspaceId, databaseId]
  );
  for (const page of rows) {
    if (await canReadPage(workspace, page)) {
      return { workspace, page, accessLevel: workspaceAccessLevel(workspace) };
    }
  }
  return null;
}

async function requireDatabaseRow(userId, workspaceId, rowId) {
  const { rows } = await pool.query(
    `SELECT database_id FROM hambaft_core.database_collaboration_rows
      WHERE workspace_id = $1 AND row_id = $2 ORDER BY database_id`,
    [workspaceId, rowId]
  );
  const accessible = [];
  for (const row of rows) {
    const database = await requireDatabase(userId, workspaceId, row.database_id);
    if (database) accessible.push({ ...database, databaseId: row.database_id });
  }
  return accessible.length === 1 ? accessible[0] : null;
}

async function requireDatabaseRowDocument(userId, workspaceId, documentId) {
  const row = await resolveDatabaseRowDocument(pool, workspaceId, documentId);
  if (!row) return null;
  const access = await requireDatabaseRow(userId, workspaceId, row.row_id);
  return access ? { ...access, rowId: row.row_id, documentId } : null;
}

async function syncDatabaseRowIndex(queryable, workspaceId, databaseId, docState) {
  const rowIds = extractDatabaseRowIds(docState);
  if (rowIds.length) {
    await queryable.query(
      `DELETE FROM hambaft_core.database_collaboration_rows
        WHERE workspace_id = $1 AND database_id = $2 AND row_id <> ALL($3::uuid[])`,
      [workspaceId, databaseId, rowIds]
    );
    await queryable.query(
      `INSERT INTO hambaft_core.database_collaboration_rows (workspace_id, database_id, row_id, document_id)
       SELECT $1, $2, ids.row_id, docs.document_id
         FROM unnest($3::uuid[]) WITH ORDINALITY AS ids(row_id, ord)
         JOIN unnest($4::uuid[]) WITH ORDINALITY AS docs(document_id, ord) USING (ord)
       ON CONFLICT (workspace_id, database_id, row_id) DO UPDATE SET document_id = EXCLUDED.document_id`,
      [workspaceId, databaseId, rowIds, rowIds.map(databaseRowDocumentId)]
    );
  } else {
    await queryable.query(
      `DELETE FROM hambaft_core.database_collaboration_rows
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, databaseId]
    );
  }
}

async function canReadPage(workspace, page) {
  if (workspace.role === 'Owner') return true;
  if (page.is_private) return false;
  const ancestors = await pageAncestors(workspace.workspace_id, page);
  return Boolean(ancestors && !ancestors.some((ancestor) =>
    (ancestor.kind === 'space' && (ancestor.visibility !== 'public' ||
      (workspace.role === 'Guest' && ancestor.permission_settings?.security?.disable_guests === true))) ||
    (ancestor.kind === 'page' && ancestor.is_private)
  ));
}

async function lockDatabaseViewForMutation(client, workspace, workspaceId, databaseId, viewIds) {
  const candidates = [...new Set(viewIds.filter((viewId) => isUuid(viewId)))];
  if (!candidates.length) throw new DatabaseMutationError(404, 'DATABASE_VIEW_NOT_FOUND', 'No database view is available.');
  const { rows } = await client.query(
    `SELECT view_id, workspace_id, parent_view_id, layout, name, extra,
            is_private, is_locked, position, created_at, last_edited_time
       FROM hambaft_core.pages
      WHERE workspace_id = $1 AND view_id = ANY($2::uuid[]) AND extra->>'database_id' = $3
        AND extra->>'is_database_container' IS DISTINCT FROM 'true' AND deleted_at IS NULL
      ORDER BY is_locked, position, created_at, view_id
      FOR UPDATE`,
    [workspaceId, candidates, databaseId]
  );
  let accessibleLockedView = false;
  for (const page of rows) {
    if (!await canReadPage(workspace, page)) continue;
    if (page.is_locked) {
      accessibleLockedView = true;
      continue;
    }
    return page;
  }
  if (accessibleLockedView) throw new DatabaseMutationError(423, 'PAGE_LOCKED', 'Every accessible database view is locked.');
  throw new DatabaseMutationError(404, 'DATABASE_VIEW_NOT_FOUND', 'No accessible database view is available.');
}

async function lockWritableWorkspaceMembership(client, workspaceId, userId) {
  const { rows } = await client.query(
    `SELECT role FROM hambaft_core.workspace_members
      WHERE workspace_id = $1 AND user_id = $2 FOR SHARE`,
    [workspaceId, userId]
  );
  if (!rows[0]) throw new DatabaseMutationError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  if (workspaceAccessLevel(rows[0]) < 30) {
    throw new DatabaseMutationError(403, 'READ_ONLY', 'The current user cannot edit this database.');
  }
  return rows[0];
}

function canReadPageFromCatalog(workspace, page, pagesById, spacesById) {
  if (workspace.role === 'Owner') return true;
  if (page.is_private) return false;

  let parentId = page.parent_view_id;
  for (let depth = 0; depth < 64; depth += 1) {
    if (parentId === workspace.workspace_id) return true;
    const space = spacesById.get(parentId);
    if (space) return canAccessSpace(space, workspace.role);
    const ancestor = pagesById.get(parentId);
    if (!ancestor || ancestor.is_private) return false;
    parentId = ancestor.parent_view_id;
  }
  return false;
}

async function listDatabaseCatalog(workspace, userId, offset, limit) {
  const pages = await listPages(workspace.workspace_id, userId);
  const spaces = workspace.role === 'Owner' ? [] : await listSpaces(workspace.workspace_id);
  const pagesById = new Map(pages.map((page) => [page.view_id, page]));
  const spacesById = new Map(spaces.map((space) => [space.space_id, space]));
  const grouped = new Map();

  for (const page of pages) {
    const extra = page.extra && typeof page.extra === 'object' && !Array.isArray(page.extra) ? page.extra : {};
    const databaseId = extra.database_id;
    const isContainer = extra.is_database_container === true;
    if (!isUuid(databaseId) || (!isContainer && !databaseViewLayouts.has(Number(page.layout)))) continue;
    if (!canReadPageFromCatalog(workspace, page, pagesById, spacesById)) continue;

    let database = grouped.get(databaseId);
    if (!database) {
      database = { database_id: databaseId, views: [] };
      grouped.set(databaseId, database);
    }
    database.views.push({
      view_id: page.view_id,
      layout: Number(page.layout),
      is_container: isContainer,
      embedded: extra.embedded === true,
      name: page.name,
      icon: page.icon,
      parent_view_id: page.parent_view_id,
      ...(typeof extra.dashboard_owner === 'string' ? { dashboard_owner: extra.dashboard_owner } : {}),
    });
  }

  const databases = [...grouped.values()]
    .map((database) => ({
      ...database,
      views: database.views.sort((left, right) => Number(right.is_container) - Number(left.is_container)),
    }))
    .filter((database) => database.views.length > 0);

  return {
    databases: databases.slice(offset, offset + limit),
    has_more: offset + limit < databases.length,
  };
}

async function purgeTrashedPages(queryable, workspaceId, rootViewId = null) {
  const { rows } = rootViewId
    ? await queryable.query(
      `WITH RECURSIVE subtree(view_id) AS (
         SELECT view_id FROM hambaft_core.pages
          WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NOT NULL
         UNION
         SELECT child.view_id FROM hambaft_core.pages child
           JOIN subtree parent ON child.parent_view_id = parent.view_id
          WHERE child.workspace_id = $1 AND child.deleted_at IS NOT NULL
       )
       SELECT view_id FROM subtree`,
      [workspaceId, rootViewId]
    )
    : await queryable.query(
      `SELECT view_id FROM hambaft_core.pages
        WHERE workspace_id = $1 AND deleted_at IS NOT NULL`,
      [workspaceId]
    );
  const viewIds = rows.map((row) => row.view_id);
  if (!viewIds.length) return 0;

  await queryable.query(
    `DELETE FROM hambaft_core.atomic_creation_requests
      WHERE workspace_id = $1 AND request_body->>'view_id' = ANY($2::text[])`,
    [workspaceId, viewIds]
  );
  const deleted = await queryable.query(
    `DELETE FROM hambaft_core.pages
      WHERE workspace_id = $1 AND view_id = ANY($2::uuid[]) AND deleted_at IS NOT NULL`,
    [workspaceId, viewIds]
  );
  return deleted.rowCount;
}

async function parentIsVisible(workspace, userId, parentViewId) {
  if (parentViewId === workspace.workspace_id) return true;
  const { rows: spaces } = await pool.query(
    `SELECT visibility, permission_settings
       FROM hambaft_core.spaces WHERE space_id = $1 AND workspace_id = $2`,
    [parentViewId, workspace.workspace_id]
  );
  if (spaces[0]) return canAccessSpace(spaces[0], workspace.role);
  const page = await requirePage(userId, workspace.workspace_id, parentViewId);
  return Boolean(page);
}

function defaultSpacePermissionSettings() {
  return {
    owner_access_level: 50,
    member_default_access_level: 30,
    everyone_else_access_level: null,
    invite_policy: 'owners_only',
    sidebar_edit_policy: 'owners_only',
    invite_link_enabled: false,
    security: { disable_guests: false, disable_public_links: false, disable_export: false },
  };
}

function spacePermission(space) {
  const defaults = defaultSpacePermissionSettings();
  const saved = space?.permission_settings ?? {};
  return {
    ...defaults,
    ...saved,
    visibility: space?.visibility ?? 'private',
    security: { ...defaults.security, ...(saved.security ?? {}) },
  };
}

function canAccessSpace(space, role) {
  return role === 'Owner' || (
    space.visibility === 'public' && !(role === 'Guest' && space.permission_settings?.security?.disable_guests === true)
  );
}

function normalizeSpacePermission(body) {
  if (body.permission === undefined) {
    const visibility = body.space_permission === 0 ? 'public' : body.space_permission === 1 || body.space_permission === undefined ? 'private' : null;
    if (!visibility) return { error: { status: 400, code: 'INVALID_SPACE_PERMISSION', message: 'Space permission must be public or private.' } };
    return { visibility, permissionSettings: defaultSpacePermissionSettings() };
  }

  const permission = body.permission;
  if (!permission || typeof permission !== 'object' || Array.isArray(permission)) {
    return { error: { status: 400, code: 'INVALID_SPACE_PERMISSION', message: 'Space permission settings are invalid.' } };
  }
  const visibility = permission.visibility;
  if (visibility === 'custom') {
    return { error: { status: 501, code: 'SPACE_PERMISSION_UNSUPPORTED', message: 'Custom space membership is not available in this backend yet.' } };
  }
  if (visibility !== 'private' && visibility !== 'public') {
    return { error: { status: 400, code: 'INVALID_SPACE_PERMISSION', message: 'Space visibility must be public or private.' } };
  }

  const defaults = defaultSpacePermissionSettings();
  const security = permission.security ?? defaults.security;
  if (!security || typeof security !== 'object' || Array.isArray(security) ||
      ['disable_guests', 'disable_public_links', 'disable_export'].some((key) =>
        security[key] !== undefined && typeof security[key] !== 'boolean')) {
    return { error: { status: 400, code: 'INVALID_SPACE_PERMISSION', message: 'Space security settings are invalid.' } };
  }
  if ((permission.owner_access_level !== undefined && permission.owner_access_level !== 50) ||
      (permission.member_default_access_level !== undefined && permission.member_default_access_level !== 30) ||
      (permission.everyone_else_access_level !== undefined && permission.everyone_else_access_level !== null) ||
      (permission.invite_policy !== undefined && permission.invite_policy !== 'owners_only') ||
      (permission.sidebar_edit_policy !== undefined && permission.sidebar_edit_policy !== 'owners_only') ||
      (permission.invite_link_enabled !== undefined && permission.invite_link_enabled !== false)) {
    return { error: { status: 501, code: 'SPACE_PERMISSION_UNSUPPORTED', message: 'This space permission setting is not available in this backend yet.' } };
  }

  return {
    visibility,
    permissionSettings: {
      ...defaults,
      ...(permission.owner_access_level === undefined ? {} : { owner_access_level: permission.owner_access_level }),
      ...(permission.member_default_access_level === undefined ? {} : { member_default_access_level: permission.member_default_access_level }),
      ...(permission.everyone_else_access_level === undefined ? {} : { everyone_else_access_level: null }),
      security: { ...defaults.security, ...security },
    },
  };
}

function parseSpaceInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: { status: 400, code: 'INVALID_SPACE', message: 'Space details are invalid.' } };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const viewId = body.view_id === undefined ? randomUUID() : body.view_id;
  const icon = body.space_icon === undefined ? '' : body.space_icon;
  const iconColor = body.space_icon_color === undefined ? '' : body.space_icon_color;
  if (name.length < 1 || name.length > 120 || !isUuid(viewId) || typeof icon !== 'string' || icon.length > 2048 ||
      typeof iconColor !== 'string' || iconColor.length > 128) {
    return { error: { status: 400, code: 'INVALID_SPACE', message: 'Space name, id or icon is invalid.' } };
  }
  const permission = normalizeSpacePermission(body);
  if (permission.error) return permission;
  return { viewId, name, icon, iconColor, ...permission };
}

async function insertSpace(client, workspaceId, space) {
  if (space.viewId === workspaceId) return false;
  const exact = await client.query(
    `SELECT space_id FROM hambaft_core.spaces
      WHERE space_id = $1 AND workspace_id = $2 AND name = $3 AND icon = $4 AND icon_color = $5
        AND visibility = $6 AND permission_settings = $7::jsonb`,
    [space.viewId, workspaceId, space.name, space.icon, space.iconColor, space.visibility, JSON.stringify(space.permissionSettings)]
  );
  if (exact.rows[0]) return true;
  const collision = await client.query(
    `SELECT 1 FROM hambaft_core.spaces WHERE space_id = $1
     UNION ALL SELECT 1 FROM hambaft_core.pages WHERE view_id = $1 LIMIT 1`,
    [space.viewId]
  );
  if (collision.rows[0]) return false;
  const position = await client.query(
    'SELECT COALESCE(MAX(position), -100) + 100 AS position FROM hambaft_core.spaces WHERE workspace_id = $1',
    [workspaceId]
  );
  await client.query(
    `INSERT INTO hambaft_core.spaces
       (space_id, workspace_id, name, icon, icon_color, visibility, permission_settings, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [space.viewId, workspaceId, space.name, space.icon, space.iconColor, space.visibility, JSON.stringify(space.permissionSettings), position.rows[0].position]
  );
  return true;
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isUuidShape(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function route(request, response) {
  const origin = request.headers.origin;
  if (origin && allowedOrigins.size > 0 && !allowedOrigins.has(origin)) {
    return sendJson(response, 403, failure('ORIGIN_NOT_ALLOWED', 'This origin is not allowed.'), null);
  }

  if (request.method === 'OPTIONS') {
    if (origin && !allowedOrigins.has(origin)) return sendJson(response, 403, failure('ORIGIN_NOT_ALLOWED', 'This origin is not allowed.'), null);
    response.writeHead(204, {
      'Access-Control-Allow-Origin': origin ?? 'null',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Vary': 'Origin',
    });
    return response.end();
  }

  const url = new URL(request.url ?? '/', 'http://localhost');
  const path = publicBasePath && (url.pathname === publicBasePath || url.pathname.startsWith(`${publicBasePath}/`))
    ? url.pathname.slice(publicBasePath.length) || '/'
    : url.pathname;
  const fileRoute = parseFileStorageRoute(path);

  if (await authHandler(request, response, path, origin)) return;

  if (
    request.method === 'GET' &&
    (fileRoute?.kind === 'blob-read' || fileRoute?.kind === 'legacy-blob')
  ) {
    const parentDir = fileRoute.parentDir ?? '';
    const { rows } = await pool.query(
      `SELECT file_type, file_size, content, modified_at
         FROM hambaft_core.file_blobs
        WHERE workspace_id = $1 AND parent_dir = $2 AND file_id = $3`,
      [fileRoute.workspaceId, parentDir, fileRoute.fileId]
    );
    if (!rows[0]) return sendFileError(request, response, 404, 'FILE_NOT_FOUND', 'فایل پیدا نشد.', 'File not found.', origin);
    return sendFileBlob(request, response, rows[0], origin);
  }

  if (request.method === 'GET' && fileRoute?.kind === 'public-blob-read') {
    return sendFileError(request, response, 404, 'FILE_NOT_FOUND', 'فایل عمومی پیدا نشد.', 'Public file not found.', origin);
  }

  if (request.method === 'GET' && path === '/healthz') {
    await pool.query('SELECT 1');
    return sendJson(response, 200, { ok: true }, origin);
  }

  if (request.method === 'GET' && path === '/api/server-info') {
    return sendJson(response, 200, success({
      hambaft_version: '0.1.0',
      self_hosted: true,
      enable_page_history: false,
      ai_enabled: false,
      enable_atomic_document_creation: true,
    }), origin);
  }

  if (request.method === 'POST' && path === '/api/analytics/events') {
    if (!origin || !allowedOrigins.has(origin)) {
      return sendJson(response, 403, failure('ORIGIN_NOT_ALLOWED', 'This origin is not allowed.'), null);
    }
    // Nginx overwrites X-Real-IP for the public Core proxy; use that value so
    // one reverse-proxy connection does not share the limit across visitors.
    await rateLimit(pool, {
      socket: { remoteAddress: request.headers['x-real-ip'] ?? request.socket.remoteAddress },
    }, 'analytics-event', 'public', 120);
    const body = await readJson(request, { maxBytes: 4096 });
    const event = validateAnalyticsEvent(body);
    if (!event) return sendJson(response, 400, failure('INVALID_ANALYTICS_EVENT', 'The analytics event is invalid.'), origin);
    await recordAnalyticsEvent(pool, event);
    const now = Date.now();
    if (now >= nextAnalyticsCleanupAt) {
      nextAnalyticsCleanupAt = now + 24 * 60 * 60 * 1000;
      void pruneAnalytics(pool).catch(() => {});
    }
    return sendJson(response, 202, success({ accepted: true }), origin);
  }

  if (request.method === 'GET' && path === '/api/admin/integrations') {
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    const authorization = await authorizeConsoleAdmin(tokenMatch?.[1], {
      gotrueUrl: process.env.HAF_CONSOLE_GOTRUE_URL,
    });
    if (!authorization.authorized) {
      const code = authorization.status === 401 ? 'AUTH_REQUIRED' : authorization.status === 403 ? 'FORBIDDEN' : 'ADMIN_AUTH_UNAVAILABLE';
      const message = authorization.status === 401
        ? 'Sign in to continue.'
        : authorization.status === 403
          ? 'Administrator access is required.'
          : 'Administrator verification is temporarily unavailable.';
      return sendJson(response, authorization.status, failure(code, message), origin);
    }
    return sendJson(response, 200, success({ email_configured: authHandler.mailerConfigured }), origin);
  }

  if (request.method === 'POST' && path === '/api/admin/integrations/email-test') {
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    const authorization = await authorizeConsoleAdmin(tokenMatch?.[1], {
      gotrueUrl: process.env.HAF_CONSOLE_GOTRUE_URL,
    });
    if (!authorization.authorized) {
      const code = authorization.status === 401 ? 'AUTH_REQUIRED' : authorization.status === 403 ? 'FORBIDDEN' : 'ADMIN_AUTH_UNAVAILABLE';
      const message = authorization.status === 401
        ? 'Sign in to continue.'
        : authorization.status === 403
          ? 'Administrator access is required.'
          : 'Administrator verification is temporarily unavailable.';
      return sendJson(response, authorization.status, failure(code, message), origin);
    }
    try {
      await rateLimit(pool, request, 'admin-email-test', authorization.user.id, 2);
    } catch (error) {
      if (error?.status === 429) return sendJson(response, 429, failure('rate_limit_exceeded', 'Too many email checks. Try again later.'), origin);
      throw error;
    }
    try {
      const result = await authHandler.sendAdminTestEmail(authorization.user.email);
      return sendJson(response, 202, success(result), origin);
    } catch (error) {
      const status = error?.status === 400 ? 400 : 503;
      const code = error?.code === 'invalid_test_recipient' ? error.code : error?.code === 'email_delivery_unavailable' ? error.code : 'email_delivery_failed';
      const message = status === 400
        ? 'A valid administrator email is required.'
        : code === 'email_delivery_unavailable'
          ? 'Email delivery is not configured.'
          : 'The test email could not be accepted by the configured mail service.';
      return sendJson(response, status, failure(code, message), origin);
    }
  }

  if (request.method === 'GET' && path === '/api/admin/analytics') {
    const match = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    const authorization = await authorizeConsoleAdmin(match?.[1], {
      gotrueUrl: process.env.HAF_CONSOLE_GOTRUE_URL,
    });
    if (!authorization.authorized) {
      const code = authorization.status === 401 ? 'AUTH_REQUIRED' : authorization.status === 403 ? 'FORBIDDEN' : 'ADMIN_AUTH_UNAVAILABLE';
      const message = authorization.status === 401
        ? 'Sign in to continue.'
        : authorization.status === 403
          ? 'Administrator access is required.'
          : 'Administrator verification is temporarily unavailable.';
      return sendJson(response, authorization.status, failure(code, message), origin);
    }
    const query = validateAnalyticsQuery(new URL(request.url ?? '/', 'http://localhost').searchParams);
    if (!query) return sendJson(response, 400, failure('INVALID_ANALYTICS_QUERY', 'The analytics query is invalid.'), origin);
    return sendJson(response, 200, success(await readAnalyticsSummary(pool, query)), origin);
  }

  const incidentAdminPath = /^\/api\/admin\/incidents(?:\/([0-9a-f-]{36})(?:\/(assign-to-me))?)?$/i.exec(path);
  if (incidentAdminPath && ['GET', 'POST', 'PATCH'].includes(request.method)) {
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    const authorization = await authorizeConsoleAdmin(tokenMatch?.[1], {
      gotrueUrl: process.env.HAF_CONSOLE_GOTRUE_URL,
    });
    if (!authorization.authorized) {
      const code = authorization.status === 401 ? 'AUTH_REQUIRED' : authorization.status === 403 ? 'FORBIDDEN' : 'ADMIN_AUTH_UNAVAILABLE';
      const message = authorization.status === 401
        ? 'Sign in to continue.'
        : authorization.status === 403
          ? 'Administrator access is required.'
          : 'Administrator verification is temporarily unavailable.';
      return sendJson(response, authorization.status, failure(code, message), origin);
    }
    const incidentId = incidentAdminPath[1];
    const action = incidentAdminPath[2];
    const adminUser = authorization.user;
    if (!incidentId && request.method === 'GET') {
      const filters = validateIncidentFilters(url.searchParams);
      if (!filters) return sendJson(response, 400, failure('INVALID_INCIDENT_FILTER', 'The incident filter is invalid.'), origin);
      return sendJson(response, 200, success(await listAdminIncidents(pool, filters)), origin);
    }
    if (!incidentId && request.method === 'POST') {
      const body = await readJson(request, { maxBytes: maxBodyBytes });
      const input = validateIncidentInput(body);
      if (!input) return sendJson(response, 400, failure('INVALID_INCIDENT', 'The incident details are invalid.'), origin);
      const incident = await createAdminIncident(pool, {
        incidentId: randomUUID(),
        actorId: adminUser.id,
        actorEmail: adminUser.email,
        ...input,
      });
      return sendJson(response, 201, success(incident), origin);
    }
    if (!incidentId || !isUuid(incidentId)) {
      return sendJson(response, 400, failure('INVALID_INCIDENT_ID', 'The incident id is invalid.'), origin);
    }
    if (incidentId && request.method === 'GET' && !action) {
      const incident = await readAdminIncident(pool, incidentId);
      return incident
        ? sendJson(response, 200, success(incident), origin)
        : sendJson(response, 404, failure('INCIDENT_NOT_FOUND', 'The incident was not found.'), origin);
    }
    if (incidentId && request.method === 'PATCH' && !action) {
      const body = await readJson(request, { maxBytes: maxBodyBytes });
      const update = validateIncidentUpdate(body);
      if (!update) return sendJson(response, 400, failure('INVALID_INCIDENT_UPDATE', 'The incident update is invalid.'), origin);
      const incident = await updateAdminIncident(pool, incidentId, {
        actorId: adminUser.id,
        actorEmail: adminUser.email,
        ...update,
      });
      return incident
        ? sendJson(response, 200, success(incident), origin)
        : sendJson(response, 404, failure('INCIDENT_NOT_FOUND', 'The incident was not found.'), origin);
    }
    if (incidentId && request.method === 'POST' && action === 'assign-to-me') {
      const incident = await assignAdminIncidentToSelf(pool, incidentId, { actorId: adminUser.id, actorEmail: adminUser.email });
      return incident
        ? sendJson(response, 200, success(incident), origin)
        : sendJson(response, 404, failure('INCIDENT_NOT_FOUND', 'The incident was not found.'), origin);
    }
    return sendJson(response, 405, failure('METHOD_NOT_ALLOWED', 'This incident operation is not available.'), origin);
  }

  const supportAdminPath = /^\/api\/admin\/support\/tickets(?:\/([0-9a-f-]{36})(?:\/(messages|status|priority|assign-to-me))?)?$/i.exec(path);
  if (supportAdminPath && ['GET', 'POST', 'PATCH'].includes(request.method)) {
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    const authorization = await authorizeConsoleAdmin(tokenMatch?.[1], {
      gotrueUrl: process.env.HAF_CONSOLE_GOTRUE_URL,
    });
    if (!authorization.authorized) {
      const code = authorization.status === 401 ? 'AUTH_REQUIRED' : authorization.status === 403 ? 'FORBIDDEN' : 'ADMIN_AUTH_UNAVAILABLE';
      const message = authorization.status === 401
        ? 'Sign in to continue.'
        : authorization.status === 403
          ? 'Administrator access is required.'
          : 'Administrator verification is temporarily unavailable.';
      return sendJson(response, authorization.status, failure(code, message), origin);
    }
    const ticketId = supportAdminPath[1];
    const action = supportAdminPath[2];
    if (!ticketId && request.method === 'GET') {
      const status = url.searchParams.get('status') ?? 'all';
      if (status !== 'all' && !validateSupportStatus(status)) {
        return sendJson(response, 400, failure('INVALID_SUPPORT_STATUS', 'The ticket status is invalid.'), origin);
      }
      const search = validateSupportQueueSearch(url.searchParams.get('q') ?? '');
      const page = validateSupportQueuePage(url.searchParams.get('page'));
      if (search === null) return sendJson(response, 400, failure('INVALID_SUPPORT_SEARCH', 'The ticket search is invalid.'), origin);
      if (page === null) return sendJson(response, 400, failure('INVALID_SUPPORT_PAGE', 'The ticket page is invalid.'), origin);
      return sendJson(response, 200, success(await listAdminSupportTickets(pool, { status, search, page })), origin);
    }
    if (ticketId && !isUuid(ticketId)) return sendJson(response, 400, failure('INVALID_TICKET_ID', 'The ticket id is invalid.'), origin);
    if (ticketId && request.method === 'GET' && !action) {
      const ticket = await readAdminSupportTicket(pool, ticketId);
      return ticket
        ? sendJson(response, 200, success(ticket), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    if (ticketId && request.method === 'PATCH' && action === 'status') {
      const body = await readJson(request, { maxBytes: 4096 });
      const status = validateSupportStatus(body.status);
      if (!status) return sendJson(response, 400, failure('INVALID_SUPPORT_STATUS', 'The ticket status is invalid.'), origin);
      const ticket = await updateAdminSupportTicketStatus(pool, ticketId, status, authorization.user);
      return ticket
        ? sendJson(response, 200, success(ticket), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    if (ticketId && request.method === 'PATCH' && action === 'priority') {
      const body = await readJson(request, { maxBytes: 4096 });
      const priority = validateSupportPriority(body.priority);
      if (!priority) return sendJson(response, 400, failure('INVALID_SUPPORT_PRIORITY', 'The ticket priority is invalid.'), origin);
      const ticket = await updateAdminSupportTicketPriority(pool, ticketId, priority, authorization.user);
      return ticket
        ? sendJson(response, 200, success(ticket), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    if (ticketId && request.method === 'POST' && action === 'assign-to-me') {
      const ticket = await assignAdminSupportTicketToSelf(pool, ticketId, authorization.user);
      return ticket
        ? sendJson(response, 200, success(ticket), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    if (ticketId && request.method === 'POST' && action === 'messages') {
      const body = await readJson(request, { maxBytes: 12_288 });
      const message = validateSupportMessage(body);
      if (!message) return sendJson(response, 400, failure('INVALID_SUPPORT_MESSAGE', 'The reply is invalid.'), origin);
      const adminUser = authorization.user;
      const status = await appendSupportMessage(pool, {
        ticketId,
        messageId: randomUUID(),
        senderId: adminUser.id,
        senderEmail: adminUser.email,
        senderType: 'admin',
        body: message,
      });
      return status
        ? sendJson(response, 201, success({ status }), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    return sendJson(response, 405, failure('METHOD_NOT_ALLOWED', 'This ticket operation is not available.'), origin);
  }

  if (request.method === 'GET' && path === '/api/server-info/auth-providers') {
    const providers = authHandler.googleEnabled ? ['email', 'google'] : ['email'];
    return sendJson(response, 200, success({ count: providers.length, providers, signup_disabled: false, mailer_autoconfirm: mailerAutoconfirm }), origin);
  }

  if (handleBundledErrorCatalogRequest(request, response, path)) return;

  const verifyMatch = /^\/api\/user\/verify\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && verifyMatch) {
    const verifiedClaims = await verifyAccessToken(verifyMatch[1]);
    if (!verifiedClaims) return sendJson(response, 401, failure('AUTH_REQUIRED', 'Sign in to continue.'), origin);
    const verifiedUser = await upsertUser(verifiedClaims);
    return sendJson(response, 200, success({ is_new: verifiedUser.is_new }), origin);
  }

  const claims = await authenticate(request);
  if (!claims) return sendJson(response, 401, failure('AUTH_REQUIRED', 'Sign in to continue.'), origin);

  const user = await upsertUser(claims);
  user.request = request;

  if (path === '/api/user/support/tickets' && request.method === 'GET') {
    return sendJson(response, 200, success(await listUserSupportTickets(pool, user.auth_subject)), origin);
  }
  if (path === '/api/user/support/tickets' && request.method === 'POST') {
    await rateLimit(pool, request, 'support-ticket', user.auth_subject, 5);
    const body = await readJson(request, { maxBytes: 12_288 });
    const input = validateSupportTicketInput(body);
    if (!input) return sendJson(response, 400, failure('INVALID_SUPPORT_TICKET', 'The ticket details are invalid.'), origin);
    const ticket = await createSupportTicket(pool, {
      ticketId: randomUUID(),
      messageId: randomUUID(),
      requesterId: user.auth_subject,
      requesterEmail: user.email,
      ...input,
    });
    return sendJson(response, 201, success(ticket), origin);
  }
  const supportUserPath = /^\/api\/user\/support\/tickets\/([0-9a-f-]{36})(?:\/(messages))?$/i.exec(path);
  if (supportUserPath) {
    const ticketId = supportUserPath[1];
    const action = supportUserPath[2];
    if (!isUuid(ticketId)) return sendJson(response, 400, failure('INVALID_TICKET_ID', 'The ticket id is invalid.'), origin);
    if (request.method === 'GET' && !action) {
      const ticket = await readUserSupportTicket(pool, ticketId, user.auth_subject);
      return ticket
        ? sendJson(response, 200, success(ticket), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    if (request.method === 'POST' && action === 'messages') {
      await rateLimit(pool, request, 'support-reply', `${user.auth_subject}:${ticketId}`, 30);
      const body = await readJson(request, { maxBytes: 12_288 });
      const message = validateSupportMessage(body);
      if (!message) return sendJson(response, 400, failure('INVALID_SUPPORT_MESSAGE', 'The reply is invalid.'), origin);
      const status = await appendSupportMessage(pool, {
        ticketId,
        messageId: randomUUID(),
        senderId: user.auth_subject,
        senderEmail: user.email,
        senderType: 'user',
        requesterId: user.auth_subject,
        body: message,
      });
      return status
        ? sendJson(response, 201, success({ status }), origin)
        : sendJson(response, 404, failure('TICKET_NOT_FOUND', 'The ticket was not found.'), origin);
    }
    return sendJson(response, 405, failure('METHOD_NOT_ALLOWED', 'This ticket operation is not available.'), origin);
  }

  if (fileRoute) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, fileRoute.workspaceId);
    if (!workspace) return sendFileError(request, response, 404, 'WORKSPACE_NOT_FOUND', 'فضای کاری پیدا نشد.', 'Workspace not found.', origin);
    const canWrite = workspaceAccessLevel(workspace) >= 30;
    const writeKinds = new Set(['blob-upload', 'legacy-blob', 'create-upload', 'upload-part', 'abort-upload', 'complete-upload']);
    const isWriteRequest = writeKinds.has(fileRoute.kind) || ((fileRoute.kind === 'blob-read') && request.method === 'DELETE');
    if (isWriteRequest && !canWrite) {
      return sendFileError(request, response, 403, 'FILE_WRITE_DENIED', 'مجوز بارگذاری یا حذف فایل را ندارید.', 'You do not have permission to upload or delete files.', origin);
    }

    if (request.method === 'PUT' && (fileRoute.kind === 'blob-upload' || fileRoute.kind === 'legacy-blob')) {
      const content = await readBytes(request, maxFileSizeBytes);
      const fileType = request.headers['content-type'] ?? 'application/octet-stream';
      if (!validFileType(fileType)) return sendFileError(request, response, 400, 'INVALID_FILE_TYPE', 'نوع فایل معتبر نیست.', 'The file type is invalid.', origin);
      const parentDir = fileRoute.parentDir ?? '';
      const fileId = fileRoute.kind === 'legacy-blob' ? fileRoute.fileId : fileIdForContent(content);
      await pool.query(
        `INSERT INTO hambaft_core.file_blobs
           (workspace_id, parent_dir, file_id, file_type, file_size, content, uploaded_by, modified_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         ON CONFLICT (workspace_id, parent_dir, file_id)
         DO UPDATE SET file_type = EXCLUDED.file_type, file_size = EXCLUDED.file_size,
                       content = EXCLUDED.content, uploaded_by = EXCLUDED.uploaded_by, modified_at = now()`,
        [fileRoute.workspaceId, parentDir, fileId, fileType, content.length, content, user.auth_subject]
      );
      return sendJson(response, 200, success({ file_id: fileId }), origin);
    }

    if (request.method === 'DELETE' && (fileRoute.kind === 'blob-read' || fileRoute.kind === 'legacy-blob')) {
      const { rowCount } = await pool.query(
        `DELETE FROM hambaft_core.file_blobs
          WHERE workspace_id = $1 AND parent_dir = $2 AND file_id = $3`,
        [fileRoute.workspaceId, fileRoute.parentDir ?? '', fileRoute.fileId]
      );
      if (!rowCount) return sendFileError(request, response, 404, 'FILE_NOT_FOUND', 'فایل پیدا نشد.', 'File not found.', origin);
      return sendJson(response, 200, success(null), origin);
    }

    if (request.method === 'GET' && (fileRoute.kind === 'metadata' || fileRoute.kind === 'legacy-metadata')) {
      const result = fileRoute.kind === 'metadata'
        ? await pool.query(
          `SELECT workspace_id, file_id, file_type, file_size, modified_at
             FROM hambaft_core.file_blobs
            WHERE workspace_id = $1 AND parent_dir = $2 AND file_id = $3`,
          [fileRoute.workspaceId, fileRoute.parentDir, fileRoute.fileId]
        )
        : await pool.query(
          `SELECT workspace_id, file_id, file_type, file_size, modified_at
             FROM hambaft_core.file_blobs
            WHERE workspace_id = $1 AND parent_dir = '' AND file_id = $2`,
          [fileRoute.workspaceId, fileRoute.fileId]
        );
      if (!result.rows[0]) return sendFileError(request, response, 404, 'FILE_NOT_FOUND', 'فایل پیدا نشد.', 'File not found.', origin);
      return sendJson(response, 200, success(fileMetadata(result.rows[0])), origin);
    }

    if (request.method === 'GET' && fileRoute.kind === 'usage') {
      const { rows } = await pool.query(
        `SELECT COALESCE(SUM(file_size), 0)::text AS consumed_capacity
           FROM hambaft_core.file_blobs WHERE workspace_id = $1`,
        [fileRoute.workspaceId]
      );
      return sendJson(response, 200, success({ consumed_capacity: Number(rows[0].consumed_capacity) }), origin);
    }

    if (request.method === 'GET' && fileRoute.kind === 'blobs') {
      const { rows } = await pool.query(
        `SELECT workspace_id, file_id, file_type, file_size, modified_at
           FROM hambaft_core.file_blobs WHERE workspace_id = $1
          ORDER BY modified_at DESC, parent_dir, file_id`,
        [fileRoute.workspaceId]
      );
      return sendJson(response, 200, success(rows.map(fileMetadata)), origin);
    }

    if (request.method === 'POST' && fileRoute.kind === 'create-upload') {
      const body = await readJson(request);
      const parentDir = body.parent_dir;
      const fileId = body.file_id || randomUUID();
      const fileType = body.content_type || 'application/octet-stream';
      const fileSize = body.file_size;
      if (!validParentDir(parentDir) || !validFileId(fileId) || !validFileType(fileType) || !Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > maxFileSizeBytes) {
        return sendFileError(request, response, 400, 'INVALID_UPLOAD', 'مشخصات بارگذاری فایل معتبر نیست یا اندازه از حد مجاز بیشتر است.', 'The upload details are invalid or the file exceeds the configured size limit.', origin);
      }
      await pool.query(
        `DELETE FROM hambaft_core.file_upload_sessions
          WHERE expires_at <= now() OR (status = 'completed' AND completed_at < now() - interval '30 days')`
      );
      const uploadId = randomUUID();
      await pool.query(
        `INSERT INTO hambaft_core.file_upload_sessions
           (upload_id, workspace_id, parent_dir, file_id, file_type, file_size, uploaded_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '24 hours')`,
        [uploadId, fileRoute.workspaceId, parentDir, fileId, fileType, fileSize, user.auth_subject]
      );
      return sendJson(response, 200, success({ upload_id: uploadId, file_id: fileId }), origin);
    }

    if (request.method === 'PUT' && fileRoute.kind === 'upload-part') {
      const content = await readBytes(request, maxBinaryBodyBytes);
      if (content.length === 0) return sendFileError(request, response, 400, 'EMPTY_UPLOAD_PART', 'بخش فایل خالی است.', 'The file part is empty.', origin);
      const etag = createHash('sha256').update(content).digest('hex');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `SELECT upload_id FROM hambaft_core.file_upload_sessions
            WHERE upload_id = $1 AND workspace_id = $2 AND parent_dir = $3 AND file_id = $4
              AND uploaded_by = $5 AND status = 'open' AND expires_at > now()
            FOR UPDATE`,
          [fileRoute.uploadId, fileRoute.workspaceId, fileRoute.parentDir, fileRoute.fileId, user.auth_subject]
        );
        if (!rows[0]) {
          await client.query('ROLLBACK');
          return sendFileError(request, response, 404, 'UPLOAD_NOT_FOUND', 'نشست بارگذاری پیدا نشد یا منقضی شده است.', 'The upload session was not found or has expired.', origin);
        }
        await client.query(
          `INSERT INTO hambaft_core.file_upload_parts (upload_id, part_number, e_tag, content)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (upload_id, part_number)
           DO UPDATE SET e_tag = EXCLUDED.e_tag, content = EXCLUDED.content`,
          [fileRoute.uploadId, fileRoute.partNumber, etag, content]
        );
        await client.query('COMMIT');
        return sendJson(response, 200, success({ e_tag: etag, part_num: fileRoute.partNumber }), origin);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }

    if (request.method === 'GET' && fileRoute.kind === 'upload-parts') {
      const session = await pool.query(
        `SELECT 1 FROM hambaft_core.file_upload_sessions
          WHERE upload_id = $1 AND workspace_id = $2 AND parent_dir = $3 AND file_id = $4
            AND uploaded_by = $5 AND expires_at > now()`,
        [fileRoute.uploadId, fileRoute.workspaceId, fileRoute.parentDir, fileRoute.fileId, user.auth_subject]
      );
      if (!session.rows[0]) return sendFileError(request, response, 404, 'UPLOAD_NOT_FOUND', 'نشست بارگذاری پیدا نشد یا منقضی شده است.', 'The upload session was not found or has expired.', origin);
      const { rows } = await pool.query(
        `SELECT part_number, e_tag FROM hambaft_core.file_upload_parts
          WHERE upload_id = $1 ORDER BY part_number`,
        [fileRoute.uploadId]
      );
      return sendJson(response, 200, success({ file_id: fileRoute.fileId, upload_id: fileRoute.uploadId, parts: rows }), origin);
    }

    if (request.method === 'DELETE' && fileRoute.kind === 'abort-upload') {
      await pool.query(
        `DELETE FROM hambaft_core.file_upload_sessions
          WHERE upload_id = $1 AND workspace_id = $2 AND parent_dir = $3 AND file_id = $4
            AND uploaded_by = $5 AND status = 'open'`,
        [fileRoute.uploadId, fileRoute.workspaceId, fileRoute.parentDir, fileRoute.fileId, user.auth_subject]
      );
      return sendJson(response, 200, success(null), origin);
    }

    if (request.method === 'PUT' && fileRoute.kind === 'complete-upload') {
      const body = await readJson(request);
      if (!validParentDir(body.parent_dir) || !validFileId(body.file_id) || !isUuidShape(body.upload_id) || !validMultipartParts(body.parts)) {
        return sendFileError(request, response, 400, 'INVALID_UPLOAD', 'درخواست تکمیل بارگذاری معتبر نیست.', 'The upload completion request is invalid.', origin);
      }
      const requestedParts = [...body.parts].sort((a, b) => a.part_number - b.part_number);
      if (requestedParts.some((part, index) => part.part_number !== index + 1)) {
        return sendFileError(request, response, 400, 'INVALID_UPLOAD_PARTS', 'شمارهٔ بخش‌های فایل پیوسته نیست.', 'The upload parts are not sequential.', origin);
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows: sessionRows } = await client.query(
          `SELECT upload_id, file_type, file_size, status, expires_at
             FROM hambaft_core.file_upload_sessions
            WHERE upload_id = $1 AND workspace_id = $2 AND parent_dir = $3 AND file_id = $4
              AND uploaded_by = $5
            FOR UPDATE`,
          [body.upload_id, fileRoute.workspaceId, body.parent_dir, body.file_id, user.auth_subject]
        );
        const session = sessionRows[0];
        if (!session || (session.status !== 'completed' && new Date(session.expires_at).getTime() <= Date.now())) {
          await client.query('ROLLBACK');
          return sendFileError(request, response, 404, 'UPLOAD_NOT_FOUND', 'نشست بارگذاری پیدا نشد یا منقضی شده است.', 'The upload session was not found or has expired.', origin);
        }
        if (session.status === 'completed') {
          await client.query('COMMIT');
          return sendJson(response, 200, success(null), origin);
        }
        const { rows: storedParts } = await client.query(
          `SELECT part_number, e_tag, content FROM hambaft_core.file_upload_parts
            WHERE upload_id = $1 ORDER BY part_number FOR UPDATE`,
          [body.upload_id]
        );
        if (storedParts.length !== requestedParts.length || storedParts.some((part, index) => part.part_number !== requestedParts[index].part_number || part.e_tag !== requestedParts[index].e_tag)) {
          await client.query('ROLLBACK');
          return sendFileError(request, response, 409, 'UPLOAD_PARTS_CHANGED', 'بخش‌های بارگذاری با وضعیت سرور یکسان نیستند.', 'The uploaded parts do not match the server state.', origin);
        }
        const content = Buffer.concat(storedParts.map((part) => Buffer.from(part.content)));
        if (content.length !== Number(session.file_size)) {
          await client.query('ROLLBACK');
          return sendFileError(request, response, 400, 'UPLOAD_SIZE_MISMATCH', 'اندازهٔ فایل بارگذاری‌شده با مقدار اعلام‌شده برابر نیست.', 'The uploaded file size does not match the declared size.', origin);
        }
        await client.query(
          `INSERT INTO hambaft_core.file_blobs
             (workspace_id, parent_dir, file_id, file_type, file_size, content, uploaded_by, modified_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (workspace_id, parent_dir, file_id)
           DO UPDATE SET file_type = EXCLUDED.file_type, file_size = EXCLUDED.file_size,
                         content = EXCLUDED.content, uploaded_by = EXCLUDED.uploaded_by, modified_at = now()`,
          [fileRoute.workspaceId, body.parent_dir, body.file_id, session.file_type, content.length, content, user.auth_subject]
        );
        await client.query(
          `UPDATE hambaft_core.file_upload_sessions
              SET status = 'completed', completed_at = now()
            WHERE upload_id = $1`,
          [body.upload_id]
        );
        await client.query('COMMIT');
        return sendJson(response, 200, success(null), origin);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  }

  if (request.method === 'GET' && path === '/api/user/profile') {
    const info = await ensureWorkspace(user, request);
    const profile = await pool.query(
      `SELECT auth_subject, uid::text AS uid, email, name, avatar_url, metadata, updated_at
         FROM hambaft_core.users WHERE auth_subject = $1`,
      [user.auth_subject]
    );
    const row = profile.rows[0];
    return sendJson(response, 200, success({
      uid: row.uid,
      uid_string: row.uid,
      uuid: row.auth_subject,
      email: row.email,
      name: row.name,
      metadata: { ...row.metadata, icon_url: row.avatar_url },
      encryption_sign: null,
      latest_workspace_id: info.latestWorkspaceId,
      updated_at: row.updated_at.getTime(),
    }), origin);
  }

  if (request.method === 'POST' && path === '/api/user/update') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : null;
    const metadata = body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata) ? body.metadata : null;
    if (name !== null && (name.length < 1 || name.length > 120)) {
      return sendJson(response, 400, failure('INVALID_NAME', 'Name must contain 1 to 120 characters.'), origin);
    }
    const result = await pool.query(
      `UPDATE hambaft_core.users
          SET name = COALESCE($2, name),
              metadata = CASE WHEN $3::jsonb IS NULL THEN metadata ELSE metadata || $3::jsonb END,
              avatar_url = COALESCE($4, avatar_url), updated_at = now()
        WHERE auth_subject = $1`,
      [user.auth_subject, name, metadata ? JSON.stringify(metadata) : null, typeof metadata?.icon_url === 'string' ? metadata.icon_url.slice(0, 2048) : null]
    );
    return sendJson(response, 200, success(null), origin);
  }

  if (request.method === 'GET' && path === '/api/user/workspace') {
    const info = await ensureWorkspace(user, request);
    return sendJson(response, 200, success({
      user_profile: { uuid: user.auth_subject },
      visiting_workspace: info.visitingWorkspace,
      workspaces: info.workspaces,
    }), origin);
  }

  if (request.method === 'GET' && path === '/api/workspace') {
    const workspaces = await workspaceSummaries(pool, user.auth_subject);
    return sendJson(response, 200, success(workspaces), origin);
  }

  const databaseListMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database$/i.exec(path);
  if (request.method === 'GET' && databaseListMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, databaseListMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const rawOffset = url.searchParams.get('offset');
    const rawLimit = url.searchParams.get('limit');
    const validInteger = (value) => value === null || /^(0|[1-9][0-9]{0,5})$/.test(value);
    if (!validInteger(rawOffset) || !validInteger(rawLimit)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Database pagination values must be non-negative integers.'), origin);
    }
    const offset = rawOffset === null ? 0 : Number(rawOffset);
    const limit = rawLimit === null ? 200 : Number(rawLimit);
    if (limit < 1 || limit > 200) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Database page size must be between 1 and 200.'), origin);
    }
    const catalog = await listDatabaseCatalog(workspace, user.auth_subject, offset, limit);
    return sendJson(response, 200, success(catalog), origin);
  }

  const databaseRestoreStateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database\/([0-9a-f-]{36})\/restore-state$/i.exec(path);
  if (request.method === 'GET' && databaseRestoreStateMatch) {
    const workspaceId = databaseRestoreStateMatch[1].toLowerCase();
    const databaseId = databaseRestoreStateMatch[2].toLowerCase();
    if (!await requireDatabase(user.auth_subject, workspaceId, databaseId)) {
      return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    }
    const { rows } = await pool.query(
      `SELECT collab_version FROM hambaft_core.database_collaborations
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, databaseId]
    );
    if (!rows[0]) return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
    return sendJson(response, 200, success({ database_restore_id: null, version: rows[0].collab_version }), origin);
  }

  const databaseFieldsMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database\/([0-9a-f-]{36})\/fields$/i.exec(path);
  if (request.method === 'GET' && databaseFieldsMatch) {
    const [, workspaceId, databaseId] = databaseFieldsMatch;
    if (!await requireDatabase(user.auth_subject, workspaceId, databaseId)) {
      return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    }
    const { rows } = await pool.query(
      `SELECT doc_state FROM hambaft_core.database_collaborations
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, databaseId]
    );
    if (!rows[0]) return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
    return sendJson(response, 200, success(extractDatabaseFields(rows[0].doc_state)), origin);
  }

  if (request.method === 'POST' && databaseFieldsMatch) {
    const workspaceId = databaseFieldsMatch[1].toLowerCase();
    const databaseId = databaseFieldsMatch[2].toLowerCase();
    const access = await requireDatabase(user.auth_subject, workspaceId, databaseId);
    if (!access) return sendJson(response, 404, failure('DATABASE_NOT_FOUND', localeName(request, 'پایگاه داده در دسترس نیست.', 'Database not found.')), origin);
    if (access.accessLevel < 30) return sendJson(response, 403, failure('READ_ONLY', localeName(request, 'اجازهٔ ویرایش این پایگاه داده را ندارید.', 'The current user cannot edit this database.')), origin);
    if (!access.page) return sendJson(response, 501, failure('DATABASE_MUTATION_NOT_IMPLEMENTED', localeName(request, 'ویرایش این نوع پایگاه داده هنوز پشتیبانی نمی‌شود.', 'Mutations for this database type are not available yet.')), origin);

    let fieldRequest;
    try { fieldRequest = validateLegacyFieldRequest(await readJson(request)); }
    catch (error) {
      if (error instanceof DatabaseMutationError) return sendJson(response, error.status, databaseMutationFailure(request, error), origin);
      throw error;
    }
    const fieldId = randomUUID();
    const client = await pool.connect();
    let databaseDoc;
    try {
      await client.query('BEGIN');
      await lockWritableWorkspaceMembership(client, workspaceId, user.auth_subject);
      const { rows } = await client.query(
        `SELECT doc_state FROM hambaft_core.database_collaborations
          WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
        [workspaceId, databaseId]
      );
      if (!rows[0]) throw new DatabaseMutationError(404, 'DATABASE_COLLAB_NOT_FOUND', 'Database content not found.');

      databaseDoc = new Y.Doc({ guid: databaseId });
      try {
        Y.applyUpdate(databaseDoc, rows[0].doc_state);
        const database = databaseDoc.getMap('data').get('database');
        const views = database instanceof Y.Map ? database.get('views') : undefined;
        const viewIds = views instanceof Y.Map ? [...views.keys()] : [];
        await lockDatabaseViewForMutation(client, access.workspace, workspaceId, databaseId, viewIds);
        appendDatabaseField(databaseDoc, {
          fieldId,
          name: fieldRequest.name,
          fieldType: fieldRequest.field_type,
          typeOptionData: fieldRequest.type_option_data,
        });
      } catch (error) {
        if (error instanceof DatabaseMutationError) throw error;
        throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', 'Database fields or views are not available.');
      }
      await client.query(
        `UPDATE hambaft_core.database_collaborations
            SET doc_state = $3, revision = revision + 1, updated_at = now()
          WHERE workspace_id = $1 AND database_id = $2`,
        [workspaceId, databaseId, Buffer.from(Y.encodeStateAsUpdate(databaseDoc))]
      );
      await client.query(
        'SELECT pg_notify($1, $2)',
        ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: databaseId, collab_type: 1 })]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success(fieldId), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof DatabaseMutationError) return sendJson(response, error.status, databaseMutationFailure(request, error), origin);
      throw error;
    } finally {
      databaseDoc?.destroy();
      client.release();
    }
  }

  const databaseRowDetailMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database\/([0-9a-f-]{36})\/row\/detail$/i.exec(path);
  if (request.method === 'GET' && databaseRowDetailMatch) {
    const [, workspaceId, databaseId] = databaseRowDetailMatch;
    if (!await requireDatabase(user.auth_subject, workspaceId, databaseId)) {
      return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    }
    const rawIds = url.searchParams.get('ids') ?? '';
    const requestedIds = rawIds ? [...new Set(rawIds.split(',').map((id) => id.trim().toLowerCase()))] : [];
    if (requestedIds.length > 200 || requestedIds.some((id) => !isUuidShape(id))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Database row IDs must be valid UUIDs, with at most 200 IDs per request.'), origin);
    }
    const withDoc = url.searchParams.get('with_doc');
    if (withDoc !== null && !['true', 'false'].includes(withDoc)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The with_doc value must be true or false.'), origin);
    }
    if (!requestedIds.length) return sendJson(response, 200, success([]), origin);
    const { rows } = await pool.query(
      `SELECT row_id, doc_state FROM hambaft_core.database_row_collaborations
        WHERE workspace_id = $1 AND database_id = $2 AND row_id = ANY($3::uuid[])`,
      [workspaceId, databaseId, requestedIds]
    );
    const detailsById = new Map(rows.map((row) => [row.row_id.toLowerCase(), extractDatabaseRowDetail(row.doc_state, row.row_id, databaseId)]));
    if (withDoc === 'true') {
      const documentRows = [...detailsById.values()].filter((detail) => detail.has_doc).map((detail) => detail.id);
      if (documentRows.length) {
        const { rows: documents } = await pool.query(
          `SELECT row_id, doc_state FROM hambaft_core.database_row_documents
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = ANY($3::uuid[])`,
          [workspaceId, databaseId, documentRows]
        );
        for (const document of documents) {
          const detail = detailsById.get(document.row_id.toLowerCase());
          if (detail) detail.doc = extractDocumentPlainText(document.doc_state);
        }
      }
    }
    return sendJson(response, 200, success(requestedIds.flatMap((id) => detailsById.has(id) ? [detailsById.get(id)] : [])), origin);
  }

  const objectMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/collab\/([0-9a-f-]{36})\/(permission|collab-exists)$/i.exec(path);
  if (request.method === 'GET' && objectMatch) {
    const [, workspaceId, objectId, operation] = objectMatch;
    if (!isUuid(workspaceId) || !isUuidShape(objectId)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', localeName(request, 'شناسه نامعتبر است.', 'Invalid ID.')), origin);
    }
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceId);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', localeName(request, 'فضای کاری پیدا نشد.', 'Workspace not found.')), origin);
    const types = operation === 'permission' ? [Number(url.searchParams.get('collab_type') ?? 0)] : [0, 1, 4];
    for (const type of types) {
      let access;
      if (type === 0) {
        access = await requirePage(user.auth_subject, workspaceId, objectId);
        if (access && access.page.layout !== 0) continue;
        if (!access) access = await requireDatabaseRowDocument(user.auth_subject, workspaceId, objectId);
      } else if (type === 1) access = await requireDatabase(user.auth_subject, workspaceId, objectId);
      else if (type === 4) access = await requireDatabaseRow(user.auth_subject, workspaceId, objectId);
      if (!access) continue;
      if (operation === 'permission') {
        return sendJson(response, 200, success({
          object_id: objectId, collab_type: type, governing_view_id: access.page?.view_id ?? workspaceId,
          access_level: access.accessLevel, can_read: true,
          can_write: access.accessLevel >= 30 && !access.page?.is_locked, can_comment: false, can_share: false,
        }), origin);
      }
      const query = type === 1 ? 'SELECT 1 FROM hambaft_core.database_collaborations WHERE workspace_id=$1 AND database_id=$2'
        : type === 4 ? 'SELECT 1 FROM hambaft_core.database_row_collaborations WHERE workspace_id=$1 AND row_id=$2 AND database_id=$3'
        : access.rowId ? 'SELECT 1 FROM hambaft_core.database_row_documents WHERE workspace_id=$1 AND document_id=$2 AND database_id=$3'
        : 'SELECT 1 FROM hambaft_core.page_documents WHERE workspace_id=$1 AND view_id=$2';
      const stored = await pool.query(query, type === 4 || access.rowId ? [workspaceId, objectId, access.databaseId] : [workspaceId, objectId]);
      if (stored.rowCount) return sendJson(response, 200, success({ exists: true }), origin);
    }
    if (operation === 'collab-exists') return sendJson(response, 200, success({ exists: false }), origin);
    return sendJson(response, 404, failure('VIEW_NOT_FOUND', localeName(request, 'صفحه پیدا نشد.', 'Page not found.')), origin);
  }

  const rowDocumentExistsMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/collab\/([0-9a-f-]{36})\/row-document-collab-exists$/i.exec(path);
  if (request.method === 'GET' && rowDocumentExistsMatch) {
    const [, workspaceId, rowId] = rowDocumentExistsMatch;
    const access = await requireDatabaseRow(user.auth_subject, workspaceId, rowId);
    if (!access) return sendJson(response, 404, failure('DATABASE_ROW_NOT_FOUND', 'The database row is not available.'), origin);
    const { rows } = await pool.query(
      `SELECT 1 FROM hambaft_core.database_row_documents
        WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
      [workspaceId, access.databaseId, rowId]
    );
    return sendJson(response, 200, success({ exists: Boolean(rows[0]) }), origin);
  }

  const databaseRowUpdatedMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database\/([0-9a-f-]{36})\/row\/updated$/i.exec(path);
  if (request.method === 'GET' && databaseRowUpdatedMatch) {
    const [, workspaceId, databaseId] = databaseRowUpdatedMatch;
    if (!await requireDatabase(user.auth_subject, workspaceId, databaseId)) {
      return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    }
    const rawAfter = url.searchParams.get('after');
    const after = rawAfter === null ? new Date(Date.now() - 60 * 60 * 1000) : new Date(rawAfter);
    const isRfc3339 = rawAfter === null || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(rawAfter);
    if (!isRfc3339 || !Number.isFinite(after.getTime())) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The after value must be a valid timestamp.'), origin);
    }
    const databaseCollab = await pool.query(
      `SELECT doc_state FROM hambaft_core.database_collaborations
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, databaseId]
    );
    if (!databaseCollab.rows[0]) {
      return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
    }
    const inlineRowIds = extractInlineDatabaseRowIds(databaseCollab.rows[0].doc_state);
    if (inlineRowIds.length === 0) return sendJson(response, 200, success([]), origin);
    const { rows } = await pool.query(
      `SELECT row_collab.row_id::text AS row_id, row_collab.updated_at
         FROM hambaft_core.database_row_collaborations row_collab
        WHERE row_collab.workspace_id = $1 AND row_collab.database_id = $2
          AND row_collab.updated_at > $3 AND row_collab.row_id = ANY($4::uuid[])
        ORDER BY row_collab.updated_at, row_collab.row_id`,
      [workspaceId, databaseId, after, inlineRowIds]
    );
    return sendJson(response, 200, success(rows.map((row) => ({
      row_id: row.row_id,
      updated_at: row.updated_at.toISOString(),
    }))), origin);
  }

  const databaseRowListMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/database\/([0-9a-f-]{36})\/row$/i.exec(path);
  if (request.method === 'GET' && databaseRowListMatch) {
    const [, workspaceId, databaseId] = databaseRowListMatch;
    if (!await requireDatabase(user.auth_subject, workspaceId, databaseId)) {
      return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    }
    const { rows } = await pool.query(
      `SELECT doc_state FROM hambaft_core.database_collaborations
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, databaseId]
    );
    if (!rows[0]) return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
    return sendJson(response, 200, success(extractInlineDatabaseRowIds(rows[0].doc_state).map((id) => ({ id }))), origin);
  }

  if ((request.method === 'POST' || request.method === 'PUT') && databaseRowListMatch) {
    const workspaceId = databaseRowListMatch[1].toLowerCase();
    const databaseId = databaseRowListMatch[2].toLowerCase();
    const access = await requireDatabase(user.auth_subject, workspaceId, databaseId);
    if (!access) return sendJson(response, 404, failure('DATABASE_NOT_FOUND', localeName(request, 'پایگاه داده در دسترس نیست.', 'Database not found.')), origin);
    if (access.accessLevel < 30) return sendJson(response, 403, failure('READ_ONLY', localeName(request, 'اجازهٔ ویرایش این پایگاه داده را ندارید.', 'The current user cannot edit this database.')), origin);
    if (!access.page) return sendJson(response, 501, failure('DATABASE_MUTATION_NOT_IMPLEMENTED', localeName(request, 'ویرایش این نوع پایگاه داده هنوز پشتیبانی نمی‌شود.', 'Mutations for this database type are not available yet.')), origin);

    let input;
    try { input = validateLegacyRowRequest(await readJson(request)); }
    catch (error) {
      if (error instanceof DatabaseMutationError) return sendJson(response, error.status, databaseMutationFailure(request, error), origin);
      throw error;
    }
    if (request.method === 'PUT' && input.pre_hash === undefined) {
      const error = new DatabaseMutationError(400, 'INVALID_REQUEST', 'pre_hash is required for a row upsert.');
      return sendJson(response, error.status, databaseMutationFailure(request, error), origin);
    }
    const rowId = request.method === 'POST'
      ? randomUUID()
      : legacyUpsertRowId(workspaceId, databaseId, input.pre_hash);
    const client = await pool.connect();
    let databaseDoc;
    let rowDoc;
    try {
      await client.query('BEGIN');
      await lockWritableWorkspaceMembership(client, workspaceId, user.auth_subject);
      const { rows: databaseRows } = await client.query(
        `SELECT doc_state FROM hambaft_core.database_collaborations
          WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
        [workspaceId, databaseId]
      );
      if (!databaseRows[0]) throw new DatabaseMutationError(404, 'DATABASE_COLLAB_NOT_FOUND', 'Database content not found.');
      let cells;
      try { cells = mapLegacyCellsToFieldIds(databaseRows[0].doc_state, input.cells); }
      catch (error) {
        if (error instanceof DatabaseMutationError) throw error;
        throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', 'Database fields are not available.');
      }

      databaseDoc = new Y.Doc({ guid: databaseId });
      let sourceViewId;
      try {
        Y.applyUpdate(databaseDoc, databaseRows[0].doc_state);
        const database = databaseDoc.getMap('data').get('database');
        const views = database instanceof Y.Map ? database.get('views') : undefined;
        const writableView = await lockDatabaseViewForMutation(
          client,
          access.workspace,
          workspaceId,
          databaseId,
          views instanceof Y.Map ? [...views.keys()] : []
        );
        sourceViewId = writableView.view_id;
      } catch (error) {
        if (error instanceof DatabaseMutationError) throw error;
        throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', 'Database state is not available.');
      }
      const { rows: existingRows } = await client.query(
        `SELECT doc_state FROM hambaft_core.database_row_collaborations
          WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 FOR UPDATE`,
        [workspaceId, databaseId, rowId]
      );
      if (existingRows[0]) {
        rowDoc = new Y.Doc({ guid: rowId });
        try {
          Y.applyUpdate(rowDoc, existingRows[0].doc_state);
          assertDatabaseRowIdentity(existingRows[0].doc_state, rowId, databaseId);
          const row = rowDoc.getMap('data').get('data');
          if (!(row instanceof Y.Map)) throw new Error('row data is missing');
          let rowCells = row.get('cells');
          if (!(rowCells instanceof Y.Map)) {
            rowCells = new Y.Map();
            row.set('cells', rowCells);
          }
          for (const [fieldId, cellValue] of Object.entries(cells)) {
            let cell = rowCells.get(fieldId);
            if (!(cell instanceof Y.Map)) {
              cell = new Y.Map();
              rowCells.set(fieldId, cell);
            }
            cell.set('data', cellValue.data);
          }
          row.set('last_modified', String(Math.floor(Date.now() / 1000)));
        } catch (error) {
          if (error instanceof DatabaseMutationError) throw error;
          throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', 'The existing row state is not available.');
        }
      } else {
        rowDoc = createDefaultRowCollaboration({
          row_id: rowId,
          cells,
          height: 60,
          visibility: true,
          presentation: { icon_url: null, cover: null },
        }, databaseId);
        try {
          appendDefaultRowToDatabase(databaseDoc, {
            schema_version: 'v1',
            request_id: randomUUID(),
            row_id: rowId,
            database_restore_id: emptyRestoreId(),
            source_view_id: sourceViewId,
            cells,
            height: 60,
            visibility: true,
            presentation: { icon_url: null, cover: null },
            position: { kind: 'end' },
          }, databaseId);
        } catch (error) {
          if (error instanceof DatabaseMutationError) throw error;
          if (Number.isInteger(error?.status) && typeof error?.code === 'string') {
            throw new DatabaseMutationError(error.status, error.code, error.message);
          }
          throw new DatabaseMutationError(409, 'DATABASE_MUTATION_CONFLICT', 'The database view could not accept this row.');
        }
        await client.query(
          `UPDATE hambaft_core.database_collaborations
              SET doc_state = $3, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2`,
          [workspaceId, databaseId, Buffer.from(Y.encodeStateAsUpdate(databaseDoc))]
        );
        await syncDatabaseRowIndex(client, workspaceId, databaseId, Buffer.from(Y.encodeStateAsUpdate(databaseDoc)));
        await client.query(
          `INSERT INTO hambaft_core.database_row_collaborations
             (workspace_id, database_id, row_id, doc_state)
           VALUES ($1, $2, $3, $4)`,
          [workspaceId, databaseId, rowId, Buffer.from(Y.encodeStateAsUpdate(rowDoc))]
        );
      }

      if (existingRows[0]) {
        await client.query(
          `UPDATE hambaft_core.database_row_collaborations
              SET doc_state = $4, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
          [workspaceId, databaseId, rowId, Buffer.from(Y.encodeStateAsUpdate(rowDoc))]
        );
      }
      await client.query(
        'SELECT pg_notify($1, $2)',
        ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: rowId, collab_type: 4 })]
      );
      if (!existingRows[0]) {
        await client.query(
          'SELECT pg_notify($1, $2)',
          ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: databaseId, collab_type: 1 })]
        );
      }
      await client.query('COMMIT');
      return sendJson(response, 200, success(rowId), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof DatabaseMutationError) return sendJson(response, error.status, databaseMutationFailure(request, error), origin);
      throw error;
    } finally {
      databaseDoc?.destroy();
      rowDoc?.destroy();
      client.release();
    }
  }

  const defaultRowCreationMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/v2\/database\/([0-9a-f-]{36})\/row\/default$/i.exec(path);
  if (request.method === 'POST' && defaultRowCreationMatch) {
    const workspaceId = defaultRowCreationMatch[1].toLowerCase();
    const databaseId = defaultRowCreationMatch[2].toLowerCase();
    const access = await requireDatabase(user.auth_subject, workspaceId, databaseId);
    if (!access) return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    if (access.accessLevel < 30) return sendJson(response, 403, failure('READ_ONLY', 'The current user cannot edit this database.'), origin);

    const body = validateDefaultRowRequest(await readJson(request, { maxBytes: 1024 * 1024 }));
    const sourceAccess = await requirePage(user.auth_subject, workspaceId, body.source_view_id);
    if (!sourceAccess || sourceAccess.page?.extra?.database_id !== databaseId) {
      return sendJson(response, 404, failure('DATABASE_VIEW_NOT_FOUND', 'The selected database view is not available.'), origin);
    }
    if (sourceAccess.accessLevel < 30) return sendJson(response, 403, failure('READ_ONLY', 'The current user cannot edit this database view.'), origin);

    const client = await pool.connect();
    let databaseDoc;
    let rowDoc;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT doc_state, collab_version
           FROM hambaft_core.database_collaborations
          WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
        [workspaceId, databaseId]
      );
      if (!rows[0]) {
        await client.query('ROLLBACK');
        return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
      }

      const requestJson = JSON.stringify(body);
      const insertedRequest = await client.query(
        `INSERT INTO hambaft_core.database_row_creation_requests
           (workspace_id, database_id, request_id, row_id, user_id, request_body)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (workspace_id, database_id, request_id) DO NOTHING
         RETURNING request_id`,
        [workspaceId, databaseId, body.request_id, body.row_id, user.auth_subject, requestJson]
      );
      if (!insertedRequest.rows[0]) {
        const replay = await client.query(
          `SELECT request_body = $4::jsonb AS same_request, user_id = $5::uuid AS same_user, receipt
             FROM hambaft_core.database_row_creation_requests
            WHERE workspace_id = $1 AND database_id = $2 AND request_id = $3
            FOR UPDATE`,
          [workspaceId, databaseId, body.request_id, requestJson, user.auth_subject]
        );
        const stored = replay.rows[0];
        if (!stored?.same_request || !stored.same_user || !stored.receipt) {
          throw Object.assign(new Error('This request id was used for a different or incomplete operation.'), {
            status: 409,
            code: 'ROW_CREATION_CONFLICT',
          });
        }
        await client.query('COMMIT');
        return sendJson(response, 200, success({ ...stored.receipt, outcome: 'already_applied' }), origin);
      }

      const existingRow = await client.query(
        `SELECT 1 FROM hambaft_core.database_collaboration_rows
          WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
        [workspaceId, databaseId, body.row_id]
      );
      if (existingRow.rows[0]) {
        throw Object.assign(new Error('This row id already exists in the database.'), { status: 409, code: 'ROW_CREATION_CONFLICT' });
      }

      if (body.database_restore_id !== emptyRestoreId()) {
        throw Object.assign(new Error('Database restore generations are not supported by this backend yet.'), {
          status: 409,
          code: 'DATABASE_RESTORE_UNSUPPORTED',
        });
      }
      const sourcePage = await client.query(
        `SELECT extra, is_locked
           FROM hambaft_core.pages
          WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL
          FOR UPDATE`,
        [workspaceId, body.source_view_id]
      );
      if (!sourcePage.rows[0] || sourcePage.rows[0].extra?.database_id !== databaseId) {
        throw Object.assign(new Error('The selected database view is not available.'), { status: 404, code: 'DATABASE_VIEW_NOT_FOUND' });
      }
      if (sourcePage.rows[0].is_locked) {
        throw Object.assign(new Error('This database view is locked.'), { status: 423, code: 'PAGE_LOCKED' });
      }

      databaseDoc = new Y.Doc({ guid: databaseId });
      try {
        Y.applyUpdate(databaseDoc, rows[0].doc_state);
        if (databaseDoc.store.pendingStructs || databaseDoc.store.pendingDs) throw new Error('incomplete Yjs database state');
      } catch {
        throw Object.assign(new Error('The database state could not be read safely.'), { status: 409, code: 'DATABASE_STATE_INVALID' });
      }
      const beforeVector = Y.encodeStateVector(databaseDoc);
      appendDefaultRowToDatabase(databaseDoc, body, databaseId);
      rowDoc = createDefaultRowCollaboration(body, databaseId);
      const databaseUpdate = Y.encodeStateAsUpdate(databaseDoc, beforeVector);
      const rowState = Y.encodeStateAsUpdate(rowDoc);
      const updateBatchId = randomUUID();
      const receipt = {
        request_id: body.request_id,
        outcome: 'applied',
        result: {
          row_id: body.row_id,
          database_id: databaseId,
          database_restore_id: body.database_restore_id,
          database_version: rows[0].collab_version,
          database_update_v1: Buffer.from(databaseUpdate).toString('base64'),
          update_batch_id: updateBatchId,
        },
        activation: { row_encoded_collab_v1: encodeCreatedRowCollaboration(rowDoc) },
      };

      await client.query(
        `UPDATE hambaft_core.database_collaborations
            SET doc_state = $3, revision = revision + 1, updated_at = now()
          WHERE workspace_id = $1 AND database_id = $2`,
        [workspaceId, databaseId, Buffer.from(Y.encodeStateAsUpdate(databaseDoc))]
      );
      await syncDatabaseRowIndex(client, workspaceId, databaseId, Buffer.from(Y.encodeStateAsUpdate(databaseDoc)));
      await client.query(
        `INSERT INTO hambaft_core.database_row_collaborations
           (workspace_id, database_id, row_id, doc_state)
         VALUES ($1, $2, $3, $4)`,
        [workspaceId, databaseId, body.row_id, Buffer.from(rowState)]
      );
      await client.query(
        `UPDATE hambaft_core.database_row_creation_requests SET receipt = $5::jsonb
          WHERE workspace_id = $1 AND database_id = $2 AND request_id = $3 AND user_id = $4`,
        [workspaceId, databaseId, body.request_id, user.auth_subject, JSON.stringify(receipt)]
      );
      await client.query(
        'SELECT pg_notify($1, $2)',
        ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: databaseId, collab_type: 1 })]
      );
      await client.query(
        'SELECT pg_notify($1, $2)',
        ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: body.row_id, collab_type: 4 })]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success(receipt), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      databaseDoc?.destroy();
      rowDoc?.destroy();
      client.release();
    }
  }

  const workspaceInviteMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/invite$/i.exec(path);
  if (request.method === 'POST' && workspaceInviteMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceInviteMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can invite people.'), origin);
    if (!authHandler.mailerConfigured) {
      return sendJson(response, 503, failure(1059, 'Invitation email delivery is not configured.'), origin);
    }
    let webOrigin = process.env.HAF_WEB_BASE_URL?.trim() || origin;
    try {
      webOrigin = new URL(webOrigin).origin;
    } catch {
      webOrigin = '';
    }
    if (!webOrigin || !allowedOrigins.has(webOrigin)) {
      return sendJson(response, 503, failure(1054, 'The invitation web address is not configured.'), origin);
    }
    try {
      await rateLimit(pool, request, 'workspace-invite', `${workspace.workspace_id}:${user.auth_subject}`, 10);
    } catch (error) {
      if (error?.status !== 429) throw error;
      return sendJson(response, 429, failure(429, 'Too many invitations. Try again later.'), origin);
    }
    const body = await readJson(request, { allowArray: true });
    if (!Array.isArray(body) || body.length < 1 || body.length > 50) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Invite between 1 and 50 email addresses.'), origin);
    }
    const invites = new Map();
    for (const item of body) {
      const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
      const role = item?.role ?? 'Member';
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['Member', 'Guest'].includes(role)) {
        return sendJson(response, 400, failure('INVALID_REQUEST', 'Each invite needs a valid email address and role.'), origin);
      }
      invites.set(email, { email, role });
    }

    const client = await pool.connect();
    const createdInvites = [];
    try {
      await client.query('BEGIN');
      await client.query('SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE', [workspace.workspace_id]);
      for (const invite of invites.values()) {
        const { rows: existingMembers } = await client.query(
          `SELECT member.user_id FROM hambaft_core.workspace_members member
             JOIN hambaft_core.users person ON person.auth_subject = member.user_id
            WHERE member.workspace_id = $1 AND lower(person.email) = $2`,
          [workspace.workspace_id, invite.email]
        );
        if (existingMembers[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 409, failure(-3, 'This person is already a workspace member.'), origin);
        }
        await client.query(
          `UPDATE hambaft_core.workspace_invitations
              SET status = 'Expired'
            WHERE workspace_id = $1 AND lower(invitee_email) = $2
              AND status = 'Pending' AND expires_at <= now()`,
          [workspace.workspace_id, invite.email]
        );
        const { rows } = await client.query(
          `INSERT INTO hambaft_core.workspace_invitations
             (invite_id, workspace_id, inviter_user_id, invitee_email, role, expires_at)
           VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')
           ON CONFLICT (workspace_id, (lower(invitee_email))) WHERE status = 'Pending'
           DO UPDATE SET inviter_user_id = EXCLUDED.inviter_user_id,
                         role = EXCLUDED.role,
                         expires_at = EXCLUDED.expires_at
           RETURNING invite_id`,
          [randomUUID(), workspace.workspace_id, user.auth_subject, invite.email, invite.role]
        );
        createdInvites.push({ invite_id: rows[0].invite_id, ...invite });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const failedInvites = [];
    for (const invite of createdInvites) {
      const inviteUrl = new URL('/accept-invitation', webOrigin);
      inviteUrl.searchParams.set('invited_id', invite.invite_id);
      try {
        await authHandler.sendWorkspaceInvitation({
          to: invite.email,
          workspaceName: workspace.workspace_name,
          inviterName: user.name,
          inviteUrl: inviteUrl.toString(),
        });
      } catch {
        failedInvites.push(invite.invite_id);
        await pool.query(
          `UPDATE hambaft_core.workspace_invitations SET status = 'Revoked'
            WHERE invite_id = $1 AND status = 'Pending'`,
          [invite.invite_id]
        );
      }
    }
    if (failedInvites.length) {
      return sendJson(response, 503, failure(1059, 'One or more invitation emails could not be sent.'), origin);
    }
    return sendJson(response, 200, success(null), origin);
  }

  const getInvitationMatch = /^\/api\/workspace\/invite\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'GET' && getInvitationMatch) {
    const { rows } = await pool.query(
      `SELECT invitation.invite_id, invitation.workspace_id, invitation.invitee_email,
              invitation.status, invitation.expires_at, workspace.workspace_name, workspace.icon AS workspace_icon,
              inviter.email AS inviter_email, inviter.name AS inviter_name, inviter.avatar_url AS inviter_icon,
              (SELECT count(*)::integer FROM hambaft_core.workspace_members member
                WHERE member.workspace_id = workspace.workspace_id) AS member_count
         FROM hambaft_core.workspace_invitations invitation
         JOIN hambaft_core.workspaces workspace ON workspace.workspace_id = invitation.workspace_id
         JOIN hambaft_core.users inviter ON inviter.auth_subject = invitation.inviter_user_id
        WHERE invitation.invite_id = $1`,
      [getInvitationMatch[1]]
    );
    const invitation = rows[0];
    if (!invitation || ['Revoked', 'Expired'].includes(invitation.status) ||
        (invitation.status === 'Pending' && invitation.expires_at <= new Date())) {
      return sendJson(response, 400, failure(1068, 'This invitation is invalid or expired.'), origin);
    }
    if (invitation.invitee_email !== user.email.toLowerCase()) {
      return sendJson(response, 403, failure(1041, 'Sign in with the email address that received this invitation.'), origin);
    }
    return sendJson(response, 200, success({
      invite_id: invitation.invite_id,
      workspace_id: invitation.workspace_id,
      workspace_name: invitation.workspace_name,
      inviter_email: invitation.inviter_email,
      inviter_name: invitation.inviter_name,
      inviter_icon: invitation.inviter_icon ?? '',
      workspace_icon: invitation.workspace_icon ?? '',
      member_count: invitation.member_count,
      status: invitation.status,
    }), origin);
  }

  const acceptInvitationMatch = /^\/api\/workspace\/accept-invite\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'POST' && acceptInvitationMatch) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT invitation.invite_id, invitation.workspace_id, invitation.invitee_email,
                invitation.role, invitation.status, invitation.expires_at,
                workspace.workspace_name, workspace.owner_user_id
           FROM hambaft_core.workspace_invitations invitation
           JOIN hambaft_core.workspaces workspace ON workspace.workspace_id = invitation.workspace_id
          WHERE invitation.invite_id = $1
          FOR UPDATE OF invitation`,
        [acceptInvitationMatch[1]]
      );
      const invitation = rows[0];
      if (!invitation || ['Revoked', 'Expired'].includes(invitation.status)) {
        await client.query('ROLLBACK');
        return sendJson(response, 400, failure(1068, 'This invitation is invalid or expired.'), origin);
      }
      if (invitation.invitee_email !== user.email.toLowerCase()) {
        await client.query('ROLLBACK');
        return sendJson(response, 403, failure(1041, 'Sign in with the email address that received this invitation.'), origin);
      }
      if (invitation.status === 'Accepted') {
        const { rows: memberRows } = await client.query(
          'SELECT 1 FROM hambaft_core.workspace_members WHERE workspace_id = $1 AND user_id = $2',
          [invitation.workspace_id, user.auth_subject]
        );
        if (memberRows[0]) {
          await client.query('COMMIT');
          return sendJson(response, 200, success(null), origin);
        }
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure(1068, 'This invitation has already been used.'), origin);
      }
      if (invitation.status === 'Pending' && invitation.expires_at <= new Date()) {
        await client.query(
          `UPDATE hambaft_core.workspace_invitations SET status = 'Expired' WHERE invite_id = $1`,
          [invitation.invite_id]
        );
        await client.query('COMMIT');
        return sendJson(response, 400, failure(1068, 'This invitation is invalid or expired.'), origin);
      }
      if (invitation.owner_user_id === user.auth_subject) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure(-3, 'The workspace owner is already a member.'), origin);
      }
      await client.query(
        `INSERT INTO hambaft_core.workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
         WHERE hambaft_core.workspace_members.role <> 'Owner'`,
        [invitation.workspace_id, user.auth_subject, invitation.role]
      );
      await client.query(
        `INSERT INTO hambaft_core.workspace_member_profiles (workspace_id, user_id, name, avatar_url)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace_id, user_id) DO NOTHING`,
        [invitation.workspace_id, user.auth_subject, user.name || user.email.split('@')[0], user.avatar_url]
      );
      await client.query(
        `UPDATE hambaft_core.workspace_invitations
            SET status = 'Accepted', accepted_at = COALESCE(accepted_at, now())
          WHERE invite_id = $1`,
        [invitation.invite_id]
      );
      await client.query('UPDATE hambaft_core.users SET latest_workspace_id = $2 WHERE auth_subject = $1', [user.auth_subject, invitation.workspace_id]);
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  if (request.method === 'POST' && path === '/api/workspace') {
    const body = await readJson(request);
    const name = typeof body.workspace_name === 'string' ? body.workspace_name.trim() : '';
    if (name.length < 1 || name.length > 120) {
      return sendJson(response, 400, failure('INVALID_WORKSPACE_NAME', 'Workspace name must contain 1 to 120 characters.'), origin);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const workspaceId = await createWorkspace(client, user, name);
      await client.query('UPDATE hambaft_core.users SET latest_workspace_id = $2 WHERE auth_subject = $1', [user.auth_subject, workspaceId]);
      await client.query('COMMIT');
      return sendJson(response, 200, success({ workspace_id: workspaceId }), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  if (request.method === 'PATCH' && path === '/api/workspace') {
    const body = await readJson(request);
    const workspaceId = typeof body.workspace_id === 'string' ? body.workspace_id : '';
    const name = typeof body.workspace_name === 'string' ? body.workspace_name.trim() : '';
    if (!workspaceId || name.length < 1 || name.length > 120) {
      return sendJson(response, 400, failure('INVALID_WORKSPACE', 'A workspace id and a name from 1 to 120 characters are required.'), origin);
    }
    const result = await pool.query(
      `UPDATE hambaft_core.workspaces w SET workspace_name = $3, updated_at = now()
        WHERE w.workspace_id = $1 AND w.owner_user_id = $2`,
      [workspaceId, user.auth_subject, name]
    );
    if (!result.rowCount) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    return sendJson(response, 200, success(null), origin);
  }

  const workspaceDeleteMatch = /^\/api\/workspace\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'DELETE' && workspaceDeleteMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceDeleteMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can delete a workspace.'), origin);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE hambaft_core.users SET latest_workspace_id = NULL WHERE latest_workspace_id = $1', [workspace.workspace_id]);
      await client.query('DELETE FROM hambaft_core.workspaces WHERE workspace_id = $1 AND owner_user_id = $2', [workspace.workspace_id, user.auth_subject]);
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const workspaceLeaveMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/leave$/i.exec(path);
  if (request.method === 'POST' && workspaceLeaveMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceLeaveMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role === 'Owner') return sendJson(response, 409, failure('OWNER_CANNOT_LEAVE', 'The workspace owner cannot leave without transferring ownership.'), origin);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'DELETE FROM hambaft_core.workspace_members WHERE workspace_id = $1 AND user_id = $2 AND role <> \'Owner\'',
        [workspace.workspace_id, user.auth_subject]
      );
      await client.query(
        `UPDATE hambaft_core.users user_row
            SET latest_workspace_id = NULL
          WHERE user_row.auth_subject = $1 AND user_row.latest_workspace_id = $2`,
        [user.auth_subject, workspace.workspace_id]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const workspaceMembersMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/member$/i.exec(path);
  if (workspaceMembersMatch && request.method === 'GET') {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceMembersMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const members = await workspacePeople(workspace.workspace_id);
    const responseMembers = members.map((member) => ({
      uid: member.uid,
      name: member.name,
      email: member.email,
      avatar_url: member.avatar_url ?? '',
      role: member.role,
      joined_at: member.joined_at.toISOString(),
      is_pending_invitation: false,
    }));
    if (workspace.role === 'Owner' && url.searchParams.get('include_pending') === 'true') {
      const { rows: pendingInvites } = await pool.query(
        `SELECT invitee_email, role FROM hambaft_core.workspace_invitations
          WHERE workspace_id = $1 AND status = 'Pending' AND expires_at > now()
          ORDER BY created_at, invite_id`,
        [workspace.workspace_id]
      );
      responseMembers.push(...pendingInvites.map((invite) => ({
        name: invite.invitee_email,
        email: invite.invitee_email,
        avatar_url: '',
        role: invite.role,
        joined_at: null,
        is_pending_invitation: true,
      })));
    }
    return sendJson(response, 200, success(responseMembers), origin);
  }

  if (workspaceMembersMatch && request.method === 'DELETE') {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceMembersMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can remove members.'), origin);
    const body = await readJson(request, { allowArray: true });
    if (!Array.isArray(body) || body.length < 1 || body.length > 50 || body.some((email) => typeof email !== 'string')) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Provide between 1 and 50 email addresses.'), origin);
    }
    const emails = [...new Set(body.map((email) => email.trim().toLowerCase()))];
    if (emails.some((email) => email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Each email address must be valid.'), origin);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: ownerRows } = await client.query(
        'SELECT lower(email) AS email FROM hambaft_core.users WHERE auth_subject = $1',
        [workspace.owner_user_id]
      );
      if (emails.includes(ownerRows[0]?.email)) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('ACCESS_DENIED', 'The workspace owner cannot be removed.'), origin);
      }
      const { rows: targetUsers } = await client.query(
        'SELECT auth_subject FROM hambaft_core.users WHERE lower(email) = ANY($1::text[])',
        [emails]
      );
      if (targetUsers.length) {
        const userIds = targetUsers.map((target) => target.auth_subject);
        await client.query(
          `DELETE FROM hambaft_core.workspace_members
            WHERE workspace_id = $1 AND user_id = ANY($2::uuid[]) AND role <> 'Owner'`,
          [workspace.workspace_id, userIds]
        );
        await client.query(
          `UPDATE hambaft_core.users SET latest_workspace_id = NULL
            WHERE auth_subject = ANY($1::uuid[]) AND latest_workspace_id = $2`,
          [userIds, workspace.workspace_id]
        );
      }
      await client.query(
        `UPDATE hambaft_core.workspace_invitations SET status = 'Revoked'
          WHERE workspace_id = $1 AND lower(invitee_email) = ANY($2::text[]) AND status = 'Pending'`,
        [workspace.workspace_id, emails]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  if (workspaceMembersMatch && request.method === 'PUT') {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceMembersMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can add members.'), origin);
    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(response, 400, failure('INVALID_MEMBER', 'Member details are invalid.'), origin);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body.role;
    if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['Member', 'Guest'].includes(role)) {
      return sendJson(response, 400, failure('INVALID_MEMBER', 'A valid email and Member or Guest role are required.'), origin);
    }
    const { rows: targetRows } = await pool.query(
      `SELECT auth_subject, email, name, avatar_url
         FROM hambaft_core.users WHERE lower(email) = $1`,
      [email]
    );
    const target = targetRows[0];
    if (!target) return sendJson(response, 404, failure('USER_NOT_FOUND', 'This account has not registered yet.'), origin);
    if (target.auth_subject === workspace.owner_user_id && role !== 'Owner') {
      return sendJson(response, 409, failure('OWNER_ROLE_IMMUTABLE', 'Workspace ownership cannot be changed here.'), origin);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const membership = await client.query(
        `INSERT INTO hambaft_core.workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
         WHERE hambaft_core.workspace_members.role <> 'Owner'
         RETURNING role`,
        [workspace.workspace_id, target.auth_subject, role]
      );
      if (!membership.rowCount) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('OWNER_ROLE_IMMUTABLE', 'Workspace ownership cannot be changed here.'), origin);
      }
      await client.query(
        `INSERT INTO hambaft_core.workspace_member_profiles (workspace_id, user_id, name, avatar_url)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace_id, user_id) DO NOTHING`,
        [workspace.workspace_id, target.auth_subject, target.name || target.email.split('@')[0], target.avatar_url]
      );
      await client.query(
        `UPDATE hambaft_core.users
            SET latest_workspace_id = $2
          WHERE auth_subject = $1 AND latest_workspace_id IS NULL`,
        [target.auth_subject, workspace.workspace_id]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const mentionablePeopleMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/mentionable-person$/i.exec(path);
  if (request.method === 'GET' && mentionablePeopleMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, mentionablePeopleMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const persons = await workspacePeople(workspace.workspace_id);
    return sendJson(response, 200, success({ persons: persons.map(mentionablePerson) }), origin);
  }

  const workspaceProfileMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/workspace-profile$/i.exec(path);
  if (request.method === 'GET' && workspaceProfileMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceProfileMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const person = (await workspacePeople(workspace.workspace_id)).find((candidate) => candidate.user_id === user.auth_subject);
    if (!person) return sendJson(response, 404, failure('MEMBER_NOT_FOUND', 'Workspace member not found.'), origin);
    return sendJson(response, 200, success(mentionablePerson(person)), origin);
  }

  const updateMemberProfileMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/update-member-profile$/i.exec(path);
  if (request.method === 'PUT' && updateMemberProfileMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, updateMemberProfileMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 120) {
      return sendJson(response, 400, failure('INVALID_NAME', 'Name must contain 1 to 120 characters.'), origin);
    }
    const fields = ['avatar_url', 'cover_image_url', 'custom_image_url', 'description'];
    for (const field of fields) {
      const value = body[field];
      const maxLength = field === 'description' ? 2000 : 2048;
      if (Object.hasOwn(body, field) && value !== null && (typeof value !== 'string' || value.length > maxLength)) {
        return sendJson(response, 400, failure('INVALID_PROFILE_FIELD', `The ${field} field is invalid.`), origin);
      }
    }
    const result = await pool.query(
      `INSERT INTO hambaft_core.workspace_member_profiles
         (workspace_id, user_id, name, avatar_url, cover_image_url, custom_image_url, description)
       SELECT member.workspace_id, member.user_id, $3, $4, $5, $6, $7
         FROM hambaft_core.workspace_members member
        WHERE member.workspace_id = $1 AND member.user_id = $2
       ON CONFLICT (workspace_id, user_id) DO UPDATE
         SET name = EXCLUDED.name,
             avatar_url = EXCLUDED.avatar_url,
             cover_image_url = EXCLUDED.cover_image_url,
             custom_image_url = EXCLUDED.custom_image_url,
             description = EXCLUDED.description,
             updated_at = now()`,
      [
        workspace.workspace_id,
        user.auth_subject,
        name,
        body.avatar_url ?? null,
        body.cover_image_url ?? null,
        body.custom_image_url ?? null,
        body.description ?? null,
      ]
    );
    if (!result.rowCount) return sendJson(response, 404, failure('MEMBER_NOT_FOUND', 'Workspace member not found.'), origin);
    return sendJson(response, 200, success(null), origin);
  }

  const openMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/open$/i.exec(path);
  if (request.method === 'PUT' && openMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, openMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    await pool.query('UPDATE hambaft_core.users SET latest_workspace_id = $2 WHERE auth_subject = $1', [user.auth_subject, workspace.workspace_id]);
    return sendJson(response, 200, success(null), origin);
  }

  const spacesMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/spaces$/i.exec(path);
  if (request.method === 'GET' && spacesMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, spacesMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const spaces = (await listSpaces(workspace.workspace_id)).filter((space) => canAccessSpace(space, workspace.role));
    return sendJson(response, 200, success({ spaces: spaces.map((space) => ({
      space_id: space.space_id,
      name: space.name,
      permission: spacePermission(space),
      current_user_access_level: workspaceAccessLevel(workspace),
      explicit_member_count: 0,
      is_explicit_member: true,
      can_leave: workspace.role !== 'Owner',
    })) }), origin);
  }

  const structuredSpaceCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/spaces$/i.exec(path);
  if (request.method === 'POST' && structuredSpaceCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, structuredSpaceCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can create spaces.'), origin);
    const input = parseSpaceInput(await readJson(request));
    if (input.error) return sendJson(response, input.error.status, failure(input.error.code, input.error.message), origin);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE', [workspace.workspace_id]);
      const inserted = await insertSpace(client, workspace.workspace_id, input);
      if (!inserted) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'A different space already uses this identity.'), origin);
      }
      await client.query('COMMIT');
      return sendJson(response, 200, success({ view_id: input.viewId }), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const legacySpaceCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/space$/i.exec(path);
  if (request.method === 'POST' && legacySpaceCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, legacySpaceCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can create spaces.'), origin);
    const input = parseSpaceInput(await readJson(request));
    if (input.error) return sendJson(response, input.error.status, failure(input.error.code, input.error.message), origin);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE', [workspace.workspace_id]);
      const inserted = await insertSpace(client, workspace.workspace_id, input);
      if (!inserted) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'A different space already uses this identity.'), origin);
      }
      await client.query('COMMIT');
      return sendJson(response, 200, success({ view_id: input.viewId }), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const atomicSpaceCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/v2\/space$/i.exec(path);
  if (request.method === 'POST' && atomicSpaceCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, atomicSpaceCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can create spaces.'), origin);
    const body = await readJson(request);
    const input = parseSpaceInput(body);
    if (input.error) return sendJson(response, input.error.status, failure(input.error.code, input.error.message), origin);
    const initialPage = body.initial_page;
    if (!initialPage || typeof initialPage !== 'object' || Array.isArray(initialPage)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The initial page is invalid.'), origin);
    }
    if (Number(initialPage.layout) !== 0 || (initialPage.page_data !== undefined && initialPage.page_data !== null)) {
      return sendJson(response, 501, failure('ROUTE_NOT_IMPLEMENTED', 'Only a default document can be created with a space.'), origin);
    }
    const pageId = initialPage.view_id === undefined ? randomUUID() : initialPage.view_id;
    const pageName = typeof initialPage.name === 'string' ? initialPage.name.trim() : localeName(request, 'صفحهٔ بدون عنوان', 'Untitled');
    if (!isUuid(pageId) || pageId === input.viewId || pageName.length < 1 || pageName.length > 120 ||
        (initialPage.prev_view_id !== undefined && initialPage.prev_view_id !== null)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The initial document identity or name is invalid.'), origin);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE', [workspace.workspace_id]);
      const spaceInserted = await insertSpace(client, workspace.workspace_id, input);
      if (!spaceInserted) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'A different space already uses this identity.'), origin);
      }
      const { rows: pageRows } = await client.query(
        `SELECT view_id FROM hambaft_core.pages
          WHERE view_id = $1 AND workspace_id = $2 AND parent_view_id = $3 AND layout = 0 AND name = $4 AND deleted_at IS NULL`,
        [pageId, workspace.workspace_id, input.viewId, pageName]
      );
      if (pageRows[0]) {
        const { rows: documentRows } = await client.query(
          'SELECT 1 FROM hambaft_core.page_documents WHERE workspace_id = $1 AND view_id = $2',
          [workspace.workspace_id, pageId]
        );
        if (!documentRows[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'The initial document is incomplete.'), origin);
        }
        await client.query('COMMIT');
        return sendJson(response, 200, success({ space: { view_id: input.viewId }, page: { view_id: pageId } }), origin);
      }
      const { rows: pageCollision } = await client.query('SELECT 1 FROM hambaft_core.pages WHERE view_id = $1', [pageId]);
      const { rows: spaceCollision } = await client.query('SELECT 1 FROM hambaft_core.spaces WHERE space_id = $1', [pageId]);
      if (pageCollision[0] || spaceCollision[0]) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'A different resource already uses the initial document identity.'), origin);
      }
      await client.query(
        `INSERT INTO hambaft_core.pages
           (view_id, workspace_id, parent_view_id, layout, name, created_by, last_edited_by)
         VALUES ($1, $2, $3, 0, $4, $5, $5)`,
        [pageId, workspace.workspace_id, input.viewId, pageName, user.auth_subject]
      );
      await client.query(
        `INSERT INTO hambaft_core.page_documents (workspace_id, view_id, doc_state)
         VALUES ($1, $2, $3)`,
        [workspace.workspace_id, pageId, createInitialDocumentState(pageId)]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success({ space: { view_id: input.viewId }, page: { view_id: pageId } }), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const spaceUpdateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/space\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'PATCH' && spaceUpdateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, spaceUpdateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can update spaces.'), origin);
    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(response, 400, failure('INVALID_SPACE', 'Space details are invalid.'), origin);
    }
    const { rows } = await pool.query(
      `SELECT space_id, name, icon, icon_color, visibility, permission_settings
         FROM hambaft_core.spaces WHERE space_id = $1 AND workspace_id = $2`,
      [spaceUpdateMatch[2], workspace.workspace_id]
    );
    const current = rows[0];
    if (!current) return sendJson(response, 404, failure('SPACE_NOT_FOUND', 'Space not found.'), origin);
    const name = body.name === undefined ? current.name : typeof body.name === 'string' ? body.name.trim() : '';
    const icon = body.space_icon === undefined ? current.icon : body.space_icon;
    const iconColor = body.space_icon_color === undefined ? current.icon_color : body.space_icon_color;
    if (name.length < 1 || name.length > 120 || typeof icon !== 'string' || icon.length > 2048 ||
        typeof iconColor !== 'string' || iconColor.length > 128) {
      return sendJson(response, 400, failure('INVALID_SPACE', 'Space name or icon is invalid.'), origin);
    }
    let visibility = current.visibility;
    let permissionSettings = current.permission_settings ?? defaultSpacePermissionSettings();
    if (body.permission !== undefined || body.space_permission !== undefined) {
      const permission = normalizeSpacePermission({
        ...body,
        ...(body.permission === undefined && body.space_permission === undefined
          ? { space_permission: current.visibility === 'public' ? 0 : 1 }
          : {}),
      });
      if (permission.error) return sendJson(response, permission.error.status, failure(permission.error.code, permission.error.message), origin);
      visibility = permission.visibility;
      permissionSettings = body.permission === undefined
        ? permissionSettings
        : permission.permissionSettings;
    }
    const updated = await pool.query(
      `UPDATE hambaft_core.spaces
          SET name = $3, icon = $4, icon_color = $5, visibility = $6, permission_settings = $7::jsonb
        WHERE space_id = $1 AND workspace_id = $2`,
      [spaceUpdateMatch[2], workspace.workspace_id, name, icon, iconColor, visibility, JSON.stringify(permissionSettings)]
    );
    if (!updated.rowCount) return sendJson(response, 404, failure('SPACE_NOT_FOUND', 'Space not found.'), origin);
    return sendJson(response, 200, success(null), origin);
  }

  const viewsMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/views$/i.exec(path);
  if (viewsMatch && (request.method === 'GET' || request.method === 'POST')) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, viewsMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const body = request.method === 'POST' ? await readJson(request) : {};
    const rawIds = request.method === 'POST' ? body.view_ids : url.searchParams.get('view_ids')?.split(',');
    const viewIds = Array.isArray(rawIds) ? [...new Set(rawIds.filter((id) => typeof id === 'string'))] : [];
    if (viewIds.length > 100 || viewIds.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The requested view list is invalid.'), origin);
    }
    const rawDepth = request.method === 'POST' ? body.depth : url.searchParams.get('depth');
    const depth = rawDepth === undefined || rawDepth === null ? 2 : Number(rawDepth);
    if (!Number.isInteger(depth) || depth < 0 || depth > 10) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'View depth must be between 0 and 10.'), origin);
    }
    const views = [];
    for (const viewId of viewIds) {
      const view = await getWorkspaceView(workspace, user.auth_subject, viewId, depth);
      if (view) views.push(view);
    }
    return sendJson(response, 200, success({ views }), origin);
  }

  const folderMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/view\/([0-9a-f-]{36})(?:\/navigation)?$/i.exec(path);
  if (request.method === 'GET' && folderMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, folderMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const rawDepth = url.searchParams.get('depth');
    const depth = rawDepth === null ? 6 : Number(rawDepth);
    if (!Number.isInteger(depth) || depth < 0 || depth > 50) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'View depth must be between 0 and 50.'), origin);
    }
    const view = await getWorkspaceView(workspace, user.auth_subject, folderMatch[2], depth);
    if (!view) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Workspace view not found.'), origin);
    return sendJson(response, 200, success(view), origin);
  }

  const favoritesMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/favorite$/i.exec(path);
  if (request.method === 'GET' && favoritesMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, favoritesMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const { rows } = await pool.query(
      `SELECT view_id FROM hambaft_core.page_favorites
        WHERE workspace_id = $1 AND user_id = $2
        ORDER BY created_at DESC, view_id`,
      [workspace.workspace_id, user.auth_subject]
    );
    const views = [];
    for (const row of rows) {
      const view = await getWorkspaceView(workspace, user.auth_subject, row.view_id, 0);
      if (view) views.push(view);
    }
    return sendJson(response, 200, success({ views }), origin);
  }

  const recentViewsMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/recent$/i.exec(path);
  if (request.method === 'GET' && recentViewsMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, recentViewsMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const { rows } = await pool.query(
      `SELECT view_id FROM hambaft_core.page_recent_views
        WHERE workspace_id = $1 AND user_id = $2
        ORDER BY accessed_at DESC, view_id
        LIMIT 100`,
      [workspace.workspace_id, user.auth_subject]
    );
    const views = [];
    for (const row of rows) {
      const view = await getWorkspaceView(workspace, user.auth_subject, row.view_id, 0);
      if (view) views.push(view);
    }
    return sendJson(response, 200, success({ views }), origin);
  }

  const addRecentViewsMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/add-recent-pages$/i.exec(path);
  if (request.method === 'POST' && addRecentViewsMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, addRecentViewsMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const body = await readJson(request);
    const viewIds = body.recent_view_ids;
    if (!Array.isArray(viewIds) || viewIds.length > 100 || viewIds.some((viewId) => !isUuid(viewId))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'recent_view_ids must be an array of up to 100 view IDs.'), origin);
    }
    const uniqueViewIds = [...new Set(viewIds)];
    for (const viewId of uniqueViewIds) {
      const view = await getWorkspaceView(workspace, user.auth_subject, viewId, 0);
      if (!view) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Workspace view not found.'), origin);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const viewId of uniqueViewIds) {
        await client.query(
        `INSERT INTO hambaft_core.page_recent_views (user_id, workspace_id, view_id, accessed_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (user_id, workspace_id, view_id) DO UPDATE SET accessed_at = EXCLUDED.accessed_at`,
          [user.auth_subject, workspace.workspace_id, viewId]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return sendJson(response, 200, success(null), origin);
  }

  const atomicDocumentCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/v2\/page-view\/document\/default$/i.exec(path);
  if (request.method === 'POST' && atomicDocumentCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, atomicDocumentCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot create pages.'), origin);
    const body = await readJson(request);
    const position = body.position;
    const icon = body.icon;
    const extra = body.extra;
    if (body.schema_version !== 'v1' || !isUuid(body.request_id) || !isUuid(body.view_id) || !isUuid(body.parent_view_id) ||
        typeof body.name !== 'string' || body.name.length > 120 ||
        (position !== undefined && (!position || typeof position !== 'object' || Array.isArray(position) ||
          !['start', 'end', 'index', 'after'].includes(position.kind) ||
          (position.kind === 'index' && (!Number.isInteger(position.index) || position.index < 0)) ||
          (position.kind === 'after' && !isUuid(position.view_id)))) ||
        (icon !== undefined && icon !== null && (!icon || typeof icon !== 'object' || Array.isArray(icon) ||
          !Number.isInteger(icon.ty) || ![0, 1, 2].includes(icon.ty) || typeof icon.value !== 'string' || icon.value.length > 2048)) ||
        (extra !== undefined && extra !== null && (!extra || typeof extra !== 'object' || Array.isArray(extra))) ||
        (body.is_favorite !== undefined && typeof body.is_favorite !== 'boolean')) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The document creation request is invalid.'), origin);
    }
    if (!await parentIsVisible(workspace, user.auth_subject, body.parent_view_id)) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The parent view is not available.'), origin);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize placement changes for one workspace. The request journal and
      // page writes commit together, so retries cannot leave an orphan document.
      await client.query(
        'SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE',
        [workspace.workspace_id]
      );
      const receipt = await createAtomicDocument(client, {
        workspaceId: workspace.workspace_id,
        userId: user.auth_subject,
        request: body,
      });
      await client.query('COMMIT');
      return sendJson(response, 200, success(receipt), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AtomicDocumentError) {
        return sendJson(response, 409, failure(error.code, error.message), origin);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  const atomicDatabaseCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/v2\/page-view\/database\/default$/i.exec(path);
  if (request.method === 'POST' && atomicDatabaseCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, atomicDatabaseCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot create databases.'), origin);
    const body = validateDefaultDatabaseRequest(await readJson(request));
    if (!await parentIsVisible(workspace, user.auth_subject, body.parent_view_id)) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The parent view is not available.'), origin);
    }
    const parentPage = body.parent_view_id === workspace.workspace_id
      ? null
      : await requirePage(user.auth_subject, workspace.workspace_id, body.parent_view_id);
    if (parentPage?.page?.is_locked) return sendJson(response, 423, failure('PAGE_LOCKED', 'The parent page is locked.'), origin);
    if (Boolean(parentPage?.page && Number(parentPage.page.layout) === 0) !== body.database.embedded) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The embedded database setting does not match its parent.'), origin);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE',
        [workspace.workspace_id]
      );
      if (body.parent_view_id !== workspace.workspace_id) {
        const { rows: lockedParents } = await client.query(
          `SELECT view_id, workspace_id, parent_view_id, is_private, is_locked
             FROM hambaft_core.pages
            WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL FOR UPDATE`,
          [workspace.workspace_id, body.parent_view_id]
        );
        if (parentPage && !lockedParents[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The parent page is not available.'), origin);
        }
        if (lockedParents[0]?.is_locked) {
          await client.query('ROLLBACK');
          return sendJson(response, 423, failure('PAGE_LOCKED', 'The parent page is locked.'), origin);
        }
        if (lockedParents[0] && !await canReadPage(workspace, lockedParents[0])) {
          await client.query('ROLLBACK');
          return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The parent page is not available.'), origin);
        }
      }
      const receipt = await createAtomicDatabase(client, {
        workspaceId: workspace.workspace_id,
        userId: user.auth_subject,
        request: body,
      });
      await client.query('COMMIT');
      return sendJson(response, 200, success(receipt), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AtomicDatabaseError) {
        return sendJson(response, error.status, failure(error.code, error.message), origin);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  const atomicDatabaseViewCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/v2\/page-view\/database-view\/default$/i.exec(path);
  if (request.method === 'POST' && atomicDatabaseViewCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, atomicDatabaseViewCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', localeName(request, 'فضای کاری پیدا نشد.', 'Workspace not found.')), origin);
    if (workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', localeName(request, 'مهمان‌ها اجازهٔ ساخت نمای پایگاه داده را ندارند.', 'Guests cannot create database views.')), origin);
    let body;
    try {
      body = validateDefaultDatabaseViewRequest(await readJson(request));
    } catch (error) {
      if (!(error instanceof AtomicDatabaseViewError)) throw error;
      return sendJson(response, error.status, databaseViewFailure(request, error.code, error.message), origin);
    }
    if (!await parentIsVisible(workspace, user.auth_subject, body.view.parent_view_id)) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', localeName(request, 'صفحهٔ والد در دسترس نیست.', 'The parent view is not available.')), origin);
    }
    const parentPage = body.view.parent_view_id === workspace.workspace_id
      ? null
      : await requirePage(user.auth_subject, workspace.workspace_id, body.view.parent_view_id);
    if (parentPage?.page?.is_locked) return sendJson(response, 423, failure('PAGE_LOCKED', localeName(request, 'صفحهٔ والد قفل است.', 'The parent page is locked.')), origin);
    const parentIsDocument = Boolean(parentPage?.page && Number(parentPage.page.layout) === 0 &&
      parentPage.page.extra?.is_database_container !== true);
    if (parentIsDocument !== body.view.embedded) {
      return sendJson(response, 400, databaseViewFailure(request, 'INVALID_REQUEST', 'The embedded database view setting does not match its parent.'), origin);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE',
        [workspace.workspace_id]
      );
      if (body.view.parent_view_id !== workspace.workspace_id) {
        const { rows: lockedParents } = await client.query(
          `SELECT view_id, workspace_id, parent_view_id, is_private, is_locked, layout, extra
             FROM hambaft_core.pages
            WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL FOR UPDATE`,
          [workspace.workspace_id, body.view.parent_view_id]
        );
        if (parentPage && !lockedParents[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 404, failure('VIEW_NOT_FOUND', localeName(request, 'صفحهٔ والد در دسترس نیست.', 'The parent view is not available.')), origin);
        }
        if (lockedParents[0]?.is_locked) {
          await client.query('ROLLBACK');
          return sendJson(response, 423, failure('PAGE_LOCKED', localeName(request, 'صفحهٔ والد قفل است.', 'The parent page is locked.')), origin);
        }
        if (lockedParents[0] && !await canReadPage(workspace, lockedParents[0])) {
          await client.query('ROLLBACK');
          return sendJson(response, 404, failure('VIEW_NOT_FOUND', localeName(request, 'صفحهٔ والد در دسترس نیست.', 'The parent view is not available.')), origin);
        }
        const lockedParentIsDocument = Boolean(lockedParents[0] && Number(lockedParents[0].layout) === 0 &&
          lockedParents[0].extra?.is_database_container !== true);
        if (lockedParentIsDocument !== body.view.embedded) {
          await client.query('ROLLBACK');
          return sendJson(response, 400, databaseViewFailure(request, 'INVALID_REQUEST', 'The embedded database view setting does not match its parent.'), origin);
        }
      }

      const sourceResult = await client.query(
        `SELECT view_id, workspace_id, parent_view_id, is_private, is_locked, layout, extra
           FROM hambaft_core.pages
          WHERE workspace_id = $1 AND extra->>'database_id' = $2
            AND ($3::uuid IS NULL OR view_id = $3::uuid)
            AND extra->>'is_database_container' IS DISTINCT FROM 'true'
            AND deleted_at IS NULL
          ORDER BY created_at, view_id LIMIT 1 FOR UPDATE`,
        [workspace.workspace_id, body.view.database_id, body.view.source_view_id]
      );
      const sourcePage = sourceResult.rows[0];
      if (!sourcePage || !await canReadPage(workspace, sourcePage)) {
        await client.query('ROLLBACK');
        return sendJson(response, 404, databaseViewFailure(request, 'DATABASE_VIEW_NOT_FOUND', 'The source database view is not available.'), origin);
      }
      if (sourcePage.is_locked) {
        await client.query('ROLLBACK');
        return sendJson(response, 423, failure('PAGE_LOCKED', localeName(request, 'نمای منبع پایگاه داده قفل است.', 'The source database view is locked.')), origin);
      }

      const receipt = await createAtomicDatabaseView(client, {
        workspaceId: workspace.workspace_id,
        userId: user.auth_subject,
        request: body,
      });
      await client.query('COMMIT');
      return sendJson(response, 200, success(receipt), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AtomicDatabaseViewError) {
        return sendJson(response, error.status, databaseViewFailure(request, error.code, error.message), origin);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  const pageCreateMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/page-view$/i.exec(path);
  if (request.method === 'POST' && pageCreateMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, pageCreateMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot create pages.'), origin);
    const body = await readJson(request);
    if (Number(body.layout) !== 0) {
      return sendJson(response, 501, failure('ROUTE_NOT_IMPLEMENTED', 'Only document pages are supported by this backend slice.'), origin);
    }
    if (body.page_data !== undefined && body.page_data !== null) {
      return sendJson(response, 501, failure('ROUTE_NOT_IMPLEMENTED', 'Custom initial page data is not supported by this backend slice.'), origin);
    }
    const parentViewId = typeof body.parent_view_id === 'string' ? body.parent_view_id : '';
    if (!/^[0-9a-f-]{36}$/i.test(parentViewId) || !await parentIsVisible(workspace, user.auth_subject, parentViewId)) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The parent view is not available.'), origin);
    }
    const viewId = typeof body.view_id === 'string' ? body.view_id : randomUUID();
    const collabId = typeof body.collab_id === 'string' ? body.collab_id : viewId;
    const name = typeof body.name === 'string' ? body.name.trim() : localeName(request, 'صفحهٔ بدون عنوان', 'Untitled');
    if (!/^[0-9a-f-]{36}$/i.test(viewId) || collabId !== viewId || name.length < 1 || name.length > 120) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The page identity or name is invalid.'), origin);
    }
    const initialState = createInitialDocumentState(viewId);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const positionResult = body.prev_view_id === undefined || body.prev_view_id === null
        ? await client.query(
          `SELECT COALESCE(MIN(position), 0) - 100 AS position
             FROM hambaft_core.pages
            WHERE workspace_id = $1 AND parent_view_id = $2 AND deleted_at IS NULL`,
          [workspace.workspace_id, parentViewId]
        )
        : await client.query(
          `SELECT position + 1 AS position
             FROM hambaft_core.pages
            WHERE workspace_id = $1 AND parent_view_id = $2 AND view_id = $3 AND deleted_at IS NULL`,
          [workspace.workspace_id, parentViewId, body.prev_view_id]
        );
      if (!positionResult.rows[0]) {
        await client.query('ROLLBACK');
        return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'The previous sibling is no longer available.'), origin);
      }
      const inserted = await client.query(
        `INSERT INTO hambaft_core.pages
           (view_id, workspace_id, parent_view_id, layout, name, position, created_by, last_edited_by)
         VALUES ($1, $2, $3, 0, $4, $5, $6, $6)
         ON CONFLICT (view_id) DO NOTHING
         RETURNING view_id`,
        [viewId, workspace.workspace_id, parentViewId, name, positionResult.rows[0].position, user.auth_subject]
      );
      if (!inserted.rows[0]) {
        const existing = await client.query(
          `SELECT view_id FROM hambaft_core.pages
            WHERE view_id = $1 AND workspace_id = $2 AND parent_view_id = $3 AND deleted_at IS NULL`,
          [viewId, workspace.workspace_id, parentViewId]
        );
        if (!existing.rows[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'A page with this identity already exists.'), origin);
        }
        await client.query('COMMIT');
        return sendJson(response, 200, success({ view_id: viewId }), origin);
      }
      await client.query(
        `INSERT INTO hambaft_core.page_documents (workspace_id, view_id, doc_state)
         VALUES ($1, $2, $3)`,
        [workspace.workspace_id, viewId, initialState]
      );
      await client.query('COMMIT');
      return sendJson(response, 200, success({ view_id: viewId }), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const pageFavoriteMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/page-view\/([0-9a-f-]{36})\/favorite$/i.exec(path);
  if (request.method === 'POST' && pageFavoriteMatch) {
    const access = await requirePage(user.auth_subject, pageFavoriteMatch[1], pageFavoriteMatch[2]);
    if (!access) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
    if (access.workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot change favorites.'), origin);
    const body = await readJson(request);
    if (typeof body.is_favorite !== 'boolean' || (body.is_pinned !== undefined && typeof body.is_pinned !== 'boolean')) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Favorite state is invalid.'), origin);
    }
    if (!body.is_favorite) {
      await pool.query(
        'DELETE FROM hambaft_core.page_favorites WHERE user_id = $1 AND workspace_id = $2 AND view_id = $3',
        [user.auth_subject, pageFavoriteMatch[1], pageFavoriteMatch[2]]
      );
    } else {
      await pool.query(
        `INSERT INTO hambaft_core.page_favorites (user_id, workspace_id, view_id, is_pinned)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, view_id) DO UPDATE SET is_pinned = EXCLUDED.is_pinned`,
        [user.auth_subject, pageFavoriteMatch[1], pageFavoriteMatch[2], body.is_pinned ?? true]
      );
    }
    return sendJson(response, 200, success(null), origin);
  }

  const pageMoveMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/page-view\/([0-9a-f-]{36})\/move$/i.exec(path);
  if (request.method === 'POST' && pageMoveMatch) {
    const access = await requirePage(user.auth_subject, pageMoveMatch[1], pageMoveMatch[2]);
    if (!access) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
    if (access.workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot move pages.'), origin);
    if (access.page.is_locked && access.workspace.role !== 'Owner') {
      return sendJson(response, 423, failure('PAGE_LOCKED', 'This page is locked.'), origin);
    }
    const body = await readJson(request);
    const newParentId = body.new_parent_view_id;
    const previousViewId = body.prev_view_id ?? null;
    if (!isUuid(newParentId) || (previousViewId !== null && !isUuid(previousViewId))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The destination or previous view ID is invalid.'), origin);
    }
    if (!await parentIsVisible(access.workspace, user.auth_subject, newParentId)) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'The destination view is not available.'), origin);
    }
    const destinationPage = newParentId === access.workspace.workspace_id
      ? null
      : await requirePage(user.auth_subject, access.workspace.workspace_id, newParentId);
    if (destinationPage?.page.is_locked && access.workspace.role !== 'Owner') {
      return sendJson(response, 423, failure('PAGE_LOCKED', 'The destination page is locked.'), origin);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT workspace_id FROM hambaft_core.workspaces WHERE workspace_id = $1 FOR UPDATE',
        [access.workspace.workspace_id]
      );
      const cycle = await client.query(
        `WITH RECURSIVE descendants(view_id) AS (
           SELECT view_id FROM hambaft_core.pages
            WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL
           UNION
           SELECT child.view_id FROM hambaft_core.pages child
             JOIN descendants parent ON child.parent_view_id = parent.view_id
            WHERE child.workspace_id = $1 AND child.deleted_at IS NULL
         )
         SELECT 1 FROM descendants WHERE view_id = $3 LIMIT 1`,
        [access.workspace.workspace_id, pageMoveMatch[2], newParentId]
      );
      if (cycle.rows[0]) {
        await client.query('ROLLBACK');
        return sendJson(response, 400, failure('INVALID_REQUEST', 'A page cannot be moved inside itself or one of its descendants.'), origin);
      }
      let position;
      if (previousViewId) {
        const previous = await client.query(
          `SELECT position FROM hambaft_core.pages
            WHERE workspace_id = $1 AND parent_view_id = $2 AND view_id = $3 AND deleted_at IS NULL`,
          [access.workspace.workspace_id, newParentId, previousViewId]
        );
        if (!previous.rows[0]) {
          await client.query('ROLLBACK');
          return sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'The previous sibling is no longer available.'), origin);
        }
        position = Number(previous.rows[0].position) + 1;
      } else {
        const first = await client.query(
          `SELECT COALESCE(MIN(position), 0) - 100 AS position
             FROM hambaft_core.pages
            WHERE workspace_id = $1 AND parent_view_id = $2 AND deleted_at IS NULL AND view_id <> $3`,
          [access.workspace.workspace_id, newParentId, pageMoveMatch[2]]
        );
        position = first.rows[0].position;
      }
      const moved = await client.query(
        `UPDATE hambaft_core.pages
            SET parent_view_id = $3, position = $4, last_edited_by = $5, last_edited_time = now()
          WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL`,
        [access.workspace.workspace_id, pageMoveMatch[2], newParentId, position, user.auth_subject]
      );
      if (!moved.rowCount) {
        await client.query('ROLLBACK');
        return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
      }
      await client.query('COMMIT');
      return sendJson(response, 200, success(null), origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const trashWorkspaceMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/trash$/i.exec(path);
  if (request.method === 'GET' && trashWorkspaceMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, trashWorkspaceMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can read the trash.'), origin);
    const { rows } = await pool.query(
      `SELECT page.view_id, page.workspace_id, page.parent_view_id, page.layout, page.name,
              page.icon, page.extra, page.is_published, page.is_private, page.is_locked,
              page.position, page.created_at, page.last_edited_time,
              creator.uid::text AS created_by_uid, editor.uid::text AS last_edited_by_uid,
              EXISTS (SELECT 1 FROM hambaft_core.page_favorites favorite
                       WHERE favorite.user_id = $2 AND favorite.view_id = page.view_id) AS is_favorite,
              COALESCE((SELECT favorite.is_pinned FROM hambaft_core.page_favorites favorite
                         WHERE favorite.user_id = $2 AND favorite.view_id = page.view_id), false) AS is_pinned
         FROM hambaft_core.pages page
         JOIN hambaft_core.users creator ON creator.auth_subject = page.created_by
         JOIN hambaft_core.users editor ON editor.auth_subject = page.last_edited_by
        WHERE page.workspace_id = $1 AND page.deleted_at IS NOT NULL
        ORDER BY page.position, page.deleted_at DESC, page.view_id`,
      [workspace.workspace_id, user.auth_subject]
    );
    const pagesById = new Map(rows.map((page) => [page.view_id, page]));
    const childrenByParent = new Map();
    for (const page of rows) {
      const children = childrenByParent.get(page.parent_view_id) ?? [];
      children.push(page);
      childrenByParent.set(page.parent_view_id, children);
    }
    const buildTrashView = (page, remaining, visiting) => {
      if (remaining <= 0 || visiting.has(page.view_id)) return pageView(page, [], workspaceAccessLevel(workspace));
      const nextVisiting = new Set(visiting).add(page.view_id);
      const children = (childrenByParent.get(page.view_id) ?? [])
        .map((child) => buildTrashView(child, remaining - 1, nextVisiting));
      return pageView(page, children, workspaceAccessLevel(workspace));
    };
    const views = rows
      .filter((page) => !pagesById.has(page.parent_view_id))
      .map((page) => buildTrashView(page, 50, new Set()));
    return sendJson(response, 200, success({ views }), origin);
  }

  const pageTrashMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/(?:page-view\/([0-9a-f-]{36})\/(move-to-trash|restore-from-trash)|trash\/([0-9a-f-]{36}))$/i.exec(path);
  if (pageTrashMatch && ((pageTrashMatch[3] && request.method === 'POST') || (pageTrashMatch[4] && request.method === 'DELETE'))) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, pageTrashMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const viewId = pageTrashMatch[2] ?? pageTrashMatch[4];
    const action = pageTrashMatch[3] ?? 'delete';
    if (action === 'move-to-trash') {
      const access = await requirePage(user.auth_subject, workspace.workspace_id, viewId);
      if (!access) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
      if (workspace.role === 'Guest') return sendJson(response, 403, failure('ACCESS_DENIED', 'Guests cannot delete pages.'), origin);
      if (access.page.is_locked && workspace.role !== 'Owner') {
        return sendJson(response, 423, failure('PAGE_LOCKED', 'This page is locked.'), origin);
      }
      await pool.query(
        `WITH RECURSIVE subtree(view_id) AS (
           SELECT view_id FROM hambaft_core.pages
            WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL
           UNION
           SELECT child.view_id FROM hambaft_core.pages child
             JOIN subtree parent ON child.parent_view_id = parent.view_id
            WHERE child.workspace_id = $1 AND child.deleted_at IS NULL
         )
         UPDATE hambaft_core.pages SET deleted_at = now()
          WHERE workspace_id = $1 AND view_id IN (SELECT view_id FROM subtree)`,
        [workspace.workspace_id, viewId]
      );
      return sendJson(response, 200, success(null), origin);
    }

    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can restore or permanently delete pages.'), origin);
    const restore = action === 'restore-from-trash';
    if (restore) {
      const updated = await pool.query(
        `WITH RECURSIVE subtree(view_id) AS (
           SELECT view_id FROM hambaft_core.pages
            WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NOT NULL
           UNION
           SELECT child.view_id FROM hambaft_core.pages child
             JOIN subtree parent ON child.parent_view_id = parent.view_id
            WHERE child.workspace_id = $1 AND child.deleted_at IS NOT NULL
         )
         UPDATE hambaft_core.pages SET deleted_at = NULL
          WHERE workspace_id = $1 AND view_id IN (SELECT view_id FROM subtree)
          RETURNING view_id`,
        [workspace.workspace_id, viewId]
      );
      if (!updated.rowCount) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page is not in the trash.'), origin);
      return sendJson(response, 200, success(null), origin);
    }
    const client = await pool.connect();
    let deleted = 0;
    try {
      await client.query('BEGIN');
      deleted = await purgeTrashedPages(client, workspace.workspace_id, viewId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    if (!deleted) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page is not in the trash.'), origin);
    return sendJson(response, 200, success(null), origin);
  }

  const workspaceTrashActionMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/(restore-all-pages-from-trash|delete-all-pages-from-trash)$/i.exec(path);
  if (workspaceTrashActionMatch && request.method === 'POST') {
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceTrashActionMatch[1]);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    if (workspace.role !== 'Owner') return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can modify the trash.'), origin);
    const restore = workspaceTrashActionMatch[2] === 'restore-all-pages-from-trash';
    if (restore) {
      await pool.query(
        'UPDATE hambaft_core.pages SET deleted_at = NULL WHERE workspace_id = $1 AND deleted_at IS NOT NULL',
        [workspace.workspace_id]
      );
    } else {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await purgeTrashedPages(client, workspace.workspace_id);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
    return sendJson(response, 200, success(null), origin);
  }

  const shareWithMeMatch = /^\/api\/sharing\/workspace\/([0-9a-f-]{36})\/view\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'GET' && shareWithMeMatch) {
    const [, workspaceId, viewId] = shareWithMeMatch;
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceId);
    if (!workspace || viewId !== workspaceId) {
      return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', localeName(request, 'فضای کاری پیدا نشد.', 'Workspace not found.')), origin);
    }
    // Per-page sharing is not available in Hambaft Core yet. Return the valid
    // empty Share with me view so clients do not mistake unsupported sharing
    // for a missing page while loading a user's own workspace.
    return sendJson(response, 200, success({
      view_id: workspaceId,
      name: localeName(request, 'اشتراک‌گذاری‌شده با من', 'Shared with me'),
      icon: null,
      layout: 0,
      extra: { is_space: true, is_hidden_space: true },
      children: [],
      has_children: false,
      is_space: true,
      is_hidden_space: true,
      is_published: false,
      is_private: false,
      is_favorite: false,
      workspace_id: workspaceId,
    }), origin);
  }

  const inlineCommentReadMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/document\/([0-9a-f-]{36})\/inline-comment(?:\/(reaction))?$/i.exec(path);
  if (request.method === 'GET' && inlineCommentReadMatch) {
    const [, workspaceId, viewId, operation] = inlineCommentReadMatch;
    const access = await requirePage(user.auth_subject, workspaceId, viewId);
    if (!access || access.page.layout !== 0) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', localeName(request, 'صفحه پیدا نشد.', 'Page not found.')), origin);
    }
    // Comment writes are not supported yet, so the authenticated read contract
    // returns the only state Hambaft Core can truthfully provide: no comments.
    if (operation === 'reaction') return sendJson(response, 200, success({ reactions: [] }), origin);
    return sendJson(response, 200, success({ comments: [], has_more: false, next_offset: null }), origin);
  }

  const pageMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/page-view\/([0-9a-f-]{36})(?:\/(update-name|update-icon|remove-icon|update-extra|update-extra-if-unchanged))?$/i.exec(path);
  if (pageMatch && request.method === 'GET') {
    const access = await requirePage(user.auth_subject, pageMatch[1], pageMatch[2]);
    if (!access) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
    const { rows } = await pool.query(
      `SELECT doc_state FROM hambaft_core.page_documents
        WHERE workspace_id = $1 AND view_id = $2`,
      [pageMatch[1], pageMatch[2]]
    );
    if (!rows[0]) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page content not found.'), origin);
    return sendJson(response, 200, success({
      view: pageView(access.page, [], access.accessLevel),
      data: { encoded_collab: [...rows[0].doc_state], row_data: {} },
    }), origin);
  }
  if (pageMatch && (request.method === 'PATCH' || request.method === 'POST')) {
    const access = await requirePage(user.auth_subject, pageMatch[1], pageMatch[2]);
    if (!access) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
    const body = await readJson(request);
    const action = pageMatch[3];
    let update = {};
    if (action === 'update-name') update = { name: body.name };
    else if (action === 'update-icon') update = { icon: body.icon };
    else if (action === 'remove-icon') update = { icon: null };
    else if (action === 'update-extra') {
      try { update = { extra: typeof body.extra === 'string' ? JSON.parse(body.extra) : body.extra }; }
      catch { return sendJson(response, 400, failure('INVALID_REQUEST', 'Page metadata must be valid JSON.'), origin); }
    } else if (action === 'update-extra-if-unchanged') {
      if (!body.expected_extra || typeof body.expected_extra !== 'object' || Array.isArray(body.expected_extra) ||
          !body.extra || typeof body.extra !== 'object' || Array.isArray(body.extra)) {
        return sendJson(response, 400, failure('INVALID_REQUEST', 'Page metadata must be objects.'), origin);
      }
      const changed = await pool.query(
        `UPDATE hambaft_core.pages
            SET extra = extra || $4::jsonb, last_edited_by = $3, last_edited_time = now()
          WHERE workspace_id = $1 AND view_id = $2 AND extra = $5::jsonb AND deleted_at IS NULL`,
        [pageMatch[1], pageMatch[2], user.auth_subject, JSON.stringify(body.extra), JSON.stringify(body.expected_extra)]
      );
      return changed.rowCount
        ? sendJson(response, 200, success(null), origin)
        : sendJson(response, 409, failure('RECORD_ALREADY_EXISTS', 'Page metadata changed in another session.'), origin);
    } else {
      update = body;
    }

    const currentPage = access.page;
    if (update.name !== undefined && (typeof update.name !== 'string' || !update.name.trim() || update.name.trim().length > 120)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Page name must contain 1 to 120 characters.'), origin);
    }
    if (update.icon !== undefined && update.icon !== null &&
        (!update.icon || !Number.isInteger(update.icon.ty) || ![0, 1, 2].includes(update.icon.ty) ||
         typeof update.icon.value !== 'string' || update.icon.value.length > 2048)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Page icon is invalid.'), origin);
    }
    if (update.extra !== undefined && (!update.extra || typeof update.extra !== 'object' || Array.isArray(update.extra))) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'Page metadata must be an object.'), origin);
    }
    if (update.is_locked !== undefined && (typeof update.is_locked !== 'boolean' || access.workspace.role !== 'Owner')) {
      return sendJson(response, 403, failure('ACCESS_DENIED', 'Only workspace owners can change page locks.'), origin);
    }
    if (currentPage.is_locked && access.workspace.role !== 'Owner') {
      return sendJson(response, 423, failure('PAGE_LOCKED', 'This page is locked.'), origin);
    }

    const assignments = [];
    const values = [pageMatch[1], pageMatch[2], user.auth_subject];
    const addAssignment = (column, value, cast = '') => {
      values.push(value);
      assignments.push(`${column} = $${values.length}${cast}`);
    };
    if (update.name !== undefined) addAssignment('name', update.name.trim());
    if (update.icon !== undefined) addAssignment('icon', update.icon === null ? null : JSON.stringify(update.icon), '::jsonb');
    if (update.extra !== undefined) addAssignment('extra', JSON.stringify(update.extra), '::jsonb');
    if (update.is_locked !== undefined) addAssignment('is_locked', update.is_locked);
    if (!assignments.length) return sendJson(response, 200, success(null), origin);
    assignments.push('last_edited_by = $3', 'last_edited_time = now()');
    const updated = await pool.query(
      `UPDATE hambaft_core.pages SET ${assignments.join(', ')}
        WHERE workspace_id = $1 AND view_id = $2 AND deleted_at IS NULL`,
      values
    );
    if (!updated.rowCount) return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Page not found.'), origin);
    return sendJson(response, 200, success(null), origin);
  }

  const databaseFullSyncMatch = /^\/api\/workspace\/v1\/([0-9a-f-]{36})\/collab\/([0-9a-f-]{36})\/full-sync$/i.exec(path);
  if (request.method === 'POST' && databaseFullSyncMatch) {
    const workspaceId = databaseFullSyncMatch[1];
    const databaseId = databaseFullSyncMatch[2];
    const access = await requireDatabase(user.auth_subject, workspaceId, databaseId);
    if (!access) return sendJson(response, 404, failure('DATABASE_NOT_FOUND', 'Database not found.'), origin);
    let params;
    try { params = CollabDocStateParams.decode(await readBytes(request)); }
    catch { return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration request is malformed.'), origin); }
    if (params.objectId !== databaseId || params.collabType !== 1) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration identity is invalid.'), origin);
    }
    if (![0, 2].includes(params.compression)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration compression is not supported.'), origin);
    }
    const decodePayload = (payload) => params.compression === 2 ? gunzipSync(Buffer.from(payload)) : Buffer.from(payload);
    let incomingUpdate;
    let stateVector;
    try {
      incomingUpdate = decodePayload(params.docState ?? Buffer.alloc(0));
      stateVector = params.sv?.length ? decodePayload(params.sv) : Buffer.alloc(0);
    } catch {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration payload is malformed.'), origin);
    }
    if (incomingUpdate.byteLength > 16 * 1024 * 1024 || stateVector.byteLength > 16 * 1024 * 1024) {
      return sendJson(response, 413, failure('UPDATE_TOO_LARGE', 'The collaboration payload is too large.'), origin);
    }
    if (incomingUpdate.byteLength > 0 && access.accessLevel < 30) {
      return sendJson(response, 403, failure('READ_ONLY', 'The current user cannot edit this database.'), origin);
    }
    if (incomingUpdate.byteLength > 0 && access.page?.is_locked) {
      return sendJson(response, 423, failure('PAGE_LOCKED', 'This database view is locked.'), origin);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (incomingUpdate.byteLength > 0) {
        await client.query(
          `INSERT INTO hambaft_core.database_collaborations (workspace_id, database_id, doc_state)
           VALUES ($1, $2, decode('0000', 'hex')) ON CONFLICT (workspace_id, database_id) DO NOTHING`,
          [workspaceId, databaseId]
        );
      }
      const { rows } = await client.query(
        `SELECT doc_state, revision, collab_version, updated_at
           FROM hambaft_core.database_collaborations
          WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
        [workspaceId, databaseId]
      );
      if (!rows[0]) {
        await client.query('ROLLBACK');
        return sendJson(response, 404, failure('DATABASE_COLLAB_NOT_FOUND', 'Database content not found.'), origin);
      }
      const merged = mergeDocumentUpdate(rows[0].doc_state, incomingUpdate, stateVector.byteLength ? stateVector : undefined);
      if (incomingUpdate.byteLength > 0) {
        await client.query(
          `UPDATE hambaft_core.database_collaborations
              SET doc_state = $3, revision = revision + 1, updated_at = now()
            WHERE workspace_id = $1 AND database_id = $2`,
          [workspaceId, databaseId, merged.docState]
        );
        await syncDatabaseRowIndex(client, workspaceId, databaseId, merged.docState);
        await client.query(
          'SELECT pg_notify($1, $2)',
          ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: databaseId, collab_type: 1 })]
        );
      }
      await client.query('COMMIT');
      const payload = params.compression === 2 ? gzipSync(merged.missingUpdate) : Buffer.from(merged.missingUpdate);
      return sendBinary(response, 200, payload, origin);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const collabBatchMatch = /^\/api\/workspace\/v1\/([0-9a-f-]{36})\/collab\/full-sync\/batch$/i.exec(path);
  if (request.method === 'POST' && collabBatchMatch) {
    const workspaceId = collabBatchMatch[1];
    const workspace = await requireWorkspaceMembership(user.auth_subject, workspaceId);
    if (!workspace) return sendJson(response, 404, failure('WORKSPACE_NOT_FOUND', 'Workspace not found.'), origin);
    const requestBytes = await readBytes(request);
    let batch;
    try { batch = CollabBatchSyncRequest.decode(requestBytes); }
    catch { return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration request is malformed.'), origin); }
    if (batch.items.length > 100) return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration batch is too large.'), origin);
    const responseCompression = batch.responseCompression === 2 ? 2 : 0;
    const results = new Array(batch.items.length);
    const orderedItems = batch.items
      .map((item, index) => ({ item, index }))
      .sort((left, right) => {
        const rank = (type) => type === 1 ? 0 : type === 4 ? 1 : 2;
        return rank(left.item.collabType) - rank(right.item.collabType) || left.index - right.index;
      });
    for (const { item, index } of orderedItems) {
      const result = {
        objectId: item.objectId,
        collabType: item.collabType,
        compression: responseCompression,
        missingUpdate: Buffer.alloc(0),
        serverStateVector: Buffer.alloc(0),
        collabVersion: '',
      };
      try {
        if (![0, 1, 4].includes(item.collabType) || !/^[0-9a-f-]{36}$/i.test(item.objectId)) {
          throw Object.assign(new Error('Unsupported collaboration type or identity.'), { code: 'UNSUPPORTED_COLLAB' });
        }
        const isDatabaseCollab = item.collabType === 1;
        const isDatabaseRowCollab = item.collabType === 4;
        const pageAccess = item.collabType === 0
          ? await requirePage(user.auth_subject, workspaceId, item.objectId)
          : null;
        const rowDocumentAccess = item.collabType === 0 && !pageAccess
          ? await requireDatabaseRowDocument(user.auth_subject, workspaceId, item.objectId)
          : null;
        const isDatabaseRowDocument = Boolean(rowDocumentAccess);
        const access = isDatabaseCollab
          ? await requireDatabase(user.auth_subject, workspaceId, item.objectId)
          : isDatabaseRowCollab
            ? await requireDatabaseRow(user.auth_subject, workspaceId, item.objectId)
            : pageAccess ?? rowDocumentAccess;
        if (!access) throw Object.assign(new Error('The document is not available.'), { code: 'NOT_FOUND' });
        const decodePayload = (payload) => {
          if (item.compression === 0) return Buffer.from(payload);
          if (item.compression === 2) return gunzipSync(Buffer.from(payload));
          throw Object.assign(new Error('This collaboration compression is not supported.'), { code: 'UNSUPPORTED_COMPRESSION' });
        };
        const incomingUpdate = decodePayload(item.docState ?? Buffer.alloc(0));
        const beforeStateVector = item.sv?.length ? decodePayload(item.sv) : Buffer.from([0]);
        if (incomingUpdate.byteLength > 16 * 1024 * 1024) {
          throw Object.assign(new Error('The document update is too large.'), { code: 'UPDATE_TOO_LARGE' });
        }
        if (incomingUpdate.byteLength > 0 && access.accessLevel < 30) {
          throw Object.assign(new Error('The current user cannot edit this document.'), { code: 'READ_ONLY' });
        }

        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          if (isDatabaseCollab && incomingUpdate.byteLength > 0) {
            await client.query(
              `INSERT INTO hambaft_core.database_collaborations (workspace_id, database_id, doc_state)
               VALUES ($1, $2, decode('0000', 'hex')) ON CONFLICT (workspace_id, database_id) DO NOTHING`,
              [workspaceId, item.objectId]
            );
          } else if (isDatabaseRowCollab && incomingUpdate.byteLength > 0) {
            await client.query(
              `INSERT INTO hambaft_core.database_row_collaborations
                 (workspace_id, database_id, row_id, doc_state)
               VALUES ($1, $2, $3, decode('0000', 'hex'))
               ON CONFLICT (workspace_id, database_id, row_id) DO NOTHING`,
              [workspaceId, access.databaseId, item.objectId]
            );
          } else if (isDatabaseRowDocument && incomingUpdate.byteLength > 0) {
            await client.query(
              `INSERT INTO hambaft_core.database_row_documents
                 (workspace_id, database_id, row_id, document_id, doc_state)
               VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (workspace_id, database_id, row_id) DO NOTHING`,
              [workspaceId, access.databaseId, access.rowId, item.objectId, createInitialDocumentState(item.objectId)]
            );
          }
          const stored = isDatabaseCollab
            ? await client.query(
              `SELECT doc_state, revision, collab_version, $3::boolean AS is_locked
                 FROM hambaft_core.database_collaborations
                WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
              [workspaceId, item.objectId, access.page?.is_locked ?? false]
            )
            : isDatabaseRowCollab
              ? await client.query(
                `SELECT doc_state, revision, collab_version, $4::boolean AS is_locked
                   FROM hambaft_core.database_row_collaborations
                  WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 FOR UPDATE`,
                [workspaceId, access.databaseId, item.objectId, access.page?.is_locked ?? false]
              )
              : isDatabaseRowDocument
                ? await client.query(
                  `SELECT doc_state, revision, collab_version, $4::boolean AS is_locked
                     FROM hambaft_core.database_row_documents
                    WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 FOR UPDATE`,
                  [workspaceId, access.databaseId, access.rowId, access.page?.is_locked ?? false]
                )
              : await client.query(
              `SELECT document.doc_state, document.revision, document.collab_version, page.is_locked
                 FROM hambaft_core.page_documents document
                 JOIN hambaft_core.pages page ON page.view_id = document.view_id AND page.workspace_id = document.workspace_id
                 JOIN hambaft_core.workspace_members member ON member.workspace_id = document.workspace_id AND member.user_id = $3
                WHERE document.workspace_id = $1 AND document.view_id = $2 AND page.deleted_at IS NULL
                FOR UPDATE OF document, page`,
              [workspaceId, item.objectId, user.auth_subject]
            );
          if (!stored.rows[0]) throw Object.assign(new Error('The document is not available.'), { code: 'NOT_FOUND' });
          if (stored.rows[0].is_locked && incomingUpdate.byteLength > 0) {
            throw Object.assign(new Error('This page is locked.'), { code: 'PAGE_LOCKED' });
          }
          const merged = mergeDocumentUpdate(stored.rows[0].doc_state, incomingUpdate, beforeStateVector);
          if (isDatabaseRowCollab) assertDatabaseRowIdentity(merged.docState, item.objectId, access.databaseId);
          let messageId;
          if (incomingUpdate.byteLength > 0) {
            const saved = isDatabaseCollab
              ? await client.query(
                `UPDATE hambaft_core.database_collaborations
                    SET doc_state = $3, revision = revision + 1, updated_at = now()
                  WHERE workspace_id = $1 AND database_id = $2
                  RETURNING revision`,
                [workspaceId, item.objectId, merged.docState]
              )
              : isDatabaseRowCollab
                ? await client.query(
                  `UPDATE hambaft_core.database_row_collaborations
                      SET doc_state = $4, revision = revision + 1, updated_at = now()
                    WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3
                    RETURNING revision`,
                  [workspaceId, access.databaseId, item.objectId, merged.docState]
                )
              : isDatabaseRowDocument
                ? await client.query(
                  `UPDATE hambaft_core.database_row_documents
                      SET doc_state = $4, revision = revision + 1, updated_at = now()
                    WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3
                    RETURNING revision`,
                  [workspaceId, access.databaseId, access.rowId, merged.docState]
                )
              : await client.query(
                `UPDATE hambaft_core.page_documents
                    SET doc_state = $3, revision = revision + 1, updated_at = now()
                  WHERE workspace_id = $1 AND view_id = $2
                  RETURNING revision`,
                [workspaceId, item.objectId, merged.docState]
              );
            if (isDatabaseCollab) await syncDatabaseRowIndex(client, workspaceId, item.objectId, merged.docState);
            if (isDatabaseRowDocument) {
              const { rows: rowCollabs } = await client.query(
                `SELECT doc_state FROM hambaft_core.database_row_collaborations
                  WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 FOR UPDATE`,
                [workspaceId, access.databaseId, access.rowId]
              );
              if (rowCollabs[0]) {
                const hasDocument = extractDocumentPlainText(merged.docState).length > 0;
                const rowState = setDatabaseRowHasDocument(rowCollabs[0].doc_state, access.rowId, access.databaseId, hasDocument);
                await client.query(
                  `UPDATE hambaft_core.database_row_collaborations
                      SET doc_state = $4, revision = revision + 1, updated_at = now()
                    WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
                  [workspaceId, access.databaseId, access.rowId, rowState]
                );
                await client.query(
                  'SELECT pg_notify($1, $2)',
                  ['hambaft_core_updates', JSON.stringify({ workspace_id: workspaceId, object_id: access.rowId, collab_type: 4 })]
                );
              }
            }
            const revision = BigInt(saved.rows[0].revision);
            messageId = { timestamp: Date.now(), counter: Number(revision % 4294967296n) };
            await client.query(
              'SELECT pg_notify($1, $2)',
              ['hambaft_core_updates', JSON.stringify({
                workspace_id: workspaceId,
                object_id: item.objectId,
                collab_type: item.collabType,
                ...(item.collabType === 0 ? { view_id: item.objectId } : {}),
              })]
            );
          }
          await client.query('COMMIT');
          const missingUpdate = responseCompression === 2 ? gzipSync(merged.missingUpdate) : Buffer.from(merged.missingUpdate);
          const serverStateVector = responseCompression === 2 ? gzipSync(merged.stateVector) : Buffer.from(merged.stateVector);
          result.missingUpdate = missingUpdate;
          result.serverStateVector = serverStateVector;
          result.collabVersion = stored.rows[0].collab_version;
          if (messageId) result.messageId = messageId;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      } catch (error) {
        result.error = error?.code ?? 'COLLAB_SYNC_FAILED';
        result.compression = 0;
      }
      results[index] = result;
    }
    const encoded = CollabBatchSyncResponse.encode({ results, responseCompression: 0 }).finish();
    return sendBinary(response, 200, encoded, origin);
  }

  const collabReadMatch = /^\/api\/workspace\/v1\/([0-9a-f-]{36})\/collab\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'GET' && collabReadMatch) {
    const collabType = Number(url.searchParams.get('collab_type') ?? 0);
    if (collabType === 2) {
      const workspace = await requireWorkspaceMembership(user.auth_subject, collabReadMatch[1]);
      if (!workspace || workspace.database_storage_id !== collabReadMatch[2]) {
        return sendJson(response, 404, failure('DATABASE_NOT_FOUND', localeName(request, 'پایگاه پیدا نشد.', 'Database not found.')), origin);
      }
      const { databases } = await listDatabaseCatalog(workspace, user.auth_subject, 0, Number.MAX_SAFE_INTEGER);
      const doc = new Y.Doc();
      try {
        doc.getMap('data').set('databases', databases.map(({ database_id, views }) => ({
          database_id, views: views.map(({ view_id }) => view_id),
        })));
        return sendJson(response, 200, success({
          object_id: workspace.database_storage_id, doc_state: [...Y.encodeStateAsUpdate(doc)],
          state_vector: [...Y.encodeStateVector(doc)], version: 0,
        }), origin);
      } finally {
        doc.destroy();
      }
    }
    if (![0, 1, 4].includes(collabType)) {
      return sendJson(response, 400, failure('INVALID_REQUEST', 'The collaboration type is not supported.'), origin);
    }
    const pageAccess = collabType === 0
      ? await requirePage(user.auth_subject, collabReadMatch[1], collabReadMatch[2])
      : null;
    const rowDocumentAccess = collabType === 0 && !pageAccess
      ? await requireDatabaseRowDocument(user.auth_subject, collabReadMatch[1], collabReadMatch[2])
      : null;
    const isDatabaseRowDocument = Boolean(rowDocumentAccess);
    const access = collabType === 1
      ? await requireDatabase(user.auth_subject, collabReadMatch[1], collabReadMatch[2])
      : collabType === 4
        ? await requireDatabaseRow(user.auth_subject, collabReadMatch[1], collabReadMatch[2])
        : pageAccess ?? rowDocumentAccess;
    if (!access) return sendJson(response, 404, failure(collabType === 1 ? 'DATABASE_NOT_FOUND' : collabType === 4 ? 'DATABASE_ROW_NOT_FOUND' : 'VIEW_NOT_FOUND', 'Document not found.'), origin);
    if (isDatabaseRowDocument) {
      await pool.query(
        `INSERT INTO hambaft_core.database_row_documents
           (workspace_id, database_id, row_id, document_id, doc_state)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (workspace_id, database_id, row_id) DO NOTHING`,
        [collabReadMatch[1], access.databaseId, access.rowId, collabReadMatch[2], createInitialDocumentState(collabReadMatch[2])]
      );
    }
    const { rows } = collabType === 1
      ? await pool.query(
        `SELECT doc_state, revision, collab_version FROM hambaft_core.database_collaborations
          WHERE workspace_id = $1 AND database_id = $2`,
        [collabReadMatch[1], collabReadMatch[2]]
      )
      : collabType === 4
        ? await pool.query(
          `SELECT doc_state, revision, collab_version FROM hambaft_core.database_row_collaborations
            WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
          [collabReadMatch[1], access.databaseId, collabReadMatch[2]]
        )
        : isDatabaseRowDocument
          ? await pool.query(
            `SELECT doc_state, revision, collab_version FROM hambaft_core.database_row_documents
              WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3`,
            [collabReadMatch[1], access.databaseId, access.rowId]
          )
        : await pool.query(
          `SELECT doc_state, revision, collab_version FROM hambaft_core.page_documents
            WHERE workspace_id = $1 AND view_id = $2`,
          [collabReadMatch[1], collabReadMatch[2]]
        );
    if (!rows[0]) return sendJson(response, 404, failure(collabType === 1 ? 'DATABASE_COLLAB_NOT_FOUND' : collabType === 4 ? 'DATABASE_ROW_COLLAB_NOT_FOUND' : 'VIEW_NOT_FOUND', 'Document not found.'), origin);
    const state = readDocumentState(rows[0].doc_state);
    try {
      return sendJson(response, 200, success({
        object_id: collabReadMatch[2],
        doc_state: [...rows[0].doc_state],
        state_vector: [...state.stateVector],
        version: 0,
        collab_version: rows[0].collab_version,
      }), origin);
    } finally {
      state.doc.destroy();
    }
  }

  return sendJson(response, 404, failure('ROUTE_NOT_IMPLEMENTED', 'This Hambaft API route is not implemented yet.'), origin);
}

const server = createServer((request, response) => {
  route(request, response).catch((error) => {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) process.stderr.write(`Hambaft Core request failed: ${error?.name ?? 'Error'}\n`);
    const payload = failure(status === 500 ? 'INTERNAL_ERROR' : (error?.code ?? 'INVALID_REQUEST'), status === 500 ? 'The request could not be completed.' : error.message);
    if (
      new URL(request.url ?? '/', 'http://localhost').pathname.startsWith('/gotrue/') &&
      typeof error?.code === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(error.code)
    ) {
      payload.error_code = error.code;
    }
    sendJson(response, status, payload, request.headers.origin);
  });
});

const realtime = new RealtimeGateway({ server, pool, allowedOrigins, verifyAccessToken, publicBasePath });
await realtime.start();

server.listen(port, process.env.HAF_BIND_HOST || '0.0.0.0', () => {
  process.stdout.write(`Hambaft Core listening on port ${port}.\n`);
});

async function shutdown() {
  await realtime.close();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
