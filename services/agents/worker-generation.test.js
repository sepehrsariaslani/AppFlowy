import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkerDraft, workerDraftInstructions, workerRevisionPrompt, workerExample, workerExamples } from './worker-generation.js';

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
