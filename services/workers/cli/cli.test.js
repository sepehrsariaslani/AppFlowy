import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cliText } from './messages.js';

const cli=fileURLToPath(new URL('./index.js',import.meta.url));
test('CLI messages support Persian and English',()=>{
  assert.notEqual(cliText('worker_conflict','fa-IR'),cliText('worker_conflict','en-US'));
  assert.equal(cliText('unknown','fa'),cliText('unavailable','fa'));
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
