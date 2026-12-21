import { createHash } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';

export function environmentDigest(root) {
  const values = Object.entries(process.env)
    .filter(
      ([key]) =>
        /^(?:APPFLOWY_|VITE_|BROWSERSLIST_|SASS_|POSTCSS_|LC_)/.test(key) ||
        ['NODE_ENV', 'NODE_OPTIONS', 'COVERAGE', 'ANALYZE_MODE', 'CI', 'TZ', 'LANG', 'npm_config_user_agent'].includes(
          key
        )
    )
    .sort(([a], [b]) => a.localeCompare(b, 'en'));
  return createHash('sha256')
    .update(JSON.stringify([process.version, process.platform, process.arch, root, values]))
    .digest('hex');
}

export async function acquireBuildLock(lockFile) {
  await mkdir(path.dirname(lockFile), { recursive: true });
  try {
    const lock = await open(lockFile, 'wx');
    await lock.writeFile(String(process.pid));
    return async () => {
      await lock.close();
      await unlink(lockFile).catch(() => undefined);
    };
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = Number(await readFile(lockFile, 'utf8').catch(() => ''));
    if (Number.isSafeInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
      } catch (probe) {
        if (probe.code === 'ESRCH') {
          await unlink(lockFile).catch(() => undefined);
          return acquireBuildLock(lockFile);
        }
      }
    }
    throw new Error(`Another build is running, or ${lockFile} needs removal after a crashed build.`);
  }
}
