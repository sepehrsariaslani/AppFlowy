import test from 'node:test';
import assert from 'node:assert/strict';
import { compatiblePlacement, placementConfiguration, placementFor, placementScope, sameWorkerFieldType } from './worker-placement.js';
import { validatePackage } from '../workers/sdk/contract.js';

const id = '11111111-1111-4111-8111-111111111111';
const manifest = validatePackage({manifest:{ name:'Example',kind:'customView',entry:'index.ts',
  placements:['view','row'],rowAccess:'write',databases:{source:'read'},pages:{guide:'read'},
  properties:{source:{title:{name:'Title',type:'RichText'}}} },files:{'index.ts':'export default () => {}'}}).manifest;
const bindings = {source:id}, config = {pages:{guide:id},properties:{source:{title:'aBc_123'}}};

test('field mappings accept Cloud type names and reject different or missing types',()=>{
  for (const [a,b] of [['RichText','text'],['DateTime','date'],['SingleSelect','select'],['MultiSelect','multi_select']])
    assert.equal(sameWorkerFieldType(a,b),true);
  assert.equal(sameWorkerFieldType('Number','text'),false);
  assert.equal(sameWorkerFieldType(undefined,undefined),false);
});

test('placements validate resource types, field mappings and legacy defaults',()=>{
  assert.equal(placementFor(manifest,'row'),'row');
  assert.equal(placementFor({kind:'customBlock'}),'block');
  assert.throws(()=>placementFor(manifest,'page'));
  assert.deepEqual(placementConfiguration(manifest,bindings,config),{bindings,configuration:config});
  assert.throws(()=>placementConfiguration(manifest,bindings,{...config,properties:{source:{title:'../field'}}}));
  assert.throws(()=>placementConfiguration(manifest,bindings,{...config,pages:{}}));
  assert.throws(()=>validatePackage({manifest:{...manifest,placements:['row','row']},files:{'index.ts':'x'}}));
  assert.deepEqual(validatePackage({manifest,files:{'index.ts':'x'}}).manifest,manifest);
});
test('updates preserve compatible bindings and reject changed property types',()=>{
  assert.equal(compatiblePlacement({...manifest,name:'New'},'row',bindings,config,manifest),true);
  assert.equal(compatiblePlacement({...manifest,databases:{source:'read',other:'read'}},'row',bindings,config,manifest),false);
  assert.equal(compatiblePlacement({...manifest,properties:{source:{title:{name:'Title',type:'Number'}}}},
    'row',bindings,config,manifest),false);
  assert.equal(compatiblePlacement({...manifest,placements:['view']},'row',bindings,config,manifest),false);
});
test('consent follows resource scope and permissions, including row access',()=>{
  const scope = placementScope(manifest,'row',bindings,config);
  assert.equal(scope,placementScope({...manifest,name:'New'},'row',bindings,config));
  assert.notEqual(scope,placementScope({...manifest,databases:{source:'write'}},'row',bindings,config));
  assert.notEqual(scope,placementScope({...manifest,rowAccess:'read'},'row',bindings,config));
  assert.notEqual(scope,placementScope(manifest,'view',bindings,config));
  assert.notEqual(scope,placementScope(manifest,'row',bindings,{...config,pages:{guide:'other'}}));
  assert.equal(scope,placementScope(manifest,'row',bindings,{properties:config.properties,pages:config.pages}));
});
