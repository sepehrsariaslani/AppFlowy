import { spawn } from 'node:child_process';
import { constants } from 'node:os';

/** Forward interruptions to the active build command and preserve its exit status. */
export function runBuildCommand(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);
    const clean = () => {
      process.removeListener('SIGINT', interrupt);
      process.removeListener('SIGTERM', terminate);
    };
    child.once('error', (error) => {
      console.error('Could not start build command:', error.message);
      clean();
      resolve(1);
    });
    child.once('close', (code, signal) => {
      clean();
      resolve(code !== null && code >= 0 ? code : 128 + (constants.signals[signal] ?? 1));
    });
  });
}
