import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { SignJWT } from 'jose';
import nodemailer from 'nodemailer';

const scrypt = promisify(scryptCallback);
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const ACTION_CODE_TTL_SECONDS = 60 * 10;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_WINDOW_SECONDS = RATE_WINDOW_MS / 1000;
let nextRateLimitCleanupAt = 0;

function httpError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function rateLimit(pool, request, action, identifier, maxAttempts) {
  const ip = request.socket.remoteAddress ?? 'unknown';
  const key = createHash('sha256').update(`${action}\0${ip}\0${identifier}`).digest('hex');
  const { rows } = await pool.query(
    `INSERT INTO hambaft_core.auth_rate_limits (bucket_key, window_started_at, request_count)
     VALUES ($1, now(), 1)
     ON CONFLICT (bucket_key) DO UPDATE
       SET window_started_at = CASE
             WHEN hambaft_core.auth_rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN now()
             ELSE hambaft_core.auth_rate_limits.window_started_at
           END,
           request_count = CASE
             WHEN hambaft_core.auth_rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN 1
             ELSE hambaft_core.auth_rate_limits.request_count + 1
           END
     RETURNING request_count`,
    [key, RATE_WINDOW_SECONDS]
  );

  if (Number(rows[0]?.request_count ?? 0) > maxAttempts) {
    throw httpError(429, 'rate_limit_exceeded', 'Too many requests. Try again later.');
  }

  const now = Date.now();
  if (now >= nextRateLimitCleanupAt) {
    nextRateLimitCleanupAt = now + RATE_WINDOW_MS;
    void pool.query(
      `DELETE FROM hambaft_core.auth_rate_limits
        WHERE window_started_at < now() - interval '1 day'`
    ).catch(() => {});
  }
}

function hashOpaqueToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function hashActionCode(secret, email, type, code) {
  return createHmac('sha256', secret).update(`${email}\0${type}\0${code}`).digest('hex');
}

function safeEqualHex(left, right) {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const N = 32_768;
  const r = 8;
  const p = 1;
  const hash = await scrypt(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${Buffer.from(hash).toString('base64url')}`;
}

async function verifyPassword(password, encoded) {
  if (typeof encoded !== 'string') return false;
  const [algorithm, nText, rText, pText, saltText, hashText] = encoded.split('$');
  if (algorithm !== 'scrypt' || !nText || !rText || !pText || !saltText || !hashText) return false;
  const N = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  if (N !== 32_768 || r !== 8 || p !== 1) return false;
  const expected = Buffer.from(hashText, 'base64url');
  const actual = Buffer.from(await scrypt(password, Buffer.from(saltText, 'base64url'), expected.length, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  }));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const dummyPasswordHash = await hashPassword(randomBytes(32).toString('base64url'));

function publicUser(account, identityRows = [{ provider: 'email', provider_user_id: account.user_id }]) {
  const providers = [...new Set(identityRows.map((identity) => identity.provider))];
  const primaryProvider = providers.includes('email') ? 'email' : providers[0] ?? 'email';
  return {
    id: account.user_id,
    aud: 'authenticated',
    role: 'authenticated',
    email: account.email,
    email_confirmed_at: account.confirmed_at?.toISOString() ?? null,
    confirmed_at: account.confirmed_at?.toISOString() ?? null,
    user_metadata: account.user_metadata ?? {},
    app_metadata: { provider: primaryProvider, providers },
    created_at: account.created_at?.toISOString(),
    updated_at: account.updated_at?.toISOString(),
    identities: identityRows.map((identity) => ({
      id: identity.provider_user_id,
      provider: identity.provider,
      identity_data: { sub: identity.provider_user_id, email: account.email },
    })),
  };
}

function getMailerConfig() {
  const host = process.env.HAF_SMTP_HOST?.trim();
  const user = process.env.HAF_SMTP_USER?.trim();
  const password = process.env.HAF_SMTP_PASSWORD;
  const from = process.env.HAF_SMTP_FROM?.trim();
  const tlsServername = process.env.HAF_SMTP_TLS_SERVERNAME?.trim();
  if (!host || !user || !password || !from) return null;

  const port = Number(process.env.HAF_SMTP_PORT ?? 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HAF_SMTP_PORT must be a valid TCP port');
  return {
    host,
    port,
    secure: process.env.HAF_SMTP_SECURE === 'true' || port === 465,
    requireTLS: process.env.HAF_SMTP_REQUIRE_TLS === 'true',
    tls: tlsServername ? { servername: tlsServername } : undefined,
    auth: { user, pass: password },
    from,
  };
}

function createMailer() {
  const config = getMailerConfig();
  return config ? {
    from: config.from,
    transport: nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      tls: config.tls,
      auth: config.auth,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    }),
  } : null;
}

function codeEmail(type, code) {
  const purpose = type === 'recovery' ? 'بازنشانی گذرواژه / password reset' : 'تأیید حساب / account confirmation';
  return {
    subject: `هم‌بافت | ${purpose}`,
    text: `کد شما برای ${purpose}: ${code}\n\nاین کد تا ۱۰ دقیقه معتبر است. اگر این درخواست را شما انجام نداده‌اید، این پیام را نادیده بگیرید.\n\nYour code for ${purpose}: ${code}\nThis code expires in 10 minutes. If you did not request it, ignore this message.`,
  };
}

function workspaceInvitationEmail({ workspaceName, inviterName, inviteUrl }) {
  return {
    subject: `دعوت به فضای کاری ${workspaceName} در هم‌بافت | Hambaft invitation`,
    text: `سلام، ${inviterName} شما را به فضای کاری «${workspaceName}» در هم‌بافت دعوت کرده است.\n\nبرای دیدن دعوت و پیوستن، این پیوند را باز کنید:\n${inviteUrl}\n\nاین دعوت فقط برای حسابی معتبر است که این ایمیل به آن فرستاده شده است. اگر این درخواست را نداشته‌اید، پیام را نادیده بگیرید.\n\nHello, ${inviterName} invited you to the “${workspaceName}” workspace on Hambaft.\n\nOpen this link to review and accept the invitation:\n${inviteUrl}\n\nThe invitation only works for the account registered with this email address. If you did not expect it, ignore this message.`,
  };
}

export function createAuthHandler({
  pool,
  jwtKey,
  jwtIssuer,
  jwtAudience,
  mailerAutoconfirm,
  allowedOrigins,
  authenticate,
  sendJson,
  readJson,
  googleConfig: configuredGoogleConfig,
  googleFetch = globalThis.fetch,
  mailerOverride,
}) {
  const mailer = mailerOverride === undefined ? createMailer() : mailerOverride;
  const publicBasePath = (process.env.HAF_PUBLIC_BASE_PATH ?? '').trim().replace(/\/+$/, '');
  const googleConfig = {
    clientId: (configuredGoogleConfig?.clientId ?? process.env.HAF_AUTH_GOOGLE_CLIENT_ID)?.trim(),
    clientSecret: configuredGoogleConfig?.clientSecret ?? process.env.HAF_AUTH_GOOGLE_CLIENT_SECRET,
    redirectUri: (configuredGoogleConfig?.redirectUri ?? process.env.HAF_AUTH_GOOGLE_REDIRECT_URI)?.trim(),
  };
  let googleCallbackAllowed = false;
  try {
    const callback = new URL(googleConfig.redirectUri);
    const localHttp = callback.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(callback.hostname);
    googleCallbackAllowed = (callback.protocol === 'https:' || localHttp) &&
      allowedOrigins.has(callback.origin) && callback.pathname === `${publicBasePath}/gotrue/callback` &&
      !callback.username && !callback.password && !callback.search && !callback.hash;
  } catch {
    googleCallbackAllowed = false;
  }
  const googleEnabled = Boolean(googleConfig.clientId && googleConfig.clientSecret && googleCallbackAllowed);

  function safeAuthRedirect(raw) {
    if (typeof raw !== 'string' || raw.length > 2048) return null;
    try {
      const url = new URL(raw);
      const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if ((!localHttp && url.protocol !== 'https:') || !allowedOrigins.has(url.origin)) return null;
      if (url.pathname !== '/auth/callback' || url.username || url.password) return null;
      url.hash = '';
      return url.toString();
    } catch {
      return null;
    }
  }

  function sendRedirect(response, location) {
    response.writeHead(302, {
      Location: location,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end();
  }

  function redirectOAuthError(response, redirectTo, code, message) {
    const url = new URL(redirectTo);
    url.hash = new URLSearchParams({ error: code, error_description: message }).toString();
    return sendRedirect(response, url.toString());
  }

  async function identityRows(queryable, userId) {
    const { rows } = await queryable.query(
      `SELECT provider, provider_user_id FROM hambaft_core.auth_identities
        WHERE user_id = $1 ORDER BY provider`,
      [userId]
    );
    return rows;
  }

  async function createActionCode(email, type) {
    if (!mailer) throw httpError(503, 'email_delivery_unavailable', 'Email verification is not configured.');
    const code = String(randomInt(100_000, 1_000_000));
    const digest = hashActionCode(process.env.HAF_AUTH_JWT_SECRET, email, type, code);
    const id = randomUUID();
    await pool.query(
      `INSERT INTO hambaft_core.auth_action_codes (action_id, email, action_type, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 second'))`,
      [id, email, type, digest, ACTION_CODE_TTL_SECONDS]
    );

    try {
      const emailContent = codeEmail(type, code);
      await mailer.transport.sendMail({ from: mailer.from, to: email, ...emailContent });
    } catch (error) {
      await pool.query('DELETE FROM hambaft_core.auth_action_codes WHERE action_id = $1', [id]);
      throw httpError(503, 'email_delivery_failed', 'The verification email could not be sent.');
    }
  }

  async function issueTokens(queryable, account, sessionId = randomUUID()) {
    const now = Math.floor(Date.now() / 1000);
    const identities = await identityRows(queryable, account.user_id);
    const providers = [...new Set(identities.map((identity) => identity.provider))];
    const primaryProvider = providers.includes('email') ? 'email' : providers[0] ?? 'email';
    const claims = {
      email: account.email,
      aud: jwtAudience || 'authenticated',
      role: 'authenticated',
      user_metadata: account.user_metadata ?? {},
      app_metadata: { provider: primaryProvider, providers },
      session_id: sessionId,
    };
    let signer = new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(account.user_id)
      .setIssuedAt(now)
      .setExpirationTime(now + ACCESS_TOKEN_TTL_SECONDS);
    if (jwtIssuer) signer = signer.setIssuer(jwtIssuer);
    const accessToken = await signer.sign(jwtKey);
    const refreshToken = randomBytes(48).toString('base64url');
    await queryable.query(
      `INSERT INTO hambaft_core.auth_refresh_sessions (token_hash, user_id, session_id, expires_at)
       VALUES ($1, $2, $3, now() + ($4 * interval '1 second'))`,
      [hashOpaqueToken(refreshToken), account.user_id, sessionId, REFRESH_TOKEN_TTL_SECONDS]
    );

    return {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      expires_at: now + ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      user: publicUser(account, identities),
    };
  }

  async function consumeOAuthState(state) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT state_hash, redirect_to, code_verifier FROM hambaft_core.auth_oauth_states
          WHERE state_hash = $1 AND provider = 'google' AND used_at IS NULL AND expires_at > now()
          FOR UPDATE`,
        [hashOpaqueToken(state)]
      );
      const oauthState = rows[0];
      if (!oauthState) {
        await client.query('ROLLBACK');
        return null;
      }
      await client.query('UPDATE hambaft_core.auth_oauth_states SET used_at = now() WHERE state_hash = $1', [oauthState.state_hash]);
      await client.query('COMMIT');
      return oauthState;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function googleProfile(code, codeVerifier) {
    const tokenBody = new URLSearchParams({
      code,
      client_id: googleConfig.clientId,
      client_secret: googleConfig.clientSecret,
      redirect_uri: googleConfig.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });
    let tokenResponse;
    try {
      tokenResponse = await googleFetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: tokenBody,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw httpError(502, 'google_token_exchange_failed', 'Google sign-in could not be completed.');
    }
    const tokenData = await tokenResponse.json().catch(() => null);
    if (!tokenResponse.ok || typeof tokenData?.access_token !== 'string') {
      throw httpError(502, 'google_token_exchange_failed', 'Google sign-in could not be completed.');
    }

    let profileResponse;
    try {
      profileResponse = await googleFetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw httpError(502, 'google_token_exchange_failed', 'Google sign-in could not be completed.');
    }
    const profile = await profileResponse.json().catch(() => null);
    if (!profileResponse.ok || typeof profile?.sub !== 'string' || typeof profile?.email !== 'string' || profile.email_verified !== true) {
      throw httpError(502, 'google_profile_invalid', 'Google did not return a verified email address.');
    }
    return profile;
  }

  async function findOrCreateGoogleAccount(profile) {
    const email = normalizeEmail(profile.email);
    if (!validEmail(email)) throw httpError(400, 'google_profile_invalid', 'Google did not return a valid email address.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [`google:${profile.sub}`, `email:${email}`]);
      const linked = await client.query(
          `SELECT account.user_id, account.email, account.password_hash, account.user_metadata,
                  account.confirmed_at, account.created_at, account.updated_at
             FROM hambaft_core.auth_identities auth_identity
             JOIN hambaft_core.auth_accounts account ON account.user_id = auth_identity.user_id
            WHERE auth_identity.provider = 'google' AND auth_identity.provider_user_id = $1
          FOR UPDATE OF account`,
        [profile.sub]
      );
      let account = linked.rows[0];
      if (!account) {
        const existing = await client.query(
          `SELECT user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at
             FROM hambaft_core.auth_accounts WHERE email = $1 FOR UPDATE`,
          [email]
        );
        account = existing.rows[0];
        if (!account) {
          const userId = randomUUID();
          const userMetadata = {
            name: typeof profile.name === 'string' ? profile.name.slice(0, 120) : email.split('@')[0],
            full_name: typeof profile.name === 'string' ? profile.name.slice(0, 120) : email.split('@')[0],
            ...(typeof profile.picture === 'string' ? { avatar_url: profile.picture.slice(0, 2048) } : {}),
            provider: 'google',
          };
          const inserted = await client.query(
            `INSERT INTO hambaft_core.auth_accounts (user_id, email, password_hash, user_metadata, confirmed_at)
             VALUES ($1, $2, NULL, $3::jsonb, now())
             ON CONFLICT (email) DO NOTHING
             RETURNING user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at`,
            [userId, email, JSON.stringify(userMetadata)]
          );
          account = inserted.rows[0];
          if (!account) {
            const raced = await client.query(
              `SELECT user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at
                 FROM hambaft_core.auth_accounts WHERE email = $1 FOR UPDATE`,
              [email]
            );
            account = raced.rows[0];
          }
        } else {
          await client.query(
            'UPDATE hambaft_core.auth_accounts SET confirmed_at = COALESCE(confirmed_at, now()), updated_at = now() WHERE user_id = $1',
            [account.user_id]
          );
          account.confirmed_at ??= new Date();
        }
        const alreadyLinkedGoogle = await client.query(
          `SELECT provider_user_id FROM hambaft_core.auth_identities
            WHERE provider = 'google' AND user_id = $1 AND provider_user_id <> $2
            LIMIT 1 FOR UPDATE`,
          [account.user_id, profile.sub]
        );
        if (alreadyLinkedGoogle.rows[0]) {
          throw httpError(409, 'google_identity_conflict', 'This Hambaft account is already linked to a different Google account.');
        }
        await client.query(
          `INSERT INTO hambaft_core.auth_identities (provider, provider_user_id, user_id)
           VALUES ('google', $1, $2) ON CONFLICT (provider, provider_user_id) DO NOTHING`,
          [profile.sub, account.user_id]
        );
        const identityOwner = await client.query(
          `SELECT user_id FROM hambaft_core.auth_identities WHERE provider = 'google' AND provider_user_id = $1`,
          [profile.sub]
        );
        if (identityOwner.rows[0]?.user_id !== account.user_id) {
          throw httpError(409, 'google_identity_conflict', 'This Google account is already linked to a different Hambaft account.');
        }
      }
      await client.query('COMMIT');
      return account;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function getAccountByEmail(email) {
    const { rows } = await pool.query(
      `SELECT user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at
         FROM hambaft_core.auth_accounts WHERE email = $1`,
      [email]
    );
    return rows[0] ?? null;
  }

  async function routeAuth(request, response, pathname, origin) {
    const path = pathname.startsWith('/gotrue/') ? pathname.slice('/gotrue'.length) : pathname;

    if (request.method === 'GET' && path === '/settings') {
      return sendJson(response, 200, {
        disable_signup: false,
        mailer_autoconfirm: mailerAutoconfirm,
        external: { google: googleEnabled, apple: false, github: false },
      }, origin);
    }

    if (request.method === 'GET' && path === '/authorize') {
      const requestUrl = new URL(request.url ?? '/', 'http://localhost');
      const provider = requestUrl.searchParams.get('provider');
      const redirectTo = safeAuthRedirect(requestUrl.searchParams.get('redirect_to'));
      if (provider !== 'google') return sendJson(response, 400, { error: 'unsupported_provider', error_description: 'This sign-in provider is not supported.' }, origin);
      if (!googleEnabled) return sendJson(response, 503, { error: 'provider_not_configured', error_description: 'Google sign-in is not configured.' }, origin);
      if (!redirectTo) return sendJson(response, 400, { error: 'redirect_to_not_allowed', error_description: 'This sign-in destination is not allowed.' }, origin);
      await rateLimit(pool, request, 'google-authorize', 'authorize', 20);

      const state = randomBytes(32).toString('base64url');
      const codeVerifier = randomBytes(32).toString('base64url');
      const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
      await pool.query('DELETE FROM hambaft_core.auth_oauth_states WHERE expires_at < now() OR used_at IS NOT NULL');
      await pool.query(
        `INSERT INTO hambaft_core.auth_oauth_states (state_hash, provider, redirect_to, code_verifier, expires_at)
         VALUES ($1, 'google', $2, $3, now() + interval '10 minutes')`,
        [hashOpaqueToken(state), redirectTo, codeVerifier]
      );

      const googleUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      googleUrl.search = new URLSearchParams({
        client_id: googleConfig.clientId,
        redirect_uri: googleConfig.redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: requestUrl.searchParams.get('prompt') === 'select_account' ? 'select_account' : 'consent',
        access_type: 'online',
      }).toString();
      return sendRedirect(response, googleUrl.toString());
    }

    if (request.method === 'GET' && path === '/callback') {
      await rateLimit(pool, request, 'google-callback', 'callback', 30);
      const callbackUrl = new URL(request.url ?? '/', 'http://localhost');
      const state = callbackUrl.searchParams.get('state') ?? '';
      if (!googleEnabled || !state || state.length > 256) {
        return sendJson(response, 400, { error: 'invalid_oauth_state', error_description: 'The Google sign-in session has expired.' }, origin);
      }
      const oauthState = await consumeOAuthState(state);
      if (!oauthState) return sendJson(response, 400, { error: 'invalid_oauth_state', error_description: 'The Google sign-in session has expired.' }, origin);
      const redirectTo = safeAuthRedirect(oauthState.redirect_to);
      if (!redirectTo) return sendJson(response, 400, { error: 'redirect_to_not_allowed', error_description: 'This sign-in destination is not allowed.' }, origin);
      if (callbackUrl.searchParams.has('error')) {
        return redirectOAuthError(response, redirectTo, 'access_denied', 'Google sign-in was cancelled.');
      }
      const code = callbackUrl.searchParams.get('code') ?? '';
      if (!code || code.length > 4096) return redirectOAuthError(response, redirectTo, 'invalid_grant', 'Google sign-in could not be completed.');

      try {
        const profile = await googleProfile(code, oauthState.code_verifier);
        const account = await findOrCreateGoogleAccount(profile);
        const tokens = await issueTokens(pool, account);
        const callback = new URL(redirectTo);
        callback.hash = new URLSearchParams({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_type: tokens.token_type,
          expires_in: String(tokens.expires_in),
        }).toString();
        return sendRedirect(response, callback.toString());
      } catch (error) {
        const code = error?.code === 'google_identity_conflict'
          ? 'identity_already_exists'
          : error?.code === 'google_profile_invalid'
          ? 'google_profile_invalid'
          : error?.code === 'google_token_exchange_failed'
          ? 'google_token_exchange_failed'
          : 'server_error';
        return redirectOAuthError(response, redirectTo, code, code === 'identity_already_exists'
          ? 'This Google account is already linked to another account.'
          : code === 'google_profile_invalid'
          ? 'Google did not return a verified email address.'
          : 'Google sign-in could not be completed. Please try again.');
      }
    }

    if (request.method === 'POST' && path === '/signup') {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      await rateLimit(pool, request, 'signup', email, 5);
      if (!validEmail(email)) return sendJson(response, 422, { code: 422, error_code: 'email_address_invalid', msg: 'A valid email address is required.' }, origin);
      if (password.length < 8 || password.length > 1024) return sendJson(response, 422, { code: 422, error_code: 'weak_password', msg: 'Password must be at least 8 characters.' }, origin);

      const existing = await getAccountByEmail(email);
      if (existing) {
        if (!existing.confirmed_at && !mailerAutoconfirm) {
          if (!mailer) return sendJson(response, 503, { code: 503, error_code: 'email_delivery_unavailable', msg: 'Email verification is not configured.' }, origin);
          await createActionCode(email, 'signup');
        }
        return sendJson(response, 200, { identities: existing.confirmed_at ? [] : publicUser(existing).identities, confirmation_sent_at: existing.confirmed_at ? undefined : new Date().toISOString() }, origin);
      }
      if (!mailerAutoconfirm && !mailer) {
        return sendJson(response, 503, { code: 503, error_code: 'email_delivery_unavailable', msg: 'Email verification is not configured.' }, origin);
      }

      const metadata = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {};
      const userId = randomUUID();
      const passwordHash = await hashPassword(password);
      const confirmedAt = mailerAutoconfirm ? new Date() : null;
      const { rows } = await pool.query(
        `INSERT INTO hambaft_core.auth_accounts (user_id, email, password_hash, user_metadata, confirmed_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (email) DO NOTHING
         RETURNING user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at`,
        [userId, email, passwordHash, JSON.stringify(metadata), confirmedAt]
      );
      const account = rows[0];
      if (!account) return sendJson(response, 200, { identities: [] }, origin);
      await pool.query(
        `INSERT INTO hambaft_core.auth_identities (provider, provider_user_id, user_id)
         VALUES ('email', $1, $2) ON CONFLICT (provider, provider_user_id) DO NOTHING`,
        [userId, userId]
      );
      if (!confirmedAt) {
        await createActionCode(email, 'signup');
        return sendJson(response, 200, { confirmation_sent_at: new Date().toISOString(), identities: publicUser(account).identities }, origin);
      }

      return sendJson(response, 200, await issueTokens(pool, account), origin);
    }

    if (request.method === 'POST' && path === '/token') {
      const body = await readJson(request);
      const grantType = new URL(request.url ?? '/', 'http://localhost').searchParams.get('grant_type');
      if (grantType === 'password') {
        const email = normalizeEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        await rateLimit(pool, request, 'password', email, 10);
        const account = await getAccountByEmail(email);
        const passwordMatches = await verifyPassword(password.slice(0, 1024), account?.password_hash ?? dummyPasswordHash);
        if (password.length > 1024 || !account || !passwordMatches) {
          return sendJson(response, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials.' }, origin);
        }
        if (!account.confirmed_at) {
          return sendJson(response, 400, { error: 'email_not_confirmed', error_description: 'Email not confirmed.' }, origin);
        }
        return sendJson(response, 200, await issueTokens(pool, account), origin);
      }

      if (grantType === 'refresh_token') {
        const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : '';
        await rateLimit(pool, request, 'refresh', 'refresh', 60);
        if (!refreshToken || refreshToken.length > 256) return sendJson(response, 400, { error: 'invalid_grant', error_description: 'Invalid refresh token.' }, origin);
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const { rows } = await client.query(
            `SELECT session.token_hash, session.session_id, account.user_id, account.email, account.password_hash,
                    account.user_metadata, account.confirmed_at, account.created_at, account.updated_at
               FROM hambaft_core.auth_refresh_sessions session
               JOIN hambaft_core.auth_accounts account ON account.user_id = session.user_id
              WHERE session.token_hash = $1 AND session.revoked_at IS NULL AND session.expires_at > now()
              FOR UPDATE OF session`,
            [hashOpaqueToken(refreshToken)]
          );
          const session = rows[0];
          if (!session) {
            await client.query('ROLLBACK');
            return sendJson(response, 400, { error: 'invalid_grant', error_description: 'Invalid refresh token.' }, origin);
          }
          await client.query('UPDATE hambaft_core.auth_refresh_sessions SET revoked_at = now() WHERE token_hash = $1', [session.token_hash]);
          const tokens = await issueTokens(client, session, session.session_id);
          await client.query('COMMIT');
          return sendJson(response, 200, tokens, origin);
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      }
      return sendJson(response, 400, { error: 'unsupported_grant_type', error_description: 'Unsupported sign-in method.' }, origin);
    }

    if (request.method === 'POST' && path === '/resend') {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      await rateLimit(pool, request, 'resend', email, 4);
      if (body.type !== 'signup' || !validEmail(email)) return sendJson(response, 200, {}, origin);
      const account = await getAccountByEmail(email);
      if (!account || account.confirmed_at) return sendJson(response, 200, {}, origin);
      const { rows } = await pool.query(
        `SELECT action_id FROM hambaft_core.auth_action_codes
          WHERE email = $1 AND action_type = 'signup' AND used_at IS NULL AND expires_at > now()
            AND created_at > now() - interval '60 seconds'
          LIMIT 1`,
        [email]
      );
      if (!rows[0] && !mailerAutoconfirm) await createActionCode(email, 'signup');
      return sendJson(response, 200, {}, origin);
    }

    if (request.method === 'POST' && path === '/verify') {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      const code = typeof body.token === 'string' ? body.token.trim() : '';
      const type = body.type;
      await rateLimit(pool, request, 'verify', email, 10);
      if (!validEmail(email) || !/^\d{6}$/.test(code) || !['signup', 'recovery'].includes(type)) {
        return sendJson(response, 400, { error: 'otp_expired', error_description: 'Invalid or expired code.' }, origin);
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `SELECT action_id, code_hash FROM hambaft_core.auth_action_codes
            WHERE email = $1 AND action_type = $2 AND used_at IS NULL AND expires_at > now()
            ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [email, type]
        );
        const action = rows[0];
        const expected = hashActionCode(process.env.HAF_AUTH_JWT_SECRET, email, type, code);
        if (!action || !safeEqualHex(action.code_hash, expected)) {
          await client.query('ROLLBACK');
          return sendJson(response, 400, { error: 'otp_expired', error_description: 'Invalid or expired code.' }, origin);
        }
        const accountResult = await client.query(
          `UPDATE hambaft_core.auth_accounts
              SET confirmed_at = CASE WHEN $2 = 'signup' THEN COALESCE(confirmed_at, now()) ELSE confirmed_at END,
                  updated_at = now()
            WHERE email = $1
            RETURNING user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at`,
          [email, type]
        );
        const account = accountResult.rows[0];
        if (!account) {
          await client.query('ROLLBACK');
          return sendJson(response, 400, { error: 'otp_expired', error_description: 'Invalid or expired code.' }, origin);
        }
        await client.query('UPDATE hambaft_core.auth_action_codes SET used_at = now() WHERE action_id = $1', [action.action_id]);
        const tokens = await issueTokens(client, account);
        await client.query('COMMIT');
        return sendJson(response, 200, tokens, origin);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }

    if (request.method === 'POST' && path === '/recover') {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      await rateLimit(pool, request, 'recover', email, 4);
      if (!mailer) return sendJson(response, 503, { code: 503, error_code: 'email_delivery_unavailable', msg: 'Password recovery is not configured.' }, origin);
      if (validEmail(email)) {
        const account = await getAccountByEmail(email);
        if (account) await createActionCode(email, 'recovery');
      }
      return sendJson(response, 200, {}, origin);
    }

    if (request.method === 'GET' && path === '/user/auth-info') {
      const claims = await authenticate(request);
      if (!claims) return sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      const account = await getAccountByEmail(normalizeEmail(claims.email));
      if (!account || account.user_id !== claims.sub) return sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      const providers = (await identityRows(pool, account.user_id)).map((identity) => identity.provider);
      return sendJson(response, 200, {
        has_password: Boolean(account.password_hash),
        is_sso_user: !account.password_hash,
        is_non_default_password: Boolean(account.password_hash),
        providers,
      }, origin);
    }

    if ((request.method === 'GET' || request.method === 'PUT') && path === '/user') {
      const claims = await authenticate(request);
      if (!claims) return sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      if (request.method === 'GET') {
        const account = await getAccountByEmail(normalizeEmail(claims.email));
        return account?.user_id === claims.sub
          ? sendJson(response, 200, publicUser(account, await identityRows(pool, account.user_id)), origin)
          : sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      }
      const body = await readJson(request);
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8 || password.length > 1024) return sendJson(response, 422, { code: 422, error_code: 'weak_password', msg: 'Password must be at least 8 characters.' }, origin);
      await pool.query('UPDATE hambaft_core.auth_accounts SET password_hash = $2, updated_at = now() WHERE user_id = $1', [claims.sub, await hashPassword(password)]);
      await pool.query(
        `INSERT INTO hambaft_core.auth_identities (provider, provider_user_id, user_id)
         VALUES ('email', $1, $1) ON CONFLICT (provider, provider_user_id) DO NOTHING`,
        [claims.sub]
      );
      await pool.query('UPDATE hambaft_core.auth_refresh_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [claims.sub]);
      return sendJson(response, 200, {}, origin);
    }

    if (request.method === 'POST' && path === '/user/change-password') {
      const claims = await authenticate(request);
      if (!claims) return sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      const body = await readJson(request);
      const account = await getAccountByEmail(normalizeEmail(claims.email));
      if (!account || account.user_id !== claims.sub) return sendJson(response, 401, { msg: 'Invalid session.' }, origin);
      if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 1024) {
        return sendJson(response, 422, { code: 422, error_code: 'weak_password', msg: 'Password must be at least 8 characters.' }, origin);
      }
      if (body.current_password !== undefined && !await verifyPassword(String(body.current_password), account.password_hash)) {
        return sendJson(response, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Current password is incorrect.' }, origin);
      }
      await pool.query('UPDATE hambaft_core.auth_accounts SET password_hash = $2, updated_at = now() WHERE user_id = $1', [claims.sub, await hashPassword(body.password)]);
      await pool.query(
        `INSERT INTO hambaft_core.auth_identities (provider, provider_user_id, user_id)
         VALUES ('email', $1, $1) ON CONFLICT (provider, provider_user_id) DO NOTHING`,
        [claims.sub]
      );
      await pool.query('UPDATE hambaft_core.auth_refresh_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [claims.sub]);
      return sendJson(response, 200, { code: 0, msg: 'success' }, origin);
    }

    if (request.method === 'POST' && path === '/logout') {
      const body = await readJson(request);
      const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : '';
      if (refreshToken) await pool.query('UPDATE hambaft_core.auth_refresh_sessions SET revoked_at = now() WHERE token_hash = $1', [hashOpaqueToken(refreshToken)]);
      return sendJson(response, 200, {}, origin);
    }

    return false;
  }

  const handler = async (request, response, pathname, origin) => {
    const isAuthPath = pathname.startsWith('/gotrue/') || [
      '/settings', '/signup', '/token', '/verify', '/resend', '/recover', '/magiclink', '/authorize', '/callback', '/logout', '/user',
    ].some((path) => pathname === path || pathname.startsWith(`${path}/`));
    if (!isAuthPath) return false;
    if (pathname === '/magiclink' || pathname === '/gotrue/magiclink') {
      sendJson(response, 501, { msg: 'Magic link sign-in is not enabled.' }, origin);
      return true;
    }
    const handled = await routeAuth(request, response, pathname, origin);
    return handled === false ? false : true;
  };
  handler.googleEnabled = googleEnabled;
  handler.mailerConfigured = Boolean(mailer);
  handler.sendWorkspaceInvitation = async ({ to, workspaceName, inviterName, inviteUrl }) => {
    if (!mailer) throw httpError(503, 'email_delivery_unavailable', 'Workspace invitation email is not configured.');
    if (![to, workspaceName, inviterName, inviteUrl].every((value) => typeof value === 'string' && value.length > 0)) {
      throw httpError(400, 'invalid_invitation', 'Workspace invitation details are invalid.');
    }
    try {
      return await mailer.transport.sendMail({
        from: mailer.from,
        to,
        ...workspaceInvitationEmail({ workspaceName, inviterName, inviteUrl }),
      });
    } catch {
      throw httpError(503, 'email_delivery_failed', 'The workspace invitation email could not be sent.');
    }
  };
  handler.sendAdminTestEmail = async (to) => {
    if (!mailer) throw httpError(503, 'email_delivery_unavailable', 'Email delivery is not configured.');
    const recipient = normalizeEmail(to);
    if (!validEmail(recipient)) throw httpError(400, 'invalid_test_recipient', 'A valid administrator email is required.');
    try {
      const result = await mailer.transport.sendMail({
        from: mailer.from,
        to: recipient,
        subject: 'آزمایش ارسال ایمیل کنسول هم‌بافت | Hambaft console email test',
        text: 'ارسال آزمایشی ایمیل از کنسول مدیریت هم‌بافت پذیرفته شد.\n\nThis Hambaft admin console test email was accepted by the configured mail service.',
      });
      return { accepted: true, message_id: result?.messageId ?? null };
    } catch {
      throw httpError(503, 'email_delivery_failed', 'The test email could not be accepted by the configured mail service.');
    }
  };
  return handler;
}
