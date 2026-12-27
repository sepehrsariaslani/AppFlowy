import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build, loadConfigFromFile } from '../tools/web-compiler/node_modules/vite/dist/node/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const input = fileURLToPath(new URL('./production-interop/probe.ts', import.meta.url));
process.env.NODE_ENV = 'production';
process.env.APPFLOWY_VITE_ROLLDOWN = 'true';
const production = await loadConfigFromFile({ command: 'build', mode: 'production' }, undefined, root);
assert.ok(production?.config.resolve?.alias, 'Production aliases were not loaded');
const result = await build({
  root,
  configFile: false,
  logLevel: 'error',
  resolve: { alias: production.config.resolve.alias },
  build: { write: false, minify: false, rollupOptions: { input } },
});
const outputs = (Array.isArray(result) ? result[0] : result).output;
const entry = outputs.find(output => output.type === 'chunk' && output.isEntry);
assert.ok(entry, 'Production probe entry was not built');
const files = new Map(outputs.map(output => ['/' + output.fileName, output]));
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><div id="root"></div><script type="module" src="/${entry.fileName}"></script>`);
    return;
  }
  const file = files.get(path);
  if (!file) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': file.type === 'chunk' ? 'text/javascript' : 'application/octet-stream' });
  res.end(file.type === 'chunk' ? file.code : file.source);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
    headless: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForTimeout(500);
  if (errors.length) throw new Error(`Production interop error (${await page.locator('#root').getAttribute('data-swipe-types')}): ${errors.join('; ')}`);
  await page.locator('#result').waitFor();
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#result').textContent(), 'true');
  assert.equal(await page.locator('#result svg').count(), 3);
  assert.equal(await page.getByTestId('mobile-swipe-probe').count(), 1);
  await page.getByTestId('mobile-drawer-probe').waitFor({ state: 'visible' });
  console.log('Production WebSocket, hotkey, icon and mobile navigation imports passed in isolated Chromium');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
