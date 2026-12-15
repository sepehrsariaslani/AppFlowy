import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const RESOURCE_SCOPES = ['read', 'write', 'delete', 'admin'];
export const OAUTH_SCOPES = [...RESOURCE_SCOPES, 'offline_access'];

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(prefix = '') {
  return `${prefix}${randomBytes(32).toString('base64url')}`;
}

export function parseScopes(value, { includeOffline = false } = {}) {
  const requested = new Set(String(value ?? '').split(/\s+/).filter(Boolean));
  const supported = includeOffline ? OAUTH_SCOPES : RESOURCE_SCOPES;
  return supported.filter((scope) => requested.has(scope));
}

function decodeBase64Url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid JWT');
  return Buffer.from(value, 'base64url');
}

function invalidSession(reason) {
  return Object.assign(new Error('invalid_session'), { reason });
}

/** Verify the self-hosted GoTrue HS256 access token without retaining it. */
export function verifyGoTrueToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 16_384) throw invalidSession('token_format');
  const parts = token.split('.');
  if (parts.length !== 3) throw invalidSession('token_format');
  let header;
  let claims;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
    claims = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  } catch {
    throw invalidSession('token_format');
  }
  if (header?.alg !== 'HS256' || header?.typ && header.typ !== 'JWT') throw invalidSession('token_algorithm');
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  let actual;
  try {
    actual = decodeBase64Url(parts[2]);
  } catch {
    throw invalidSession('token_format');
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalidSession('token_signature');
  const nowSeconds = Math.floor(now / 1000);
  if (!Number.isInteger(claims.exp) || claims.exp <= nowSeconds || (claims.nbf && claims.nbf > nowSeconds + 30)) {
    throw invalidSession('token_expired');
  }
  // Self-hosted GoTrue can issue user sessions with an empty role or the
  // application's supabase_admin role. Require a real session identifier
  // for every accepted role. Workspace authorization is checked by Cloud.
  if (!['authenticated', '', 'supabase_admin'].includes(claims.role) ||
      !['authenticated', ''].includes(claims.aud) ||
      claims.is_anonymous === true || !isUuid(claims.session_id) || !isUuid(claims.sub)) {
    throw invalidSession('token_claims');
  }
  if (typeof claims.email !== 'string' || !claims.email) throw invalidSession('token_claims');
  return claims;
}

export function signGoTrueToken({ userId, email, secret, sessionId, role = 'authenticated', audience = 'authenticated', now = Date.now(), ttlSeconds = 300 }) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const claims = {
    aud: audience,
    exp: Math.floor(now / 1000) + ttlSeconds,
    iat: Math.floor(now / 1000),
    sub: userId,
    email,
    phone: '',
    app_metadata: {},
    user_metadata: {},
    role,
    ...(isUuid(sessionId) ? { session_id: sessionId } : {}),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function validateRedirectUri(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function redirectHosts(redirectUris) {
  return [...new Set(redirectUris.map((value) => {
    const url = new URL(value);
    return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? 'localhost' : url.hostname;
  }))];
}

export function isLoopbackOnly(redirectUris) {
  return redirectUris.every((value) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname));
}

export function clientSummary(client) {
  return {
    client_id: client.client_id,
    client_name: client.client_name ?? null,
    client_uri: client.client_uri ?? null,
    logo_uri: client.logo_uri ?? null,
    client_kind: 'dcr',
    client_host: client.client_uri ? new URL(client.client_uri).hostname : redirectHosts(client.redirect_uris)[0] ?? null,
    redirect_hosts: redirectHosts(client.redirect_uris),
    loopback_only: isLoopbackOnly(client.redirect_uris),
    app_id: null,
    app_name: null,
    verified_app: false,
    identity_verified: false,
  };
}

export function buildRedirectUri(client, redirectUri, params, issuer) {
  if (!client || !client.redirect_uris.includes(redirectUri) || !validateRedirectUri(redirectUri)) {
    throw new Error('invalid_redirect_uri');
  }
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  url.searchParams.set('iss', issuer);
  return url.toString();
}

export function verifyPkce(verifier, challenge, method) {
  if (method !== 'S256' || typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const expected = createHash('sha256').update(verifier).digest('base64url');
  const left = Buffer.from(expected);
  const right = Buffer.from(String(challenge ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Resource-server audience token; user refresh tokens are never stored or copied. */
export function mintCloudUserToken(session, secret, now = Date.now()) {
  return signGoTrueToken({
    userId: session.user_id, email: session.email, sessionId: session.gotrue_session_id,
    role: session.gotrue_role, audience: session.gotrue_audience, secret, now, ttlSeconds: 300,
  });
}
