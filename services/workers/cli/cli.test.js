import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cliText, formatCliError } from './messages.js';

const cli=fileURLToPath(new URL('./index.js',import.meta.url));

test('CI deploy uses only the project publishing credential and preserves retries',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-ci-cli-')), dir=path.join(tmp,'project');
  const workspace='12345678-1234-4234-8234-123456789abc', project='22345678-1234-4234-8234-123456789abc';
  const token='hbf_ci_'+'a'.repeat(43), requests=[];
  const server=createServer(async(req,res)=>{
    let raw='';for await (const chunk of req) raw+=chunk;
    requests.push({path:req.url,authorization:req.headers.authorization,body:JSON.parse(raw)});
    res.setHeader('content-type','application/json');
    if (requests.length===1) {res.statusCode=502;return res.end(JSON.stringify({error:'unavailable'}));}
    res.end(JSON.stringify({id:project,version:2,capabilities:{}}));
  });
  try {
    assert.equal(spawnSync(process.execPath,[cli,'init',dir,'--kind','project'],{encoding:'utf8'}).status,0);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:workspace,
      HAMBAFT_ACCESS_TOKEN:'',HAMBAFT_PUBLISH_TOKEN:token,HAMBAFT_LOCALE:'en'}});
    await assert.rejects(run('deploy',dir));
    await assert.rejects(run('deploy',dir,'--id',project));
    assert.equal(requests.length,0);
    await assert.rejects(run('deploy',dir,'--id',project,'--version','1'));
    const result=await run('deploy',dir,'--id',project,'--version','1');
    assert.ok(!result.stdout.includes(token));
    assert.equal(requests.length,2);
    assert.equal(requests[0].path,'/agent-api/worker-publish/'+workspace+'/'+project);
    assert.equal(requests[0].authorization,'Bearer '+token);
    assert.equal(requests[0].body.expectedVersion,1);
    assert.equal(requests[0].body.idempotencyKey,requests[1].body.idempotencyKey);
    assert.equal(JSON.parse(await readFile(path.join(dir,'.hambaft.json'),'utf8')).version,2);
  } finally {server.close();await rm(tmp,{recursive:true,force:true});}
});

test('managed database CLI requires confirmation and reuses a saved plan',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-managed-cli-'));
  const id='12345678-1234-4234-8234-123456789abc', hash='a'.repeat(64), requests=[];
  let disconnect=false;
  const server=createServer(async(req,res)=>{
    let raw='';for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,body:raw ? JSON.parse(raw) : null});
    if (disconnect) {res.destroy();return;}
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(req.url.endsWith('/plan') ? {planHash:hash,revision:hash,renames:[{from:'Old',to:'New'}],
      typeChanges:[{property:'Status',dataRevision:hash}],removals:[{property:'Note',dataRevision:hash}],adopted:{}} : {ok:true}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test',HAMBAFT_LOCALE:'en'}});
    const result=await run('databases','plan','--id',id,'--binding','source','--renames','{"Old":"New"}',
      '--type-changes','{"Status":true}','--backup-type-data','--remove-fields','{"Note":true}','--backup-field-data','--json');
    assert.deepEqual(requests[0].body.typeChanges,{Status:true});
    assert.deepEqual(requests[0].body.removeFields,{Note:true});
    assert.equal(requests[0].body.backupFieldData,true);
    assert.equal(requests[0].body.backupTypeData,true);
    const file=path.join(tmp,'plan.json');await writeFile(file,result.stdout);
    await assert.rejects(run('databases','migrate','--id',id,'--binding','source','--plan-file',file));
    await run('databases','migrate','--id',id,'--binding','source','--plan-file',file,'--confirm');
    assert.deepEqual(requests[1].body,{binding:'source',confirm:true,planHash:hash,revision:hash,adopt:{},renames:{Old:'New'},typeChanges:{Status:true},removeFields:{Note:true},backupFieldData:true,backupTypeData:true});
    await run('databases','detach','--id',id,'--binding','source','--confirm');
    assert.deepEqual(requests[2].body,{binding:'source',confirm:true});
    await run('databases','restore-plan','--id',id,'--binding','source','--backup',id);
    assert.deepEqual(requests[3].body,{binding:'source',backupId:id});
    await writeFile(file,JSON.stringify({backupId:id,planHash:hash,revision:hash}));
    await assert.rejects(run('databases','restore','--id',id,'--binding','source','--plan-file',file));
    await run('databases','restore','--id',id,'--binding','source','--plan-file',file,'--confirm');
    assert.deepEqual(requests[4].body,{binding:'source',confirm:true,backupId:id,planHash:hash,revision:hash});
    disconnect=true;
    await assert.rejects(run('databases','restore','--id',id,'--binding','source','--plan-file',file,'--confirm'),
      error=>error.stderr.includes('could not be confirmed'));
  } finally {server.close();await rm(tmp,{recursive:true,force:true});}
});
test('sync CLI scaffolds pagination and routes explicit operations',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-sync-test-')), dir=path.join(tmp,'sync');
  const id='12345678-1234-4234-8234-123456789abc', job='22345678-1234-4234-8234-123456789abc';
  const requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,method:req.method,body:raw ? JSON.parse(raw) : undefined});
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(req.url.endsWith('/jobs') ? [{id:job,worker_id:id,kind:'schedule'}] : {ok:true}));
  });
  try {
    assert.equal(spawnSync(process.execPath,[cli,'init',dir,'--kind','sync'],{encoding:'utf8'}).status,0);
    assert.deepEqual(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')).sync,{binding:'source',mode:'incremental'});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    await run('sync','preview','--id',id,'--bindings',JSON.stringify({source:id}));
    assert.ok(requests.at(-1).url.endsWith('/sync/'+id+'/preview'));
    await run('sync','trigger','--id',id,'--bindings',JSON.stringify({source:id}));
    assert.ok(requests.at(-1).url.endsWith('/run/'+id));
    await assert.rejects(run('sync','reset','--id',id,'--binding','source','--database',id));
    await run('sync','reset','--id',id,'--binding','source','--database',id,'--confirm');
    assert.deepEqual(requests.at(-1).body,{binding:'source',databaseId:id,confirm:true});
    await run('sync','pause','--id',id,'--job',job);
    assert.deepEqual(requests.at(-1).body,{enabled:false,consent:false});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});
test('CLI messages support Persian and English',()=>{
  assert.notEqual(cliText('worker_conflict','fa-IR'),cliText('worker_conflict','en-US'));
  assert.equal(cliText('unknown','fa'),cliText('unavailable','fa'));
});

test('CLI reports worker rate limits and retry times in text and JSON',async()=>{
  assert.match(formatCliError({message:'worker_rate_limited',retryAfterSeconds:42},'fa'),/۴۲/);
  const id='12345678-1234-4234-8234-123456789abc';
  const server=createServer((_req,res)=>{
    res.writeHead(429,{'content-type':'application/json'});
    res.end(JSON.stringify({error:'worker_rate_limited',retryAfterSeconds:42}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await assert.rejects(promisify(execFile)(process.execPath,[cli,'sync','preview','--id',id,'--bindings','{}','--json'],{
      env:{...process.env,HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,
        HAMBAFT_ACCESS_TOKEN:'test',HAMBAFT_LOCALE:'en'},
    }),error=>{
      const output=JSON.parse(error.stderr);
      assert.equal(output.error,'worker_rate_limited'); assert.equal(output.retryAfterSeconds,42);
      assert.match(output.message,/42/); return true;
    });
  } finally { server.close(); }
});
test('scaffolds a custom page without overwriting an existing project',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-workers-test-')), dir=path.join(tmp,'page');
  try {
    const run=()=>spawnSync(process.execPath,[cli,'init',dir,'--kind','customPage'],{encoding:'utf8'});
    assert.equal(run().status,0);
    const manifest=JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
    assert.equal(manifest.kind,'customPage');
    assert.deepEqual(manifest.databases,{source:'read'});
    const original=await readFile(path.join(dir,'src/index.ts'),'utf8');
    assert.notEqual(run().status,0);
    assert.equal(await readFile(path.join(dir,'src/index.ts'),'utf8'),original);
  } finally { await rm(tmp,{recursive:true,force:true}); }
});

test('scaffolds and retries a multi-capability project with the same publication key',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-project-test-')), dir=path.join(tmp,'crm');
  const id='12345678-1234-4234-8234-123456789abc', child='12345678-1234-4234-8234-123456789abd';
  const keys=[], renameKeys=[], requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    const body=raw ? JSON.parse(raw) : undefined;
    requests.push({url:req.url,body});
    res.setHeader('content-type','application/json');
    if (req.url.endsWith('/projects') && req.method==='POST') {
      keys.push(body.idempotencyKey);
      if (keys.length===1) { res.statusCode=502; return res.end(JSON.stringify({error:'unavailable'})); }
      return res.end(JSON.stringify({id,version:1,capabilities:{tool:{id:child,version:1,kind:'tool'}}}));
    }
    if (req.url.endsWith('/projects/'+id+'/summary'))
      return res.end(JSON.stringify({id,version:1,capabilities:{tool:{id:child,version:1,kind:'tool'}}}));
    if (req.url.endsWith('/projects/'+id) && req.method==='PUT') {
      if (body.retireCapabilities) return res.end(JSON.stringify({id,version:3,capabilities:{search:{id:child,version:3,kind:'tool'}}}));
      if (body.reactivateCapabilities) return res.end(JSON.stringify({id,version:4,capabilities:{}}));
      renameKeys.push(body.idempotencyKey);
      if (renameKeys.length===1) { res.statusCode=502; return res.end(JSON.stringify({error:'unavailable'})); }
      return res.end(JSON.stringify({id,version:2,capabilities:{search:{id:child,version:2,kind:'tool'}}}));
    }
    res.end(JSON.stringify({ok:true}));
  });
  try {
    assert.equal(spawnSync(process.execPath,[cli,'init',dir,'--kind','project'],{encoding:'utf8'}).status,0);
    const manifest=JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
    assert.equal(manifest.schemaVersion,2);
    assert.deepEqual(Object.keys(manifest.capabilities),['tool','webhook']);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    await assert.rejects(run('deploy',dir));
    await run('deploy',dir);
    assert.equal(keys.length,2); assert.equal(keys[0],keys[1]);
    assert.equal(JSON.parse(await readFile(path.join(dir,'.hambaft.json'),'utf8')).type,'project');
    await run('run',dir,'--capability','tool','--input','{"query":"a"}');
    assert.deepEqual(requests.at(-1),{url:'/agent-api/w/'+id+'/workers/run/'+child,
      body:{version:1,bindings:{},input:{query:'a'}}});
    await assert.rejects(run('run',dir));
    manifest.capabilities.search=manifest.capabilities.tool;
    delete manifest.capabilities.tool;
    await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    await assert.rejects(run('deploy',dir,'--capability-renames','{"tool":"tool"}'));
    const rename='{"tool":"search"}';
    await assert.rejects(run('deploy',dir,'--capability-renames',rename));
    await run('deploy',dir,'--capability-renames',rename);
    assert.equal(renameKeys.length,2);
    assert.equal(renameKeys[0],renameKeys[1]);
    assert.deepEqual(requests.at(-1).body.capabilityRenames,{tool:'search'});
    assert.equal(requests.at(-1).body.expectedVersion,1);
    const webhook=manifest.capabilities.webhook;
    delete manifest.capabilities.webhook;
    await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    await assert.rejects(run('deploy',dir,'--retire-capabilities','["webhook"]'));
    await run('deploy',dir,'--retire-capabilities','["webhook"]','--confirm');
    assert.deepEqual(requests.at(-1).body.retireCapabilities,['webhook']);
    assert.equal(requests.at(-1).body.confirmRetirement,true);
    assert.equal(requests.at(-1).body.expectedVersion,2);
    manifest.capabilities.webhook=webhook;
    await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    await assert.rejects(run('deploy',dir,'--reactivate-capabilities','["webhook"]'));
    await run('deploy',dir,'--reactivate-capabilities','["webhook"]','--confirm');
    assert.deepEqual(requests.at(-1).body.reactivateCapabilities,['webhook']);
    assert.equal(requests.at(-1).body.confirmReactivation,true);
    assert.equal(requests.at(-1).body.expectedVersion,3);
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('rollback updates the local version for the next deployment',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-workers-test-'));
  const id='12345678-1234-4234-8234-123456789abc';
  let received;
  const server=createServer(async(req,res)=>{
    let body=''; for await (const chunk of req) body+=chunk;
    received={url:req.url,body:JSON.parse(body)};
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({id,version:1}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await writeFile(path.join(tmp,'.hambaft.json'),JSON.stringify({id,version:3}));
    await promisify(execFile)(process.execPath,[cli,'rollback',tmp,'--version','1'],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    assert.equal(received.url,'/agent-api/w/'+id+'/workers/definitions/'+id+'/rollback');
    assert.deepEqual(received.body,{version:1,expectedVersion:3});
    assert.deepEqual(JSON.parse(await readFile(path.join(tmp,'.hambaft.json'),'utf8')),{id,version:1});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('hambaft skills analytics uses the native workspace API and returns machine-readable JSON',async()=>{
  const id='12345678-1234-4234-8234-123456789abc';
  const report={scope:'workspace',range:{from:'2026-12-01',to:'2026-12-21'},totals:{skills:0,uses:0,completed:0,failed:0},skills:[]};
  let received;
  const server=createServer((req,res)=>{
    received={url:req.url,authorization:req.headers.authorization};
    res.setHeader('content-type','application/json'); res.end(JSON.stringify(report));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const result=await promisify(execFile)(process.execPath,[cli,'skills','analytics','--from','2026-12-01','--to','2026-12-21','--json'],{
      env:{...process.env,HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'},
    });
    assert.deepEqual(received,{url:'/agent-api/w/'+id+'/skills/analytics?from=2026-12-01&to=2026-12-21',authorization:'Bearer test'});
    assert.deepEqual(JSON.parse(result.stdout),report);
    assert.equal(result.stdout.trim(),JSON.stringify(report));
  } finally { server.close(); }
});

test('hambaft api sends a workspace-scoped request with the current bearer token',async()=>{
  const id='12345678-1234-4234-8234-123456789abc', page='12345678-1234-4234-8234-123456789abd';
  let received;
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    received={method:req.method,url:req.url,authorization:req.headers.authorization,body:raw ? JSON.parse(raw) : undefined};
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({code:0,data:{view_id:page}}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const result=await promisify(execFile)(process.execPath,[cli,'api','POST','/api/workspace/'+id+'/page-view','--body','{"name":"نمونه"}','--json'],{
      env:{...process.env,HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'},
    });
    assert.deepEqual(received,{method:'POST',url:'/api/workspace/'+id+'/page-view',authorization:'Bearer test',body:{name:'نمونه'}});
    assert.deepEqual(JSON.parse(result.stdout),{code:0,data:{view_id:page}});
  } finally { server.close(); }
});

for (const [route,method] of [
  ['/api/search/12345678-1234-4234-8234-123456789abc','GET'],
  ['/api/file_storage/12345678-1234-4234-8234-123456789abc/v1/blob/page/file','GET'],
  ['/api/hambaft-file-explorer/12345678-1234-4234-8234-123456789abc/items','GET'],
]) test('hambaft api accepts authenticated Cloud family route ' + route,async()=>{
  const id='12345678-1234-4234-8234-123456789abc';
  let received;
  const server=createServer((req,res)=>{
    received={method:req.method,url:req.url,authorization:req.headers.authorization};
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({ok:true}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const result=await promisify(execFile)(process.execPath,[cli,'api',method,route,'--json'],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    assert.deepEqual(received,{method,url:route,authorization:'Bearer test'});
    assert.deepEqual(JSON.parse(result.stdout),{ok:true});
  } finally { server.close(); }
});

test('hambaft api reads JSON bodies from a file',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-workers-test-'));
  const id='12345678-1234-4234-8234-123456789abc', bodyFile=path.join(tmp,'body.json');
  let received;
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    received={method:req.method,url:req.url,body:raw ? JSON.parse(raw) : undefined};
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({ok:true}));
  });
  try {
    await writeFile(bodyFile,JSON.stringify({name:'نمونه'}));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await promisify(execFile)(process.execPath,[cli,'api','POST','/api/workspace/'+id+'/page-view','--body-file',bodyFile,'--json'],{
      env:{...process.env,HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'},
    });
    assert.deepEqual(received,{method:'POST',url:'/api/workspace/'+id+'/page-view',body:{name:'نمونه'}});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('hambaft api rejects unscoped families and a second JSON body source',()=>{
  const id='12345678-1234-4234-8234-123456789abc', env={...process.env,HAMBAFT_URL:'http://127.0.0.1:8003',
    HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'};
  const outside=spawnSync(process.execPath,[cli,'api','GET','/api/admin/hambaft-commerce/overview','--json'],{encoding:'utf8',env});
  assert.notEqual(outside.status,0);
  assert.deepEqual(JSON.parse(outside.stderr),{error:'apiPath',message:cliText('apiPath','en')});
  const bodyConflict=spawnSync(process.execPath,[cli,'api','POST','/api/workspace/'+id+'/page-view',
    '--body','{}','--body-file','unused.json','--json'],{encoding:'utf8',env});
  assert.notEqual(bodyConflict.status,0);
  assert.deepEqual(JSON.parse(bodyConflict.stderr),{error:'apiBodySource',message:cliText('apiBodySource','en')});
});

test('hambaft api rejects paths outside the active workspace before making a request',()=>{
  const id='12345678-1234-4234-8234-123456789abc', other='12345678-1234-4234-8234-123456789abd';
  const result=spawnSync(process.execPath,[cli,'api','GET','/api/workspace/'+other+'/page','--json'],{encoding:'utf8',env:{
    ...process.env,HAMBAFT_URL:'http://127.0.0.1:8003',HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test',
  }});
  assert.notEqual(result.status,0);
  assert.deepEqual(JSON.parse(result.stderr),{error:'apiPath',message:cliText('apiPath','en')});
});

test('member sharing CLI requires confirmation and sends revision for projects',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-share-test-'));
  const id='12345678-1234-4234-8234-123456789abc', requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,method:req.method,body:raw ? JSON.parse(raw) : undefined});
    res.setHeader('content-type','application/json'); res.end('{"revision":1}');
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const grants=path.join(tmp,'grants.json');
    await writeFile(grants,JSON.stringify({revision:0,grants:[{user_id:id,level:'connect',source_access:false}]}));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    await run('share',tmp,'--id',id,'--members','--project');
    assert.ok(requests[0].url.endsWith('/projects/'+id+'/members'));
    await assert.rejects(run('share',tmp,'--id',id,'--members','--project','--grants',grants));
    await run('share',tmp,'--id',id,'--members','--project','--grants',grants,'--confirm');
    assert.deepEqual(requests[1].body,{revision:0,grants:[{user_id:id,level:'connect',source_access:false}],confirm:true});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('project execution uses metadata without requiring source access',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-share-run-'));
  const id='12345678-1234-4234-8234-123456789abc', child='12345678-1234-4234-8234-123456789abd', requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,body:raw ? JSON.parse(raw) : undefined});
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(req.url.endsWith('/summary') ? {version:2,capabilities:{lookup:{id:child,version:3}}} : {result:'ok'}));
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await writeFile(path.join(tmp,'.hambaft.json'),JSON.stringify({id,type:'project',version:2}));
    await writeFile(path.join(tmp,'bindings.json'),JSON.stringify({lookup:{}}));
    await promisify(execFile)(process.execPath,[cli,'run',tmp,'--capability','lookup'],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    assert.ok(requests[0].url.endsWith('/projects/'+id+'/summary'));
    assert.ok(requests[1].url.endsWith('/run/'+child));
    assert.deepEqual(requests[1].body,{version:3,bindings:{},input:{}});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('webhook CLI scaffolds managed endpoints and requires consent for retries',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-webhook-test-')), dir=path.join(tmp,'events');
  const id='12345678-1234-4234-8234-123456789abc', requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,method:req.method,body:raw ? JSON.parse(raw) : undefined});
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({ok:true}));
  });
  try {
    assert.equal(spawnSync(process.execPath,[cli,'init',dir,'--kind','webhook'],{encoding:'utf8'}).status,0);
    assert.deepEqual(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')).webhook,{ratePerMinute:60,retrySafe:false});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    await assert.rejects(run('webhook','create','--id',id));
    await run('webhook','create','--id',id,'--confirm');
    assert.deepEqual(requests.at(-1).body,{workerId:id,kind:'webhook',bindings:{},consent:true});
    await run('webhook','status','--job',id);
    assert.ok(requests.at(-1).url.endsWith('/webhook-deliveries/'+id));
    await run('webhook','verification','--job',id);
    assert.ok(requests.at(-1).url.endsWith('/webhook-deliveries/'+id+'/verification'));
    await assert.rejects(run('webhook','verify','--job',id,'--disable'));
    await assert.rejects(run('webhook','verify','--job',id,'--enable','--disable','--confirm'));
    await run('webhook','verify','--job',id,'--disable','--confirm');
    assert.deepEqual(requests.at(-1).body,{enabled:false,confirm:true});
    await run('webhook','verify','--job',id,'--enable','--confirm');
    assert.deepEqual(requests.at(-1).body,{enabled:true,confirm:true});
    await assert.rejects(run('webhook','retry','--job',id,'--delivery',id));
    await run('webhook','retry','--job',id,'--delivery',id,'--confirm');
    assert.deepEqual(requests.at(-1).body,{confirm:true});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});

test('scaffolds schema-builder types for tool projects',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-schema-test-')), dir=path.join(tmp,'tool');
  try {
    assert.equal(spawnSync(process.execPath,[cli,'init',dir,'--kind','tool'],{encoding:'utf8'}).status,0);
    const types=await readFile(path.join(dir,'types/schema-builder.d.ts'),'utf8');
    assert.match(types,/declare module '@hambaft\/workers\/schema-builder'/);
    assert.match(types,/export type Infer/);
    assert.match(types,/nullable\(\)/);
  } finally { await rm(tmp,{recursive:true,force:true}); }
});

test('scoped secret CLI sends values only in request bodies and requires confirmation for deletion and migration',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'hambaft-secret-test-')), file=path.join(tmp,'secret');
  const id='12345678-1234-4234-8234-123456789abc', requests=[];
  const server=createServer(async(req,res)=>{
    let raw=''; for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,method:req.method,body:raw ? JSON.parse(raw) : undefined});
    res.setHeader('content-type','application/json'); res.end('{"ok":true}');
  });
  try {
    await writeFile(file,'private-token',{mode:0o600});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const run=(...args)=>promisify(execFile)(process.execPath,[cli,'env',...args],{env:{...process.env,
      HAMBAFT_URL:'http://127.0.0.1:'+server.address().port,HAMBAFT_WORKSPACE_ID:id,HAMBAFT_ACCESS_TOKEN:'test'}});
    const result=await run('set','--id',id,'--project','--name','apiKey','--value-file',file);
    assert.ok(!result.stdout.includes('private-token'));
    assert.deepEqual(requests[0],{url:'/agent-api/w/'+id+'/workers/secret-scopes/project/'+id+'/apiKey',
      method:'PUT',body:{value:'private-token'}});
    await run('list','--id',id);
    assert.equal(requests[1].method,'GET');
    await assert.rejects(run('delete','--id',id,'--name','apiKey'));
    await assert.rejects(run('migrate','--id',id));
    await run('delete','--id',id,'--name','apiKey','--confirm');
    await run('migrate','--id',id,'--confirm');
    assert.equal(requests[2].method,'DELETE');
    assert.ok(requests[3].url.endsWith('/migrate'));
    assert.deepEqual(requests[3].body,{confirm:true});
  } finally { server.close(); await rm(tmp,{recursive:true,force:true}); }
});
