import { fileURLToPath } from 'node:url';
import { runBuildCommand } from './build-command.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const builder = fileURLToPath(new URL('./build-isolated.mjs', import.meta.url));
process.exitCode = await runBuildCommand(process.execPath, [builder, 'worker-studio', ...process.argv.slice(2)], {
  cwd: root,
});
