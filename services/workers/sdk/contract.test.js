import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePackage, validateBindings } from './contract.js';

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

test('validates outbound pacers and forbids them in browser components',()=>{
  const p=pkg();p.manifest.kind='tool';p.manifest.origins=['https://example.com'];
  p.manifest.pacers={api:{origin:'https://example.com',intervalMs:500}};
  assert.equal(validatePackage(p).manifest.pacers.api.intervalMs,500);
  p.manifest.pacers.api.intervalMs=1;assert.throws(()=>validatePackage(p));
  p.manifest.pacers.api.intervalMs=500;p.manifest.pacers.second=p.manifest.pacers.api;
  assert.throws(()=>validatePackage(p));
  p.manifest.kind='customPage';assert.throws(()=>validatePackage(p));
});
