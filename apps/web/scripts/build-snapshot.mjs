import { createHash } from 'node:crypto';
import { lstatSync, readdirSync } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

const ignoredDirectories = new Set(['node_modules', '.git', '.vite', '.cache']);
const metadataFor = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

/** Detect edits made and reverted while a build was running. */
export function unchangedDuringBuild(before, after) {
  return (
    before.digest === after.digest &&
    Object.entries(before.entries).every(([file, entry]) => after.entries[file]?.metadata === entry.metadata)
  );
}

/** Verify new dependencies against a snapshot taken before the enclosing build. */
export async function snapshotDiscoveredInputs({ root, tracked, graph, external, before, output, shared }) {
  if (shared?.root !== root || !shared.entries) return undefined;
  const prior = await snapshotFiles(root, [...tracked, ...graph], before.entries, [output]);
  if (!unchangedDuringBuild(before, prior)) return undefined;

  const reference = { ...shared.entries, ...before.entries };
  const candidate = await snapshotFiles(root, [...tracked, ...external], reference, [output]);
  const stable = Object.entries(candidate.entries).every(
    ([file, entry]) => reference[file]?.metadata === entry.metadata && reference[file]?.digest === entry.digest
  );
  return stable && external.every((file) => candidate.entries[file]) ? candidate : undefined;
}

/** Hash files in a stable order, reusing hashes only for unchanged filesystem metadata. */
export async function snapshotFiles(root, roots, previous = {}, excluded = []) {
  const files = [];
  const directories = [];
  const omit = new Set(excluded.map((name) => path.normalize(name)));
  for (const name of roots) {
    const relative = path.normalize(name);
    if (omit.has(relative)) continue;
    const absolute = path.join(root, relative);
    let stat;
    try {
      stat = lstatSync(absolute, { bigint: true });
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    if (stat.isDirectory()) directories.push(relative);
    else if (stat.isFile()) files.push({ relative, absolute });
    else throw new Error(`Cannot snapshot special file ${relative}`);
  }
  for (let index = 0; index < directories.length; index++) {
    const relative = directories[index];
    for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const child = path.join(relative, entry.name);
      if (ignoredDirectories.has(entry.name) || omit.has(child)) continue;
      if (entry.isDirectory()) directories.push(child);
      else if (entry.isFile()) files.push({ relative: child, absolute: path.join(root, child) });
      else throw new Error(`Cannot snapshot special file ${child}`);
    }
  }
  files.sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0));
  const entries = {};
  const changed = [];
  const hasPrevious = Object.keys(previous).length > 0;
  for (const file of files) {
    // Cached checks use synchronous stat calls to avoid scheduling thousands
    // of filesystem tasks. Changed file contents are still read in parallel.
    if (hasPrevious) {
      const stat = lstatSync(file.absolute, { bigint: true });
      if (!stat.isFile()) throw new Error(`Cannot snapshot special file ${file.relative}`);
      const metadata = metadataFor(stat);
      const cached = previous[file.relative];
      if (cached?.metadata === metadata && cached.digest) {
        entries[file.relative] = cached;
        continue;
      }
      file.metadata = metadata;
    }
    changed.push(file);
  }
  let next = 0;
  async function worker() {
    while (next < changed.length) {
      const { relative, absolute, metadata: knownMetadata } = changed[next++];
      const stat = knownMetadata ? undefined : await lstat(absolute, { bigint: true });
      if (stat && !stat.isFile()) throw new Error(`Cannot snapshot special file ${relative}`);
      const metadata = knownMetadata || metadataFor(stat);
      const content = await readFile(absolute);
      const after = await lstat(absolute, { bigint: true });
      if (metadataFor(after) !== metadata) throw new Error(`File changed while snapshotting ${relative}`);
      entries[relative] = { metadata, digest: createHash('sha256').update(content).digest('hex') };
    }
  }
  await Promise.all(Array.from({ length: 32 }, worker));
  const hash = createHash('sha256');
  for (const { relative } of files) hash.update(relative).update('\0').update(entries[relative].digest).update('\0');
  return { digest: hash.digest('hex'), entries };
}
