import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { workerExample, workerExamples } from '../../agents/worker-generation.js';
import { capabilityPackage, validateProject } from '../sdk/contract.js';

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
test('passes persisted sync state to the worker entry',{skip:!installed},()=>{
  const result=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'execute',kind:'sync',
    bundle:'export default async ({state,input}) => ({state,input})',state:{cursor:'next'},input:{limit:10}})+'\n',
    encoding:'utf8',timeout:30000});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim()).result,{state:{cursor:'next'},input:{limit:10}});
});

test('bundles sync value builders into the isolated worker',{skip:!installed},()=>{
  const result=build({name:'Sync',kind:'sync',entry:'index.ts'},{'index.ts':
    "import { Builder } from '@hambaft/workers'; export default () => [Builder.title('A'),Builder.number(3),Builder.people('a@example.com')];"});
  assert.equal(result.type,'result');
  const run=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'execute',kind:'sync',
    bundle:result.result.bundle})+'\n',encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual(JSON.parse(run.stdout.trim()).result,['A',3,{type:'people',emails:['a@example.com']}]);
});
test('compiles browser TSX and CSS without executing the source',{skip:!installed},()=>{
  const result=build({name:'Example',kind:'customView',entry:'index.tsx'},{
    'index.tsx':"import React from 'react'; import './style.css'; throw new Error('must not execute'); export default () => <div>Hello</div>;",
    'style.css':'div { color: currentColor }',
  });
  assert.equal(result.type,'result');
  assert.match(result.result.bundle,/HambaftExtension/);
  assert.match(result.result.bundle,/currentColor/);
});
test('compiles browser preferences and profile hooks',{skip:!installed},()=>{
  const result=build({name:'Preferences',kind:'customPage',entry:'index.tsx'},{'index.tsx':
    "import { getTheme, subscribeToContrastMode } from '@hambaft/workers/preferences';"+
    "import { useTheme, useUserEmail } from '@hambaft/workers/react';"+
    "export default () => [getTheme(),subscribeToContrastMode(console.log),useTheme(),useUserEmail('current')];"});
  assert.equal(result.type,'result');assert.match(result.result.bundle,/worker_not_initialized/);
});
test('rejects filesystem and package imports outside the submitted sources',{skip:!installed},()=>{
  const manifest={name:'Example',kind:'tool',entry:'index.ts'};
  assert.equal(build(manifest,{'index.ts':"import fs from 'node:fs'; export default () => fs;"}).type,'failure');
  assert.equal(build(manifest,{'index.ts':"import x from '../outside'; export default () => x;"}).type,'failure');
});

test('compiles named project capabilities independently without bundling unrelated source',{skip:!installed},()=>{
  const project=validateProject({manifest:{schemaVersion:2,name:'CRM',capabilities:{
    lookup:{kind:'tool',entry:'lookup.ts'}, page:{kind:'customPage',entry:'page.tsx'},
  }},files:{'lookup.ts':"export default () => 'private server implementation'",
    'page.tsx':"export default () => <div>Page</div>"}});
  const tool=capabilityPackage(project,'lookup'), page=capabilityPackage(project,'page');
  const server=build(tool.manifest,tool.files), browser=build(page.manifest,page.files);
  assert.equal(server.type,'result'); assert.equal(browser.type,'result');
  assert.match(server.result.bundle,/private server implementation/);
  assert.doesNotMatch(browser.result.bundle,/private server implementation/);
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

test('compiles and executes a managed webhook without exposing its payload',{skip:!installed},()=>{
  const result=build({name:'Events',kind:'webhook',entry:'index.ts',webhook:{ratePerMinute:60,retrySafe:false}},{
    'index.ts':"import type { WebhookEvent } from '@hambaft/workers'; export default async function run({ input }: { input: WebhookEvent[] }) { return { received: input.length }; }",
  });
  assert.equal(result.type,'result');
  const run=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'execute',kind:'webhook',
    bundle:result.result.bundle,input:[{deliveryId:'id',method:'POST',body:{private:true},rawBody:'private',headers:{}}]})+'\n',
    encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual(JSON.parse(run.stdout.trim()),{type:'result',result:{received:1}});
});
test('compiles and runs custom verification with scoped secrets and Node crypto',{skip:!installed},()=>{
  const manifest={name:'Events',kind:'webhook',entry:'index.ts',secrets:['signing'],
    webhook:{ratePerMinute:60,retrySafe:false,verify:{secrets:['signing']}}};
  assert.equal(build(manifest,{'index.ts':'export default () => null'}).type,'failure');
  const compiled=build(manifest,{'index.ts':`import { createHmac } from 'node:crypto';
    export function verify(request, { secrets }) {
      const digest=createHmac('sha256',secrets.signing).update(request.rawBody).digest('hex');
      return {status:request.headers['x-signature']===digest ? 200 : 401,body:'checked',deliver:false};
    }
    export default () => null;`});
  assert.equal(compiled.type,'result');
  const request={method:'POST',url:'https://example.com',query:{},headers:{},rawBody:'hello'};
  const run=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'verify',
    bundle:compiled.result.bundle,request,secrets:{signing:'secret'}})+'\n',encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual(JSON.parse(run.stdout.trim()),{type:'result',result:{status:401,body:'checked',deliver:false}});
  assert.equal(build({...manifest,kind:'tool',webhook:undefined},{'index.ts':"import 'node:crypto'; export default () => null;"}).type,'failure');
});

test('bundles schema builders for tool source without granting external package access',{skip:!installed},()=>{
  const result=build({name:'Lookup',kind:'tool',entry:'index.ts',tool:{
    title:'Lookup',description:'Find customer',readOnlyHint:true,
    inputSchema:{type:'object',properties:{},required:[],additionalProperties:false},
  }},{'index.ts':`import { j } from '@hambaft/workers/schema-builder';
    export default () => j.object({email:j.email().nullable(),status:j.enum('open','closed')}).toJSON();`});
  assert.equal(result.type,'result');
  const run=spawnSync(process.execPath,[runner],{input:JSON.stringify({mode:'execute',kind:'tool',
    bundle:result.result.bundle})+'\n',encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual(JSON.parse(run.stdout.trim()).result,{type:'object',properties:{
    email:{anyOf:[{type:'string',format:'email'},{type:'null'}]},status:{type:'string',enum:['open','closed']},
  },required:['email','status'],additionalProperties:false});
});

test('reports invalid browser source as a build failure',{skip:!installed},()=>{
  const result=build({name:'Example',kind:'customView',entry:'index.tsx'},
    {'index.tsx':'export default function Broken( {'});
  assert.equal(result.type,'failure');
  assert.equal(result.reason,'build');
  assert.equal(result.diagnostic.kind,'syntax');
  assert.equal(result.diagnostic.file,'index.tsx');
  assert.equal(result.diagnostic.line,1);
});

test('compiles a live custom view with the view data adapter',{skip:!installed},()=>{
  const result=build({name:'SWOT',kind:'customView',entry:'index.tsx',databases:{source:'read'}},{
    'index.tsx':"import {useDatabase} from '@hambaft/workers/react'; export default function View(){return useDatabase('source').data;}"});
  assert.equal(result.type,'result');
  assert.match(result.result.bundle,/worker_database_rows_invalid/);
});
