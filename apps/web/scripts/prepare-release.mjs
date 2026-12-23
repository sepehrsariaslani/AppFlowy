import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Only these directories contain assets that an older open tab may still load.
// Entry points and runtime configuration always come from the fresh build.
export function isRetainedAsset(file) {
  return /(?:^|\/)(?:static|assets|fonts|pdfjs|af_icons|covers|vendor)\//.test(file) &&
    !/\.(?:html?|map)$/i.test(file);
}

function validPath(file) {
  return typeof file === 'string' && file.length > 0 && !file.includes('\\') &&
    !file.startsWith('/') && file.split('/').every((part) => part && part !== '.' && part !== '..');
}

async function filesIn(root, dir = '') {
  const files = [];
  for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const file = dir ? dir + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...await filesIn(root, file));
    else if (entry.isFile()) files.push(file);
    else throw new Error('Unsupported file in release: ' + file);
  }
  return files.sort();
}

async function describe(root, file) {
  if (!validPath(file)) throw new Error('Invalid release path');
  const absolute = path.join(root, file);
  if (await realpath(absolute) !== absolute || !(await lstat(absolute)).isFile())
    throw new Error('Release path is not a regular file: ' + file);
  const bytes = await readFile(absolute);
  return { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

async function putFile(source, destination, hardlink) {
  await mkdir(path.dirname(destination), { recursive: true });
  if (hardlink) {
    try { await link(source, destination); return; }
    catch (error) { if (!['EXDEV', 'EPERM', 'EOPNOTSUPP'].includes(error.code)) throw error; }
  }
  await copyFile(source, destination, constants.COPYFILE_EXCL);
}

// The inventory describes the clean build only. Inherited assets never enter
// the next inventory, so they expire after one release.
export async function prepareRelease({ build, output, inventory, previous, previousInventory, legacyPrevious }) {
  if (!!previous !== !!previousInventory || (legacyPrevious && previous))
    throw new Error('Provide previous and previousInventory together, or legacyPrevious once');
  build = await realpath(build);
  const parent = await realpath(path.dirname(path.resolve(output)));
  output = path.join(parent, path.basename(output));
  const inventoryPath = path.resolve(inventory);
  inventory = path.join(await realpath(path.dirname(inventoryPath)), path.basename(inventoryPath));
  const old = previous || legacyPrevious ? await realpath(previous ?? legacyPrevious) : undefined;
  for (const root of [build, old].filter(Boolean)) {
    if (inside(root, output) || inside(output, root) || inside(root, inventory))
      throw new Error('Build, previous release, output and inventory must be separate');
  }
  if (inside(output, inventory) || inside(inventory, output)) throw new Error('Inventory must be outside the release');
  const fresh = await filesIn(build);
  if (!fresh.includes('index.html')) throw new Error('Clean build has no index.html');
  let inherited = {};
  if (previousInventory) {
    const manifest = JSON.parse(await readFile(previousInventory, 'utf8'));
    if (manifest.version !== 1 || !manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files))
      throw new Error('Invalid previous inventory');
    inherited = manifest.files;
    for (const [file, info] of Object.entries(inherited)) {
      if (!validPath(file) || !isRetainedAsset(file) || !Number.isSafeInteger(info?.size) || info.size < 0 ||
          !/^[a-f0-9]{64}$/.test(info?.sha256 ?? '')) throw new Error('Invalid previous inventory entry');
    }
  } else if (legacyPrevious) {
    for (const file of await filesIn(old)) if (isRetainedAsset(file)) inherited[file] = await describe(old, file);
  }
  const manifest = { version: 1, files: {} };
  await mkdir(output);
  let writtenInventory = false;
  try {
    const freshSet = new Set(fresh);
    for (const file of fresh) {
      let same = false;
      if (isRetainedAsset(file)) {
        const info = await describe(build, file);
        manifest.files[file] = info;
        const prior = inherited[file];
        if (prior?.size === info.size && prior.sha256 === info.sha256) {
          const actual = await describe(old, file);
          if (actual.size !== prior.size || actual.sha256 !== prior.sha256) throw new Error('Previous asset changed: ' + file);
          same = true;
        }
      }
      await putFile(path.join(same ? old : build, file), path.join(output, file), same);
    }
    for (const [file, expected] of Object.entries(inherited)) {
      if (freshSet.has(file)) continue;
      const actual = await describe(old, file);
      if (actual.size !== expected.size || actual.sha256 !== expected.sha256) throw new Error('Previous asset changed: ' + file);
      await putFile(path.join(old, file), path.join(output, file), true);
    }
    await writeFile(inventory, JSON.stringify(manifest) + '\n', { flag: 'wx' });
    writtenInventory = true;
  } catch (error) {
    await rm(output, { recursive: true });
    if (writtenInventory) await rm(inventory);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [build, output, inventory, mode, old, oldInventory, ...rest] = process.argv.slice(2);
  if (!build || !output || !inventory || rest.length ||
      (mode && !['--previous', '--legacy-previous'].includes(mode)) ||
      (mode === '--previous' && (!old || !oldInventory)) || (mode === '--legacy-previous' && (!old || oldInventory))) {
    throw new Error('Usage: prepare-release.mjs BUILD NEW INVENTORY [--previous RELEASE INVENTORY | --legacy-previous RELEASE]');
  }
  await prepareRelease({ build, output, inventory, ...(mode === '--previous' ? { previous: old, previousInventory: oldInventory } :
    mode === '--legacy-previous' ? { legacyPrevious: old } : {}) });
}
