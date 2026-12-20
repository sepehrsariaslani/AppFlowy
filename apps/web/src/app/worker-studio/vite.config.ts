import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const directory = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  base:'/worker-studio/',
  plugins:[react()],
  publicDir:false,
  build:{ outDir:path.resolve(directory,'../../../public/worker-studio'), emptyOutDir:true },
  server:{ host:'127.0.0.1', port:4176, strictPort:true },
});
