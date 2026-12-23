import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isRetainedAsset, prepareRelease } from './prepare-release.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hambaft-release-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function build(name, files) {
    const dir = path.join(root, name);
    await mkdir(dir);
    for (const [file, contents] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
      await writeFile(path.join(dir, file), contents);
    }
    return dir;
  }
  const output = (name) => path.join(root, name);
  return { root, build, output };
}

test('only the previous clean build contributes assets, with fresh files taking precedence', async (t) => {
  const { build, output } = await fixture(t);
  const a = await build('a', { 'index.html': 'a', 'static/js/a.js': 'a', 'static/js/shared.js': 'shared' });
  const b = await build('b', { 'index.html': 'b', 'static/js/b.js': 'b', 'static/js/shared.js': 'shared' });
  const c = await build('c', { 'index.html': 'c', 'static/js/c.js': 'c', 'static/js/shared.js': 'changed' });
  await prepareRelease({ build: a, output: output('ra'), inventory: output('ia') });
  await prepareRelease({ build: b, output: output('rb'), inventory: output('ib'),
    previous: output('ra'), previousInventory: output('ia') });
  assert.equal(await readFile(output('rb/static/js/a.js'), 'utf8'), 'a');
  assert.equal((await stat(output('rb/static/js/shared.js'))).ino, (await stat(output('ra/static/js/shared.js'))).ino);
  await prepareRelease({ build: c, output: output('rc'), inventory: output('ic'),
    previous: output('rb'), previousInventory: output('ib') });
  await assert.rejects(readFile(output('rc/static/js/a.js')), { code: 'ENOENT' });
  assert.equal(await readFile(output('rc/static/js/b.js'), 'utf8'), 'b');
  assert.equal(await readFile(output('rc/static/js/shared.js'), 'utf8'), 'changed');
  assert.equal(await readFile(output('rc/index.html'), 'utf8'), 'c');
  assert.equal(isRetainedAsset('worker-studio/index.html'), false);
});

test('legacy assets expire after the next release and do not restore old entry points', async (t) => {
  const { build, output } = await fixture(t);
  const legacy = await build('legacy', { 'index.html': 'old', 'static/js/old.js': 'old', 'old-app/index.html': 'old' });
  const fresh = await build('fresh', { 'index.html': 'new', 'static/js/new.js': 'new' });
  await prepareRelease({ build: fresh, output: output('r1'), inventory: output('i1'), legacyPrevious: legacy });
  assert.equal(await readFile(output('r1/static/js/old.js'), 'utf8'), 'old');
  await assert.rejects(readFile(output('r1/old-app/index.html')), { code: 'ENOENT' });
  await prepareRelease({ build: fresh, output: output('r2'), inventory: output('i2'),
    previous: output('r1'), previousInventory: output('i1') });
  await assert.rejects(readFile(output('r2/static/js/old.js')), { code: 'ENOENT' });
});

test('rejects altered assets, unsafe inventories and symlinks without publishing a partial release', async (t) => {
  const { build, output } = await fixture(t);
  const a = await build('a', { 'index.html': 'a', 'static/js/a.js': 'a' });
  const b = await build('b', { 'index.html': 'b' });
  await prepareRelease({ build: a, output: output('ra'), inventory: output('ia') });
  await writeFile(output('ra/static/js/a.js'), 'modified');
  await assert.rejects(prepareRelease({ build: b, output: output('rb'), inventory: output('ib'),
    previous: output('ra'), previousInventory: output('ia') }), /Previous asset changed/);
  await assert.rejects(stat(output('rb')), { code: 'ENOENT' });
  await writeFile(output('bad'), JSON.stringify({ version: 1, files: { '../secret': { size: 0, sha256: '0'.repeat(64) } } }));
  await assert.rejects(prepareRelease({ build: b, output: output('rb'), inventory: output('ib'),
    previous: output('ra'), previousInventory: output('bad') }), /Invalid previous inventory entry/);
  await symlink(output('a/index.html'), output('b/link'));
  await assert.rejects(prepareRelease({ build: b, output: output('rb'), inventory: output('ib') }), /Unsupported file/);
});
