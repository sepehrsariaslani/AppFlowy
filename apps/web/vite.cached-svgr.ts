import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

const runtimeConfigNames = [
  '.svgrrc',
  '.svgrrc.json',
  '.svgrrc.yaml',
  '.svgrrc.yml',
  '.svgrrc.js',
  '.svgrrc.cjs',
  '.svgrrc.mjs',
  '.svgrrc.ts',
  '.svgrrc.cts',
  '.svgrrc.mts',
  'svgr.config.js',
  'svgr.config.cjs',
  'svgr.config.mjs',
  'svgr.config.ts',
  'svgr.config.cts',
  'svgr.config.mts',
];

/** Cache only the pure SVGR transform. Vite still loads and emits the original asset. */
export function cachedSvgr(plugin: Plugin, root: string): Plugin {
  const transform = plugin.transform;
  if (typeof transform !== 'function') return plugin;

  const cacheDirectory = path.join(root, 'node_modules/.cache/appflowy-svgr-v1');
  const sourceDirectory = path.join(root, 'src') + path.sep;
  const checkedDirectories = new Map<string, boolean>();
  let fingerprint: string | undefined;

  // A runtime SVGR configuration can itself import other files. Leave those
  // directories uncached so changes to such dependencies cannot produce stale icons.
  function hasRuntimeConfig(directory: string): boolean {
    const known = checkedDirectories.get(directory);
    if (known !== undefined) return known;
    let found = false;
    for (const name of runtimeConfigNames) {
      try {
        readFileSync(path.join(directory, name));
        found = true;
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') found = true;
      }
    }
    if (!found) {
      try {
        const manifest = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8'));
        found = Object.hasOwn(manifest, 'svgr');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') found = true;
      }
    }
    const parent = path.dirname(directory);
    if (!found && parent !== directory) found = hasRuntimeConfig(parent);
    checkedDirectories.set(directory, found);
    return found;
  }

  return {
    ...plugin,
    configResolved(config) {
      if (config.command !== 'build' || config.build.sourcemap) return;
      try {
        const hash = createHash('sha256');
        hash.update(`${process.version}\0${process.platform}\0${process.arch}\0${config.mode}\0`);
        for (const file of ['vite.config.ts', 'vite.cached-svgr.ts', 'package.json', 'pnpm-lock.yaml']) {
          hash
            .update(file)
            .update('\0')
            .update(readFileSync(path.join(root, file)))
            .update('\0');
        }
        fingerprint = hash.digest('hex');
      } catch {
        // A missing fingerprint must never prevent a normal build.
      }
    },
    async transform(code, id, ...args) {
      if (
        !fingerprint ||
        !id.startsWith(sourceDirectory) ||
        !id.endsWith('.svg') ||
        hasRuntimeConfig(path.dirname(id))
      ) {
        return transform.call(this, code, id, ...args);
      }
      let cacheFile: string;
      try {
        const svg = await readFile(id);
        const key = createHash('sha256')
          .update(fingerprint)
          .update('\0')
          .update(id)
          .update('\0')
          .update(code)
          .update('\0')
          .update(svg)
          .digest('hex');
        cacheFile = path.join(cacheDirectory, key + '.json');
        try {
          const cached = JSON.parse(await readFile(cacheFile, 'utf8'));
          if (typeof cached.code === 'string' && cached.map === null) return cached;
        } catch {
          // A missing or invalid entry is regenerated below.
        }
      } catch {
        return transform.call(this, code, id, ...args);
      }

      const result = await transform.call(this, code, id, ...args);
      if (result && typeof result === 'object' && typeof result.code === 'string' && result.map === null) {
        const temporary = cacheFile + '.' + randomUUID();
        try {
          await mkdir(cacheDirectory, { recursive: true });
          await writeFile(temporary, JSON.stringify(result), { flag: 'wx' });
          await rename(temporary, cacheFile);
        } catch {
          await unlink(temporary).catch(() => undefined);
          // Cache storage is optional and must not hide a successful transform.
        }
      }
      return result;
    },
  };
}
