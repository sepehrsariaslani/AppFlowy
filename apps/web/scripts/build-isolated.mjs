import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireBuildLock, environmentDigest } from './build-cache.mjs';
import { runBuildCommand } from './build-command.mjs';
import { ensureBuildDependencies, supportsVite8 } from './build-dependencies.mjs';
import { snapshotDiscoveredInputs, snapshotFiles, unchangedDuringBuild } from './build-snapshot.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const project = process.argv[2];
const force = process.argv[3] === '--force';
const projects = {
  'canvas-editor': 'astryx-print-editor',
  'file-explorer': 'astryx-file-explorer',
  'worker-studio': 'worker-studio',
  'agent-studio': 'agent-studio',
};

async function buildIsolated() {
  if (!supportsVite8()) throw new Error('The isolated web builds require Node 20.19+ or 22.12+.');
  if (!Object.hasOwn(projects, project) || process.argv.length > (force ? 4 : 3)) {
    throw new Error('Expected canvas-editor, file-explorer, worker-studio or agent-studio, optionally followed by --force.');
  }
  const directory = path.join('src/app', project);
  const output = path.join('public', projects[project]);
  const cache = path.join(root, 'node_modules/.cache/appflowy-isolated-build');
  const manifest = path.join(cache, project + '.json');
  const graphFile = path.join(cache, project + '.inputs.json');
  const release = await acquireBuildLock(path.join(cache, project + '.lock'));
  const run = (command, args, options) => runBuildCommand(command, args, { cwd: root, ...options });
  try {
    const installed = await ensureBuildDependencies(root, directory, run);
    if (installed) return installed;
    let old;
    try {
      old = JSON.parse(await readFile(manifest, 'utf8'));
    } catch {
      /* No valid cache yet. */
    }
    const env = environmentDigest(root);
    const tracked = [
      directory,
      'vite.isolated-inputs.ts',
      'tsconfig.json',
      'package.json',
      'pnpm-lock.yaml',
      'node_modules/.modules.yaml',
      'node_modules/.pnpm/lock.yaml',
      'postcss.config.cjs',
      'postcss',
      'tailwind.config.cjs',
      'tailwind',
      '.browserslistrc',
      '.npmrc',
      'scripts/build-isolated.mjs',
      'scripts/build-cache.mjs',
      'scripts/build-command.mjs',
      'scripts/build-dependencies.mjs',
      'scripts/build-snapshot.mjs',
      path.join(directory, 'node_modules/.modules.yaml'),
      path.join(directory, 'node_modules/.pnpm/lock.yaml'),
    ];
    let graph = [];
    let before;
    try {
      const recorded = JSON.parse(
        await readFile(graphFile, 'utf8').catch((error) => {
          if (error.code === 'ENOENT') return '[]';
          throw error;
        })
      );
      if (Array.isArray(recorded)) graph = recorded.filter((file) => typeof file === 'string');
      before = await snapshotFiles(root, [...tracked, ...graph], old?.inputs?.entries, [output]);
      if (!force && old?.env === env && old?.inputs?.digest === before.digest) {
        const current = await snapshotFiles(root, [output], old.outputs?.entries);
        if (current.digest === old.outputs?.digest) {
          console.log(`${project} build is up to date. Verified cached outputs.`);
          return 0;
        }
      }
    } catch (error) {
      console.warn('Isolated build cache unavailable:', error.message);
    }
    await unlink(manifest).catch(() => undefined);
    await unlink(graphFile).catch(() => undefined);
    const result = await run('pnpm', ['--dir', directory, 'run', 'build'], {
      shell: process.platform === 'win32',
      env: { ...process.env, APPFLOWY_ISOLATED_INPUTS_FILE: graphFile },
    });
    if (result || !before) return result;
    try {
      const files = JSON.parse(await readFile(graphFile, 'utf8'));
      if (!Array.isArray(files)) return result;
      const shared = new Set(tracked.map((file) => path.normalize(file)));
      const external = [...new Set(files.map((file) => path.relative(root, file)))]
        .filter((file) => file !== directory && !file.startsWith(directory + path.sep) && !shared.has(file))
        .sort();
      let after;
      const graphChanged = JSON.stringify(external) !== JSON.stringify(graph);
      if (graphChanged && process.env.WEB_BUILD_SNAPSHOT_FILE) {
        try {
          const shared = JSON.parse(await readFile(process.env.WEB_BUILD_SNAPSHOT_FILE, 'utf8'));
          after = await snapshotDiscoveredInputs({ root, tracked, graph, external, before, output, shared });
        } catch (error) {
          console.warn('Could not verify newly discovered build inputs:', error.message);
        }
      }
      if (graphChanged && !after) {
        // Standalone builds or inputs outside the enclosing snapshot need
        // another build before the new dependency list can be trusted.
        await writeFile(graphFile, JSON.stringify(external));
        console.warn(`${project} discovered new inputs. Cache will be saved after the next build.`);
        return result;
      }
      await writeFile(graphFile, JSON.stringify(external));
      after ??= await snapshotFiles(root, [...tracked, ...external], before.entries, [output]);
      const built = await snapshotFiles(root, [output], old?.outputs?.entries);
      if ((!graphChanged && !unchangedDuringBuild(before, after)) || !built.entries[path.join(output, 'index.html')]) {
        return result;
      }
      const temporary = manifest + '.' + randomUUID();
      try {
        await writeFile(temporary, JSON.stringify({ env, inputs: after, outputs: built }), { flag: 'wx' });
        await rename(temporary, manifest);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
    } catch (error) {
      console.warn('Could not save isolated build cache:', error.message);
    }
    return result;
  } finally {
    await release();
  }
}

buildIsolated().then(
  (code) => (process.exitCode = code),
  (error) => {
    console.error(error.message);
    process.exitCode = 1;
  }
);
