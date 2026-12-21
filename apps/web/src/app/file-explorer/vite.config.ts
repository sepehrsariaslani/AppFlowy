import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { isolatedBuildInputs } from '../../../vite.isolated-inputs';
import { fileExplorerDependencies } from './vite.shared';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/astryx-file-explorer/',
  plugins: [react(), isolatedBuildInputs()],
  publicDir: false,
  optimizeDeps: { include: fileExplorerDependencies },
  build: {
    outDir: path.resolve(directory, '../../../public/astryx-file-explorer'),
    emptyOutDir: true,
  },
});
