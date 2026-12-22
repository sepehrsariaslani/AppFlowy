import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { makeWorkers } from '../workers.js';
import { workerToolName } from '../worker-agent-tools.js';

export async function verifyWorkerAgentTools(pool) {
  const workspace=randomUUID(), owner=randomUUID(), member=randomUUID(), stranger=randomUUID(), database=randomUUID(), view=randomUUID();
  const principal=user=>({workspace,user,session:randomUUID()});
  const a=principal(owner), b=principal(member), c=principal(stranger);
  let executions=0, result={count:1}, duringRun, canRead=true, canWrite=true;
  const auth={token:async p=>p.user,workspace:async p=>p.user,cloud:async path=>{
    if (path.endsWith('/member')) return [owner,member,stranger].map((uid,i)=>({uid,name:'Member '+i,role:i===0?'Owner':'Member'}));
    if (path.includes('/collab/'+database+'/permission')) return {
      object_id:database,collab_type:1,can_read:canRead,can_write:canWrite,governing_view_id:view};
    if (path.includes('/folder?')) return {view_id:view,is_locked:false};
    throw new Error('Unexpected Cloud request: '+path);
  }};
  const service=makeWorkers({pool,auth,vault:{},env:{WORKER_RUNNER_URL:'https://runner.example',
    WORKER_RUNNER_SECRET:'s'.repeat(40)},fetchImpl:async(url,options)=>{
      if (url.endsWith('/build')) return Response.json({bundle:'compiled'});
      executions++;
      if (duringRun) await duringRun(JSON.parse(options.body).brokerToken);
      return Response.json({result});
    }});
  const call=(p,path,method,input)=>service.handle(p,path,method,input);
  const tool={title:'Count customers',description:'Count matching customers',
    inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false},
    outputSchema:{type:'object',properties:{count:{type:'integer'}},required:['count'],additionalProperties:false},readOnlyHint:true};
  const pkg={manifest:{name:'Count',kind:'tool',entry:'index.ts',databases:{customers:'read'},tool},
    files:{'index.ts':'export default async () => ({count:1})'}};
  try {
    const {id}=await call(a,['definitions'],'POST',pkg), name=workerToolName(id);
    const legacy=await call(a,['definitions'],'POST',{...pkg,manifest:{...pkg.manifest,name:'Legacy',tool:undefined}});
    const secret=await call(a,['definitions'],'POST',{...pkg,manifest:{...pkg.manifest,name:'Secret',secrets:['token']}});
    await call(a,['definitions',id,'share'],'POST',{shared:true});
    assert.deepEqual((await service.toolCatalog(b)).map(t=>t.name),[]);
    assert.deepEqual((await service.toolCatalog(a)).map(t=>t.name).sort(),[name,workerToolName(secret.id)].sort());
    const grants=await call(a,['definitions',id,'members'],'POST',{revision:1,confirm:true,
      grants:[{user_id:member,level:'connect',source_access:false}]});
    await call(a,['definitions',secret.id,'members'],'POST',{revision:0,confirm:true,
      grants:[{user_id:member,level:'connect',source_access:false}]});
    const catalog=await service.toolCatalog(b);
    assert.deepEqual(catalog.map(t=>t.name),[name]);
    assert.equal(catalog[0].write,false); assert.deepEqual(catalog[0].databases,{customers:'read'});
    assert.deepEqual(await service.toolCatalog(c),[]);
    const entry=catalog[0];
    await pool.query('INSERT INTO hambaft_workers.workspace_policy(workspace_id,enabled,updated_by) VALUES($1,false,$2)',[workspace,owner]);
    assert.deepEqual(await service.toolCatalog(b),[]);
    await assert.rejects(service.executeAgentTool(b,entry,{query:'Ada'},{customers:database}),{code:'worker_workspace_disabled'});
    await pool.query('UPDATE hambaft_workers.workspace_policy SET enabled=true WHERE workspace_id=$1',[workspace]);
    await assert.rejects(service.executeAgentTool(b,entry,{query:2},{customers:database}),{code:'worker_tool_input_invalid'});
    await assert.rejects(service.executeAgentTool(b,entry,{query:'Ada',extra:true},{customers:database}),{code:'worker_tool_input_invalid'});
    assert.equal(executions,0);
    duringRun=async token=>{
      await assert.rejects(service.broker(token,{method:'state.set',args:{key:'cursor',value:'x'}}),{code:'worker_denied'});
      await assert.rejects(service.broker(token,{method:'database.create',args:{binding:'customers',cells:{}}}),{code:'worker_denied'});
      await assert.rejects(service.broker(token,{method:'http.fetch',args:{method:'POST'}}),{code:'worker_denied'});
    };
    canWrite=false;
    assert.deepEqual(await service.executeAgentTool(b,entry,{query:'Ada'},{customers:database}),{count:1});
    const run=(await pool.query('SELECT read_only,status,member_required FROM hambaft_workers.runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 1',[workspace])).rows[0];
    assert.equal(run.read_only,true); assert.equal(run.member_required,true); assert.equal(run.status,'completed');
    duringRun=undefined; result={count:'invalid'};
    await assert.rejects(service.executeAgentTool(b,entry,{query:'Ada'},{customers:database}),{code:'worker_tool_output_invalid'});
    const failed=(await pool.query('SELECT status,broker_hash FROM hambaft_workers.runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 1',[workspace])).rows[0];
    assert.equal(failed.status,'uncertain'); assert.equal(failed.broker_hash,null);
    canRead=false;
    await assert.rejects(service.executeAgentTool(b,entry,{query:'Ada'},{customers:database}));
    canRead=true; result={count:2};
    await call(a,['definitions',id,'members'],'POST',{revision:grants.revision,confirm:true,grants:[]});
    assert.deepEqual(await service.toolCatalog(b),[]);
    await assert.rejects(service.executeAgentTool(b,entry,{query:'Ada'},{customers:database}),{code:'worker_denied'});
    await assert.rejects(service.executeAgentTool(c,entry,{query:'Ada'},{customers:database}),{code:'worker_denied'});
    assert.ok(legacy.id);
  } finally {
    for (const table of ['jobs','runs','projects','definitions','idempotency','workspace_policy'])
      await pool.query('DELETE FROM hambaft_workers.'+table+' WHERE workspace_id=$1',[workspace]);
  }
}
