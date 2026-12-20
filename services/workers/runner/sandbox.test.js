import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
