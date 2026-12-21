import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { transformWithEsbuild } from 'vite';
import svgr from 'vite-plugin-svgr';

const pluginSource = await readFile(new URL('../vite.cached-svgr.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(pluginSource, 'vite.cached-svgr.ts', { format: 'esm' });
const { cachedSvgr } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('caches real SVGR output and invalidates changes or corrupt entries', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-svgr-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'));
  for (const file of ['vite.config.ts', 'vite.cached-svgr.ts', 'package.json', 'pnpm-lock.yaml']) {
    await writeFile(path.join(root, file), 'initial');
  }
  // SVGR reads package.json when looking for its runtime configuration.
  await writeFile(path.join(root, 'package.json'), '{}');
  const svg = path.join(root, 'src/icon.svg');
  await writeFile(svg, '<svg viewBox="0 0 10 10"><path d="M0 0h5v5z"/></svg>');
  let transforms = 0;
  function makePlugin() {
    const original = svgr({ svgrOptions: { icon: true } });
    const transform = original.transform;
    original.transform = function (...args) {
      transforms++;
      return transform.apply(this, args);
    };
    const plugin = cachedSvgr(original, root);
    plugin.configResolved({ command: 'build', mode: 'production', build: { sourcemap: false } });
    return plugin;
  }
  const input = 'export default "icon.svg";';
  const first = await makePlugin().transform(input, svg);
  assert.match(first.code, /ReactComponent/);
  assert.equal(transforms, 1);
  assert.deepEqual(await makePlugin().transform(input, svg), first);
  assert.equal(transforms, 1);

  await writeFile(svg, '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="3"/></svg>');
  const changed = await makePlugin().transform(input, svg);
  assert.notDeepEqual(changed, first);
  assert.equal(transforms, 2);
  await writeFile(path.join(root, 'pnpm-lock.yaml'), 'changed');
  await makePlugin().transform(input, svg);
  assert.equal(transforms, 3);

  const cache = path.join(root, 'node_modules/.cache/appflowy-svgr-v1');
  for (const file of await readdir(cache)) await writeFile(path.join(cache, file), '{broken');
  assert.deepEqual(await makePlugin().transform(input, svg), changed);
  assert.equal(transforms, 4);

  await writeFile(path.join(root, 'src/.svgrrc.json'), '{"svgProps":{"role":"img"}}');
  await makePlugin().transform(input, svg);
  await makePlugin().transform(input, svg);
  assert.equal(transforms, 6, 'runtime configuration must bypass the cache');
});
