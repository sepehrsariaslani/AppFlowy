import { build } from 'esbuild';
import path from 'node:path';
import { validatePackage } from '../sdk/contract.js';

// Runs on the author's machine. The service receives only the resulting sources.
export async function bundleProject(directory, manifest) {
  if (!['customBlock','customView','customPage'].includes(manifest.kind)) throw new Error('invalid_worker');
  const result = await build({
    entryPoints:[path.join(directory,'src',manifest.entry)], bundle:true, write:false,
    platform:'browser',format:'esm',target:'es2022',jsx:'automatic',outfile:'index.js',
    external:['react','react/*','react-dom','react-dom/*','@hambaft/workers','@hambaft/workers/*'],
    loader:{'.png':'dataurl','.jpg':'dataurl','.jpeg':'dataurl','.webp':'dataurl','.gif':'dataurl','.svg':'dataurl'},
    legalComments:'inline',logLevel:'silent',
  });
  const js = result.outputFiles.find(file => file.path.endsWith('.js'))?.text;
  const css = result.outputFiles.find(file => file.path.endsWith('.css'))?.text;
  if (!js) throw new Error('invalid_worker');
  return validatePackage({ manifest:{ ...manifest,entry:'index.js' },
    files:{ 'index.js':css ? "import './style.css';\n" + js : js, ...(css ? { 'style.css':css } : {}) } });
}
