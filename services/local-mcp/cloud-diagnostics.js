import { randomUUID } from 'node:crypto';

// Cloud errors sometimes include the submitted payload or credentials. Only
// known, non-user-specific messages are safe to relay verbatim.
const safeMessages = new Set([
  'Record not found', 'Record already exists', 'Not enough permissions',
  'User is not logged in', 'Service temporarily unavailable', 'Request timeout',
  'Invalid request', 'Invalid payload', 'License limit reached',
]);

export function cloudDiagnostics(path, method, response, payload, cause) {
  const stage = path.includes('/web-update') ? 'collab_write'
    : path.includes('/permission') ? 'permission_read'
    : path.includes('/collab/') ? 'collab_read'
    : path.includes('/database-view') ? 'view_create'
    : path.includes('/page-view') ? (method === 'GET' ? 'page_read' : 'page_write')
    : 'cloud_request';
  const upstreamId = response?.headers?.get('x-request-id');
  const requestId = typeof upstreamId === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(upstreamId)
    ? upstreamId : randomUUID();
  const code = payload?.code;
  const message = typeof payload?.message === 'string' && safeMessages.has(payload.message) ? payload.message : undefined;
  return { service: 'local_cloud', stage, request_id: requestId,
    ...(response ? { upstream_status: response.status } : {}),
    ...(Number.isSafeInteger(code) ? { cloud_code: code } : {}),
    ...(message ? { cloud_message: message } : {}), ...(cause ? { cause } : {}) };
}
