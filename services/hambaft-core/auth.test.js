import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { createAuthHandler } from './auth.js';

const origin = 'https://app.hambaft.ir';
const callbackUri = `${origin}/gotrue/callback`;
const redirectTo = `${origin}/auth/callback`;

function createHarness(googleConfig, googleFetch = globalThis.fetch, mailerOverride) {
  const queries = [];
  let storedOauthState;
  let storedAccount;
  let storedIdentity;
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes('INSERT INTO hambaft_core.auth_rate_limits')) return { rows: [{ request_count: 1 }] };
      if (sql.includes('INSERT INTO hambaft_core.auth_oauth_states')) {
        storedOauthState = {
          state_hash: values[0],
          redirect_to: values[1],
          code_verifier: values[2],
          used: false,
        };
      }
      if (sql.includes('SELECT provider, provider_user_id FROM hambaft_core.auth_identities')) {
        return { rows: storedIdentity ? [storedIdentity] : [] };
      }
      return { rows: [] };
    },
    async connect() {
      return {
        async query(sql, values = []) {
          if (sql.includes('SELECT state_hash, redirect_to, code_verifier')) {
            if (storedOauthState?.state_hash === values[0] && !storedOauthState.used) {
              return { rows: [storedOauthState] };
            }
            return { rows: [] };
          }
          if (sql.includes('UPDATE hambaft_core.auth_oauth_states SET used_at')) {
            if (storedOauthState?.state_hash === values[0]) storedOauthState.used = true;
          }
          if (sql.includes('SELECT account.user_id, account.email, account.password_hash')) {
            return { rows: storedIdentity && storedAccount ? [storedAccount] : [] };
          }
          if (sql.includes('SELECT user_id, email, password_hash, user_metadata, confirmed_at, created_at, updated_at')) {
            return { rows: storedAccount?.email === values[0] ? [storedAccount] : [] };
          }
          if (sql.includes('INSERT INTO hambaft_core.auth_accounts')) {
            const [userId, email, userMetadata] = values;
            const now = new Date();
            storedAccount = {
              user_id: userId,
              email,
              password_hash: null,
              user_metadata: JSON.parse(userMetadata),
              confirmed_at: now,
              created_at: now,
              updated_at: now,
            };
            return { rows: [storedAccount] };
          }
          if (sql.includes('SELECT provider_user_id FROM hambaft_core.auth_identities')) return { rows: [] };
          if (sql.includes('INSERT INTO hambaft_core.auth_identities')) {
            storedIdentity = { provider: 'google', provider_user_id: values[0], user_id: values[1] };
          }
          if (sql.includes('SELECT user_id FROM hambaft_core.auth_identities')) {
            return { rows: storedIdentity ? [{ user_id: storedIdentity.user_id }] : [] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const handler = createAuthHandler({
    pool,
    jwtKey: Buffer.alloc(32, 1),
    jwtIssuer: 'https://core.hambaft.ir',
    jwtAudience: 'authenticated',
    mailerAutoconfirm: false,
    allowedOrigins: new Set([origin]),
    authenticate: async () => null,
    googleConfig,
    googleFetch,
    ...(mailerOverride === undefined ? {} : { mailerOverride }),
    sendJson(response, status, body) {
      response.statusCode = status;
      response.body = body;
      response.end();
      return true;
    },
    readJson: async () => ({}),
  });
  return { handler, queries };
}

function createResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: undefined,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    end() {},
  };
}

function createRequest(url) {
  return { method: 'GET', url, socket: { remoteAddress: '127.0.0.1' } };
}

test('Google OAuth stays disabled without credentials or an allowed callback URL', async () => {
  const missingCredentials = createHarness({ clientId: '', clientSecret: '', redirectUri: callbackUri });
  const settings = createResponse();
  await missingCredentials.handler(createRequest('/settings'), settings, '/settings', origin);
  assert.equal(settings.body.external.google, false);

  const wrongCallback = createHarness({
    clientId: 'client-id',
    clientSecret: 'client-secret',
    redirectUri: 'https://untrusted.example/gotrue/callback',
  });
  const rejected = createResponse();
  await wrongCallback.handler(
    createRequest(`/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`),
    rejected,
    '/authorize',
    origin
  );
  assert.equal(rejected.statusCode, 503);
  assert.equal(rejected.body.error, 'provider_not_configured');
});

test('workspace invitation email is bilingual and fails closed without SMTP', async () => {
  const unavailable = createHarness({}, globalThis.fetch, null);
  assert.equal(unavailable.handler.mailerConfigured, false);
  await assert.rejects(
    unavailable.handler.sendWorkspaceInvitation({
      to: 'invitee@example.test',
      workspaceName: 'Product team',
      inviterName: 'Owner',
      inviteUrl: 'https://app.hambaft.ir/accept-invitation?invited_id=invite-id',
    }),
    { status: 503, code: 'email_delivery_unavailable' }
  );

  const messages = [];
  const ready = createHarness({}, globalThis.fetch, {
    from: 'noreply@example.test',
    transport: { sendMail: async (message) => messages.push(message) },
  });
  assert.equal(ready.handler.mailerConfigured, true);
  await ready.handler.sendWorkspaceInvitation({
    to: 'invitee@example.test',
    workspaceName: 'Product team',
    inviterName: 'Owner',
    inviteUrl: 'https://app.hambaft.ir/accept-invitation?invited_id=invite-id',
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, 'invitee@example.test');
  assert.match(messages[0].text, /هم‌بافت/);
  assert.match(messages[0].text, /Hambaft/);
  assert.match(messages[0].text, /invited_id=invite-id/);
});

test('admin test email only uses the configured mailer and targets the signed-in admin address', async () => {
  const unavailable = createHarness({}, globalThis.fetch, null);
  await assert.rejects(
    unavailable.handler.sendAdminTestEmail('admin@example.test'),
    { status: 503, code: 'email_delivery_unavailable' }
  );

  const messages = [];
  const ready = createHarness({}, globalThis.fetch, {
    from: 'noreply@example.test',
    transport: { sendMail: async (message) => {
      messages.push(message);
      return { messageId: '<test-message@example.test>' };
    } },
  });
  const result = await ready.handler.sendAdminTestEmail(' Admin@Example.test ');
  assert.equal(result.accepted, true);
  assert.equal(result.message_id, '<test-message@example.test>');
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, 'admin@example.test');
  assert.match(messages[0].subject, /آزمایش ارسال ایمیل/);
  assert.match(messages[0].text, /Hambaft/);
  await assert.rejects(
    ready.handler.sendAdminTestEmail('not-an-email'),
    { status: 400, code: 'invalid_test_recipient' }
  );

  const failed = createHarness({}, globalThis.fetch, {
    from: 'noreply@example.test',
    transport: { sendMail: async () => { throw new Error('SMTP auth rejected'); } },
  });
  await assert.rejects(
    failed.handler.sendAdminTestEmail('admin@example.test'),
    { status: 503, code: 'email_delivery_failed' }
  );
});

test('Google OAuth authorization uses an allowlisted callback, S256 PKCE, and single-use hashed state', async () => {
  const harness = createHarness({ clientId: 'client-id', clientSecret: 'client-secret', redirectUri: callbackUri });
  assert.equal(harness.handler.googleEnabled, true);

  const response = createResponse();
  await harness.handler(
    createRequest(`/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&prompt=select_account`),
    response,
    '/authorize',
    origin
  );

  assert.equal(response.statusCode, 302);
  const googleUrl = new URL(response.headers.Location);
  assert.equal(googleUrl.origin, 'https://accounts.google.com');
  assert.equal(googleUrl.searchParams.get('client_id'), 'client-id');
  assert.equal(googleUrl.searchParams.get('redirect_uri'), callbackUri);
  assert.equal(googleUrl.searchParams.get('prompt'), 'select_account');
  assert.equal(googleUrl.searchParams.get('code_challenge_method'), 'S256');

  const state = googleUrl.searchParams.get('state');
  const challenge = googleUrl.searchParams.get('code_challenge');
  const stateInsert = harness.queries.find(({ sql }) => sql.includes('INSERT INTO hambaft_core.auth_oauth_states'));
  assert.ok(stateInsert);
  assert.equal(stateInsert.values[0], createHash('sha256').update(state).digest('hex'));
  assert.equal(stateInsert.values[1], redirectTo);
  assert.equal(challenge, createHash('sha256').update(stateInsert.values[2]).digest('base64url'));

  const callbackPath = `/callback?state=${encodeURIComponent(state)}&error=access_denied`;
  const firstCallback = createResponse();
  await harness.handler(createRequest(callbackPath), firstCallback, '/callback', origin);
  assert.equal(firstCallback.statusCode, 302);
  assert.equal(new URL(firstCallback.headers.Location).hash.includes('error=access_denied'), true);

  const replayedCallback = createResponse();
  await harness.handler(createRequest(callbackPath), replayedCallback, '/callback', origin);
  assert.equal(replayedCallback.statusCode, 400);
  assert.equal(replayedCallback.body.error, 'invalid_oauth_state');
});

test('Google OAuth rejects a redirect outside the configured web origin', async () => {
  const harness = createHarness({ clientId: 'client-id', clientSecret: 'client-secret', redirectUri: callbackUri });
  const response = createResponse();
  const externalRedirect = 'https://attacker.example/auth/callback';
  await harness.handler(
    createRequest(`/authorize?provider=google&redirect_to=${encodeURIComponent(externalRedirect)}`),
    response,
    '/authorize',
    origin
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error, 'redirect_to_not_allowed');
  assert.equal(harness.queries.some(({ sql }) => sql.includes('INSERT INTO hambaft_core.auth_oauth_states')), false);
});

test('Google OAuth callback exchanges the PKCE code and issues a Hambaft session for a verified identity', async () => {
  const googleRequests = [];
  const googleFetch = async (url, options = {}) => {
    googleRequests.push({ url: String(url), options });
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      return { ok: true, json: async () => ({ access_token: 'mock-google-access-token' }) };
    }
    if (String(url) === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return {
        ok: true,
        json: async () => ({ sub: 'google-account-42', email: 'Member@Example.Test', email_verified: true, name: 'Test Member' }),
      };
    }
    throw new Error('Unexpected mocked Google URL');
  };
  const harness = createHarness(
    { clientId: 'client-id', clientSecret: 'client-secret', redirectUri: callbackUri },
    googleFetch
  );
  const authorization = createResponse();
  await harness.handler(
    createRequest(`/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`),
    authorization,
    '/authorize',
    origin
  );
  const state = new URL(authorization.headers.Location).searchParams.get('state');
  const stateInsert = harness.queries.find(({ sql }) => sql.includes('INSERT INTO hambaft_core.auth_oauth_states'));
  const callback = createResponse();
  await harness.handler(
    createRequest(`/callback?code=mock-authorization-code&state=${encodeURIComponent(state)}`),
    callback,
    '/callback',
    origin
  );

  assert.equal(callback.statusCode, 302);
  const destination = new URL(callback.headers.Location);
  assert.equal(destination.origin + destination.pathname, redirectTo);
  const session = new URLSearchParams(destination.hash.slice(1));
  assert.ok(session.get('access_token'));
  assert.ok(session.get('refresh_token'));
  assert.equal(session.get('token_type'), 'bearer');
  assert.equal(googleRequests.length, 2);
  assert.equal(new URLSearchParams(googleRequests[0].options.body).get('code_verifier'), stateInsert.values[2]);
  assert.equal(googleRequests[1].options.headers.Authorization, 'Bearer mock-google-access-token');
});
