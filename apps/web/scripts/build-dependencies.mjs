import { createHash } from 'node:crypto';
import { access, lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import semver from 'semver';

export function supportsVite8() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22;
}

/** Run pnpm only when the isolated project's installed dependency state changed. */
export async function ensureBuildDependencies(root, directory, run) {
  const project = path.join(root, directory);
  const modules = path.join(project, 'node_modules');
  const marker = path.join(
    root,
    'node_modules/.cache/appflowy-frozen-installs',
    createHash('sha256').update(directory).digest('hex') + '.sha256'
  );

  // Never run an install through a shared node_modules symlink. pnpm may
  // replace the target's installation with this project's lockfile.
  if ((await lstat(modules).catch(() => undefined))?.isSymbolicLink()) {
    const manifest = JSON.parse(await readFile(path.join(project, 'package.json'), 'utf8'));
    const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
    for (const [name, range] of Object.entries(dependencies)) {
      let installed;
      try {
        installed = JSON.parse(await readFile(path.join(modules, name, 'package.json'), 'utf8')).version;
      } catch {
        throw new Error(`Shared dependencies for ${directory} lack ${name}. Install this project separately.`);
      }
      if (!semver.satisfies(installed, range)) {
        throw new Error(`Shared dependencies for ${directory} have ${name}@${installed}, expected ${range}. Install this project separately.`);
      }
    }
    await access(path.join(modules, 'vite/bin/vite.js'));
    return 0;
  }
  async function fingerprint() {
    const hash = createHash('sha256');
    hash.update(JSON.stringify([process.version, process.platform, process.arch, process.versions.modules]));
    for (const file of [
      'package.json',
      'pnpm-lock.yaml',
      'node_modules/.modules.yaml',
      'node_modules/.pnpm/lock.yaml',
    ]) {
      hash
        .update(file)
        .update('\0')
        .update(await readFile(path.join(project, file)))
        .update('\0');
    }
    await access(path.join(project, 'node_modules/vite/bin/vite.js'));
    return hash.digest('hex');
  }
  try {
    const current = await fingerprint();
    if ((await readFile(marker, 'utf8')) === current) return 0;
  } catch {
    // Missing or incomplete installs are repaired by the frozen install below.
  }
  const result = await run('pnpm', ['--dir', directory, 'install', '--frozen-lockfile', '--prod=false'], {
    shell: process.platform === 'win32',
  });
  if (result !== 0) return result;
  try {
    const current = await fingerprint();
    await mkdir(path.dirname(marker), { recursive: true });
    await writeFile(marker, current);
  } catch (error) {
    console.warn('Could not cache the dependency installation:', error.message);
  }
  return 0;
}
