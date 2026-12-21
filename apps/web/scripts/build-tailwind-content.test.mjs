import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepareTailwindContent } from './build-tailwind-content.mjs';

const require = createRequire(import.meta.url);
const postcss = require('postcss');
const tailwind = require('tailwindcss');
const patterns = [
  './index.html',
  './src/**/*.{js,ts,jsx,tsx}',
  '!./src/**/node_modules/**',
  './.storybook/**/*.{js,ts,jsx,tsx}',
  '!./.storybook/**/node_modules/**',
];

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'appflowy-tailwind-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(['src', '.storybook', 'node_modules'].map((dir) => mkdir(path.join(root, dir))));
  await symlink(
    path.dirname(require.resolve('tailwindcss/package.json')),
    path.join(root, 'node_modules/tailwindcss'),
    'junction'
  );
  await writeFile(path.join(root, 'package.json'), '{}');
  await writeFile(path.join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9');
  await writeFile(path.join(root, 'tailwind.config.cjs'), `module.exports = ${JSON.stringify({ content: patterns })};`);
  await writeFile(path.join(root, 'index.html'), '<div class="p-4 hover:bg-blue-500"></div>');
  await writeFile(path.join(root, 'src/view.tsx'), 'const c = "md:grid-cols-3 !mt-2 w-[37px] rtl:space-x-2";\n// فارسی');
  await writeFile(path.join(root, '.storybook/view.ts'), 'export const cls = "text-red-500";');
  return root;
}

async function compareCss(root, prepared, config = { content: patterns }) {
  const absolute = patterns.map((pattern) =>
    pattern.startsWith('!') ? '!' + path.join(root, pattern.slice(1)) : path.join(root, pattern)
  );
  const css = '@tailwind base; @tailwind components; @tailwind utilities;';
  const compile = async (content) =>
    (await postcss([tailwind({ ...config, content })]).process(css, { from: undefined })).css;
  const original = await compile(absolute);
  const cached = await compile({
    files: [prepared.file],
    extract: { 'appflowy-candidates': (line) => [line] },
  });
  assert.equal(cached, original);
}

test('cached extraction produces the same CSS after edits, additions and removals', async (t) => {
  const root = await fixture(t);
  const first = await prepareTailwindContent(root);
  assert.ok(first);
  await compareCss(root, first);
  assert.equal(await first.isCurrent(), true);
  const cache = path.join(root, 'node_modules/.cache/appflowy-tailwind-v1/extract.bin');
  const cacheTime = (await stat(cache, { bigint: true })).mtimeNs;
  const reused = await prepareTailwindContent(root);
  assert.deepEqual(await readFile(reused.file), await readFile(first.file));
  assert.equal((await stat(cache, { bigint: true })).mtimeNs, cacheTime);
  await reused.cleanup();
  const candidates = await readFile(first.file);
  await writeFile(first.file, 'invalid candidates');
  assert.equal(await first.isCurrent(), false);
  await writeFile(first.file, candidates);
  assert.equal(await first.isCurrent(), true);
  await writeFile(path.join(root, 'src/view.tsx'), 'const c = "lg:flex gap-[19px] focus:underline";');
  await writeFile(path.join(root, 'src/new.js'), 'export const c = "bg-green-600";');
  await rm(path.join(root, '.storybook/view.ts'));
  assert.equal(await first.isCurrent(), false);
  await first.cleanup();

  const second = await prepareTailwindContent(root);
  await compareCss(root, second);
  await second.cleanup();
  await writeFile(cache, 'corrupted cache');
  const recovered = await prepareTailwindContent(root);
  await compareCss(root, recovered);
  assert.ok((await readFile(cache)).length > 32);
  await recovered.cleanup();
});

test('preserves custom prefixes and separators and declines unsupported content patterns', async (t) => {
  const root = await fixture(t);
  const config = { content: patterns, prefix: 'tw-', separator: '__' };
  await writeFile(path.join(root, 'tailwind.config.cjs'), `module.exports = ${JSON.stringify(config)};`);
  await writeFile(path.join(root, 'src/view.tsx'), 'const c = "md__tw-grid tw-p-4 hover__tw-bg-blue-500";');
  const prepared = await prepareTailwindContent(root);
  assert.ok(prepared);
  await compareCss(root, prepared, config);
  await writeFile(path.join(root, 'tailwind.config.cjs'), 'module.exports = { content: ["./src/*.ts"] };');
  assert.equal(await prepared.isCurrent(), false);
  await prepared.cleanup();
  // A new build process loads the changed configuration.
  delete require.cache[require.resolve(path.join(root, 'tailwind.config.cjs'))];
  assert.equal(await prepareTailwindContent(root), undefined);
});
