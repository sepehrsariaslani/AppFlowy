import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { snapshotDiscoveredInputs, snapshotFiles } from './build-snapshot.mjs';

async function fixture(context) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-discovered-inputs-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src/isolated'), { recursive: true });
  await writeFile(path.join(root, 'src/isolated/main.ts'), 'import "../shared";');
  await writeFile(path.join(root, 'src/shared.ts'), 'export const value = 1;');
  const shared = { root, ...(await snapshotFiles(root, ['src'])) };
  const tracked = ['src/isolated'];
  const before = await snapshotFiles(root, tracked);
  return { root, tracked, graph: [], external: [path.join('src', 'shared.ts')], before, output: 'public/app', shared };
}

test('records an unchanged dependency found in the enclosing snapshot', async (context) => {
  const inputs = await fixture(context);
  const result = await snapshotDiscoveredInputs(inputs);
  assert.ok(result.entries[path.join('src', 'shared.ts')]);
});

test('refuses a dependency changed during the build', async (context) => {
  const inputs = await fixture(context);
  await writeFile(path.join(inputs.root, 'src/shared.ts'), 'export const value = 2;');
  assert.equal(await snapshotDiscoveredInputs(inputs), undefined);
});

test('refuses tracked files changed during the build', async (context) => {
  const inputs = await fixture(context);
  await writeFile(path.join(inputs.root, 'src/isolated/main.ts'), 'export const changed = true;');
  assert.equal(await snapshotDiscoveredInputs(inputs), undefined);
});

test('refuses dependencies absent from the enclosing snapshot', async (context) => {
  const inputs = await fixture(context);
  await writeFile(path.join(inputs.root, 'outside.ts'), 'export const value = 3;');
  inputs.external.push('outside.ts');
  assert.equal(await snapshotDiscoveredInputs(inputs), undefined);
  assert.equal(await snapshotDiscoveredInputs({ ...inputs, shared: undefined }), undefined);
});
