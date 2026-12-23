import { execFileSync } from 'node:child_process';

export default function buildStudio() {
  if (process.env.WORKER_STUDIO_DEV_URL) return;
  execFileSync(process.execPath, ['scripts/build-worker-studio.mjs'], { stdio: 'inherit' });
}
