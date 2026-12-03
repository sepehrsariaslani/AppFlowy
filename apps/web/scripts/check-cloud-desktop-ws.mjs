#!/usr/bin/env node

// Diagnostic only. Use exclusively with a disposable loopback Cloud fixture.
// A successful handshake does not prove that the two wire protocols are compatible.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';

const [baseArg, fixtureDir] = process.argv.slice(2);
if (process.env.APPFLOWY_ALLOW_LOCAL_WS_TEST !== 'yes' || !baseArg || !fixtureDir) {
  console.error(
    'Usage: APPFLOWY_ALLOW_LOCAL_WS_TEST=yes node check-cloud-desktop-ws.mjs <local-server-url> <private-fixture-dir>'
  );
  process.exit(2);
}

const base = new URL(baseArg);
assert(
  base.protocol === 'http:' &&
    ['127.0.0.1', '[::1]'].includes(base.hostname) &&
    !base.username &&
    !base.password &&
    base.pathname === '/' &&
    !base.search &&
    !base.hash,
  'The check requires a loopback-only HTTP server URL.'
);
const readJson = async (name) => JSON.parse(await readFile(join(fixtureDir, name), 'utf8'));
const [fixture, owner] = await Promise.all([readJson('fixture.json'), readJson('owner.json')]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
assert(uuid.test(fixture.workspace) && uuid.test(fixture.grid_view), 'Invalid fixture IDs.');
assert(
  /^P05-CAS-TEST-[0-9a-f]{16}$/.test(fixture.cas_name) && /^[0-9a-f]{32}$/.test(fixture.cas_marker),
  'Unmarked fixture.'
);
assert(
  owner.email?.endsWith('@example.invalid') && typeof owner.password === 'string',
  'An isolated test account is required.'
);

// Sign in locally without printing or persisting either the password or token.
const login = await fetch(new URL('/gotrue/token?grant_type=password', base), {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: owner.email, password: owner.password }),
  redirect: 'error',
  signal: AbortSignal.timeout(15000),
});
assert(login.ok, `Test login failed (HTTP ${login.status}).`);
const { access_token: token } = await login.json();
assert(typeof token === 'string' && token.length > 0, 'Test login did not return a token.');
const view = await fetch(new URL(`/api/workspace/${fixture.workspace}/view/${fixture.grid_view}?depth=1`, base), {
  headers: { Authorization: `Bearer ${token}` },
  redirect: 'error',
  signal: AbortSignal.timeout(15000),
});
assert(view.ok, `Fixture read failed (HTTP ${view.status}).`);
const result = await view.json();
assert(
  result.code === 0 &&
    result.data?.name === fixture.cas_name &&
    result.data?.extra?.p05_test_marker === fixture.cas_marker,
  'Fixture marker mismatch.'
);

function handshake(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const key = randomBytes(16).toString('base64');
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    const req = request(new URL(path, base), {
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
        ...headers,
      },
      timeout: 10000,
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      if (res.headers['sec-websocket-accept'] !== accept) {
        reject(new Error('WebSocket handshake returned an invalid accept header.'));
      } else {
        resolve(res.statusCode);
      }
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('timeout', () => req.destroy());
    // Error objects can contain a URL with a token; never print them.
    req.on('error', () => reject(new Error('WebSocket handshake failed or timed out.')));
    req.end();
  });
}

const device = randomUUID();
const legacy = await handshake('/ws/v1', {
  authorization: token,
  'device-id': device,
  'client-version': '0.10.0',
  'connect-at': String(Math.floor(Date.now() / 1000)),
});
const query = new URLSearchParams({
  clientId: String(randomBytes(4).readUInt32BE()),
  deviceId: device,
  token,
  cv: '0.10.0',
  cp: 'web',
});
const web = await handshake(`/ws/v2/${fixture.workspace}/?${query}`);
console.log(`Desktop v1 handshake: HTTP ${legacy}; web v2 handshake: HTTP ${web}.`);
if (legacy !== 101 || web !== 101) {
  console.error('FAIL: one or more WebSocket handshakes did not upgrade.');
  process.exitCode = 1;
} else {
  console.log('PASS: both endpoints upgraded; message compatibility and sync remain unverified.');
}
