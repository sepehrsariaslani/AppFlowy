import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { workerExample, workerExamples } from '../../agents/worker-generation.js';

const require=createRequire(import.meta.url);
let installed=true;
try { require.resolve('esbuild'); require.resolve('react'); } catch { installed=false; }
const runner=fileURLToPath(new URL('./sandbox.js',import.meta.url));
function build(manifest,files) {
  const result=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'build',package:{manifest,files}})+'\n',
    encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout.trim());
}
test('compiles browser TSX and CSS without executing the source',{skip:!installed},()=>{
  const result=build({name:'Example',kind:'customView',entry:'index.tsx'},{
    'index.tsx':"import React from 'react'; import './style.css'; throw new Error('must not execute'); export default () => <div>Hello</div>;",
    'style.css':'div { color: currentColor }',
  });
  assert.equal(result.type,'result');
  assert.match(result.result.bundle,/HambaftExtension/);
  assert.match(result.result.bundle,/currentColor/);
});
test('rejects filesystem and package imports outside the submitted sources',{skip:!installed},()=>{
  const manifest={name:'Example',kind:'tool',entry:'index.ts'};
  assert.equal(build(manifest,{'index.ts':"import fs from 'node:fs'; export default () => fs;"}).type,'failure');
  assert.equal(build(manifest,{'index.ts':"import x from '../outside'; export default () => x;"}).type,'failure');
});
test('compiles every bundled interactive example with the React SDK',{skip:!installed},async()=>{
  for (const name of workerExamples()) {
    const pkg = await workerExample(name);
    const result = build(pkg.manifest,pkg.files);
    assert.equal(result.type,'result',name);
    assert.match(result.result.bundle,/HambaftExtension/);
  }
});

test('interactive examples mount with real React and populated data',{skip:!installed},async()=>{
  const { build } = require('esbuild');
  const sources = ['movie-carousel','diary-book','image-map'];
  const expected = ['Example movie','Example entry','Example point'];
  const priorDocument = globalThis.document;
  globalThis.document = { documentElement:{ lang:'en' } };
  try {
    for (const [index,name] of sources.entries()) {
      const entry = fileURLToPath(new URL('../examples/' + name + '/src/index.tsx',import.meta.url));
      const result = await build({ entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',
        external:['react','react/jsx-runtime','react-dom/server'],loader:{'.css':'empty'},logLevel:'silent',
        plugins:[{name:'test-host',setup(plugin) {
          plugin.onResolve({filter:/^(@hambaft\/workers(\/react)?|react-dom\/client)$/},a => ({path:a.path,namespace:'test-host'}));
          plugin.onLoad({filter:/.*/,namespace:'test-host'},a => ({loader:'js',contents:
            a.path === 'react-dom/client' ? `import {renderToString} from 'react-dom/server';
              export function createRoot(){return {render(element){globalThis.__exampleHtml=renderToString(element)},unmount(){}}}` :
            a.path.endsWith('/react') ? `export function useDatabase(binding){return {loading:false,data:{rows:[
              {id:'row',cells:{title:({movies:'Example movie',entries:'Example entry',points:'Example point',maps:'Map'})[binding],x:10,y:20}}]}}}` :
            'export const databases = {}; export const navigation = {openRow:()=>Promise.resolve()};'
          }));
        }}] });
      const module = {exports:{}};
      new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
      module.exports.default({});
      assert.match(globalThis.__exampleHtml,new RegExp(expected[index]));
    }
  } finally { globalThis.document = priorDocument; delete globalThis.__exampleHtml; }
});
