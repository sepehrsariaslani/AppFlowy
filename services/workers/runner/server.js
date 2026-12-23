import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { isName, validatePackage } from '../sdk/contract.js';

const env = process.env;
const image = env.WORKER_SANDBOX_IMAGE;
const secret = env.WORKER_RUNNER_SECRET;
if (!/^[-a-zA-Z0-9._/:]+@sha256:[a-f0-9]{64}$/.test(image ?? '') || !secret || secret.length < 32)
  throw new Error('A digest-pinned sandbox image and runner secret are required');
const broker = new URL(env.WORKER_BROKER_URL ?? 'https://invalid.invalid');
if (broker.protocol !== 'https:' && !(broker.protocol === 'http:' && ['127.0.0.1','localhost'].includes(broker.hostname)))
  throw new Error('The broker must use HTTPS or loopback HTTP');
if (broker.username || broker.password || broker.search || broker.hash || broker.hostname === 'invalid.invalid')
  throw new Error('A fixed broker URL is required');

function authorized(value) {
  const a = Buffer.from(value ?? ''), b = Buffer.from('Bearer ' + secret);
  return a.length === b.length && timingSafeEqual(a,b);
}
async function readJson(req, limit = 3 * 1024 * 1024) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > limit) throw new Error('too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
function command(args) {
  return spawn('docker', args, { stdio:['pipe','pipe','pipe'], env:{ PATH:env.PATH, HOME:env.HOME } });
}
function remove(name) {
  const child = command(['rm','-f',name]);
  child.on('error', () => {}); child.stdout.resume(); child.stderr.resume();
}
async function sandbox(message, brokerToken, timeout=45000) {
  const name = 'hambaft-worker-' + randomUUID();
  const child = command(['run','--rm','--pull=never','-i','--name',name,'--runtime=runsc','--network=none',
    '--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=64',
    '--memory=256m','--memory-swap=256m','--cpus=1','--user=65532:65532',
    '--tmpfs=/tmp:rw,noexec,nosuid,size=32m',image]);
  return await new Promise((resolve,reject) => {
    let done = false, verificationStarted=false, calls = 0, bytes = 0, inFlight = 0, responseBytes = 0, buffer = Buffer.alloc(0);
    const finish = (error,result) => {
      if (done) return;
      done = true; clearTimeout(timer); child.stdin.destroy(); child.kill('SIGKILL'); remove(name);
      error ? reject(error instanceof Error ? error : new Error(typeof error==='string' ? error : 'sandbox_failed')) : resolve(result);
    };
    const timer = setTimeout(() => finish(verificationStarted ? 'worker_timeout' : 'sandbox_timeout'), timeout);
    child.on('error', () => finish('sandbox_unavailable'));
    child.on('exit', () => finish(true));
    child.stdin.on('error', () => finish(true));
    child.stderr.on('data', chunk => { if ((bytes += chunk.length) > 65536) finish(true); });
    async function frameReceived(line) {
      if (done) return;
      let frame;
      try { frame = JSON.parse(line); } catch { return finish(true); }
      if (frame.type==='ready' && message.mode==='verify' && !verificationStarted) {
        verificationStarted=true; return;
      }
      if (frame.type === 'result') return finish(false,frame.result);
      if (frame.type === 'failure') {
        if (frame.reason!=='build') return finish('worker_failure');
        return finish(Object.assign(new Error('worker_build_failed'),{diagnostic:frame.diagnostic}));
      }
      if (frame.type !== 'call' || !brokerToken || ++calls > 200 || ++inFlight > 8 ||
          !Number.isSafeInteger(frame.id) || typeof frame.method !== 'string') return finish(true);
      let reply;
      try {
        const response = await fetch(broker, { method:'POST', redirect:'error',
          headers:{ authorization:'Bearer ' + brokerToken, 'content-type':'application/json' },
          body:JSON.stringify({ method:frame.method, args:frame.args }), signal:AbortSignal.timeout(20000) });
        let length=0; const chunks=[];
        if (response.body) for await (const chunk of response.body) {
          if ((length += chunk.length)>1024*1024 || (responseBytes += chunk.length)>8*1024*1024) throw new Error();
          chunks.push(Buffer.from(chunk));
        }
        if (!response.ok) throw new Error();
        reply = { id:frame.id,result:JSON.parse(Buffer.concat(chunks).toString()) };
      } catch { reply = { id:frame.id,error:true }; }
      finally { inFlight--; }
      if (!done) child.stdin.write(JSON.stringify(reply) + '\n');
    }
    child.stdout.on('data', chunk => {
      if (done) return;
      // Bound the buffer even when a sandbox never sends a newline.
      if ((bytes += chunk.length)>3*1024*1024) return finish(true);
      buffer=Buffer.concat([buffer,chunk]);
      let end;
      while ((end=buffer.indexOf(10))>=0) {
        const line=buffer.subarray(0,end).toString('utf8');
        buffer=buffer.subarray(end+1);
        void frameReceived(line);
      }
    });
    child.stdin.write(JSON.stringify(message) + '\n');
  });
}
let active = 0;
createServer(async (req,res) => {
  const reply = (status,value) => {
    res.writeHead(status, { 'content-type':'application/json', 'cache-control':'no-store' });
    res.end(JSON.stringify(value));
  };
  if (!authorized(req.headers.authorization)) return reply(401,{ error:'unauthorized' });
  if (req.method !== 'POST' || !['/build','/execute','/verify'].includes(req.url)) return reply(404,{ error:'not_found' });
  if (active >= 4) return reply(503,{ error:'busy' });
  active++;
  try {
    const data = await readJson(req);
    if (req.url === '/build') {
      const pkg = validatePackage(data);
      try { return reply(200,await sandbox({ mode:'build', package:pkg })); }
      catch (error) {
        if (error.message==='worker_build_failed') return reply(422,{error:'worker_build_failed',diagnostic:error.diagnostic});
        throw error;
      }
    }
    if (req.url==='/verify') {
      const request=data.request, secrets=data.secrets;
      const record=value=>value && typeof value==='object' && !Array.isArray(value);
      if (typeof data.bundle!=='string' || Buffer.byteLength(data.bundle)>2*1024*1024 ||
          !record(request) || !['GET','HEAD','POST'].includes(request.method) ||
          typeof request.url!=='string' || request.url.length>8192 || typeof request.rawBody!=='string' ||
          Buffer.byteLength(request.rawBody)>96*1024 || !record(request.headers) || !record(request.query) ||
          !record(secrets) || Object.keys(secrets).length>20 ||
          Object.entries(secrets).some(([key,value])=>!isName(key) || typeof value!=='string' || value.length>16000))
        throw new Error();
      try { return reply(200,{result:await sandbox({mode:'verify',bundle:data.bundle,request,secrets,handshake:true},undefined,4000)}); }
      catch (error) {
        return ['worker_failure','worker_timeout'].includes(error.message) ? reply(422,{error:'verification_failed'}) :
          reply(503,{error:'verification_unavailable'});
      }
    }
    if (typeof data.bundle !== 'string' || Buffer.byteLength(data.bundle) > 2 * 1024 * 1024 ||
        typeof data.brokerToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.brokerToken)) throw new Error();
    return reply(200,{ result:await sandbox({ mode:'execute', bundle:data.bundle, input:data.input, kind:data.kind,
      state:data.state ?? null },data.brokerToken) });
  } catch { return reply(502,{ error:'sandbox_failed' }); }
  finally { active--; }
}).listen(Number(env.WORKER_RUNNER_PORT ?? 8040),env.WORKER_RUNNER_HOST ?? '127.0.0.1');
