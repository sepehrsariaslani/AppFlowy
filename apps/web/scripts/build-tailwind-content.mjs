import { createHash, randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { Worker } from 'node:worker_threads';

const patterns = [
  './index.html',
  './src/**/*.{js,ts,jsx,tsx}',
  '!./src/**/node_modules/**',
  './.storybook/**/*.{js,ts,jsx,tsx}',
  '!./.storybook/**/node_modules/**',
];
const digest = (data) => createHash('sha256').update(data).digest();
const metadata = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

async function writeAtomic(file, contents) {
  const temporary = file + '.' + randomUUID();
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

function extractFiles(root, files, config) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./tailwind-extract-worker.cjs', import.meta.url), {
      workerData: { root, files, config },
      execArgv: [],
    });
    let result;
    let error;
    worker.once('message', (message) => {
      result = message;
    });
    worker.once('error', (failure) => {
      error = failure;
    });
    worker.once('exit', (code) => {
      if (error || code !== 0 || !result) reject(error || new Error('Tailwind extraction worker failed'));
      else resolve(result);
    });
  });
}

/** Prepare the exact Tailwind 3.4 candidates, reusing extraction for unchanged files. */
export async function prepareTailwindContent(directory) {
  const root = path.resolve(directory);
  // Tailwind treats glob metacharacters in absolute paths as patterns.
  if (/[\[\]{}()*?!]/.test(root)) return undefined;
  const require = createRequire(path.join(root, 'package.json'));
  const version = require('tailwindcss/package.json').version;
  // This optimization uses Tailwind's internal extractor.
  if (version !== '3.4.17') return undefined;
  const configPath = path.join(root, 'tailwind.config.cjs');
  const config = require(configPath);
  if (!Array.isArray(config.content) || JSON.stringify(config.content) !== JSON.stringify(patterns)) return undefined;
  const resolved = require('tailwindcss/resolveConfig')(config);
  const extractorConfig = { prefix: resolved.prefix, separator: resolved.separator };
  if (typeof extractorConfig.prefix !== 'string' || typeof extractorConfig.separator !== 'string') return undefined;
  const tailwindRequire = createRequire(require.resolve('tailwindcss/package.json'));
  const glob = tailwindRequire('fast-glob');
  const workerFile = fileURLToPath(new URL('./tailwind-extract-worker.cjs', import.meta.url));
  const fingerprint = digest(
    JSON.stringify([
      1,
      version,
      process.version,
      extractorConfig,
      digest(await readFile(workerFile)).toString('hex'),
      digest(await readFile(require.resolve('tailwindcss/lib/lib/defaultExtractor'))).toString('hex'),
      digest(await readFile(require.resolve('tailwindcss/lib/lib/regex'))).toString('hex'),
      digest(await readFile(path.join(root, 'pnpm-lock.yaml'))).toString('hex'),
    ])
  ).toString('hex');

  const configFiles = new Set([configPath, path.join(root, 'pnpm-lock.yaml')]);
  function visit(module) {
    if (
      !module?.filename ||
      !module.filename.startsWith(root + path.sep) ||
      module.filename.includes(path.sep + 'node_modules' + path.sep)
    )
      return;
    for (const child of module.children) {
      if (
        child.filename?.startsWith(root + path.sep) &&
        !child.filename.includes(path.sep + 'node_modules' + path.sep) &&
        !configFiles.has(child.filename)
      ) {
        configFiles.add(child.filename);
        visit(child);
      }
    }
  }
  visit(require.cache[configPath]);
  async function configDigest() {
    const hash = createHash('sha256');
    for (const file of [...configFiles].sort()) {
      hash
        .update(file)
        .update('\0')
        .update(await readFile(file))
        .update('\0');
    }
    return hash.digest('hex');
  }
  function inputs() {
    return glob
      .sync(patterns, { absolute: true, cwd: root })
      .sort()
      .map((file) => {
        const stat = statSync(file, { bigint: true });
        return { file, relative: path.relative(root, file), metadata: metadata(stat), size: Number(stat.size) };
      });
  }
  const configBefore = await configDigest();
  const sources = inputs();
  const cacheDirectory = path.join(root, 'node_modules/.cache/appflowy-tailwind-v1');
  const cacheFile = path.join(cacheDirectory, 'extract.bin');
  let previous = new Map();
  try {
    const data = await readFile(cacheFile);
    const payload = data.subarray(32);
    if (data.subarray(0, 32).equals(digest(payload))) {
      const cached = deserialize(payload);
      if (cached.fingerprint === fingerprint && cached.files instanceof Map) previous = cached.files;
    }
  } catch {
    // Missing or damaged extraction caches are rebuilt.
  }
  const files = new Map();
  const changed = [];
  for (const source of sources) {
    const entry = previous.get(source.relative);
    if (entry?.metadata === source.metadata && Array.isArray(entry.candidates)) files.set(source.relative, entry);
    else changed.push(source);
  }
  if (changed.length) {
    const count = Math.min(4, availableParallelism(), changed.length);
    const batches = Array.from({ length: count }, () => ({ size: 0, files: [] }));
    for (const source of [...changed].sort((a, b) => b.size - a.size)) {
      const batch = batches.reduce((a, b) => (a.size <= b.size ? a : b));
      batch.files.push(source);
      batch.size += source.size;
    }
    const results = await Promise.allSettled(batches.map((batch) => extractFiles(root, batch.files, extractorConfig)));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
    for (const result of results) for (const [file, entry] of result.value) files.set(file, entry);
  }
  const candidates = new Set();
  for (const entry of files.values()) for (const candidate of entry.candidates) candidates.add(candidate);
  const content = [...candidates].sort().join('\n');
  await mkdir(cacheDirectory, { recursive: true });
  if (changed.length || files.size !== previous.size) {
    const payload = serialize({ fingerprint, files });
    await writeAtomic(cacheFile, Buffer.concat([digest(payload), payload])).catch(() => undefined);
  }
  const candidateFile = path.join(cacheDirectory, 'content-' + randomUUID() + '.appflowy-candidates');
  await writeAtomic(candidateFile, content);
  const contentDigest = digest(content);
  return {
    file: candidateFile,
    configDigest: configBefore,
    patterns,
    prefix: extractorConfig.prefix,
    separator: extractorConfig.separator,
    async isCurrent() {
      try {
        return (
          configBefore === (await configDigest()) &&
          contentDigest.equals(digest(await readFile(candidateFile))) &&
          JSON.stringify(sources) === JSON.stringify(inputs())
        );
      } catch {
        return false;
      }
    },
    async cleanup() {
      await unlink(candidateFile).catch(() => undefined);
    },
  };
}
