import { randomUUID } from 'node:crypto';
import { readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBuildCommand } from './build-command.mjs';
import { acquireBuildLock, environmentDigest } from './build-cache.mjs';
import { supportsVite8 } from './build-dependencies.mjs';
import { snapshotFiles, unchangedDuringBuild } from './build-snapshot.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cacheDir = path.join(root, 'node_modules/.cache/appflowy-web-build');
const manifestFile = path.join(cacheDir, 'manifest.json');
const lockFile = path.join(cacheDir, 'build.lock');
const outputs = ['dist', 'public/astryx-print-editor', 'public/astryx-file-explorer', 'public/worker-studio', 'public/agent-studio'];
const generated = outputs.slice(1);
const args = process.argv.slice(2);
const force = args.includes('--force');
const viteArgs = args.filter((arg) => arg !== '--force');
// Custom Vite options can change output paths and behavior. Run them normally.
const cacheable = viteArgs.length === 0;

async function inputs(previous) {
  const rootFiles = (await readdir(root)).filter((name) =>
    /^(?:vite\..*|.*\.config\..*|tsconfig.*\.json|package\.json|pnpm-lock\.yaml|index\.html|\.env(?:\..*)?|\.npmrc)$/.test(
      name
    )
  );
  return snapshotFiles(
    root,
    [
      ...rootFiles,
      'src',
      'public',
      '.storybook',
      'postcss',
      'tailwind',
      'scripts',
      'api',
      'tools',
      'vendor',
      'node_modules/.modules.yaml',
      'node_modules/.pnpm/lock.yaml',
      'src/app/canvas-editor/node_modules/.modules.yaml',
      'src/app/canvas-editor/node_modules/.pnpm/lock.yaml',
      'src/app/file-explorer/node_modules/.modules.yaml',
      'src/app/file-explorer/node_modules/.pnpm/lock.yaml',
    ],
    previous,
    generated
  );
}

async function run(command, commandArgs, env) {
  const code = await runBuildCommand(command, commandArgs, {
    cwd: root,
    shell: process.platform === 'win32' && command === 'pnpm',
    ...(env ? { env } : {}),
  });
  if (code !== 0) throw new Error(`${command} exited with ${code}`);
}

async function build(before) {
  // Isolated builds can use the enclosing snapshot to verify newly discovered
  // source dependencies without having to build a second time.
  const snapshotFile = before ? path.join(cacheDir, 'inputs-' + randomUUID() + '.json') : undefined;
  let isolatedEnv;
  try {
    if (snapshotFile) {
      try {
        await writeFile(snapshotFile, JSON.stringify({ root, entries: before.entries }), { flag: 'wx' });
        isolatedEnv = { ...process.env, WEB_BUILD_SNAPSHOT_FILE: snapshotFile };
      } catch (error) {
        console.warn('Could not share web build inputs:', error.message);
      }
    }
    await run('pnpm', ['run', 'build:astryx-print-editor', ...(force ? ['--force'] : [])], isolatedEnv);
    await run('pnpm', ['run', 'build:astryx-file-explorer', ...(force ? ['--force'] : [])], isolatedEnv);
    await run(process.execPath, ['scripts/build-isolated.mjs', 'worker-studio', ...(force ? ['--force'] : [])], isolatedEnv);
    await run(process.execPath, ['scripts/build-isolated.mjs', 'agent-studio', ...(force ? ['--force'] : [])], isolatedEnv);
    await run(process.execPath, ['scripts/build-web.mjs', ...viteArgs]);
  } finally {
    if (snapshotFile) await unlink(snapshotFile).catch(() => undefined);
  }
}

async function main() {
  if (!supportsVite8()) throw new Error('The web build requires Node 20.19+ or 22.12+.');
  if (!cacheable) return build();
  const release = await acquireBuildLock(lockFile);
  try {
    let old;
    try {
      old = JSON.parse(await readFile(manifestFile, 'utf8'));
    } catch {
      /* No valid cache yet. */
    }
    if (old?.version !== 1) old = undefined;
    const env = environmentDigest(root);
    let before;
    try {
      before = await inputs(old?.inputs?.entries);
      if (!force && old?.env === env && old?.inputs?.digest === before.digest) {
        const current = await snapshotFiles(root, outputs, old.outputs?.entries);
        if (current.digest === old.outputs?.digest) {
          console.log('Web build is up to date. Verified cached outputs.');
          return;
        }
      }
    } catch (error) {
      console.warn('Web build cache unavailable:', error.message);
    }
    await unlink(manifestFile).catch(() => undefined);
    await build(before);
    if (!before) return;
    try {
      const after = await inputs(before.entries);
      if (!unchangedDuringBuild(before, after)) {
        console.warn('Web build inputs changed during the build. Cache was not saved.');
        const changed = [...new Set([...Object.keys(before.entries), ...Object.keys(after.entries)])]
          .filter((file) => before.entries[file]?.metadata !== after.entries[file]?.metadata)
          .slice(0, 10);
        console.warn('Changed inputs:', changed.join(', '));
        return;
      }
      const built = await snapshotFiles(root, outputs, old?.outputs?.entries);
      // Each production stage must have produced its entry point.
      if (!outputs.every((dir) => built.entries[path.join(dir, 'index.html')])) return;
      const temporary = manifestFile + '.' + randomUUID();
      try {
        await writeFile(temporary, JSON.stringify({ version: 1, env, inputs: after, outputs: built }), { flag: 'wx' });
        await rename(temporary, manifestFile);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
    } catch (error) {
      console.warn('Could not save web build cache:', error.message);
    }
  } finally {
    await release();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
