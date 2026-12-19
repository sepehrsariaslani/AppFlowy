import { spawn } from 'node:child_process';
import { constants, getPriority, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';

// Let live services preempt memory-constrained production builds on Linux.
// Set priority before spawning Vite so its workers inherit it as well.
if (process.platform === 'linux' && process.env.APPFLOWY_LOW_MEMORY_BUILD === 'true') {
  try {
    if (getPriority() < 8) setPriority(0, 8);
  } catch (error) {
    console.warn('Could not lower build priority:', error.message);
  }
}

const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const child = spawn(process.execPath, [vite, 'build', ...process.argv.slice(2)], { stdio: 'inherit' });
const signals = ['SIGINT', 'SIGTERM'];
const forward = (signal) => child.kill(signal);
const handlers = signals.map((signal) => {
  const handler = () => forward(signal);
  process.on(signal, handler);
  return handler;
});

child.on('error', (error) => console.error('Could not start Vite:', error.message));
child.on('close', (code, signal) => {
  signals.forEach((name, index) => process.removeListener(name, handlers[index]));
  process.exitCode = code !== null && code >= 0 ? code : 128 + (constants.signals[signal] ?? 1);
});
