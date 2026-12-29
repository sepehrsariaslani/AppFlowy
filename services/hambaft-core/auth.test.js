import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { createAuthHandler } from './auth.js';

const origin = 'https://app.hambaft.ir';
const callbackUri = `${origin}/gotrue/callback`;
const redirectTo = `${origin}/auth/callback`;

function createHarness(googleConfig) {
  const queries = [];
  let storedOauthState;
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
