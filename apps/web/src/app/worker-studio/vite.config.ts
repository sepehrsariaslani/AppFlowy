import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { isolatedBuildInputs } from '../../../vite.isolated-inputs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const react19 = path.resolve(directory, 'node_modules/react');
const reactDom19 = path.resolve(directory, 'node_modules/react-dom');
const expectedReact = realpathSync(react19).replaceAll('\\', '/');
const expectedReactDom = realpathSync(reactDom19).replaceAll('\\', '/');

function enforceSingleReactRuntime(): Plugin {
  return {
    name:'worker-studio-react-runtime',
    apply:'build',
    generateBundle() {
      const roots = (packageName: string) => {
        const marker = `/node_modules/${packageName}/`;
        const result = new Set<string>();

        for (const rawId of this.getModuleIds()) {
          const id = rawId.split(/[?#]/, 1)[0].replaceAll('\\', '/');
          const index = id.lastIndexOf(marker);

          if (index >= 0) result.add(id.slice(0, index + marker.length - 1));
        }

        return result;
      };

      const reactRoots = roots('react');
      const reactDomRoots = roots('react-dom');

      if (reactRoots.size !== 1 || !reactRoots.has(expectedReact)) {
        this.error(`Worker Studio must bundle only its React 19 runtime; found: ${[...reactRoots].join(', ') || 'none'}`);
      }

      if (reactDomRoots.size !== 1 || !reactDomRoots.has(expectedReactDom)) {
        this.error(`Worker Studio must bundle only its React DOM 19 runtime; found: ${[...reactDomRoots].join(', ') || 'none'}`);
      }
    },
  };
}

export default defineConfig({
  base:'/worker-studio/',
  plugins:[react(), isolatedBuildInputs(), enforceSingleReactRuntime()],
  resolve:{
    alias:[
      { find:/^react(?=\/|$)/, replacement:react19 },
      { find:/^react-dom(?=\/|$)/, replacement:reactDom19 },
    ],
    dedupe:['react','react-dom'],
  },
  publicDir:false,
  build:{ outDir:path.resolve(directory,'../../../public/worker-studio'), emptyOutDir:true },
  server:{ host:'127.0.0.1', port:4176, strictPort:true },
});
