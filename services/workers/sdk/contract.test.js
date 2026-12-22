import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilityPackage, validatePackage, validateBindings, validateProject } from './contract.js';

const id='11111111-1111-4111-8111-111111111111';
const pkg=()=>({manifest:{name:'Example',kind:'customView',entry:'index.ts',databases:{source:'read'}},
  files:{'index.ts':'export default function mount() {}'}});
test('normalizes packages and requires explicit database bindings',()=>{
  const result=validatePackage(pkg());
  assert.deepEqual(result.manifest.secrets,[]);
  assert.deepEqual(validateBindings(result.manifest,{source:id}),{source:id});
  assert.throws(()=>validateBindings(result.manifest,{}));
  assert.throws(()=>validateBindings(result.manifest,{source:id,other:id}));
});
test('rejects source traversal, unsafe permissions and browser secrets',()=>{
  for (const change of [
    p=>{p.files['../escape.ts']='x';},
    p=>{p.manifest.entry='../index.ts';},
    p=>{p.manifest.databases.source='admin';},
    p=>{p.manifest.secrets=['secret'];},
    p=>{p.manifest.origins=['https://example.com'];},
    p=>{p.manifest.oauth=['google'];},
    p=>{p.files['index.ts']='x'.repeat(600000);},
  ]) {const p=pkg();change(p);assert.throws(()=>validatePackage(p));}
});
test('replace is opt-in and limited to sync workers',()=>{
  const p=pkg();p.manifest.allowReplace=true;
  assert.equal(validatePackage(p).manifest.allowReplace,false);
  p.manifest.kind='sync';
  assert.equal(validatePackage(p).manifest.allowReplace,true);
});

test('validates paginated sync configuration and keeps legacy packages unchanged',()=>{
  const p=pkg(); p.manifest.kind='sync'; p.manifest.databases={source:'write'};
  assert.equal(validatePackage(p).manifest.sync,undefined);
  p.manifest.sync={binding:'source',mode:'incremental',allowDelete:true};
  assert.deepEqual(validatePackage(p).manifest.sync,p.manifest.sync);
  p.manifest.sync={binding:'source',mode:'replace'};
  assert.throws(()=>validatePackage(p));
  p.manifest.allowReplace=true;
  assert.deepEqual(validatePackage(p).manifest.sync,p.manifest.sync);
  for (const mutate of [
    m=>{m.kind='tool';},m=>{m.databases.source='read';},m=>{m.sync.binding='missing';},
    m=>{m.sync.allowDelete=true;},m=>{m.sync.extra=true;},m=>{m.sync.mode='other';},
  ]) {
    const value=structuredClone(p);mutate(value.manifest);assert.throws(()=>validatePackage(value));
  }
});

test('validates outbound pacers and forbids them in browser components',()=>{
  const p=pkg();p.manifest.kind='tool';p.manifest.origins=['https://example.com'];
  p.manifest.pacers={api:{origin:'https://example.com',intervalMs:500}};
  assert.equal(validatePackage(p).manifest.pacers.api.intervalMs,500);
  p.manifest.pacers.api.intervalMs=1;assert.throws(()=>validatePackage(p));
  p.manifest.pacers.api.intervalMs=500;p.manifest.pacers.second=p.manifest.pacers.api;
  assert.throws(()=>validatePackage(p));
  p.manifest.kind='customPage';assert.throws(()=>validatePackage(p));
});

test('validates named project capabilities independently and preserves shared sources',()=>{
  const input={manifest:{schemaVersion:2,name:'CRM',capabilities:{
    lookup:{kind:'tool',entry:'tool.ts',databases:{source:'read'}},
    page:{kind:'customPage',entry:'page.tsx',databases:{source:'read'}},
  }},files:{'tool.ts':'export default () => 1','page.tsx':'export default () => null'}};
  const project=validateProject(input);
  assert.equal(project.manifest.schemaVersion,2);
  assert.deepEqual(capabilityPackage(project,'lookup').manifest.databases,{source:'read'});
  assert.equal(capabilityPackage(project,'page').manifest.kind,'customPage');
  assert.equal(capabilityPackage(project,'page').manifest.name,'CRM · page');
  assert.throws(()=>capabilityPackage(project,'missing'));
  for (const change of [
    p=>{p.manifest.schemaVersion=1;},
    p=>{p.manifest.capabilities={};},
    p=>{p.manifest.capabilities.lookup.entry='../tool.ts';},
    p=>{p.manifest.capabilities.page.secrets=['secret'];},
    p=>{p.manifest.capabilities.constructor={kind:'tool',entry:'tool.ts'};},
    p=>{p.files['tool.ts']='x'.repeat(600000);},
  ]) {
    const changed=structuredClone(input); change(changed);
    assert.throws(()=>validateProject(changed));
  }
});
