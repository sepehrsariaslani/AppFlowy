import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkers } from './workers.js';

const page='88888888-8888-4888-8888-888888888888';
const p={workspace:'11111111-1111-4111-8111-111111111111',user:'22222222-2222-4222-8222-222222222222'};
const input={package:{manifest:{name:'Page',kind:'customBlock',entry:'index.tsx'},files:{'index.tsx':'broken'}},
  targetType:'page',targetId:page,placement:'block',bindings:{},configuration:{pages:{},properties:{}}};

test('forwards only bounded compiler diagnostics and distinguishes service failures',async()=>{
  for (const [status,diagnostic,code,expected] of [
    [422,{kind:'syntax',file:'src/index.tsx',line:12},'worker_build_failed','Syntax error at src/index.tsx:12'],
    [422,{kind:'syntax',file:'../../secret',line:-1},'worker_build_failed','Syntax error'],
    [502,{},'worker_runner_unavailable',undefined],
  ]) {
    const pool={async query(sql) {
      if (sql.includes('workspace_policy')) return {rows:[]};
      throw new Error(sql);
    }};
    const auth={workspace:async()=> 'token',cloud:async()=>({object_id:page,collab_type:0,can_read:true})};
    const service=makeWorkers({pool,auth,vault:{},budgets:{reserve:async()=>{}},
      env:{WORKER_RUNNER_URL:'https://runner.example',WORKER_RUNNER_SECRET:'s'.repeat(40)},
      fetchImpl:async()=>new Response(JSON.stringify({diagnostic}),{status})});
    await assert.rejects(service.handle(p,['previews'],'POST',input),error=>error.code===code && error.diagnostic===expected);
  }
});
