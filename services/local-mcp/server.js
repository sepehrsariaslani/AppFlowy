import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { isReadOperation, verifyAgentRequest } from './agent-bridge.js';

import { JsonStore, StoreUnavailableError, readStoreCollections, readStoreEntry, updateStoreCollections } from './store.js';
import { cloudDiagnostics } from './cloud-diagnostics.js';
import { getSkillPrompt, listSkillPrompts } from './skill-catalog.js';
import { compactToolDefinitions, resolveCompactOperation } from './compact-tools.js';
import { recoverRecurringRuns, runDueRecurringTemplates } from './recurring-templates.js';
import { pollAutomationWatches, recoverAutomationWatches } from './automation-watches.js';
import { ToolError } from './tool-query.js';
import { workerDefinitions, isWorkerTool, executeWorkerTool } from './worker-tools.js';
import { componentDefinitions, isComponentTool, executeComponentTool } from './worker-components.js';
import { COMPACT_PATH, MANAGEMENT_PATH, MANAGEMENT_TOOLS, MCP_PATH, metadataForPath, resourceForPath, validResource } from './tool-profiles.js';
import { databaseAccess, executeExtended, extendedDefinitions, extendedSpec, runAudited, snapshotAutomationTrigger, validateSchema } from './workspace-tools.js';
import { mergeNativeFieldDescriptors, readNativeDatabase } from './native-database.js';
import {
  OAUTH_SCOPES,
  buildRedirectUri,
  clientSummary,
  isUuid,
  mintCloudUserToken,
  parseScopes,
  randomToken,
  sha256,
  validateRedirectUri,
  verifyGoTrueToken,
  verifyPkce,
} from './oauth.js';

const MAX_BODY_BYTES = 3 * 1024 * 1024;
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const CODE_TTL_SECONDS = 120;
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

class HttpError extends Error {
  constructor(status, error, reason = error, description = error) {
    super(description);
    this.status = status;
    this.error = error;
    this.reason = reason;
  }
}

function sendJson(res, status, value, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(value));
}

function sendEmpty(res, status = 204, headers = {}) {
  res.writeHead(status, { 'cache-control': 'no-store', ...headers });
  res.end();
}

function sendError(res, error) {
  if (error instanceof StoreUnavailableError) {
    sendJson(res, 503, {
      error: 'storage_unavailable', reason: 'temporarily_unavailable',
      error_description: 'ذخیره‌سازی سرویس MCP نیاز به بررسی مدیر دارد.',
    });
    return;
  }
  const status = error instanceof HttpError ? error.status : 500;
  const body = error instanceof HttpError
    ? { error: error.error, reason: error.reason, error_description: error.message }
    : { error: 'server_error', reason: 'server_error', error_description: 'خطای داخلی سرویس MCP رخ داد.' };
  if (status === 401) {
    sendJson(res, status, body, {
      'www-authenticate': `Bearer resource_metadata="${error.resourceMetadata}"`,
    });
    return;
  }
  sendJson(res, status, body);
}

async function readBody(req, max = MAX_BODY_BYTES) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > max) throw new HttpError(413, 'invalid_request', 'invalid_request', 'درخواست بیش از اندازه بزرگ است.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJson(req) {
  const raw = await readBody(req);
  try {
    const value = JSON.parse(raw || '{}');
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('not an object');
    return value;
  } catch {
    throw new HttpError(400, 'invalid_request', 'invalid_request', 'بدنهٔ JSON معتبر نیست.');
  }
}

async function readForm(req) {
  const raw = await readBody(req, 16 * 1024);
  return Object.fromEntries(new URLSearchParams(raw));
}

function bearerFrom(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim() || undefined;
}

const lastSessionWarning = new Map();
function reportSessionFailure(reason) {
  // Only fixed diagnostic codes are logged. Never include a token or identity.
  const allowed = ['token_format', 'token_algorithm', 'token_signature', 'token_expired', 'token_claims', 'cloud_rejected_session'];
  const code = allowed.includes(reason) ? reason : 'token_format';
  const now = Date.now();
  if (now - (lastSessionWarning.get(code) ?? 0) >= 30000) {
    lastSessionWarning.set(code, now);
    console.warn('[local-mcp] session rejected:', code);
  }
}

function requireMcpUser(req, config) {
  const token = bearerFrom(req);
  if (!token) throw new HttpError(401, 'invalid_session', 'invalid_session', 'ابتدا وارد حساب کاربری شوید.');
  try {
    return { token, claims: verifyGoTrueToken(token, config.jwtSecret) };
  } catch (error) {
    reportSessionFailure(error.reason);
    throw new HttpError(401, 'invalid_session', 'invalid_session', 'نشست ورود معتبر نیست؛ دوباره وارد شوید.');
  }
}

function safeClientUri(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash ? value : null;
  } catch {
    return null;
  }
}

function getPolicy(state, workspaceId) {
  return state.workspaces[workspaceId]?.approval_mode ?? 'approved_only';
}

function getApproved(state, workspaceId, clientId) {
  return Boolean(state.workspaces[workspaceId]?.approved_clients?.[clientId]);
}

function approvedClients(state, workspaceId) {
  const approvals = state.workspaces[workspaceId]?.approved_clients ?? {};
  return Object.entries(approvals).flatMap(([clientId, approval]) => {
    const client = state.clients[clientId];
    return client ? [{ ...clientSummary(client), approval_key: clientId, ...approval }] : [];
  });
}

function approveClient(state, workspaceId, clientId, claims) {
  if (!stateClientKnown(state.clients, clientId)) throw new HttpError(404, 'unknown_client', 'unknown_client');
  const workspace = state.workspaces[workspaceId] ??= { approval_mode: 'approved_only', approved_clients: {} };
  workspace.approved_clients ??= {};
  workspace.approved_clients[clientId] = {
    approved_by: claims.sub,
    approved_by_email: claims.email,
    approved_by_name: claims.user_metadata?.name ?? null,
    approved_at: new Date().toISOString(),
  };
  state.requests = state.requests.filter((item) => item.workspace_id !== workspaceId || item.client_id !== clientId);
}

function userRole(workspace) {
  const role = workspace?.role;
  if (role === 1 || role === 'Owner' || String(role).toLowerCase() === 'owner') return 'owner';
  if (role === 2 || role === 'Member' || String(role).toLowerCase() === 'member') return 'member';
  return 'guest';
}

export function extractData(payload, allowEmpty = false) {
  if (!payload || typeof payload !== 'object') throw new HttpError(502, 'temporarily_unavailable', 'temporarily_unavailable');
  if ('code' in payload && payload.code !== 'Ok' && payload.code !== 'OK' && payload.code !== 0) {
    if (payload.code === 1012) throw new HttpError(403, 'forbidden', 'permission_denied', 'Cloud دسترسی لازم به منبع را تأیید نکرد.');
    const error = new HttpError(502, 'temporarily_unavailable', 'upstream_application', 'سرویس محلی داده را نپذیرفت.');
    throw error;
  }
  if (!('data' in payload)) {
    if (allowEmpty) return null;
    throw new HttpError(502, 'temporarily_unavailable', 'temporarily_unavailable');
  }
  return payload.data;
}

export function createCloudApi(config, fetchImpl) {
  return async function cloudApi(path, token, options = {}) {
    const readOnly = !options.method || options.method === 'GET';
    const permissionRead = readOnly && /\/permission(?:\?|$)/.test(path);
    const attempts = permissionRead ? 4 : readOnly ? 3 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), readOnly ? 8_000 : 20_000);
      try {
        const response = await fetchImpl(new URL(path, config.cloudBaseUrl), {
          method: options.method ?? 'GET',
          redirect: 'error',
          signal: controller.signal,
          headers: {
            authorization: `Bearer ${token}`,
            accept: options.binary === true ? 'application/octet-stream' : 'application/json',
            ...(path.endsWith('/web-update') ? { 'client-version': 'web', 'device-id': 'hambaft-mcp' } : {}),
            ...(path.includes('/inline-comment') || path.endsWith('/comment/notification') ? { 'device-id': 'hambaft-mcp' } : {}),
            ...(typeof options.idempotencyKey === 'string' && /^[a-f0-9]{64}$/.test(options.idempotencyKey)
              ? { 'Idempotency-Key': options.idempotencyKey } : {}),
            ...(options.rawBody === undefined
              ? options.body === undefined ? {} : { 'content-type': 'application/json' }
              : { 'content-type': options.contentType ?? 'application/octet-stream' }),
          },
          ...(options.rawBody !== undefined ? { body: options.rawBody }
            : options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        });
        if (readOnly && [429, 500, 502, 503, 504].includes(response.status) && attempt + 1 < Math.min(3, attempts)) {
          await response.body?.cancel().catch(() => {});
          continue;
        }
        if (response.status === 429) {
          const error = new HttpError(429, 'rate_limited', 'rate_limited', 'محدودیت درخواست Cloud فعال است. کمی بعد دوباره تلاش کنید.');
          error.upstreamStatus = 429;
          error.diagnostics = cloudDiagnostics(path, options.method ?? 'GET', response, null, 'rate_limited');
          throw error;
        }
        if (response.status === 401) {
          reportSessionFailure('cloud_rejected_session');
          throw new HttpError(401, 'invalid_session', 'invalid_session');
        }
        if (response.status === 403 || response.status === 404) {
          const error = new HttpError(403, 'forbidden', 'not_workspace_member', 'این حساب به منبع درخواستی دسترسی ندارد.');
          error.upstreamStatus = response.status;
          error.diagnostics = cloudDiagnostics(path, options.method ?? 'GET', response, null, 'permission_or_missing');
          throw error;
        }
        if (!response.ok) {
          const error = new HttpError(502, 'temporarily_unavailable', 'upstream_http', 'Cloud محلی پاسخ موفق نداد.');
          error.upstreamStatus = response.status;
          let payload;
          try { payload = await response.json(); } catch { /* non-JSON response */ }
          error.diagnostics = cloudDiagnostics(path, options.method ?? 'GET', response, payload, 'http');
          throw error;
        }
        if (options.binary === true) {
          const limit = 2 * 1024 * 1024;
          if (Number(response.headers.get('content-length')) > limit) throw new HttpError(502, 'response_too_large', 'response_too_large');
          const reader = response.body?.getReader();
          if (!reader) throw new HttpError(502, 'invalid_response', 'invalid_response');
          const chunks = []; let size = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > limit) throw new HttpError(502, 'response_too_large', 'response_too_large');
              chunks.push(Buffer.from(value));
            }
          } finally { await reader.cancel().catch(() => {}); }
          return Buffer.concat(chunks);
        }
        const payload = await response.json();
        // This Cloud response explicitly means the permission proof expired
        // during resolution. Retry the proof itself, and require a fresh
        // successful authorization response before continuing.
        if (permissionRead && payload?.code === 1079 &&
            payload.message === 'permission resolver is busy: permission proof expired while completing the batch; retry later' &&
            attempt + 1 < attempts) continue;
        // Cloud can return an HTTP 200 envelope with a transient application error.
        if (readOnly && [-5, 1005, 1017, 1020, 1023, 1054, 1057].includes(payload?.code) && attempt + 1 < attempts) {
          continue;
        }
        let data;
        try { data = extractData(payload, options.method && options.method !== 'GET'); }
        catch (error) {
          if (error instanceof HttpError) error.diagnostics = cloudDiagnostics(path, options.method ?? 'GET', response, payload, 'application');
          throw error;
        }
        if (options.duplicateTask === true) {
          const taskId = response.headers.get('x-appflowy-duplicate-task-id');
          return { data, taskId: taskId && /^[A-Za-z0-9_-]{1,128}$/.test(taskId) ? taskId : null };
        }
        return data;
      } catch (error) {
        if (error instanceof HttpError) throw error;
        if (readOnly && attempt + 1 < attempts) continue;
        const failure = new HttpError(502, 'temporarily_unavailable', 'upstream_connection', 'ارتباط با Cloud محلی برقرار نشد.');
        failure.upstreamCause = controller.signal.aborted ? 'timeout' : 'connection_or_response';
        failure.diagnostics = cloudDiagnostics(path, options.method ?? 'GET', null, null, failure.upstreamCause);
        throw failure;
      } finally {
        clearTimeout(timeout);
      }
    }
  };
}

function workspacePath(workspaceId) {
  if (!isUuid(workspaceId)) throw new HttpError(400, 'invalid_request', 'invalid_request', 'شناسهٔ workspace معتبر نیست.');
  return `/api/workspace/${workspaceId}`;
}

function workspaceRole(workspaces, workspaceId) {
  if (!Array.isArray(workspaces)) throw new HttpError(502, 'temporarily_unavailable', 'temporarily_unavailable');
  const workspace = workspaces.find((item) => String(item.workspace_id ?? item.id).toLowerCase() === workspaceId.toLowerCase());
  return workspace ? { workspace, role: userRole(workspace) } : undefined;
}

async function requireWorkspace(cloudApi, accessToken, workspaceId, { owner = false } = {}) {
  workspacePath(workspaceId);
  const workspaces = await cloudApi('/api/workspace?include_role=true', accessToken);
  const member = workspaceRole(workspaces, workspaceId);
  if (!member || member.role === 'guest') {
    throw new HttpError(403, 'forbidden', member ? 'guest_not_allowed' : 'not_workspace_member', 'این حساب عضو مجاز این workspace نیست.');
  }
  if (owner && member.role !== 'owner') {
    throw new HttpError(403, 'forbidden', 'not_workspace_owner', 'این عملیات فقط برای مالک workspace مجاز است.');
  }
  return member;
}

function connectSummary(client, session) {
  return {
    ...clientSummary(client),
    scope: session.scope,
    connected_at: session.connected_at,
    family_id: session.family_id,
    device_label: client.client_name ?? null,
    last_used_at: session.last_used_at ?? null,
  };
}

function activeSession(session, now = Date.now()) {
  return !session.revoked_at && session.refresh_expires_at > now;
}

function protocolError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function toolResult(value, isError = false, meta) {
  const structured = meta
    ? isError ? { success: false, error: value, meta, warnings: [] }
      : { success: true, data: value, meta, warnings: [] }
    : typeof value === 'object' && value !== null ? Array.isArray(value) ? { items: value } : value : undefined;
  return {
    content: [{ type: 'text', text: typeof value === 'string' && !meta ? value : JSON.stringify(meta ? structured : value, null, 2) }],
    ...(structured ? { structuredContent: structured } : {}),
    ...(isError ? { isError: true } : {}),
  };
}

const TOOL_DEFINITIONS = [
  {
    name: 'list_databases',
    description: 'فهرست پایگاه‌های دادهٔ مجاز فضای کاری را همراه نام و شناسه نمایش می‌دهد.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    requiredScope: 'read',
  },
  {
    name: 'list_database_fields',
    description: 'فیلدهای پایگاه داده را همراه شناسه و نوع می‌خواند.',
    inputSchema: {
      type: 'object',
      properties: { database_id: { type: 'string', format: 'uuid' } },
      required: ['database_id'],
      additionalProperties: false,
    },
    requiredScope: 'read',
  },
];

const ALL_TOOLS = [
  ...TOOL_DEFINITIONS,
  ...extendedDefinitions,
  ...workerDefinitions,
  ...componentDefinitions,
];
const MANAGEMENT_DEFINITIONS = MANAGEMENT_TOOLS.map((name) => {
  const tool = ALL_TOOLS.find((item) => item.name === name);
  if (!tool) throw new Error('Unknown management tool: ' + name);
  return tool;
});

const COMPACT = compactToolDefinitions(ALL_TOOLS);

const TOOL_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    success: { type: 'boolean' }, data: {},
    error: { type: 'object', properties: {
      code: { type: 'string' }, message: { type: 'string' }, details: { type: 'object' }, retryable: { type: 'boolean' },
      error_code: { type: 'string' }, request_id: { type: 'string' }, upstream_status: { type: ['integer', 'null'] },
      cloud_code: { type: ['integer', 'null'] }, stage: { type: 'string' }, resource_type: { type: 'string' },
    }, required: ['code', 'message', 'details', 'retryable', 'error_code', 'request_id', 'upstream_status', 'cloud_code', 'stage', 'resource_type'] },
    meta: { type: 'object', properties: {
      request_id: { type: 'string' }, workspace_id: { type: 'string' }, schema_version: { type: 'string' },
      operation_id: { type: 'string' }, replayed: { type: 'boolean' },
    }, required: ['request_id', 'workspace_id', 'schema_version'] },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['success', 'meta', 'warnings'],
};

const rowDocumentBlockSchema = { type: 'object', properties: {
  id: { type: 'string' }, parent_id: { type: 'string' }, type: { type: 'string' }, text: { type: 'string' },
  data: { type: 'object' }, order: { type: 'integer' }, children: { type: 'array', items: { type: 'string' } },
  rich_text: { type: 'array', items: { type: 'object' } },
}, required: ['id', 'parent_id', 'type', 'text', 'data', 'order', 'children'] };
const rowDocumentDataSchemas = {
  ensure_row_document: { type: 'object', properties: { row_id: { type: 'string' }, document_id: { type: 'string' },
    has_doc: { type: 'boolean' }, created: { type: 'boolean' }, document_revision: { type: 'string' } },
  required: ['row_id', 'document_id', 'has_doc', 'created', 'document_revision'] },
};
const stringArray = { type: 'array', items: { type: 'string' } };
const nullableString = { type: ['string', 'null'] };
const objectResult = (properties, required) => ({ type: 'object', properties, required });
const stringResult = { type: 'string' }, booleanResult = { type: 'boolean' }, integerResult = { type: 'integer' };
const iconResult = objectResult({ ty: integerResult, value: stringResult }, ['ty', 'value']);
const iconPageResult = { page_id: stringResult, icon: iconResult, revision: stringResult };
rowDocumentDataSchemas.list_page_icons = objectResult({
  icons: { type: 'array', items: objectResult({ id: stringResult, group_name: stringResult, name: stringResult }, ['id', 'group_name', 'name']) },
  total: integerResult, next_offset: { type: ['integer', 'null'] }, colors: stringArray,
}, ['icons', 'total', 'next_offset', 'colors']);
for (const name of ['set_page_icon', 'set_page_icon_color']) {
  rowDocumentDataSchemas[name] = objectResult(iconPageResult, ['page_id', 'icon', 'revision']);
}
for (const name of ['get_database_icon', 'set_database_icon', 'set_database_icon_color']) {
  rowDocumentDataSchemas[name] = objectResult({ database_id: stringResult, ...iconPageResult,
    ...(name === 'get_database_icon' ? { icon: { anyOf: [iconResult, { type: 'null' }] } } : {}) },
  ['database_id', 'page_id', 'icon', 'revision']);
}
const appendRowResult = objectResult({ page_id: stringResult, row_id: stringResult, document_id: stringResult,
  revision: stringResult, block_ids: stringArray }, ['page_id', 'row_id', 'document_id', 'revision', 'block_ids']);
for (const name of ['append_row_blocks', 'append_row_document_blocks', 'append_row_markdown']) rowDocumentDataSchemas[name] = appendRowResult;
for (const name of ['update_row_document_block', 'move_row_document_block', 'delete_row_document_block']) {
  rowDocumentDataSchemas[name] = objectResult({ page_id: stringResult, row_id: stringResult, document_id: stringResult,
    revision: stringResult, block_id: stringResult, deleted: booleanResult }, ['row_id', 'document_id', 'revision', 'block_id']);
}
const replaceRowResult = { oneOf: [
  objectResult({ preview_id: stringResult, removed_block_count: integerResult, new_block_count: integerResult,
    requires_confirmation: booleanResult, expires_in: integerResult },
  ['preview_id', 'removed_block_count', 'new_block_count', 'requires_confirmation', 'expires_in']),
  objectResult({ page_id: stringResult, removed_block_count: integerResult, new_block_count: integerResult,
    block_ids: stringArray, revision: stringResult, document_id: stringResult, row_id: stringResult },
  ['page_id', 'removed_block_count', 'new_block_count', 'block_ids']),
] };
rowDocumentDataSchemas.replace_row_blocks = rowDocumentDataSchemas.replace_row_document_blocks = replaceRowResult;
const convertRowResult = { oneOf: [
  objectResult({ preview_id: stringResult, requires_confirmation: booleanResult, hide_view_id: nullableString,
    original_values_preserved: booleanResult, database_revision: stringResult, next_offset: { type: ['integer', 'null'] },
    rows: { type: 'array', items: objectResult({
      rowId: stringResult, rowRevision: stringResult, documentRevision: nullableString, documentId: stringResult,
      blocks: { type: 'array', items: { type: 'object' } }, skipped: stringArray,
    }, ['rowId', 'rowRevision', 'documentRevision', 'documentId', 'blocks', 'skipped']) } },
  ['preview_id', 'requires_confirmation', 'hide_view_id', 'original_values_preserved', 'rows']),
  objectResult({ original_values_preserved: booleanResult, hidden_in_view_id: nullableString,
    database_revision: stringResult, next_offset: { type: ['integer', 'null'] },
    rows: { type: 'array', items: objectResult({ row_id: stringResult, block_ids: stringArray, skipped: booleanResult,
      revision: stringResult }, ['row_id']) } }, ['original_values_preserved', 'hidden_in_view_id', 'rows']),
] };
rowDocumentDataSchemas.convert_row_fields_to_blocks = rowDocumentDataSchemas.bulk_convert_row_fields_to_blocks = convertRowResult;
for (const name of ['get_row_document', 'get_row_document_blocks']) rowDocumentDataSchemas[name] = {
  type: 'object', properties: { document_id: stringResult, has_doc: booleanResult,
    blocks: { type: 'array', items: rowDocumentBlockSchema }, markdown: stringResult, markdown_complete: booleanResult,
    truncated: booleanResult, total: integerResult, next_offset: { type: ['integer', 'null'] },
    revision: stringResult, revision_type: { type: 'string', enum: ['row', 'document'] } },
  required: ['document_id', 'has_doc', 'blocks'],
};
rowDocumentDataSchemas.batch_update_row_documents = objectResult({
  results: { type: 'array', items: objectResult({ row_id: stringResult, success: booleanResult,
    result: objectResult({ row_id: stringResult, document_id: stringResult, revision: stringResult,
      results: { type: 'array', items: { type: 'object' } } }, ['row_id', 'document_id', 'revision', 'results']),
    error: objectResult({ code: stringResult, error_code: stringResult, message: stringResult, request_id: stringResult,
      upstream_status: { type: ['integer', 'null'] }, cloud_code: { type: ['integer', 'null'] }, stage: stringResult,
      resource_type: stringResult, details: { type: 'object' }, retryable: booleanResult },
    ['code', 'error_code', 'message', 'request_id', 'upstream_status', 'cloud_code', 'stage', 'resource_type', 'details', 'retryable']) }, ['row_id', 'success']) },
  succeeded: integerResult, failed: integerResult, partial_failure: booleanResult,
}, ['results', 'succeeded', 'failed', 'partial_failure']);
const templateMetadata = { template_id: stringResult, name: stringResult, doc_view_id: stringResult,
  is_document_empty: booleanResult, embedded_databases: { type: 'array', items: { type: 'object' } },
  default_cells: { type: 'array', items: { type: 'object' } }, created_at_ms: integerResult, updated_at_ms: integerResult,
  icon: stringResult, cover: stringResult };
const templateResult = objectResult({ ...templateMetadata,
  doc_data: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 255 } } },
['template_id', 'name', 'doc_data', 'is_document_empty', 'embedded_databases', 'default_cells', 'created_at_ms', 'updated_at_ms']);
rowDocumentDataSchemas.get_database_row_template = objectResult({ template: templateResult, default_template_id: nullableString,
  revision: stringResult }, ['template', 'default_template_id', 'revision']);
rowDocumentDataSchemas.list_database_row_templates = objectResult({ templates: { type: 'array', items: objectResult(templateMetadata,
  ['template_id', 'name']) }, default_template_id: nullableString, revision: stringResult }, ['templates', 'default_template_id', 'revision']);
for (const name of ['create_database_row_template', 'update_database_row_template', 'set_default_database_row_template', 'delete_database_row_template']) {
  rowDocumentDataSchemas[name] = objectResult({ template_id: nullableString, revision: stringResult }, ['template_id', 'revision']);
}
rowDocumentDataSchemas.apply_database_row_template = objectResult({ row_id: stringResult, document_id: stringResult,
  revision: stringResult, block_ids: stringArray }, ['row_id', 'document_id', 'revision', 'block_ids']);
rowDocumentDataSchemas.get_database_row = objectResult({ row_id: stringResult, database_id: stringResult, document_id: stringResult,
  has_doc: { type: ['boolean', 'null'] }, document_revision: nullableString, row_revision: nullableString,
  document_status: { type: 'string', enum: ['missing', 'available', 'permission_denied', 'unavailable'] },
  permissions: objectResult({ can_read: { type: ['boolean', 'null'] }, can_write: { type: ['boolean', 'null'] } }, ['can_read', 'can_write']),
}, ['row_id', 'database_id', 'document_id', 'has_doc', 'document_revision', 'row_revision', 'document_status', 'permissions']);

// Tool definitions are static for the lifetime of the process. Cache the
// serialized result separately for each public profile, keeping request IDs
// outside the cache.
const toolListCache = new Map();
function sendToolList(res, profile, definitions, id) {
  let cached = toolListCache.get(profile);
  if (!cached) {
    const tools = definitions.map(({ requiredScope, requiredScopes, destructive, ...tool }) => {
      const scopes = requiredScopes ? [...requiredScopes] : requiredScope === 'read' ? ['read'] : ['read', requiredScope];
      if (!requiredScopes && ['remove_workspace_member', 'delete_template', 'update_member_role'].includes(tool.name)) scopes.push('delete');
      const securitySchemes = [{ type: 'oauth2', scopes }];
      const dataSchema = rowDocumentDataSchemas[tool.name];
      const outputSchema = dataSchema ? { ...TOOL_OUTPUT_SCHEMA, properties: { ...TOOL_OUTPUT_SCHEMA.properties, data: dataSchema } } : TOOL_OUTPUT_SCHEMA;
      return { ...tool, outputSchema, securitySchemes,
        annotations: { readOnlyHint: requiredScope === 'read', destructiveHint: Boolean(destructive), openWorldHint: false },
        _meta: { securitySchemes } };
    });
    cached = { count: tools.length, suffix: Buffer.from(',"result":' + JSON.stringify({ tools }) + '}') };
    toolListCache.set(profile, cached);
  }
  const prefix = Buffer.from('{"jsonrpc":"2.0"' + (id === undefined ? '' : ',"id":' + JSON.stringify(id)));
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'content-length': prefix.length + cached.suffix.length,
  });
  res.write(prefix);
  res.end(cached.suffix);
  console.info(JSON.stringify({ event: 'mcp_tools_list', profile, count: cached.count, version: '1.73.0' }));
}

export function toolFailure(error) {
  if (error instanceof ToolError) return {
    code: error.code, message: error.message, details: error.details, retryable: error.retryable,
  };
  if (error instanceof HttpError) return {
    code: error.status === 401 ? 'INVALID_SESSION' : error.status === 403 ? 'PERMISSION_DENIED'
      : error.status === 429 ? 'RATE_LIMITED' : error.status === 400 ? 'VALIDATION_ERROR' : 'UPSTREAM_ERROR',
    message: error.message, details: {
      ...(error.upstreamStatus ? { upstream_status: error.upstreamStatus } : {}),
      ...(error.upstreamCause ? { cause: error.upstreamCause } : {}),
      ...(error.diagnostics ?? {}),
    }, retryable: error.status === 429 || error.status >= 500,
  };
  return { code: 'INTERNAL_ERROR', message: 'اجرای ابزار ناموفق بود.', details: {}, retryable: false };
}

function describeToolFailure(error, name, requestId) {
  const failure = toolFailure(error), details = failure.details ?? {};
  name = typeof name === 'string' ? name : '';
  const resource = /row.*document|document.*row|row_blocks|row_markdown|row_fields_to_blocks/.test(name) ? 'database_row_document'
    : name.includes('row_template') ? 'database_row_template' : name.includes('row') ? 'database_row'
    : name.includes('database') ? 'database' : name.includes('document') ? 'document' : 'workspace';
  return { ...failure, error_code: failure.code, request_id: details.request_id ?? requestId,
    upstream_status: details.upstream_status ?? null, cloud_code: details.cloud_code ?? null,
    stage: details.stage ?? 'tool_execution', resource_type: resource };
}

function validateToolArgs(name, args) {
  if (!args || Array.isArray(args) || typeof args !== 'object') throw new HttpError(400, 'invalid_request', 'invalid_request');
  if (name === 'list_databases' && !Object.keys(args).length) return {};
  if (name === 'list_database_fields' && Object.keys(args).length === 1 && isUuid(args.database_id)) {
    return { database_id: args.database_id };
  }
  throw new HttpError(400, 'invalid_request', 'invalid_request', 'ورودی ابزار معتبر نیست.');
}

function requireScope(session, scope) {
  const scopes = parseScopes(session.scope);
  if (!scopes.includes(scope)) throw new HttpError(403, 'insufficient_scope', 'invalid_scope', 'این اتصال مجوز لازم برای اجرای ابزار را ندارد.');
}

function collectViews(view, map) {
  if (!view || typeof view !== 'object') return;
  for (const key of ['view_id', 'id']) {
    if (typeof view[key] === 'string' && typeof view.name === 'string') map.set(view[key], view.name);
  }
  if (Array.isArray(view.children)) for (const child of view.children) collectViews(child, map);
}

async function executeTool(name, args, session, config, cloudApi) {
  const cloudToken = mintCloudUserToken(session, config.jwtSecret);
  const base = workspacePath(session.workspace_id);
  if (name === 'list_databases') {
    const [databases, folder] = await Promise.all([
      cloudApi(`${base}/database`, cloudToken),
      cloudApi(`${base}/folder?depth=10`, cloudToken),
    ]);
    const viewNames = new Map();
    collectViews(folder, viewNames);
    if (!Array.isArray(databases)) throw new HttpError(502, 'temporarily_unavailable', 'temporarily_unavailable');
    const accessible = [];
    // Permission checks remain mandatory. Bound concurrency to protect Cloud's connection pool.
    for (let offset = 0; offset < databases.length; offset += 4) {
      const batch = await Promise.all(databases.slice(offset, offset + 4).map(async (database) => {
        try {
          await databaseAccess(cloudApi, cloudToken, base, database.id);
          return database;
        } catch (error) {
          if ((error instanceof ToolError && error.code === 'PERMISSION_DENIED') || (error instanceof HttpError && error.status === 403)) return null;
          throw error;
        }
      }));
      accessible.push(...batch.filter(Boolean));
    }
    return accessible.map((database) => ({
      id: database.id,
      name: viewNames.get(database.id) ?? database.views?.map((view) => viewNames.get(view.view_id)).find(Boolean) ?? 'پایگاه داده',
      views: (database.views ?? []).map((view) => ({ id: view.view_id, name: viewNames.get(view.view_id) ?? null })),
    }));
  }
  if (name === 'list_database_fields') {
    await databaseAccess(cloudApi, cloudToken, base, args.database_id);
    const fields = await cloudApi(`${base}/database/${args.database_id}/fields`, cloudToken);
    if (!Array.isArray(fields)) throw new ToolError('UPSTREAM_ERROR', 'ساختار فیلدها معتبر نیست.', true);
    const native = await readNativeDatabase({ cloud: cloudApi, token: cloudToken, workspaceId: session.workspace_id, databaseId: args.database_id });
    try { return mergeNativeFieldDescriptors(fields, native); } finally { native.doc.destroy(); }
  }
  throw new HttpError(404, 'method_not_found', 'method_not_found');
}

async function accessSession(store, accessToken) {
  const hash = sha256(accessToken);
  const candidates = typeof store.sessionsByAccessHash === 'function'
    ? await store.sessionsByAccessHash(hash)
    : await store.read((state) => Object.values(state.sessions).filter((session) => session.access_hash === hash));
  const now = Date.now();
  return candidates.find((session) => session.access_hash === hash && activeSession(session, now) && session.access_expires_at > now);
}

function authChallenge(config, path = MCP_PATH) {
  return `Bearer resource_metadata="${metadataForPath(config.origin, path)}"`;
}

export function createLocalMcpServer({ config, store, fetchImpl = fetch }) {
  const cloudApi = createCloudApi(config, fetchImpl);
  const rateLimits = new Map();
  const toolLimits = new Map();

  const limitTool = (session, scope) => {
    const now = Date.now();
    const key = `${session.workspace_id}:${session.user_id}:${scope}`;
    let entry = toolLimits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (toolLimits.size >= 10000) {
        for (const [id, value] of toolLimits) if (value.resetAt <= now) toolLimits.delete(id);
        if (toolLimits.size >= 10000) throw new ToolError('RATE_LIMITED', 'تعداد درخواست‌ها بیش از حد مجاز است.', true);
      }
      entry = { count: 0, resetAt: now + 60000 };
      toolLimits.set(key, entry);
    }
    if (++entry.count > (scope === 'read' ? 120 : 60)) {
      throw new ToolError('RATE_LIMITED', 'تعداد درخواست‌ها بیش از حد مجاز است.', true);
    }
  };

  const rateLimit = (req, key, max) => {
    const now = Date.now();
    const identity = `${req.socket.remoteAddress ?? 'unknown'}:${key}`;
    const previous = rateLimits.get(identity);
    if (!previous || previous.resetAt <= now) {
      rateLimits.set(identity, { count: 1, resetAt: now + 60_000 });
      return;
    }
    previous.count += 1;
    if (previous.count > max) throw new HttpError(429, 'rate_limited', 'rate_limited', 'درخواست‌های زیادی ارسال شده است؛ کمی بعد دوباره تلاش کنید.');
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', config.origin);
    try {
      if (req.method === 'POST' && url.pathname === '/internal/agent-tools') {
        const raw = await readBody(req);
        if (!verifyAgentRequest(config.jwtSecret, req.headers['x-agent-time'], raw, req.headers['x-agent-signature']))
          throw new HttpError(403, 'forbidden');
        let input, claims;
        try {
          input = JSON.parse(raw);
          if (!isUuid(input.workspaceId)) throw new Error();
          claims = verifyGoTrueToken(input.token, config.jwtSecret);
        } catch { throw new HttpError(401, 'invalid_session'); }
        await requireWorkspace(cloudApi, input.token, input.workspaceId);
        const session = { workspace_id: input.workspaceId, user_id: claims.sub, email: claims.email,
          gotrue_session_id: claims.session_id, gotrue_role: claims.role, gotrue_audience: claims.aud,
          family_id: claims.session_id, scope: 'read write delete admin' };
        if (input.action === 'search') {
          const query = typeof input.query === 'string' ? input.query.slice(0, 200).toLowerCase() : '';
          const offset = Number.isSafeInteger(input.offset) && input.offset >= 0 ? input.offset : 0;
          const matches = ALL_TOOLS.filter(t => (t.name + ' ' + t.description).toLowerCase().includes(query));
          sendJson(res, 200, { tools: matches.slice(offset, offset + 40).map(t => ({ name: t.name,
            description: t.description, readOnly: isReadOperation(t) })), nextOffset: offset + 40 < matches.length ? offset + 40 : null });
          return;
        }
        const tool = ALL_TOOLS.find(t => t.name === input.name);
        if (!tool) throw new HttpError(404, 'unknown_tool');
        if (input.action === 'describe') {
          sendJson(res, 200, { name: tool.name, description: tool.description, parameters: tool.inputSchema,
            readOnly: isReadOperation(tool), destructive: Boolean(tool.destructive) });
          return;
        }
        const preparation=input.action==='prepare' && ['generate_worker_component','preview_worker_component'].includes(tool.name);
        if (!preparation && (!['read', 'write'].includes(input.action) || (input.action === 'read') !== isReadOperation(tool) ||
            input.action === 'write' && input.approved !== true)) throw new HttpError(403, 'approval_required');
        const args = input.arguments;
        validateSchema(tool.inputSchema, args);
        const context = { cloud: cloudApi, token: input.token, workspaceId: input.workspaceId, userId: claims.sub,
          scope: session.scope, store, origin: config.origin, agentsUrl: config.agentsUrl, sessionId: claims.session_id,
          toolDefinitions: ALL_TOOLS };
        try {
          const result = isComponentTool(tool.name) ? { data: await executeComponentTool(tool.name,args,context,fetchImpl) }
            : isWorkerTool(tool.name) ? { data: await executeWorkerTool(tool.name, args, session, config, input.token, fetchImpl) }
            : extendedSpec(tool.name) ? await runAudited(tool.name, args, context, () => executeExtended(tool.name, args, context))
            : { data: await executeTool(tool.name, validateToolArgs(tool.name, args), session, config, cloudApi) };
          sendJson(res, 200, { result: result.data, operationId: result.operationId ?? null });
        } catch (error) {
          const details=isComponentTool(tool.name) && error instanceof ToolError
            ? error.code==='PARTIAL_FAILURE' ? Object.fromEntries(['instance_id','database_id','view_id','operation_id','cause']
                .filter(key=>typeof error.details[key]==='string').map(key=>[key,error.details[key]]))
              : error.code==='BUILD_FAILED' ? {diagnostic:error.details.diagnostic} : undefined : undefined;
          sendJson(res, 502, { error: error instanceof ToolError ? error.code : 'tool_failed', ...(details ? {details} : {}) });
        }
        return;
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        const healthy = typeof store.checkHealth === 'function' ? await store.checkHealth() : store.healthy !== false;
        sendJson(res, healthy ? 200 : 503, {
          status: healthy ? 'ok' : 'unavailable', service: 'hambaft-local-mcp',
          ...(!healthy ? { reason: 'storage_unavailable' } : {}),
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/.well-known/oauth-authorization-server') {
        sendJson(res, 200, {
          issuer: config.origin,
          authorization_endpoint: `${config.origin}/oauth/mcp/authorize`,
          token_endpoint: `${config.origin}/api/mcp/oauth/token`,
          registration_endpoint: `${config.origin}/api/mcp/oauth/register`,
          revocation_endpoint: `${config.origin}/api/mcp/oauth/revoke`,
          scopes_supported: OAUTH_SCOPES,
          response_types_supported: ['code'],
          response_modes_supported: ['query'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          token_endpoint_auth_methods_supported: ['none'],
          revocation_endpoint_auth_methods_supported: ['none'],
          code_challenge_methods_supported: ['S256'],
          authorization_response_iss_parameter_supported: true,
          client_id_metadata_document_supported: false,
        });
        return;
      }

      if (req.method === 'GET' && [
        '/.well-known/oauth-protected-resource',
        '/.well-known/oauth-protected-resource/mcp',
        '/.well-known/oauth-protected-resource/mcp/manage',
        '/.well-known/oauth-protected-resource/mcp/agent',
      ].includes(url.pathname)) {
        const path = url.pathname.endsWith('/mcp/agent') ? COMPACT_PATH : url.pathname.endsWith('/mcp/manage') ? MANAGEMENT_PATH : MCP_PATH;
        sendJson(res, 200, {
          resource: resourceForPath(config.origin, path),
          authorization_servers: [config.origin],
          scopes_supported: OAUTH_SCOPES,
          bearer_methods_supported: ['header'],
          resource_documentation: `${config.origin}/oauth/mcp/setup`,
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/oauth/register') {
        rateLimit(req, 'register', 30);
        const body = await readJson(req);
        if (!Array.isArray(body.redirect_uris) || body.redirect_uris.length < 1 || body.redirect_uris.length > 20 || body.redirect_uris.some((uri) => !validateRedirectUri(uri))) {
          throw new HttpError(400, 'invalid_client_metadata', 'invalid_request', 'نشانی بازگشت باید HTTPS باشد؛ HTTP فقط برای localhost پذیرفته می‌شود.');
        }
        const name = typeof body.client_name === 'string' ? body.client_name.trim().slice(0, 120) || 'MCP client' : 'MCP client';
        if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none') {
          throw new HttpError(400, 'invalid_client_metadata', 'invalid_request', 'فقط کلاینت عمومی با روش بدون secret پشتیبانی می‌شود.');
        }
        const existingCount = await readStoreCollections(store, ['clients'], (state) => Object.keys(state.clients).length);
        if (existingCount >= 1000) throw new HttpError(429, 'registration_not_allowed', 'request_limit');
        const clientId = randomToken('hbf_');
        const client = {
          client_id: clientId,
          client_name: name,
          client_uri: safeClientUri(body.client_uri),
          logo_uri: null,
          redirect_uris: [...new Set(body.redirect_uris)],
          created_at: Date.now(),
        };
        await updateStoreCollections(store, ['clients'], (state) => { state.clients[clientId] = client; });
        sendJson(res, 201, {
          client_id: clientId,
          client_name: client.client_name,
          client_uri: client.client_uri ?? undefined,
          logo_uri: client.logo_uri ?? undefined,
          redirect_uris: client.redirect_uris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          client_id_issued_at: Math.floor(client.created_at / 1000),
          client_secret_expires_at: 0,
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/mcp/clients') {
        const id = url.searchParams.get('client_id') ?? '';
        const client = await readStoreEntry(store, 'clients', id);
        if (!client) throw new HttpError(404, 'unknown_client', 'unknown_client', 'برنامهٔ درخواست‌دهنده ثبت نشده است.');
        sendJson(res, 200, clientSummary(client));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/authorize/deny') {
        const body = await readJson(req);
        const client = await readStoreEntry(store, 'clients', body.client_id);
        if (!client) throw new HttpError(404, 'unknown_client', 'unknown_client');
        const redirectUrl = buildRedirectUri(client, body.redirect_uri, { error: 'access_denied', state: body.state }, config.origin);
        sendJson(res, 200, { redirect_url: redirectUrl });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/authorize/code') {
        rateLimit(req, 'authorize', 60);
        const body = await readJson(req);
        const { token, claims } = requireMcpUser(req, config);
        const client = await readStoreEntry(store, 'clients', body.client_id);
        if (!client) throw new HttpError(404, 'unknown_client', 'unknown_client');
        if (!client.redirect_uris.includes(body.redirect_uri) || !validateRedirectUri(body.redirect_uri)) throw new HttpError(400, 'invalid_redirect_uri', 'invalid_redirect_uri');
        if (typeof body.state === 'string' && body.state.length > 512) throw new HttpError(400, 'invalid_request', 'invalid_request');
        if (typeof body.code_challenge !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(body.code_challenge) || body.code_challenge_method !== 'S256') {
          throw new HttpError(400, 'invalid_request', 'invalid_request', 'درخواست PKCE معتبر نیست.');
        }
        const resource = body.resource || `${config.origin}/mcp`;
        if (!validResource(config.origin, resource)) throw new HttpError(400, 'invalid_target', 'invalid_target');
        await requireWorkspace(cloudApi, token, body.workspace_id);
        const scope = parseScopes(body.scope, { includeOffline: true });
        if (body.scope && body.scope.split(/\s+/).filter(Boolean).some((item) => !OAUTH_SCOPES.includes(item))) {
          throw new HttpError(400, 'invalid_scope', 'invalid_scope');
        }
        if (!scope.includes('read')) scope.unshift('read');
        if (!scope.includes('offline_access')) scope.push('offline_access');
        const approvalState = await readStoreCollections(store, ['workspaces'], (state) => ({
          policy: getPolicy(state, body.workspace_id),
          approved: getApproved(state, body.workspace_id, client.client_id),
        }));
        if (approvalState.policy !== 'any' && !approvalState.approved) {
          throw new HttpError(403, 'forbidden', 'client_not_approved', 'مالک workspace باید ابتدا این برنامه را تأیید کند.');
        }
        const code = randomToken('hbf_code_');
        const now = Date.now();
        await updateStoreCollections(store, ['codes'], (state) => {
          state.codes[sha256(code)] = {
            client_id: client.client_id,
            redirect_uri: body.redirect_uri,
            challenge: body.code_challenge,
            challenge_method: 'S256',
            workspace_id: body.workspace_id,
            user_id: claims.sub,
            email: claims.email,
            gotrue_session_id: claims.session_id,
            gotrue_role: claims.role,
            gotrue_audience: claims.aud,
            scope: [...new Set(scope)].join(' '),
            resource,
            state: body.state,
            expires_at: now + CODE_TTL_SECONDS * 1000,
          };
        });
        const redirectUrl = buildRedirectUri(client, body.redirect_uri, { code, state: body.state }, config.origin);
        sendJson(res, 200, { redirect_url: redirectUrl });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/oauth/token') {
        rateLimit(req, 'token', 120);
        const body = await readForm(req);
        if (body.grant_type === 'authorization_code') {
          const code = body.code ?? '';
          const exchange = await updateStoreCollections(store, ['codes', 'sessions'], (state) => {
            const hash = sha256(code);
            const grant = state.codes[hash];
            const now = Date.now();
            if (!grant || grant.expires_at <= now || grant.client_id !== body.client_id || grant.redirect_uri !== body.redirect_uri) {
              throw new HttpError(400, 'invalid_grant', 'invalid_grant', 'کد OAuth معتبر یا قابل استفاده نیست.');
            }
            if (body.resource && body.resource !== grant.resource) throw new HttpError(400, 'invalid_target', 'invalid_target');
            if (!verifyPkce(body.code_verifier, grant.challenge, grant.challenge_method)) throw new HttpError(400, 'invalid_grant', 'invalid_grant', 'بررسی PKCE ناموفق بود.');
            delete state.codes[hash];
            const session = createSession(grant, now);
            state.sessions[session.stored.family_id] = session.stored;
            return session;
          });
          sendTokenResponse(res, exchange, config.origin);
          return;
        }
        if (body.grant_type === 'refresh_token') {
          const refreshed = await updateStoreCollections(store, ['sessions'], (state) => {
            const hash = sha256(body.refresh_token ?? '');
            const old = Object.values(state.sessions).find((session) => session.refresh_hash === hash);
            const now = Date.now();
            if (!old || !activeSession(old, now) || old.refresh_expires_at <= now || old.client_id !== body.client_id) {
              throw new HttpError(400, 'invalid_grant', 'invalid_grant', 'توکن تمدید معتبر نیست یا لغو شده است.');
            }
            if (body.resource && body.resource !== old.resource) throw new HttpError(400, 'invalid_target', 'invalid_target');
            const accessToken = randomToken('hbf_at_');
            const refreshToken = randomToken('hbf_rt_');
            old.access_hash = sha256(accessToken);
            old.refresh_hash = sha256(refreshToken);
            old.access_expires_at = now + ACCESS_TTL_SECONDS * 1000;
            old.refresh_expires_at = now + REFRESH_TTL_SECONDS * 1000;
            old.last_used_at = Math.floor(now / 1000);
            return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS, scope: old.scope, resource: old.resource };
          });
          sendTokenResponse(res, refreshed, config.origin);
          return;
        }
        throw new HttpError(400, 'unsupported_grant_type', 'invalid_request');
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/oauth/revoke') {
        const body = await readForm(req);
        const tokenHash = sha256(body.token ?? '');
        await updateStoreCollections(store, ['sessions'], (state) => {
          const session = Object.values(state.sessions).find((item) => item.access_hash === tokenHash || item.refresh_hash === tokenHash);
          if (session && (!body.client_id || body.client_id === session.client_id)) session.revoked_at = Date.now();
        });
        sendEmpty(res, 200);
        return;
      }

      const adminMatch = url.pathname.match(/^\/api\/mcp\/admin\/workspaces\/([^/]+)\/(settings|approvals|connections|access-requests)$/);
      if (adminMatch) {
        const [, workspaceId, section] = adminMatch;
        const { token, claims } = requireMcpUser(req, config);
        await requireWorkspace(cloudApi, token, workspaceId, { owner: true });
        if (section === 'settings' && (req.method === 'GET' || req.method === 'PUT')) {
          let autoApproved = [];
          if (req.method === 'PUT') {
            const body = await readJson(req);
            if (!['approved_only', 'verified_and_approved', 'any'].includes(body.approval_mode)) {
              throw new HttpError(400, 'invalid_request', 'invalid_request');
            }
            autoApproved = await updateStoreCollections(store, ['sessions', 'workspaces', 'clients', 'requests'], (state) => {
              const added = [];
              if (body.approval_mode !== 'any') {
                for (const session of Object.values(state.sessions)) {
                  if (session.workspace_id === workspaceId && activeSession(session) && !getApproved(state, workspaceId, session.client_id)) {
                    approveClient(state, workspaceId, session.client_id, claims);
                    added.push(session.client_id);
                  }
                }
              }
              const workspace = state.workspaces[workspaceId] ??= { approved_clients: {} };
              workspace.approval_mode = body.approval_mode;
              workspace.updated_by = claims.sub;
              workspace.updated_at = new Date().toISOString();
              return added;
            });
          }
          const settings = await readStoreCollections(store, ['workspaces', 'clients'], (state) => ({
            workspace_id: workspaceId,
            approval_mode: getPolicy(state, workspaceId),
            updated_by: state.workspaces[workspaceId]?.updated_by ?? null,
            updated_at: state.workspaces[workspaceId]?.updated_at ?? null,
            approved_clients: approvedClients(state, workspaceId),
          }));
          if (req.method === 'PUT') settings.auto_approved_clients = settings.approved_clients.filter((item) => autoApproved.includes(item.client_id));
          sendJson(res, 200, settings);
          return;
        }
        if (section === 'approvals' && req.method === 'PUT') {
          const clientId = url.searchParams.get('client_id');
          await updateStoreCollections(store, ['clients', 'workspaces', 'requests'], (state) => approveClient(state, workspaceId, clientId, claims));
          sendJson(res, 200, { approved: true });
          return;
        }
        if (section === 'approvals' && req.method === 'DELETE') {
          const clientId = url.searchParams.get('client_id');
          if (!clientId) throw new HttpError(400, 'invalid_request', 'invalid_request');
          const disconnected = await updateStoreCollections(store, ['workspaces', 'sessions'], (state) => {
            const approvals = state.workspaces[workspaceId]?.approved_clients;
            if (approvals) delete approvals[clientId];
            let count = 0;
            for (const session of Object.values(state.sessions)) {
              if (session.workspace_id === workspaceId && session.client_id === clientId && activeSession(session)) {
                session.revoked_at = Date.now();
                count += 1;
              }
            }
            return count;
          });
          sendJson(res, 200, { disconnected });
          return;
        }
        if (section === 'access-requests' && req.method === 'GET') {
          const requests = await readStoreCollections(store, ['requests', 'clients'], (state) => state.requests.filter((item) => item.workspace_id === workspaceId)
            .flatMap((item) => state.clients[item.client_id] ? [{ ...clientSummary(state.clients[item.client_id]), ...item, approval_key: item.client_id }] : []));
          sendJson(res, 200, { requests });
          return;
        }
        if (section === 'access-requests' && req.method === 'DELETE') {
          const clientId = url.searchParams.get('client_id');
          const dismissed = await updateStoreCollections(store, ['requests'], (state) => {
            const found = state.requests.some((item) => item.workspace_id === workspaceId && item.client_id === clientId);
            state.requests = state.requests.filter((item) => item.workspace_id !== workspaceId || item.client_id !== clientId);
            return found;
          });
          sendJson(res, 200, { dismissed });
          return;
        }
        if (section === 'connections' && req.method === 'GET') {
          const connections = await readStoreCollections(store, ['sessions', 'clients'], (state) => Object.values(state.sessions)
            .filter((session) => session.workspace_id === workspaceId && activeSession(session) && state.clients[session.client_id])
            .map((session) => ({ ...connectSummary(state.clients[session.client_id], session), workspace_id: workspaceId, user_uuid: session.user_id, user_email: session.email })));
          sendJson(res, 200, { connections });
          return;
        }
        if (section === 'connections' && req.method === 'DELETE') {
          const clientId = url.searchParams.get('client_id');
          const userId = url.searchParams.get('user_uuid');
          const familyId = url.searchParams.get('family_id');
          const all = url.searchParams.get('all') === 'true';
          if (!all && !clientId && !userId) throw new HttpError(400, 'invalid_request', 'invalid_request');
          const disconnected = await updateStoreCollections(store, ['sessions'], (state) => {
            let count = 0;
            for (const session of Object.values(state.sessions)) {
              if (session.workspace_id === workspaceId && activeSession(session) && (all || ((!clientId || session.client_id === clientId) && (!userId || session.user_id === userId) && (!familyId || session.family_id === familyId)))) {
                session.revoked_at = Date.now();
                count += 1;
              }
            }
            return count;
          });
          sendJson(res, 200, { disconnected });
          return;
        }
        throw new HttpError(404, 'invalid_request', 'invalid_request');
      }

      const memberMatch = url.pathname.match(/^\/api\/mcp\/me\/workspaces\/([^/]+)(?:\/(connections|access-requests))?$/);
      if (memberMatch) {
        const [, workspaceId, subpath] = memberMatch;
        const { token, claims } = requireMcpUser(req, config);
        const { role } = await requireWorkspace(cloudApi, token, workspaceId);
        if (!subpath && req.method === 'GET') {
          const clientId = url.searchParams.get('client_id');
          const { client, policy, approved, pending, connected } = await readStoreCollections(store, ['clients', 'workspaces', 'requests', 'sessions'], (state) => ({
            client: clientId ? state.clients[clientId] : null,
            policy: getPolicy(state, workspaceId),
            approved: clientId ? getApproved(state, workspaceId, clientId) : false,
            pending: clientId && state.requests.some((request) => request.workspace_id === workspaceId && request.client_id === clientId && request.requesters.some((item) => item.user_uuid === claims.sub)),
            connected: clientId && Object.values(state.sessions).some((session) => session.workspace_id === workspaceId && session.user_id === claims.sub && session.client_id === clientId && activeSession(session)),
          }));
          if (clientId && !client) throw new HttpError(404, 'unknown_client', 'unknown_client');
          const approvalRequired = policy !== 'any';
          sendJson(res, 200, {
            workspace_id: workspaceId,
            enabled: true,
            endpoint: `${config.origin}/mcp`,
            role,
            eligible: true,
            ineligible_reason: null,
            requires_approval: approvalRequired,
            approval_mode: policy,
            client: client ? {
              ...clientSummary(client),
              known: true,
              blocked: false,
              approved: policy === 'any' || approved,
              request_pending: Boolean(pending),
              connected: Boolean(connected),
            } : null,
            approved_apps: await readStoreCollections(store, ['workspaces', 'clients'], (state) => approvedClients(state, workspaceId)),
          });
          return;
        }
        if (subpath === 'connections' && req.method === 'GET') {
          const connections = await readStoreCollections(store, ['sessions', 'clients'], (state) => Object.values(state.sessions)
            .filter((session) => session.workspace_id === workspaceId && session.user_id === claims.sub && activeSession(session))
            .map((session) => ({ ...connectSummary(state.clients[session.client_id], session), client_id: session.client_id }))
            .filter((connection) => connection.client_id));
          sendJson(res, 200, { connections });
          return;
        }
        if (subpath === 'connections' && req.method === 'DELETE') {
          const clientId = url.searchParams.get('client_id');
          const familyId = url.searchParams.get('family_id');
          if (!clientId) throw new HttpError(400, 'invalid_request', 'invalid_request');
          const disconnected = await updateStoreCollections(store, ['sessions'], (state) => {
            let count = 0;
            for (const session of Object.values(state.sessions)) {
              if (session.workspace_id === workspaceId && session.user_id === claims.sub && session.client_id === clientId && (!familyId || session.family_id === familyId) && activeSession(session)) {
                session.revoked_at = Date.now();
                count += 1;
              }
            }
            return count;
          });
          sendJson(res, 200, { disconnected });
          return;
        }
        if (subpath === 'access-requests' && req.method === 'POST') {
          const body = await readJson(req);
          if (typeof body.client_id !== 'string' || !await readStoreEntry(store, 'clients', body.client_id)) throw new HttpError(404, 'unknown_client', 'unknown_client');
          const snapshot = await readStoreCollections(store, ['workspaces'], (state) => ({
            policy: getPolicy(state, workspaceId),
            approved: getApproved(state, workspaceId, body.client_id),
          }));
          if (role === 'owner' || snapshot.policy === 'any' || snapshot.approved) throw new HttpError(409, 'already_approved', 'already_approved');
          const now = Math.floor(Date.now() / 1000);
          const requester = { user_uuid: claims.sub, email: claims.email, name: claims.user_metadata?.name ?? null, requested_at: now };
          await updateStoreCollections(store, ['requests'], (state) => {
            const found = state.requests.find((item) => item.workspace_id === workspaceId && item.client_id === body.client_id);
            if (found) {
              if (!found.requesters.some((item) => item.user_uuid === claims.sub)) found.requesters.push(requester);
              found.last_requested_at = now;
            } else {
              state.requests.push({ workspace_id: workspaceId, client_id: body.client_id, requesters: [requester], first_requested_at: now, last_requested_at: now });
            }
          });
          const client = await readStoreEntry(store, 'clients', body.client_id);
          sendJson(res, 200, {
            requested: true,
            request: { ...clientSummary(client), approval_key: client.client_id, requesters: [requester], first_requested_at: now, last_requested_at: now },
          });
          return;
        }
        throw new HttpError(404, 'invalid_request', 'invalid_request');
      }

      if (req.method === 'GET' && url.pathname === '/api/mcp/me/connections') {
        const { token, claims } = requireMcpUser(req, config);
        const workspaces = await cloudApi('/api/workspace?include_role=true', token);
        const workspaceIds = new Set((workspaces ?? []).filter((item) => userRole(item) !== 'guest').map((item) => item.workspace_id));
        const connections = await readStoreCollections(store, ['sessions', 'clients'], (state) => Object.values(state.sessions)
          .filter((session) => session.user_id === claims.sub && workspaceIds.has(session.workspace_id) && activeSession(session))
          .map((session) => ({ ...connectSummary(state.clients[session.client_id], session), workspace_id: session.workspace_id }))
          .filter((connection) => connection.client_id));
        sendJson(res, 200, { connections, workspace_count: new Set(connections.map((item) => item.workspace_id)).size, connection_count: connections.length });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/mcp/oauth/unused') {
        throw new HttpError(404, 'invalid_request', 'invalid_request');
      }

      if ([MCP_PATH, MANAGEMENT_PATH, COMPACT_PATH].includes(url.pathname)) {
        const management = url.pathname === MANAGEMENT_PATH, compact = url.pathname === COMPACT_PATH;
        const definitions = compact ? COMPACT.tools : management ? MANAGEMENT_DEFINITIONS : ALL_TOOLS;
        if (req.method !== 'POST') {
          sendEmpty(res, 405, { allow: 'POST', 'www-authenticate': authChallenge(config, url.pathname) });
          return;
        }
        const body = await readJson(req);
        if (body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
          sendJson(res, 400, protocolError(body.id, -32600, 'درخواست JSON-RPC معتبر نیست.'));
          return;
        }
        if (body.method === 'notifications/initialized' || body.method.startsWith('notifications/')) {
          sendEmpty(res, 202);
          return;
        }
        if (body.method === 'initialize') {
          rateLimit(req, 'discovery', 600);
          sendJson(res, 200, {
            jsonrpc: '2.0',
            id: body.id,
            result: {
              protocolVersion: PROTOCOL_VERSIONS.includes(body.params?.protocolVersion)
                ? body.params.protocolVersion : PROTOCOL_VERSIONS[0],
              capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
              serverInfo: { name: compact ? 'hambaft-agent-mcp' : management ? 'hambaft-management-mcp' : 'hambaft-local-mcp',
                title: compact ? 'عامل هم‌بافت' : management ? 'مدیریت ساختار هم‌بافت' : 'هم‌بافت', version: '1.73.0' },
              instructions: 'برای ساخت پایگاه از create_database، نمای استاندارد از create_database_view و داشبورد از create_dashboard استفاده کنید. برای طراحی قالب چاپ، ابتدا get_database_schema را بخوانید؛ سپس با create_database_print_template یا update_database_print_template قالب PDF از نوع pdfme را با basePdf و schemas ذخیره کنید و شناسهٔ هر فیلد را در appflowyFieldId بگذارید. قالب‌ها شخصی و پایدارند و در ویرایشگر چاپ وب قابل ویرایش و پیش‌نمایش هستند. برای بازخوانی، اصلاح یا حذف از get_database_print_template، list_database_print_templates و delete_database_print_template استفاده کنید. برای مؤلفه پویا ابتدا شِمای پایگاه‌ها را بخوانید و در صورت نیاز چند اتصال معنایی را با database_bindings بدهید، سپس generate_worker_component و preview_worker_component را اجرا کنید. پس از تأیید متناسب با مقصد create_custom_block، create_html_element، create_custom_page، create_custom_view یا create_custom_database_view را فراخوانی کنید. اندازهٔ بلوک نصب‌شده را با get_worker_component_location بخوانید و با set_custom_block_size و نسخهٔ جاری سند تغییر دهید یا به اندازهٔ محتوا برگردانید. برای ویرایش همان نمونه از edit_custom_component استفاده کنید. ساختار را با get_database_schema و نسخه را با include_revision بخوانید. راهنمای زیرجدول، آیکون و مؤلفه را با get_skill یا prompts/get دریافت کنید. برای آیکون صفحه و پایگاه، list_page_icons را به کار ببرید و به‌طور پیش‌فرض آیکون کتابخانه را انتخاب کنید. نوشتن به idempotency_key نیاز دارد.',
            },
          });
          return;
        }
        if (body.method === 'ping') {
          sendJson(res, 200, { jsonrpc: '2.0', id: body.id, result: {} });
          return;
        }
        if (body.method === 'tools/list') {
          rateLimit(req, 'discovery', 600);
          sendToolList(res, compact ? 'agent' : management ? 'management' : 'full', definitions, body.id);
          return;
        }
        if (body.method === 'prompts/list' || body.method === 'prompts/get') {
          rateLimit(req, 'discovery', 600);
          const names = (management ? MANAGEMENT_DEFINITIONS : ALL_TOOLS).map((tool) => tool.name);
          try {
            if (body.method === 'prompts/list' && body.params?.cursor !== undefined) throw new Error('Invalid cursor');
            const result = body.method === 'prompts/list' ? { prompts: listSkillPrompts(names) }
              : getSkillPrompt(body.params?.name, body.params?.arguments, names);
            sendJson(res, 200, { jsonrpc: '2.0', id: body.id ?? null, result });
          } catch {
            sendJson(res, 200, protocolError(body.id, -32602, 'نام مهارت یا ورودی آن معتبر نیست.'));
          }
          return;
        }
        if (body.method === 'tools/call') {
          const name = body.params?.name;
          const definition = definitions.find((item) => item.name === name);
          const bearer = bearerFrom(req);
          if (!bearer) {
            sendJson(res, 200, { jsonrpc: '2.0', id: body.id, result: {
              isError: true, content: [{ type: 'text', text: 'برای استفاده از این ابزار وارد هم‌بافت شوید.' }],
              _meta: { 'mcp/www_authenticate': [authChallenge(config, url.pathname) + ', error="invalid_token", error_description="Login required"'] },
            } });
            return;
          }
          const session = await accessSession(store, bearer);
          if (!session || session.resource !== resourceForPath(config.origin, url.pathname)) {
            sendJson(res, 401, { error: 'invalid_token' }, { 'www-authenticate': authChallenge(config, url.pathname) });
            return;
          }
          requireScope(session, 'read');
          const meta = { request_id: randomUUID(), workspace_id: session.workspace_id, schema_version: '1.0' };
          if (!definition) {
            sendJson(res, 200, { jsonrpc: '2.0', id: body.id, result: toolResult(describeToolFailure(
              new ToolError('UNSUPPORTED_CAPABILITY', 'ابزار درخواستی وجود ندارد.'), name, meta.request_id), true, meta) });
            return;
          }
          try {
            for (const scope of definition.requiredScopes ?? [definition.requiredScope]) requireScope(session, scope);
            limitTool(session, definition.requiredScope);
            let operationName = name, args = body.params?.arguments ?? {};
            if (compact) {
              const resolved = resolveCompactOperation(COMPACT, name, args);
              if (!resolved) throw new ToolError('VALIDATION_ERROR', 'عملیات و ورودی با گروه ابزار سازگار نیستند.');
              operationName = resolved.name; args = resolved.args;
            }
            const operation = ALL_TOOLS.find((item) => item.name === operationName);
            if (!operation) throw new ToolError('UNSUPPORTED_CAPABILITY', 'عملیات شناخته نشد.');
            requireScope(session, operation.requiredScope);
            if (['remove_workspace_member', 'delete_template', 'update_member_role'].includes(operationName)) requireScope(session, 'delete');
            const token = mintCloudUserToken(session, config.jwtSecret);
            await requireWorkspace(cloudApi, token, session.workspace_id);
            const context = { cloud: cloudApi, token, workspaceId: session.workspace_id, userId: session.user_id, scope: session.scope, store,
              origin: config.origin, agentsUrl:config.agentsUrl, sessionId: session.family_id,
              toolNames: management ? MANAGEMENT_TOOLS : undefined, toolDefinitions: management ? MANAGEMENT_DEFINITIONS : ALL_TOOLS };
            const result = isComponentTool(operationName) ? { data: await executeComponentTool(operationName,args,context,fetchImpl) }
              : isWorkerTool(operationName)
              ? { data: await executeWorkerTool(operationName, args, session, config, token, fetchImpl) }
              : extendedSpec(operationName)
              ? await runAudited(operationName, args, context, () => executeExtended(operationName, args, context))
              : { data: await executeTool(operationName, validateToolArgs(operationName, args), session, config, cloudApi) };
            if (typeof store.touchSession === 'function') await store.touchSession(session.family_id);
            else await store.update((state) => {
              const current = state.sessions[session.family_id];
              if (current && !current.revoked_at) current.last_used_at = Math.floor(Date.now() / 1000);
            });
            if (result.operationId) meta.operation_id = result.operationId;
            if (result.replayed) meta.replayed = true;
            sendJson(res, 200, { jsonrpc: '2.0', id: body.id, result: toolResult(result.data, false, meta) });
          } catch (error) {
            if (error instanceof HttpError && (error.status >= 500 || error.diagnostics) || error instanceof ToolError && error.code === 'UPSTREAM_ERROR') {
              console.warn(JSON.stringify({
                event: 'mcp_upstream_failure', request_id: meta.request_id, tool: name,
                reason: error.reason ?? error.code, upstream_status: error.upstreamStatus, cause: error.upstreamCause,
                ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}),
              }));
            }
            const result = toolResult(describeToolFailure(error, name, meta.request_id), true, meta);
            if (error instanceof HttpError && error.error === 'insufficient_scope') {
              const scopes = definition.requiredScope === 'read' ? 'read' : `read ${definition.requiredScope}`;
              result._meta = { 'mcp/www_authenticate': [authChallenge(config, url.pathname) + `, error="insufficient_scope", error_description="Additional permissions required", scope="${scopes}"`] };
            }
            sendJson(res, 200, { jsonrpc: '2.0', id: body.id, result });
          }
          return;
        }
        sendJson(res, 200, protocolError(body.id, -32601, 'متد MCP شناخته‌شده نیست.'));
        return;
      }

      sendJson(res, 404, { error: 'not_found' });
    } catch (error) {
      if (!(error instanceof HttpError) && !(error instanceof StoreUnavailableError)) {
        // Avoid logging request URLs, headers, authorization codes, or tokens.
        console.error('[local-mcp] request failed:', error?.name ?? 'Error');
      }
      if (error instanceof HttpError && error.status === 401) {
        error.resourceMetadata = metadataForPath(config.origin, [MANAGEMENT_PATH, COMPACT_PATH].includes(url.pathname) ? url.pathname : MCP_PATH);
      }
      sendError(res, error);
    }
  });

  let timer, ticking = false, stopping = false, background = Promise.resolve(), startup = Promise.resolve();
  const authorizeBackground = async (rule) => {
    const session = await readStoreEntry(store, 'sessions', rule.session_family_id);
    if (!session || !activeSession(session) || session.user_id !== rule.user_id || session.workspace_id !== rule.workspace_id ||
        !['read', 'write', 'offline_access'].every((scope) => String(session.scope).split(/\s+/).includes(scope))) {
      throw new ToolError('PERMISSION_DENIED', 'اتصال اجرای خودکار معتبر نیست.');
    }
    const token = mintCloudUserToken(session, config.jwtSecret);
    await requireWorkspace(cloudApi, token, session.workspace_id);
    return { cloud: cloudApi, token, workspaceId: session.workspace_id, userId: session.user_id,
      scope: session.scope, sessionId: session.family_id, store, origin: config.origin, agentsUrl:config.agentsUrl, session };
  };
  const tick = async () => {
    if (ticking || stopping) return;
    ticking = true;
    try {
      await runDueRecurringTemplates({ store, execute: async (rule, run) => {
        const context = await authorizeBackground(rule);
        limitTool(context.session, 'write');
        const args = { template_id: rule.template_id, parent_id: rule.parent_id,
          idempotency_key: 'recurring-' + rule.id + '-' + run.due_at };
        const result = await runAudited('apply_template', args, context, () => executeExtended('apply_template', args, context));
        return result.data;
      } });
    } catch (error) {
      console.warn(JSON.stringify({ event: 'recurring_worker_failure', code: error instanceof ToolError ? error.code : 'UPSTREAM_ERROR' }));
    }
    try {
      await pollAutomationWatches({ store, authorize: authorizeBackground, snapshot: snapshotAutomationTrigger,
        execute: async (_context, rule, event) => {
          const context = { ...await authorizeBackground(rule), eventAutomationId: rule.automation_id };
          limitTool(context.session, 'write');
          const args = { automation_id: rule.automation_id, row_id: event.row_id, expected_revision: rule.revision,
            expected_row_revision: event.row_revision, confirm: true, idempotency_key: event.key };
          const result = await runAudited('run_automation', args, context, () => executeExtended('run_automation', args, context));
          return result.data;
        } });
    } catch (error) {
      console.warn(JSON.stringify({ event: 'automation_worker_failure', code: error instanceof ToolError ? error.code : 'UPSTREAM_ERROR' }));
    } finally { ticking = false; }
  };
  const scheduleTick = () => {
    if (!ticking && !stopping) background = tick().catch(() => {
      console.warn(JSON.stringify({ event: 'background_worker_failure' }));
    });
  };
  server.stopBackground = () => {
    stopping = true;
    if (timer) clearInterval(timer);
    return Promise.all([startup, background]);
  };
  server.on('listening', () => {
    startup = recoverRecurringRuns(store).then(() => recoverAutomationWatches(store)).then(() => {
      if (!server.listening || stopping) return;
      scheduleTick();
      timer = setInterval(scheduleTick, 60000);
      timer.unref();
    }).catch(() => console.warn(JSON.stringify({ event: 'recurring_recovery_failed' })));
  });
  server.on('close', () => { void server.stopBackground(); });
  return server;
}

function stateClientKnown(clients, clientId) {
  return typeof clientId === 'string' && Boolean(clients[clientId]);
}

function createSession(grant, now) {
  const accessToken = randomToken('hbf_at_');
  const refreshToken = randomToken('hbf_rt_');
  const familyId = randomUUID();
  const session = {
    client_id: grant.client_id,
    workspace_id: grant.workspace_id,
    user_id: grant.user_id,
    email: grant.email,
    gotrue_session_id: grant.gotrue_session_id,
    gotrue_role: grant.gotrue_role,
    gotrue_audience: grant.gotrue_audience,
    scope: grant.scope,
    resource: grant.resource,
    family_id: familyId,
    connected_at: Math.floor(now / 1000),
    access_hash: sha256(accessToken),
    refresh_hash: sha256(refreshToken),
    access_expires_at: now + ACCESS_TTL_SECONDS * 1000,
    refresh_expires_at: now + REFRESH_TTL_SECONDS * 1000,
    last_used_at: null,
  };
  return { stored: session, accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS, scope: grant.scope, resource: grant.resource };
}

function sendTokenResponse(res, tokens, origin) {
  sendJson(res, 200, {
    access_token: tokens.accessToken,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    refresh_token: tokens.refreshToken,
    scope: tokens.scope,
    resource: tokens.resource ?? resourceForPath(origin),
  });
}

function parseConfig(env = process.env) {
  const originValue = env.APPFLOWY_MCP_ISSUER ?? 'https://app.hambaft.ir';
  const origin = new URL(originValue).origin;
  if (originValue !== origin || new URL(origin).protocol !== 'https:') throw new Error('APPFLOWY_MCP_ISSUER must be an HTTPS origin');
  if (!env.APPFLOWY_GOTRUE_JWT_SECRET || env.APPFLOWY_GOTRUE_JWT_SECRET.length < 32) throw new Error('APPFLOWY_GOTRUE_JWT_SECRET must contain at least 32 characters');
  const cloudBaseUrl = new URL(env.APPFLOWY_CLOUD_BASE_URL ?? 'http://appflowy_cloud:8000');
  if (cloudBaseUrl.protocol !== 'http:' || !['appflowy_cloud', 'localhost', '127.0.0.1'].includes(cloudBaseUrl.hostname)) {
    throw new Error('APPFLOWY_CLOUD_BASE_URL must point to the local Cloud service');
  }
  return {
    origin,
    jwtSecret: env.APPFLOWY_GOTRUE_JWT_SECRET,
    cloudBaseUrl,
    agentsUrl: env.APPFLOWY_AGENTS_INTERNAL_URL,
    host: env.HAMBAFT_MCP_HOST ?? '0.0.0.0',
    port: Number(env.HAMBAFT_MCP_PORT ?? '8002'),
    storePath: env.HAMBAFT_MCP_STORE_PATH ?? '/data/store.json',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = parseConfig();
  const store = await new JsonStore(config.storePath).open();
  const server = createLocalMcpServer({ config, store });
  server.listen(config.port, config.host, () => console.log(`[local-mcp] listening on ${config.host}:${config.port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      const background = server.stopBackground();
      server.close(async () => {
        try {
          await background;
          await store.close();
          process.exit(0);
        } catch {
          console.error('[local-mcp] shutdown checkpoint failed');
          process.exit(1);
        }
      });
    });
  }
}
