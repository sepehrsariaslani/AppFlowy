import { randomUUID } from 'node:crypto';

// Cloud errors sometimes include the submitted payload or credentials. Only
// known, non-user-specific messages are safe to relay verbatim.
const safeMessages = new Set([
  'Record not found', 'Record already exists', 'Not enough permissions',
  'User is not logged in', 'Service temporarily unavailable', 'Request timeout',
  'Invalid request', 'Invalid payload', 'License limit reached',
  'permission resolver is busy: permission proof expired while completing the batch; retry later',
]);

export function cloudDiagnostics(path, method, response, payload, cause) {
  const requestMethod = String(method ?? 'GET').toUpperCase();
  const stage = path.includes('/web-update') ? 'collab_write'
    : path.includes('/permission') ? 'permission_read'
    : /\/workspace\/[^/?]+\/folder(?:\?|$)/.test(path) ? (requestMethod === 'GET' ? 'folder_read' : 'folder_write')
    : path.includes('/page-view/row-document') ? 'row_document_create'
    : path.includes('/row-document-collab-exists') ? 'row_document_exists'
    : path.includes('/collab-exists') ? 'collab_exists'
    : path.includes('row_document_id=') ? 'row_document_read'
    : path.includes('/collab/') ? 'collab_read'
    : path.includes('/database-view') ? 'view_create'
    : path.includes('/page-view') ? (method === 'GET' ? 'page_read' : 'page_write')
    : /\/database\/[^/?]+\/fields(?:[/?]|$)/.test(path) ? (method === 'GET' ? 'database_fields_read' : 'database_fields_write')
    : /\/database\/[^/?]+\/row(?:[/?]|$)/.test(path) ? (method === 'GET' ? 'database_rows_read' : 'database_rows_write')
    : path.startsWith('/api/user/profile') ? 'user_profile_read'
    : path.startsWith('/api/workspace?') ? 'workspace_list'
    : 'cloud_request';
  const upstreamId = response?.headers?.get('x-request-id');
  const hasUpstreamId = typeof upstreamId === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(upstreamId);
  const requestId = hasUpstreamId ? upstreamId : randomUUID();
  const code = payload?.code;
  const message = typeof payload?.message === 'string' && safeMessages.has(payload.message) ? payload.message : undefined;
  return { service: 'local_cloud', stage, ...(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(requestMethod) ? { method: requestMethod } : {}),
    request_id: requestId, request_id_source: hasUpstreamId ? 'cloud' : 'local',
    ...(response ? { upstream_status: response.status } : {}),
    ...(Number.isSafeInteger(code) ? { cloud_code: code } : {}),
    ...(message ? { cloud_message: message } : {}), ...(cause ? { cause } : {}) };
}
