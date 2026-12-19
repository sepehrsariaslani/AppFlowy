import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { extname, resolve, sep } from 'node:path';

const enabled = process.env.HBF_ISOLATED_WEB_TEST === '1';

// Serve a built editor against a private test Cloud only. No production proxy
// or third-party requests are allowed in this browser context.
test('isolated Web row document survives refresh', { skip: !enabled, timeout: 240_000 }, async () => {
  const env = process.env;
  const required = ['HBF_TEST_WEB_DIST', 'HBF_TEST_CLOUD_URL', 'HBF_TEST_GOTRUE_URL', 'HBF_TEST_SESSION_FILE',
    'HBF_TEST_WORKSPACE_ID', 'HBF_TEST_DATABASE_ID', 'HBF_TEST_ROW_ID', 'HBF_TEST_EXPECTED_TEXT'];
  for (const name of required) assert.ok(env[name], 'Missing ' + name);
  const cloud = new URL(env.HBF_TEST_CLOUD_URL), authBase = new URL(env.HBF_TEST_GOTRUE_URL);
  const privateHost = /^(127\.0\.0\.1|localhost|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)$/;
  for (const url of [cloud, authBase]) {
    assert.equal(url.protocol, 'http:'); assert.match(url.hostname, privateHost);
  }
  const session = JSON.parse(await readFile(env.HBF_TEST_SESSION_FILE, 'utf8'));
  const workspace = env.HBF_TEST_WORKSPACE_ID;
  assert.ok(session.workspaces.some((w) => w.workspace_id === workspace && ['Owner', 'owner', 1].includes(w.role)));
  const login = await fetch(new URL('/token?grant_type=password', authBase), { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: session.email, password: session.password }) });
  assert.ok(login.ok, 'isolated login failed');
  const auth = await login.json(), headers = { authorization: 'Bearer ' + auth.access_token };
  const base = new URL('/api/workspace/' + workspace + '/', cloud);
  const catalog = await (await fetch(new URL('database', base), { headers })).json();
  assert.equal(catalog.code, 0);
  const database = catalog.data.find((item) => item.id === env.HBF_TEST_DATABASE_ID);
  assert.ok(database?.views?.[0]?.view_id);
  const viewId = database.views[0].view_id;
  const folder = await (await fetch(new URL('folder?root_view_id=' + viewId + '&depth=1', base), { headers })).json();
  assert.equal(folder.code, 0);
  assert.ok(folder.data?.parent_view_id);

  const root = resolve(env.HBF_TEST_WEB_DIST);
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png', '.wasm': 'application/wasm' };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const upstream = request(cloud.origin + url.pathname + url.search, { method: req.method,
        headers: { ...req.headers, host: cloud.host } }, (response) => {
        res.writeHead(response.statusCode, response.headers); response.pipe(res);
      });
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      req.pipe(upstream); return;
    }
    try {
      let path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (path !== root && !path.startsWith(root + sep)) throw Error('Invalid path');
      let file;
      try { if ((await stat(path)).isFile()) file = await readFile(path); } catch { /* SPA route */ }
      if (!file) { path = resolve(root, 'index.html'); file = await readFile(path); }
      res.writeHead(200, { 'content-type': mime[extname(path)] ?? 'application/octet-stream' }); res.end(file);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  let browser;
  try {
    const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
    const { chromium } = require('@playwright/test');
    browser = await chromium.launch({ ...(env.HBF_TEST_CHROMIUM ? { executablePath: env.HBF_TEST_CHROMIUM } : {}),
      headless: true, args: ['--no-sandbox', '--disable-web-security'] });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(({ auth, cloud, authBase }) => {
      window.__APP_CONFIG__ = { APPFLOWY_BASE_URL: cloud, APPFLOWY_GOTRUE_BASE_URL: authBase,
        APPFLOWY_WS_BASE_URL: cloud.replace(/^http/, 'ws') + '/ws/v2', APPFLOWY_LOCAL_ONLY_MODE: 'true' };
      localStorage.setItem('token', JSON.stringify(auth));
    }, { auth, cloud: cloud.origin, authBase: authBase.origin });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return [origin, cloud.origin, authBase.origin].includes(url.origin) ? route.continue() : route.abort();
    });
    await context.routeWebSocket('**/*', (socket) => {
      const url = new URL(socket.url());
      if (url.host === cloud.host) socket.connectToServer(); else socket.close();
    });
    const page = await context.newPage();
    const url = new URL('/app/' + workspace + '/' + folder.data.parent_view_id, origin);
    url.searchParams.set('v', viewId); url.searchParams.set('r', env.HBF_TEST_ROW_ID);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.getByText(env.HBF_TEST_EXPECTED_TEXT, { exact: true }).first().waitFor({ state: 'visible', timeout: 90000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(env.HBF_TEST_EXPECTED_TEXT, { exact: true }).first().waitFor({ state: 'visible', timeout: 90000 });
  } finally {
    await browser?.close();
    await new Promise((done) => server.close(done));
  }
});
