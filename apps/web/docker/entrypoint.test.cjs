const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, test } = require('node:test');

const entrypointPath = path.join(__dirname, 'entrypoint.sh');
const temporaryDirectories = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function runEntrypoint(indexHtml, urls) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appflowy-web-entrypoint-'));
  temporaryDirectories.push(root);

  const webRoot = path.join(root, 'web');
  const binRoot = path.join(root, 'bin');
  fs.mkdirSync(webRoot);
  fs.mkdirSync(binRoot);
  fs.writeFileSync(path.join(webRoot, 'index.html'), indexHtml);
  fs.writeFileSync(path.join(binRoot, 'nginx'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

  const result = spawnSync('sh', [entrypointPath], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binRoot}${path.delimiter}${process.env.PATH}`,
      APPFLOWY_WEB_ROOT: webRoot,
      APPFLOWY_BASE_URL: urls.base,
      APPFLOWY_GOTRUE_BASE_URL: urls.auth,
      APPFLOWY_WS_BASE_URL: urls.websocket,
      APPFLOWY_MCP_BASE_URL: '',
      APPFLOWY_LOCAL_ONLY_MODE: urls.localOnly ? 'true' : 'false',
      AF_BASE_URL: '',
      AF_GOTRUE_URL: '',
      AF_WS_V2_URL: '',
      AF_WS_URL: '',
    },
  });

  return {
    ...result,
    html: fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8'),
  };
}

test('injects runtime URLs once and safely refreshes them on restart', () => {
  const first = runEntrypoint('<html><head></head><body></body></html>', {
    base: 'https://api.example.test?tenant=old&region=west',
    auth: 'https://api.example.test/gotrue',
    websocket: 'wss://api.example.test/ws/v2',
  });

  assert.equal(first.status, 0, first.stderr);
  assert.match(first.html, /APPFLOWY_BASE_URL:'https:\/\/api\.example\.test\?tenant=old&region=west'/);
  assert.equal((first.html.match(/id="appflowy-runtime-config"/g) || []).length, 1);

  const restarted = runEntrypoint(first.html, {
    base: 'https://api.example.test?tenant=new&region=east',
    auth: 'https://api.example.test/gotrue',
    websocket: 'wss://api.example.test/ws/v2',
  });

  assert.equal(restarted.status, 0, restarted.stderr);
  assert.match(restarted.html, /APPFLOWY_BASE_URL:'https:\/\/api\.example\.test\?tenant=new&region=east'/);
  assert.doesNotMatch(restarted.html, /tenant=old/);
  assert.equal((restarted.html.match(/id="appflowy-runtime-config"/g) || []).length, 1);
});

test('fails without an HTML head insertion point and leaves the index untouched', () => {
  const result = runEntrypoint('<html><body></body></html>', {
    base: 'https://api.example.test',
    auth: 'https://api.example.test/gotrue',
    websocket: 'wss://api.example.test/ws/v2',
  });

  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /no <\/head> insertion point/);
  assert.equal(result.html, '<html><body></body></html>');
});

test('enforces a same-host local-only CSP idempotently and removes it when disabled', () => {
  const urls = {
    base: 'https://app.example.test',
    auth: 'https://app.example.test/gotrue',
    websocket: 'wss://app.example.test/ws/v2',
    localOnly: true,
  };
  const first = runEntrypoint('<html><head></head><body></body></html>', urls);

  assert.equal(first.status, 0, first.stderr);
  assert.match(first.html, /id="appflowy-local-only-csp"/);
  assert.match(first.html, /connect-src 'self' wss:\/\/app\.example\.test/);
  assert.match(first.html, /APPFLOWY_LOCAL_ONLY_MODE:'true'/);
  assert.ok(first.html.indexOf('appflowy-local-only-csp') < first.html.indexOf('appflowy-runtime-config'));

  const restarted = runEntrypoint(first.html, urls);
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.equal((restarted.html.match(/id="appflowy-local-only-csp"/g) || []).length, 1);

  const disabled = runEntrypoint(restarted.html, { ...urls, localOnly: false });
  assert.equal(disabled.status, 0, disabled.stderr);
  assert.doesNotMatch(disabled.html, /appflowy-local-only-csp/);
  assert.match(disabled.html, /APPFLOWY_LOCAL_ONLY_MODE:'false'/);
});

test('does not allow a WebSocket on a host outside the local API origin', () => {
  const result = runEntrypoint('<html><head></head><body></body></html>', {
    base: 'https://app.example.test',
    auth: 'https://app.example.test/gotrue',
    websocket: 'wss://external.example.test/ws/v2',
    localOnly: true,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.html, /connect-src 'self';/);
  assert.doesNotMatch(result.html, /connect-src[^>]*external\.example\.test/);
});
