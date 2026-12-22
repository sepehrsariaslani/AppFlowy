import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from '../tools/web-compiler/node_modules/vite/dist/node/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const input = fileURLToPath(new URL('./production-interop/probe.ts', import.meta.url));
const result = await build({
  root,
  configFile: false,
  logLevel: 'error',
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
  await page.locator('#result').waitFor();
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#result').textContent(), 'true');
  console.log('Production WebSocket and hotkey imports passed in Chromium');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
