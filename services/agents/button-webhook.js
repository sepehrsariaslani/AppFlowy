import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, fetch as safeFetch } from 'undici';
import ipaddr from 'ipaddr.js';
import { Problem } from './security.js';

function endpoint(value, originOnly = false) {
  let url;
  try { url = new URL(value); } catch { throw new Problem(400, 'invalid_webhook'); }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      isIP(host) || !host.includes('.') || host.endsWith('.') || (originOnly && url.pathname !== '/')) {
    throw new Problem(400, 'invalid_webhook');
  }
  return url;
}

function publicAddress(address) {
  try { return ipaddr.process(address).range() === 'unicast'; } catch { return false; }
}

export function webhookOrigins(env) {
  const values = (env.AGENTS_BUTTON_WEBHOOK_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return new Set(values.map(value => {
    try { return endpoint(value, true).origin; } catch { throw new Problem(503, 'webhook_unavailable'); }
  }));
}

export function webhookHeaders(raw) {
  if (typeof raw !== 'string' || raw.length > 4000) throw new Problem(400, 'invalid_webhook');
  let headers;
  try { headers = JSON.parse(raw || '{}'); } catch { throw new Problem(400, 'invalid_webhook'); }
  if (!headers || typeof headers !== 'object' || Array.isArray(headers) || Object.keys(headers).length > 10)
    throw new Problem(400, 'invalid_webhook');
  for (const [key, value] of Object.entries(headers)) {
    if (!/^x-[a-z0-9-]{1,60}$/i.test(key) || /^x-(forwarded|real-|original-|rewrite-|http-method-override)/i.test(key) ||
        typeof value !== 'string' || value.length > 500 || /[\r\n\0]/.test(value)) throw new Problem(400, 'invalid_webhook');
  }
  return headers;
}

/** Only configured HTTPS origins are reachable. Resolve and pin every connection. */
export async function sendButtonWebhook(input, principal, { auth, env, readResource,
  lookup = dns.lookup, fetchImpl = safeFetch }) {
  const url = endpoint(input.url);
  if (!webhookOrigins(env).has(url.origin)) throw new Problem(403, 'webhook_unavailable');
  const headers = webhookHeaders(input.headers_json || '{}');
  let secretHeaders = {};
  try { secretHeaders = JSON.parse(env.AGENTS_BUTTON_WEBHOOK_SECRET_HEADERS || '{}')[url.origin] || {}; }
  catch { throw new Problem(503, 'webhook_unavailable'); }
  if (!secretHeaders || typeof secretHeaders !== 'object' || Array.isArray(secretHeaders) ||
      Object.entries(secretHeaders).some(([k, v]) => !/^(authorization|x-[a-z0-9-]+)$/i.test(k) ||
        typeof v !== 'string' || /[\r\n\0]/.test(v))) throw new Problem(503, 'webhook_unavailable');
  const token = await auth.workspace(principal);
  const resource = await readResource(token);
  const payload = { workspace_id: principal.workspace, triggered_by: principal.user,
    page_id: resource.page_id, ...(resource.database_id ? { database_id: resource.database_id, cells: resource.cells } : {}) };
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > 256 * 1024) throw new Problem(413, 'webhook_payload_too_large');
  const host = url.hostname;
  const dispatcher = new Agent({ connect: { lookup(hostname, options, callback) {
    if (hostname !== host) { callback(new Error('host denied')); return; }
    Promise.resolve(lookup(hostname, { all: true })).then(records => {
      if (!records.length || records.some(record => !publicAddress(record.address))) throw new Error('address denied');
      if (options?.all) callback(null, records);
      else callback(null, records[0].address, records[0].family);
    }).catch(callback);
  } } });
  try {
    const response = await fetchImpl(url.href, { method: 'POST', redirect: 'error', dispatcher,
      signal: AbortSignal.timeout(15000), headers: { ...headers, ...secretHeaders, 'content-type': 'application/json' },
      body });
    await response.body?.cancel().catch(() => undefined);
    if (response.status >= 500) throw new Problem(409, 'action_uncertain');
    if (!response.ok) throw new Problem(502, 'webhook_failed');
    return { ok: true };
  } catch (error) {
    if (error instanceof Problem) throw error;
    // A timeout may happen after delivery. Retrying could send it twice.
    throw new Problem(409, 'action_uncertain');
  } finally { await dispatcher.close(); }
}
