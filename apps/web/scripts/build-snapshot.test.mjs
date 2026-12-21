import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { snapshotFiles, unchangedDuringBuild } from './build-snapshot.mjs';

test('tracks real input and output changes while ignoring generated directories', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-snapshot-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src/node_modules'), { recursive: true });
  await mkdir(path.join(root, 'src/generated'));
  await writeFile(path.join(root, 'src/input.ts'), 'one');
  await writeFile(path.join(root, 'src/generated/output.js'), 'generated');
  const snapshot = (previous) => snapshotFiles(root, ['src'], previous, ['src/generated']);
  const initial = await snapshot();
  await writeFile(path.join(root, 'src/generated/output.js'), 'different');
  await writeFile(path.join(root, 'src/node_modules/ignored'), 'ignored');
  assert.equal((await snapshot(initial.entries)).digest, initial.digest);

  await writeFile(path.join(root, 'src/input.ts'), 'two');
  const changed = await snapshot(initial.entries);
  assert.notEqual(changed.digest, initial.digest);
  await rename(path.join(root, 'src/input.ts'), path.join(root, 'src/renamed.ts'));
  assert.notEqual((await snapshot(changed.entries)).digest, changed.digest);

  await symlink(path.join(root, 'src/renamed.ts'), path.join(root, 'src/link.ts'));
  await assert.rejects(snapshot(), /special file/);
});

test('rejects a build when an input was edited and restored', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-snapshot-revert-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'input.ts');
  await writeFile(file, 'original');
  const before = await snapshotFiles(root, ['input.ts']);
  await writeFile(file, 'temporary');
  await writeFile(file, 'original');
  const after = await snapshotFiles(root, ['input.ts'], before.entries);
  assert.equal(after.digest, before.digest);
  assert.equal(unchangedDuringBuild(before, after), false);
});
