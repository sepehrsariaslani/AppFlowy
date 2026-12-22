import { execFileSync } from 'node:child_process';

export default function buildStudio() {
  execFileSync(process.execPath, ['scripts/build-worker-studio.mjs'], { stdio: 'inherit' });
}
