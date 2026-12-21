import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bundleProject } from './bundle.js';

test('bundles local dependencies and styles while keeping the host SDK external',async()=>{
  const dir = await mkdtemp(path.join(tmpdir(),'hambaft-bundle-'));
  try {
    await mkdir(path.join(dir,'src'),{recursive:true});
    await mkdir(path.join(dir,'node_modules','example-lib'),{recursive:true});
    await writeFile(path.join(dir,'node_modules','example-lib','package.json'),'{"name":"example-lib","type":"module","main":"index.js"}');
    await writeFile(path.join(dir,'node_modules','example-lib','index.js'),'export const greeting = "Bundled";');
    await writeFile(path.join(dir,'src','index.ts'),"import {greeting} from 'example-lib'; import './style.css'; import {databases} from '@hambaft/workers'; export default () => [greeting,databases];");
    await writeFile(path.join(dir,'src','style.css'),'body{color:inherit}');
    const pkg = await bundleProject(dir,{name:'Example',kind:'customBlock',entry:'index.ts',databases:{}});
    assert.equal(pkg.manifest.entry,'index.js');
    assert.match(pkg.files['index.js'],/Bundled/);
    assert.match(pkg.files['index.js'],/@hambaft\/workers/);
    assert.match(pkg.files['style.css'],/inherit/);
    assert.doesNotMatch(pkg.files['index.js'],/from "example-lib"/);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
