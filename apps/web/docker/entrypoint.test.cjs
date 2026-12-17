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
  fs.writeFileSync(
    path.join(binRoot, 'sed'),
    [
      '#!/bin/sh',
      'if [ "$1" = "-i" ]; then',
      '  shift',
      '  expression="$1"',
      '  file="$2"',
      '  temporary_file="${file}.tmp.$$"',
      '  /usr/bin/sed "$expression" "$file" > "$temporary_file" || exit $?',
      '  mv "$temporary_file" "$file"',
      'else',
      '  exec /usr/bin/sed "$@"',
      'fi',
      '',
    ].join('\n'),
    { mode: 0o755 }
  );

  const result = spawnSync('sh', [entrypointPath], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binRoot}${path.delimiter}${process.env.PATH}`,
      APPFLOWY_WEB_ROOT: webRoot,
      APPFLOWY_BASE_URL: urls.base,
      APPFLOWY_GOTRUE_BASE_URL: urls.auth,
      APPFLOWY_WS_BASE_URL: urls.websocket,
      APPFLOWY_MCP_BASE_URL: urls.mcp || '',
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

test('keeps self-hosted runtime configuration without blocking approved integrations', () => {
  const urls = {
    base: 'https://app.example.test',
    auth: 'https://app.example.test/gotrue',
    websocket: 'wss://app.example.test/ws/v2',
    mcp: 'https://app.example.test',
    localOnly: true,
  };
  const first = runEntrypoint('<html><head></head><body></body></html>', urls);

  assert.equal(first.status, 0, first.stderr);
  assert.doesNotMatch(first.html, /Content-Security-Policy/);
  assert.match(first.html, /APPFLOWY_LOCAL_ONLY_MODE:'true'/);
  assert.match(first.html, /APPFLOWY_MCP_BASE_URL:'https:\/\/app\.example\.test'/);

  const restarted = runEntrypoint(first.html, urls);
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.equal((restarted.html.match(/id="appflowy-runtime-config"/g) || []).length, 1);
  assert.doesNotMatch(restarted.html, /Content-Security-Policy/);

  const legacyRelease = runEntrypoint(
    '<html><head><meta id="appflowy-local-only-csp" http-equiv="Content-Security-Policy" content="default-src none"></head></html>',
    urls
  );

  assert.equal(legacyRelease.status, 0, legacyRelease.stderr);
  assert.doesNotMatch(legacyRelease.html, /appflowy-local-only-csp|Content-Security-Policy/);
});

test('allows gzip compression for hashed static assets', () => {
  const nginxConfig = fs.readFileSync(path.join(__dirname, 'nginx.conf'), 'utf8');

  assert.match(nginxConfig, /gzip on;/);
  assert.match(nginxConfig, /gzip_vary on;/);
  assert.doesNotMatch(nginxConfig, /add_header Cache-Control "public, no-transform";/);
});

test('serves the isolated print designer and its Persian font from the SSR bundle', () => {
  const nginxConfig = fs.readFileSync(path.join(__dirname, 'nginx-ssr.conf'), 'utf8');

  assert.match(nginxConfig, /^user\s+www-data;/m);
  assert.match(nginxConfig, /location = \/astryx-print-editor\/index\.html \{\s*root \/usr\/share\/nginx\/html;/);
  assert.match(nginxConfig, /location \^~ \/astryx-print-editor\/assets\/ \{\s*root \/usr\/share\/nginx\/html;\s*try_files \$uri =404;/);
  assert.match(nginxConfig, /location \^~ \/fonts\/ \{\s*root \/usr\/share\/nginx\/html;\s*try_files \$uri =404;/);
});
