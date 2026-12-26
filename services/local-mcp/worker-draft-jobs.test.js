import test from 'node:test';
import assert from 'node:assert/strict';
import { runDraftJob, readDraftJob } from './worker-draft-jobs.js';
import { ToolError } from './tool-query.js';

function context() {
  const operations={};
  return {workspaceId:'workspace',userId:'owner',store:{
    read:async select=>select({operations}),
    update:async mutate=>mutate({operations})
  }};
}

test('fast generation keeps the existing response',async()=>{
  const result=await runDraftJob(context(),async()=>({draft_id:'draft'}));
  assert.deepEqual(result,{draft_id:'draft'});
});

test('slow generation returns a private pollable job',async()=>{
  const ctx=context();
  let finish;
  const pending=new Promise(resolve=>{finish=resolve;});
  const result=await runDraftJob(ctx,()=>pending,{waitMs:1});
  assert.equal(result.status,'generating');
  assert.equal((await readDraftJob(ctx,result.job_id)).status,'generating');
  assert.equal(await readDraftJob({...ctx,userId:'other'},result.job_id),null);
  finish({draft_id:'draft'});
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(await readDraftJob(ctx,result.job_id),{status:'complete',draft_id:'draft'});
});

test('background failure is reported without exposing error contents',async()=>{
  const ctx=context();
  let reject;
  const pending=new Promise((_,fail)=>{reject=fail;});
  const result=await runDraftJob(ctx,()=>pending,{waitMs:1});
  reject(new ToolError('BUILD_FAILED','private diagnostic'));
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(await readDraftJob(ctx,result.job_id),{status:'failed',error_code:'BUILD_FAILED'});
});

test('immediate failures retain their original error',async()=>{
  const error=new ToolError('BUILD_FAILED','failed');
  await assert.rejects(runDraftJob(context(),async()=>{throw error;}),e=>e===error);
});
