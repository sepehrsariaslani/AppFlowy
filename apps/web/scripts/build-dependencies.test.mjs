import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureBuildDependencies } from './build-dependencies.mjs';

test('preserves a shared installation and rejects incompatible dependencies', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-build-deps-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const shared = path.join(root, 'shared');
  await mkdir(project);
  await mkdir(path.join(shared, 'vite/bin'), { recursive: true });
  await writeFile(path.join(project, 'package.json'), JSON.stringify({ devDependencies: { vite: '^8.1.0' } }));
  await writeFile(path.join(shared, 'vite/package.json'), JSON.stringify({ version: '8.4.4' }));
  await writeFile(path.join(shared, 'vite/bin/vite.js'), '');
  await symlink(shared, path.join(project, 'node_modules'), 'dir');
  const install = () => { throw new Error('A shared installation must not be modified'); };

  assert.equal(await ensureBuildDependencies(root, 'project', install), 0);
  await writeFile(path.join(shared, 'vite/package.json'), JSON.stringify({ version: '7.0.0' }));
  await assert.rejects(ensureBuildDependencies(root, 'project', install), /expected \^8\.1\.0/);
  assert.equal(await readlink(path.join(project, 'node_modules')), shared);
});
