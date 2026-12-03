import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-cloud-desktop-ws.mjs');
const marker = 'a'.repeat(32);
const name = `P05-CAS-TEST-${'b'.repeat(16)}`;
const workspace = randomUUID();
const gridView = randomUUID();
let dir;
let server;
let base;
let legacyStatus = 101;

function run(args, optedIn = true) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.APPFLOWY_ALLOW_LOCAL_WS_TEST;
    if (optedIn) env.APPFLOWY_ALLOW_LOCAL_WS_TEST = 'yes';
    const child = spawn(process.execPath, [script, ...args], { env });
    let output = '';
    child.stdout.on('data', (data) => {
      output += data;
    });
    child.stderr.on('data', (data) => {
      output += data;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'p05-ws-check-'));
  await writeFile(
    join(dir, 'fixture.json'),
    JSON.stringify({ workspace, grid_view: gridView, cas_name: name, cas_marker: marker })
  );
  await writeFile(join(dir, 'owner.json'), JSON.stringify({ email: 'test@example.invalid', password: 'test-password' }));
  server = createServer((req, res) => {
    if (req.url.startsWith('/gotrue/token')) {
      res.end(JSON.stringify({ access_token: 'disposable-test-token' }));
    } else {
      res.end(JSON.stringify({ code: 0, data: { name, extra: { p05_test_marker: marker } } }));
    }
  });
  server.on('upgrade', (req, socket) => {
    if (req.url === '/ws/v1' && legacyStatus !== 101) {
      socket.end(`HTTP/1.1 ${legacyStatus} Not Found\r\nConnection: close\r\n\r\n`);
      return;
    }
    const accept = createHash('sha1')
      .update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.end(
      `HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

test('requires explicit opt-in and a literal loopback address', async () => {
  assert.equal((await run([base, dir], false)).code, 2);
  assert.notEqual((await run(['https://example.com', dir])).code, 0);
});

test('accepts two valid handshakes without printing credentials', async () => {
  const result = await run([base, dir]);
  assert.equal(result.code, 0);
  assert.match(result.output, /Desktop v1 handshake: HTTP 101; web v2 handshake: HTTP 101/);
  assert.doesNotMatch(result.output, /disposable-test-token|test-password/);
});

test('reports an incompatible desktop endpoint', async () => {
  legacyStatus = 404;
  const result = await run([base, dir]);
  assert.equal(result.code, 1);
  assert.match(result.output, /Desktop v1 handshake: HTTP 404; web v2 handshake: HTTP 101/);
  assert.doesNotMatch(result.output, /disposable-test-token|test-password/);
  legacyStatus = 101;
});

test('rejects a fixture whose marker does not match the view', async () => {
  await writeFile(
    join(dir, 'fixture.json'),
    JSON.stringify({ workspace, grid_view: gridView, cas_name: name, cas_marker: 'c'.repeat(32) })
  );
  const result = await run([base, dir]);
  assert.notEqual(result.code, 0);
  assert.match(result.output, /Fixture marker mismatch/);
});
