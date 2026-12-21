import { getPriority, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runBuildCommand } from './build-command.mjs';
import { ensureBuildDependencies, supportsVite8 } from './build-dependencies.mjs';
import { prepareTailwindContent } from './build-tailwind-content.mjs';

// Let live services preempt memory-constrained production builds on Linux.
// Set priority before spawning Vite so its workers inherit it as well.
if (process.platform === 'linux' && process.env.APPFLOWY_LOW_MEMORY_BUILD === 'true') {
  try {
    if (getPriority() < 8) setPriority(0, 8);
  } catch (error) {
    console.warn('Could not lower build priority:', error.message);
  }
}

const root = fileURLToPath(new URL('../', import.meta.url));
const supportsRolldown = supportsVite8();
const requestedEngine = process.env.APPFLOWY_BUILD_ENGINE;
if (requestedEngine && !['rolldown', 'rollup'].includes(requestedEngine)) {
  console.error('APPFLOWY_BUILD_ENGINE must be rolldown or rollup.');
  process.exitCode = 1;
} else if (requestedEngine === 'rolldown' && !supportsRolldown) {
  console.error('The Rolldown build requires Node 20.19+ or 22.12+.');
  process.exitCode = 1;
} else {
  const useRolldown = requestedEngine !== 'rollup' && supportsRolldown;
  const run = (command, args, options) => runBuildCommand(command, args, { cwd: root, ...options });

  if (useRolldown) {
    // Keep the production compiler isolated from the Vite version used by the dev server.
    const installed = await ensureBuildDependencies(root, 'tools/web-compiler', run);
    if (installed) process.exitCode = installed;
  }
  if (!process.exitCode) {
    const vite = fileURLToPath(
      new URL(
        useRolldown ? '../tools/web-compiler/node_modules/vite/bin/vite.js' : '../node_modules/vite/bin/vite.js',
        import.meta.url
      )
    );
    if (!useRolldown && !requestedEngine) console.warn('Using the Rollup build with this Node version.');
    const env = { ...process.env, APPFLOWY_VITE_ROLLDOWN: useRolldown ? 'true' : 'false' };
    delete env._APPFLOWY_TAILWIND_CANDIDATES;
    let prepared;
    // Explicit Vite arguments can select another root or configuration.
    if (process.argv.length === 2 && process.env.APPFLOWY_LOW_MEMORY_BUILD !== 'true') {
      try {
        prepared = await prepareTailwindContent(root);
        if (prepared) {
          env._APPFLOWY_TAILWIND_CANDIDATES = JSON.stringify({
            file: prepared.file,
            configDigest: prepared.configDigest,
            patterns: prepared.patterns,
            prefix: prepared.prefix,
            separator: prepared.separator,
          });
        }
      } catch (error) {
        console.warn('Tailwind extraction cache unavailable:', error.message);
      }
    }
    try {
      const build = () => run(process.execPath, [vite, 'build', ...process.argv.slice(2)], { env });
      process.exitCode = await build();
      if (!process.exitCode && prepared && !(await prepared.isCurrent())) {
        console.warn('Tailwind inputs changed during the build. Rebuilding with the normal scan.');
        delete env._APPFLOWY_TAILWIND_CANDIDATES;
        process.exitCode = await build();
      }
    } finally {
      await prepared?.cleanup();
    }
  }
}
