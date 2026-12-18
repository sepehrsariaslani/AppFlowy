import path from 'node:path';
import { defineConfig } from 'vite';

import { fileExplorerDevPlugin } from '../../vite.file-explorer';

export default defineConfig({
  root: path.resolve('playwright/file-explorer'),
  publicDir: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [fileExplorerDevPlugin(process.cwd())],
});
