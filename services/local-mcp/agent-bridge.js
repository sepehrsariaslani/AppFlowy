import { createHmac, timingSafeEqual } from 'node:crypto';

// Domain separation keeps this signature distinct from GoTrue JWTs.
export function signAgentRequest(secret, timestamp, body) {
  return createHmac('sha256', secret).update('hambaft-agent-mcp-v1\n' + timestamp + '\n' + body).digest('hex');
}

export function verifyAgentRequest(secret, timestamp, body, signature, now = Date.now()) {
  if (!secret || typeof timestamp !== 'string' || !/^\d{13}$/.test(timestamp) ||
      Math.abs(now - Number(timestamp)) > 30000 || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(signAgentRequest(secret, timestamp, body), 'hex'));
}

export const isReadOperation = tool => tool?.requiredScope === 'read' && !tool.destructive &&
  !(tool.requiredScopes ?? []).some(scope => scope !== 'read');
