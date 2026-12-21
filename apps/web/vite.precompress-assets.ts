import { randomUUID } from 'node:crypto';
import { readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { Plugin, ResolvedConfig } from 'vite';

const compress = promisify(gzip);

/** Create gzip sidecars for immutable web assets without changing the originals. */
export async function precompressWebAssets(directory: string) {
  const result = { files: 0, originalBytes: 0, compressedBytes: 0 };
  const assets: { file: string; existing: boolean }[] = [];

  async function visit(current: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    const names = new Set(entries.map((entry) => entry.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await visit(file);
      } else if (entry.isFile() && /\.(js|css|svg)$/i.test(entry.name)) {
        assets.push({ file, existing: names.has(entry.name + '.gz') });
      }
    }
  }

  await visit(directory);
  // Node's zlib workers can compress independent assets concurrently. Bound
  // concurrency to keep large production builds within a predictable memory budget.
  let next = 0;
  async function worker() {
    while (next < assets.length) {
      const { file, existing } = assets[next++];
      const source = await readFile(file);
      if (source.length < 1024 && !existing) continue;
      const compressed = await compress(source, { level: 6 });
      if (compressed.length >= source.length && !existing) continue;
      const temporary = file + '.gz.tmp-' + randomUUID();
      try {
        await writeFile(temporary, compressed, { flag: 'wx' });
        await rename(temporary, file + '.gz');
      } catch (error) {
        await unlink(temporary).catch(() => undefined);
        throw error;
      }
      result.files++;
      result.originalBytes += source.length;
      result.compressedBytes += compressed.length;
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return result;
}

export function precompressAssets(): Plugin {
  let config: ResolvedConfig;
  let written = false;
  return {
    name: 'precompress-web-assets',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    writeBundle() {
      written = true;
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (!written) return;
        await precompressWebAssets(path.resolve(config.root, config.build.outDir));
      },
    },
  };
}
