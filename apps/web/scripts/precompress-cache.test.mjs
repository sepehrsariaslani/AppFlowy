import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../vite.precompress-assets.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'vite.precompress-assets.ts', { format: 'esm' });
const { precompressWebAssets } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('reuses verified gzip data across builds and repairs corrupted cache entries', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-gzip-cache-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const output = path.join(root, 'dist');
  const cache = path.join(root, 'cache');
  await mkdir(output);
  const asset = path.join(output, 'app.js');
  const original = Buffer.from('export const value = 123;\n'.repeat(500));
  await writeFile(asset, original);
  await precompressWebAssets(output, cache);
  const [entry] = await readdir(cache);
  assert.match(entry, /^[a-f0-9]{64}\.bin$/);
  const cached = path.join(cache, entry);
  const validEntry = await readFile(cached);
  const oldTime = new Date('2020-01-01T00:00:00Z');
  await utimes(cached, oldTime, oldTime);
  await rm(asset + '.gz');
  await precompressWebAssets(output, cache);
  assert.equal((await stat(cached)).mtimeMs, oldTime.getTime());
  assert.deepEqual(gunzipSync(await readFile(asset + '.gz')), original);

  await writeFile(cached, 'corrupted');
  await precompressWebAssets(output, cache);
  assert.deepEqual(await readFile(cached), validEntry);
  assert.deepEqual(validEntry.subarray(64), gzipSync(original, { level: 6 }));
  assert.deepEqual(gunzipSync(await readFile(asset + '.gz')), original);

  const damagedEntry = Buffer.from(validEntry);
  damagedEntry[64] ^= 0xff;
  await writeFile(cached, damagedEntry);
  await precompressWebAssets(output, cache);
  assert.deepEqual(await readFile(cached), validEntry);

  await writeFile(cached, gzipSync('different content'));
  await precompressWebAssets(output, cache);
  assert.deepEqual(await readFile(cached), validEntry);
  assert.deepEqual(gunzipSync(await readFile(asset + '.gz')), original);

  const changed = Buffer.from('export const value = 456;\n'.repeat(500));
  await writeFile(asset, changed);
  await precompressWebAssets(output, cache);
  assert.equal((await readdir(cache)).length, 2);
  assert.deepEqual(gunzipSync(await readFile(asset + '.gz')), changed);
});

test('builds sidecars when the optional cache directory cannot be created', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-gzip-fallback-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const output = path.join(root, 'dist');
  const cache = path.join(root, 'not-a-directory');
  await mkdir(output);
  await writeFile(cache, 'file');
  const original = Buffer.from('body { color: red; }\n'.repeat(200));
  await writeFile(path.join(output, 'app.css'), original);
  await precompressWebAssets(output, cache);
  assert.deepEqual(gunzipSync(await readFile(path.join(output, 'app.css.gz'))), original);
});
