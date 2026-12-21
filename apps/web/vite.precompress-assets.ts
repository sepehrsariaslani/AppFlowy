import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { Plugin, ResolvedConfig } from 'vite';

const compress = promisify(gzip);
const cacheLimit = 256 * 1024 * 1024;
const cacheHeaderSize = 64;

const digest = (data: Buffer) => createHash('sha256').update(data).digest();

async function writeAtomically(file: string, contents: Buffer) {
  const temporary = file + '.tmp-' + randomUUID();
  try {
    await writeFile(temporary, contents, { flag: 'wx' });
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

async function cachedCompression(source: Buffer, directory?: string) {
  if (!directory) return compress(source, { level: 6 });
  const key = createHash('sha256')
    .update('gzip:6:' + process.versions.zlib + '\0')
    .update(source)
    .digest();
  const file = path.join(directory, key.toString('hex') + '.bin');
  try {
    const cached = await readFile(file);
    // The header binds the source key to the compressed bytes. Verify both
    // hashes before reusing data without decompressing every cached asset.
    const compressed = cached.subarray(cacheHeaderSize);
    if (
      cached.length > cacheHeaderSize &&
      cached.subarray(0, 32).equals(key) &&
      cached.subarray(32, cacheHeaderSize).equals(digest(compressed))
    )
      return compressed;
  } catch {
    // Missing or invalid cache entries are rebuilt below.
  }
  const compressed = await compress(source, { level: 6 });
  if (compressed.length < source.length) {
    // Cache failures must not prevent a production build.
    await writeAtomically(file, Buffer.concat([key, digest(compressed), compressed])).catch(() => undefined);
  }
  return compressed;
}

async function trimCompressionCache(directory: string) {
  try {
    const entries = (await readdir(directory)).filter((name) => /^[a-f0-9]{64}\.bin$/.test(name));
    const files: { file: string; size: number; time: number }[] = [];
    // Bound filesystem work when many chunks share the cache.
    let next = 0;
    async function worker() {
      while (next < entries.length) {
        const file = path.join(directory, entries[next++]);
        const info = await stat(file).catch(() => undefined);
        if (info?.isFile()) files.push({ file, size: info.size, time: info.mtimeMs });
      }
    }
    await Promise.all(Array.from({ length: 16 }, worker));
    let size = files.reduce((total, file) => total + file.size, 0);
    if (size <= cacheLimit) return;
    files.sort((a, b) => a.time - b.time);
    for (const entry of files) {
      if (size <= cacheLimit) break;
      if (
        await unlink(entry.file).then(
          () => true,
          () => false
        )
      )
        size -= entry.size;
    }
  } catch {
    // Cache maintenance is optional.
  }
}

/** Create gzip sidecars for immutable web assets without changing the originals. */
export async function precompressWebAssets(directory: string, cacheDirectory?: string) {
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
  if (cacheDirectory) {
    try {
      await mkdir(cacheDirectory, { recursive: true });
    } catch {
      cacheDirectory = undefined;
    }
  }
  // Node's zlib workers can compress independent assets concurrently. Bound
  // concurrency to keep large production builds within a predictable memory budget.
  let next = 0;
  async function worker() {
    while (next < assets.length) {
      const { file, existing } = assets[next++];
      const source = await readFile(file);
      if (source.length < 1024 && !existing) continue;
      const compressed = await cachedCompression(source, cacheDirectory);
      if (compressed.length >= source.length && !existing) continue;
      await writeAtomically(file + '.gz', compressed);
      result.files++;
      result.originalBytes += source.length;
      result.compressedBytes += compressed.length;
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (cacheDirectory) await trimCompressionCache(cacheDirectory);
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
        await precompressWebAssets(
          path.resolve(config.root, config.build.outDir),
          path.join(config.root, 'node_modules/.cache/appflowy-web-gzip-v1')
        );
      },
    },
  };
}
