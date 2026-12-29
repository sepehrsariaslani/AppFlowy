import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { jwtVerify } from 'jose';
import pg from 'pg';

import { createAuthHandler } from './auth.js';

const { Pool } = pg;
const databaseUrl = process.env.HAF_DATABASE_URL;
const jwtSecret = process.env.HAF_AUTH_JWT_SECRET;
const port = Number(process.env.PORT ?? 8080);
const maxBodyBytes = 32 * 1024;
const allowedOrigins = new Set(
  (process.env.HAF_WEB_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);
const mailerAutoconfirm = process.env.HAF_MAILER_AUTOCONFIRM === 'true';

if (!databaseUrl) throw new Error('HAF_DATABASE_URL is required');
if (!jwtSecret || jwtSecret.length < 32) throw new Error('HAF_AUTH_JWT_SECRET must be at least 32 characters');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');

const pool = new Pool({ connectionString: databaseUrl, max: Number(process.env.HAF_DATABASE_POOL_SIZE ?? 20) });
const jwtKey = new TextEncoder().encode(jwtSecret);

function sendJson(response, status, payload, origin) {
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(payload));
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

async function readJson(request) {
  const chunks = [];
  let bytes = 0;

  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) {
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
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    const error = new Error('Request body must be a JSON object');
    error.status = 400;
    throw error;
  }
  return body;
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
    `INSERT INTO hambaft_core.spaces (space_id, workspace_id, name, position)
     VALUES ($1, $2, $3, 0)`,
    [spaceId, workspaceId, localeName(user.request, 'فضای اصلی', 'Main space')]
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
      const workspaceId = await createWorkspace(client, { ...lockedUser, request }, localeName(request, 'فضای کار من', 'My workspace'));
      await client.query('UPDATE hambaft_core.users SET latest_workspace_id = $2 WHERE auth_subject = $1', [user.auth_subject, workspaceId]);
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
    `SELECT space_id, name, icon, icon_color, visibility, created_at
       FROM hambaft_core.spaces WHERE workspace_id = $1
      ORDER BY position, created_at, space_id`,
    [workspaceId]
  );
  return rows;
}

function spacePermission() {
  return {
    visibility: 'private',
    owner_access_level: 50,
    member_default_access_level: 30,
    everyone_else_access_level: null,
    invite_policy: 'owners_only',
    sidebar_edit_policy: 'owners_only',
    invite_link_enabled: false,
    security: { disable_guests: false, disable_public_links: true, disable_export: false },
  };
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
  const path = url.pathname;

  if (await authHandler(request, response, path, origin)) return;

  if (request.method === 'GET' && path === '/healthz') {
    await pool.query('SELECT 1');
    return sendJson(response, 200, { ok: true }, origin);
  }

  if (request.method === 'GET' && path === '/api/server-info') {
    return sendJson(response, 200, success({ version: '0.1.0', self_hosted: true }), origin);
  }

  if (request.method === 'GET' && path === '/api/server-info/auth-providers') {
    const providers = authHandler.googleEnabled ? ['email', 'google'] : ['email'];
    return sendJson(response, 200, success({ count: providers.length, providers, signup_disabled: false, mailer_autoconfirm: mailerAutoconfirm }), origin);
  }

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
    const spaces = await listSpaces(workspace.workspace_id);
    return sendJson(response, 200, success({ spaces: spaces.map((space) => ({
      space_id: space.space_id,
      name: space.name,
      permission: spacePermission(),
      current_user_access_level: 50,
      explicit_member_count: 0,
      is_explicit_member: true,
      can_leave: workspace.role !== 'Owner',
    })) }), origin);
  }

  const folderMatch = /^\/api\/workspace\/([0-9a-f-]{36})\/view\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === 'GET' && folderMatch) {
    const workspace = await requireWorkspaceMembership(user.auth_subject, folderMatch[1]);
    if (!workspace || workspace.workspace_id !== folderMatch[2]) {
      return sendJson(response, 404, failure('VIEW_NOT_FOUND', 'Workspace view not found.'), origin);
    }
    const spaces = await listSpaces(workspace.workspace_id);
    return sendJson(response, 200, success({
      view_id: workspace.workspace_id,
      name: workspace.workspace_name,
      icon: null,
      is_space: false,
      is_private: false,
      workspace_id: workspace.workspace_id,
      extra: { is_space: false, space_created_at: 0, space_icon: '', space_icon_color: '', space_permission: 0 },
      children: spaces.map((space) => ({
        view_id: space.space_id,
        name: space.name,
        icon: space.icon || null,
        is_space: true,
        is_private: space.visibility === 'private',
        workspace_id: workspace.workspace_id,
        access_level: 50,
        extra: {
          is_space: true,
          space_created_at: Math.floor(space.created_at.getTime() / 1000),
          space_icon: space.icon,
          space_icon_color: space.icon_color,
          space_permission: space.visibility === 'private' ? 1 : 0,
        },
        children: [],
      })),
    }), origin);
  }

  return sendJson(response, 404, failure('ROUTE_NOT_IMPLEMENTED', 'This Hambaft API route is not implemented yet.'), origin);
}

const server = createServer((request, response) => {
  route(request, response).catch((error) => {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) process.stderr.write(`Hambaft Core request failed: ${error?.name ?? 'Error'}\n`);
    const payload = failure(status === 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST', status === 500 ? 'The request could not be completed.' : error.message);
    if (
      new URL(request.url ?? '/', 'http://localhost').pathname.startsWith('/gotrue/') &&
      typeof error?.code === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(error.code)
    ) {
      payload.error_code = error.code;
    }
    sendJson(response, status, payload, request.headers.origin);
  });
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`Hambaft Core listening on port ${port}.\n`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
