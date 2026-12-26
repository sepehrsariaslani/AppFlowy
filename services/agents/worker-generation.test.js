import test from 'node:test';
import assert from 'node:assert/strict';
import { compileWorkerDraft, generateCheckedWorkerDraft, parseWorkerDraft, workerDraftInstructions, workerRevisionPrompt, workerExample, workerExamples } from './worker-generation.js';
import { Problem } from './security.js';

test('block revisions include validated source and reject mismatched packages',async()=>{
  const example=await workerExample('movie-carousel');
  const block={...example,manifest:{...example.manifest,kind:'customBlock',placements:['block']}};
  assert.equal(workerRevisionPrompt('Make it smaller',null,{kind:'customBlock',placement:'block'}),'Make it smaller');
  const prompt=workerRevisionPrompt('Make it smaller',block,{kind:'customBlock',placement:'block'});
  assert.ok(prompt.includes('Make it smaller') && prompt.includes(JSON.stringify(block)));
  assert.throws(()=>workerRevisionPrompt('Change',example,{kind:'customBlock',placement:'block'}),{code:'invalid_worker'});
  assert.throws(()=>workerRevisionPrompt('Change',{}, {kind:'customBlock',placement:'block'}),{code:'invalid_worker'});
});

test('examples are validated and only known examples can be loaded',async()=>{
  for (const name of workerExamples()) {
    const pkg = await workerExample(name);
    assert.ok(pkg.files[pkg.manifest.entry]);
    assert.deepEqual(parseWorkerDraft(JSON.stringify(pkg)),pkg);
  }
  await assert.rejects(workerExample('../security.js'),{code:'worker_missing'});
});

test('AI drafts can be constrained to the custom block kind and placement',async()=>{
  const example=await workerExample('movie-carousel');
  const block={...example,manifest:{...example.manifest,kind:'customBlock',placements:['block']}};

  assert.doesNotThrow(()=>parseWorkerDraft(JSON.stringify(block),{kind:'customBlock',placement:'block'}));
  assert.throws(()=>parseWorkerDraft(JSON.stringify(example),{kind:'customBlock',placement:'block'}),{code:'invalid_output'});
  assert.throws(()=>parseWorkerDraft(JSON.stringify(block),{kind:'customBlock',placement:'view'}),{code:'invalid_output'});
  assert.match(workerDraftInstructions('customBlock','block'),/manifest\.kind must be exactly customBlock/);
  assert.match(workerDraftInstructions('customBlock','block'),/manifest placements must include block/);
});
test('generated drafts are reviewed as data and invalid output is rejected',()=>{
  for (const text of ['<script>', '{}', '{"manifest":{"kind":"tool"},"files":{}}'])
    assert.throws(()=>parseWorkerDraft(text),{code:'invalid_output'});
});

test('custom view generation rejects a different kind or placement',async()=>{
  const example=await workerExample('movie-carousel');
  const view={...example,manifest:{...example.manifest,kind:'customView',placements:['view']}};
  const block={...view,manifest:{...view.manifest,kind:'customBlock',placements:['block']}};

  assert.doesNotThrow(()=>parseWorkerDraft(JSON.stringify(view),{kind:'customView',placement:'view'}));
  assert.throws(()=>parseWorkerDraft(JSON.stringify(block),{kind:'customView',placement:'view'}),{code:'invalid_output'});
  assert.throws(()=>parseWorkerDraft(JSON.stringify(view),{kind:'customView',placement:'row'}),{code:'invalid_output'});
  assert.match(workerDraftInstructions('customView','view'),/manifest\.kind must be exactly customView/);
});

test('generation guidance uses embedded actions and leaves unused resources empty', () => {
  const instructions = workerDraftInstructions('customBlock','block');

  assert.match(instructions,/type="button"/);
  assert.match(instructions,/Avoid native form submission/);
  assert.match(instructions,/leave databases and pages empty/);
});

test('existing custom views and pages can be revised with their original placement',async()=>{
  const example=await workerExample('movie-carousel');
  for (const [kind,placement] of [['customView','view'],['customView','row'],['customPage','page']]) {
    const pkg={...example,manifest:{...example.manifest,kind,placements:[placement]}};
    const prompt=workerRevisionPrompt('تغییر بده',pkg,{kind,placement});
    assert.ok(prompt.includes('تغییر بده') && prompt.includes('custom') && prompt.includes(placement) && prompt.includes('index.tsx'));
    assert.throws(()=>workerRevisionPrompt('Change',pkg,{kind:'customBlock',placement:'block'}),{code:'invalid_worker'});
  }
  assert.match(workerDraftInstructions('customView','view'),/database alias named source/);
});

test('generated components are compiled and repaired before returning a draft',async()=>{
  const example=await workerExample('movie-carousel');
  const pkg={...example,manifest:{...example.manifest,kind:'customBlock',placements:['block']}};
  const requests=[];
  let builds=0;
  const result=await generateCheckedWorkerDraft({
    prompt:'نمای درخواستی',kind:'customBlock',placement:'block',
    generate:async request=>{ requests.push(request); return JSON.stringify(pkg); },
    build:async()=>{
      if (++builds===1) {
        const error=new Problem(422,'worker_build_failed');
        error.diagnostic='Syntax error at src/index.tsx:126';
        throw error;
      }
    }
  });
  assert.deepEqual(result,pkg);
  assert.equal(builds,2);
  assert.match(requests[1],/Syntax error at src\/index\.tsx:126/);
  assert.ok(requests[1].includes('نمای درخواستی') && requests[1].includes(JSON.stringify(pkg)));
});

test('generated components use the authorized projects/build worker route',async()=>{
  const principal={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
  const pkg={manifest:{name:'Example',kind:'customView',entry:'index.tsx',placements:['view'],databases:{}},files:{'index.tsx':'export default function View(){return null;}'}};
  const calls=[];
  const workers={handle:async(...args)=>{calls.push(args);return {bundle:'compiled'};}};
  assert.deepEqual(await compileWorkerDraft(workers,principal,pkg),{bundle:'compiled'});
  assert.deepEqual(calls,[[principal,['projects','build'],'POST',pkg]]);
});

test('compilation repairs are bounded and service failures are not retried',async()=>{
  const example=await workerExample('movie-carousel');
  const pkg={...example,manifest:{...example.manifest,kind:'customBlock',placements:['block']}};
  let calls=0;
  const options={prompt:'Change',kind:'customBlock',placement:'block',
    generate:async()=>{ calls++; return JSON.stringify(pkg); }};
  await assert.rejects(generateCheckedWorkerDraft({...options,build:async()=>{throw new Problem(422,'worker_build_failed');}}),
    {code:'worker_build_failed'});
  assert.equal(calls,3);
  calls=0;
  await assert.rejects(generateCheckedWorkerDraft({...options,build:async()=>{throw new Problem(503,'worker_runner_unavailable');}}),
    {code:'worker_runner_unavailable'});
  assert.equal(calls,1);
});

test('a view without live bindings is repaired before invoking the compiler',async()=>{
  const example=await workerExample('movie-carousel');
  const view={...example,manifest:{...example.manifest,kind:'customView',placements:['view'],databases:{source:'read'},properties:{}},
    files:{...example.files,'index.tsx':'export default function View() { return null; }'}};
  const fixed={...view,files:{...view.files,'index.tsx':
    "import {useDatabase} from '@hambaft/workers/react'; const data=useDatabase('source');"}};
  let calls=0, builds=0;
  const result=await generateCheckedWorkerDraft({prompt:'View',kind:'customView',placement:'view',
    generate:async request=>{ if (++calls===2) assert.match(request,/live database rows/); return JSON.stringify(calls===1 ? view : fixed); },
    build:async()=>{ builds++; }});
  assert.equal(result.files['index.tsx'],fixed.files['index.tsx']);
  assert.equal(builds,1);
});
