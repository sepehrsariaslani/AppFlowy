import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkerDraft, workerExample, workerExamples } from './worker-generation.js';

test('examples are validated and only known examples can be loaded',async()=>{
  for (const name of workerExamples()) {
    const pkg = await workerExample(name);
    assert.ok(pkg.files[pkg.manifest.entry]);
    assert.deepEqual(parseWorkerDraft(JSON.stringify(pkg)),pkg);
  }
  await assert.rejects(workerExample('../security.js'),{code:'worker_missing'});
});
test('generated drafts are reviewed as data and invalid output is rejected',()=>{
  for (const text of ['<script>', '{}', '{"manifest":{"kind":"tool"},"files":{}}'])
    assert.throws(()=>parseWorkerDraft(text),{code:'invalid_output'});
});
