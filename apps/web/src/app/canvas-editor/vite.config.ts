import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { isolatedBuildInputs } from '../../../vite.isolated-inputs';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/astryx-print-editor/',
  plugins: [react(), isolatedBuildInputs()],
  build: {
    outDir: path.resolve(directory, '../../../public/astryx-print-editor'),
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 4174,
    strictPort: true,
  },
});
