import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const directory = 'src/app/worker-studio';
function run(args) {
  const result = spawnSync('pnpm', ['--dir',directory,...args],{ cwd:root,stdio:'inherit',shell:process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!existsSync(new URL('../src/app/worker-studio/node_modules/vite/bin/vite.js',import.meta.url)))
  run(['install','--frozen-lockfile','--prod=false']);
run(['run','build']);
