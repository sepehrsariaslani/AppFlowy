import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../vite.precompress-assets.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'vite.precompress-assets.ts', { format: 'esm' });
const { precompressWebAssets } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('compresses real assets and preserves the existing sidecar rules', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-gzip-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'nested'));
  const files = {
    'large.js': Buffer.from('export const value = 123;\n'.repeat(200)),
    'nested/large.css': Buffer.from('.example { color: red; }\n'.repeat(200)),
    'small.svg': Buffer.from('<svg/>'),
    'existing.svg': Buffer.from('<svg/>'),
    'random.js': randomBytes(4096),
  };
  for (const [file, contents] of Object.entries(files)) await writeFile(path.join(root, file), contents);
  await writeFile(path.join(root, 'existing.svg.gz'), 'old');
  const result = await precompressWebAssets(root);
  const expected = ['large.js', 'nested/large.css', 'existing.svg'];
  if (gzipSync(files['random.js'], { level: 6 }).length < files['random.js'].length) expected.push('random.js');
  assert.equal(result.files, expected.length);
  assert.equal(
    result.originalBytes,
    expected.reduce((sum, file) => sum + files[file].length, 0)
  );
  let compressedBytes = 0;
  for (const file of expected) {
    const compressed = await readFile(path.join(root, file + '.gz'));
    assert.deepEqual(compressed, gzipSync(files[file], { level: 6 }));
    assert.deepEqual(gunzipSync(compressed), files[file]);
    compressedBytes += compressed.length;
  }
  assert.equal(result.compressedBytes, compressedBytes);
  await assert.rejects(stat(path.join(root, 'small.svg.gz')), { code: 'ENOENT' });
});
