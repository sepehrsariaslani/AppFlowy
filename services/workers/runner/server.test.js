import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const sandbox=fileURLToPath(new URL('./sandbox.js',import.meta.url));
const server=fileURLToPath(new URL('./server.js',import.meta.url));
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
const require=createRequire(import.meta.url);
let installed=true;
try { require.resolve('esbuild'); } catch { installed=false; }

test('verification runner authenticates, isolates broker access and bounds execution', {timeout:90000,skip:!installed},async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'hambaft-runner-test-'));
  const listener=createServer();
  await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  let child, stderr='';
  try {
    // This controlled shim exercises the runner protocol without requiring Docker or gVisor.
    const docker=path.join(dir,'docker');
    await writeFile(docker,'#!/bin/sh\nif [ "$1" = "run" ]; then exec '+quote(process.execPath)+' '+quote(sandbox)+'; fi\nexit 0\n');
    await chmod(docker,0o700);
    const secret='s'.repeat(40);
    child=spawn(process.execPath,[server],{env:{...process.env,PATH:dir+path.delimiter+process.env.PATH,
      WORKER_RUNNER_PORT:String(port),WORKER_RUNNER_HOST:'127.0.0.1',WORKER_RUNNER_SECRET:secret,
      WORKER_SANDBOX_IMAGE:'test@sha256:'+'a'.repeat(64),WORKER_BROKER_URL:'http://127.0.0.1:1'},
      stdio:['ignore','ignore','pipe']});
    child.stderr.on('data',chunk=>{stderr+=chunk;});
    const url='http://127.0.0.1:'+port;
    let ready=false;
    for (let i=0;i<300;i++) {
      try { if ((await fetch(url)).status===401) {ready=true; break;} } catch {}
      await delay(50);
    }
    assert.ok(ready,stderr);
    const request={method:'POST',url:'https://example.com',query:{},headers:{},rawBody:'body'};
    const send=(bundle,overrides={})=>fetch(url+'/verify',{method:'POST',
      headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
      body:JSON.stringify({bundle,request,secrets:{key:'private'},...overrides})});
    assert.equal((await fetch(url+'/verify',{method:'POST'})).status,401);
    const ok=await send("export function verify(r,c) { return {status:200,body:r.rawBody,deliver:c.secrets.key==='private'}; }");
    assert.equal(ok.status,200);
    assert.deepEqual(await ok.json(),{result:{status:200,body:'body',deliver:true}});
    assert.equal((await send("export function verify() { throw new Error('failed'); }")).status,422);
    assert.equal((await send("export function verify() { return globalThis.__hambaftWorkerBridge('write',{}); }")).status,503);
    assert.equal((await send("export function verify() { while (true) {} }")).status,422);
  } finally {
    if (child && child.exitCode===null) {
      const exited=new Promise(resolve=>child.once('exit',resolve));
      child.kill('SIGTERM'); await exited;
    }
    await rm(dir,{recursive:true,force:true});
  }
});
