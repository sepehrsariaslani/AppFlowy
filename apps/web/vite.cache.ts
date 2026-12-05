import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import path from 'node:path';

/** Worktrees may share node_modules, but must not share optimized modules. */
export function getViteCacheDir(root: string) {
  const resolvedRoot = realpathSync(root);
  const id = createHash('sha256').update(resolvedRoot).digest('hex').slice(0, 16);

  return path.join(resolvedRoot, 'node_modules/.vite-appflowy', id);
}
