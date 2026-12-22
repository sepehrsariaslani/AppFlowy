import { createServer } from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { originOf, requestPublic, resolvePublic } from './network.js';

const env=process.env, image=env.AGENT_BROWSER_IMAGE, secret=env.AGENTS_BROWSER_RUNNER_SECRET;
const dockerHost=env.AGENT_BROWSER_DOCKER_HOST;
if (!/^(?:[-a-zA-Z0-9._/:]+@)?sha256:[a-f0-9]{64}$/.test(image ?? '') || !secret || secret.length<32 ||
    !/^unix:\/\/\/[a-zA-Z0-9_./-]+$/.test(dockerHost ?? ''))
  throw new Error('A digest-pinned browser image, private Docker socket and runner secret are required');
const execute=promisify(execFile);
const dockerEnv={PATH:env.PATH,HOME:env.HOME,DOCKER_HOST:dockerHost};
const runtimes=await execute('docker',['info','--format','{{json .Runtimes}}'],{env:dockerEnv,timeout:15000});
if (!JSON.parse(runtimes.stdout).runsc) throw new Error('The private engine must provide runsc');
await execute('docker',['image','inspect',image,'--format','{{.Id}}'],{env:dockerEnv,timeout:15000});
const sessions=new Map(), lifetime=10*60*1000;
const allowed=(value)=>{
  const a=Buffer.from(value ?? ''), b=Buffer.from('Bearer '+secret);
  return a.length===b.length && timingSafeEqual(a,b);
};
function docker(args) {
  return spawn('docker',args,{stdio:['pipe','pipe','pipe'],
    env:{PATH:env.PATH,HOME:env.HOME,DOCKER_HOST:dockerHost}});
}
function remove(name) {
  const child=docker(['rm','-f',name]);
  child.on('error',()=>{}); child.stdout.resume(); child.stderr.resume();
}
function close(s) {
  if (s.closed) return;
  s.closed=true; clearTimeout(s.expiry); sessions.delete(s.id);
  for (const p of s.pending.values()) { clearTimeout(p.timer); p.reject(new Error('session_closed')); }
  s.pending.clear(); s.child.stdin.destroy(); s.child.kill('SIGKILL'); remove(s.name);
}
async function readJson(req) {
  let size=0; const chunks=[];
  for await (const chunk of req) {
    if ((size+=chunk.length)>4*1024*1024) throw new Error('invalid_body');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
function write(s,value) {
  if (s.closed || !s.child.stdin.writable) throw new Error('session_closed');
  s.child.stdin.write(JSON.stringify(value)+'\n');
}
async function start(input) {
  if (sessions.size>=8 || !['login','agent'].includes(input.mode) || !Array.isArray(input.origins) ||
      !input.origins.length || input.origins.length>8) throw new Error('invalid_session');
  const site=originOf(input.site), origins=[...new Set(input.origins.map(originOf))];
  if (!origins.includes(site)) throw new Error('site_denied');
  await Promise.all(origins.map(origin=>resolvePublic(new URL(origin).hostname)));
  if (sessions.size>=8) throw new Error('capacity');
  const id=randomUUID(), name='hambaft-browser-'+id;
  const child=docker(['run','--rm','--pull=never','-i','--name',name,'--runtime=runsc','--network=none',
    '--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--log-driver=none',
    '--pids-limit=512','--memory=1536m','--memory-swap=1536m','--cpus=2','--user=65532:65532',
    '--tmpfs=/tmp:rw,nosuid,size=512m','--tmpfs=/dev/shm:rw,nosuid,size=256m',image]);
  const s={id,name,child,mode:input.mode,origins,pending:new Map(),sequence:0,networkCalls:0,
    networkBytes:0,inFlight:0,closed:false};
  sessions.set(id,s);
  s.expiry=setTimeout(()=>close(s),lifetime); s.expiry.unref();
  let buffer=Buffer.alloc(0), received=0, readyResolve,readyReject;
  const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});
  const timer=setTimeout(()=>{readyReject(new Error('sandbox_timeout'));close(s);},25000);
  child.on('error',()=>{readyReject(new Error('sandbox_unavailable'));close(s);});
  child.on('exit',()=>{readyReject(new Error('sandbox_unavailable'));close(s);});
  child.stderr.on('data',()=>{}); // Never log browser output, which may contain secrets.
  async function frame(message) {
    if (s.closed) return;
    if (message.type==='ready') { readyResolve(); return; }
    if (message.type==='request') {
      if (!Number.isSafeInteger(message.id) || ++s.networkCalls>1000 || s.inFlight>=16) { close(s); return; }
      s.inFlight++;
      try {
        const result=await requestPublic(message,s.origins);
        if ((s.networkBytes+=result.body.length)>32*1024*1024) throw new Error();
        write(s,{type:'network',id:message.id,result});
      } catch { if (!s.closed) write(s,{type:'network',id:message.id,error:true}); }
      finally { s.inFlight--; }
      return;
    }
    const p=s.pending.get(message.id);
    if (!p) return;
    s.pending.delete(message.id); clearTimeout(p.timer);
    message.type==='result' ? p.resolve(message.result) : p.reject(new Error('browser_failed'));
  }
  child.stdout.on('data',chunk=>{
    if (s.closed) return;
    if ((received+=chunk.length)>128*1024*1024) { close(s); return; }
    buffer=Buffer.concat([buffer,chunk]);
    if (buffer.length>12*1024*1024) { close(s); return; }
    let end;
    while ((end=buffer.indexOf(10))>=0) {
      const line=buffer.subarray(0,end).toString(); buffer=buffer.subarray(end+1);
      try { void frame(JSON.parse(line)).catch(()=>close(s)); } catch { close(s); }
    }
  });
  child.stdin.on('error',()=>close(s));
  try {
    write(s,{type:'init',site,origins,mode:input.mode,...(input.state ? {state:input.state} : {})});
    await ready; return s;
  } catch(e) { close(s); throw e; } finally { clearTimeout(timer); }
}
async function command(s,type,extra={}) {
  if (s.pending.size>=1) throw new Error('session_busy');
  const id=++s.sequence;
  return await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{s.pending.delete(id);reject(new Error('browser_timeout'));close(s);},25000);
    s.pending.set(id,{resolve,reject,timer});
    try { write(s,{...extra,type,id}); }
    catch (e) { clearTimeout(timer);s.pending.delete(id);reject(e); }
  });
}
function validateInput(input) {
  if (!['click','text','key'].includes(input.type)) throw new Error();
  if (input.type==='click' && (!Number.isInteger(input.x) || !Number.isInteger(input.y) ||
      input.x<0 || input.y<0 || input.x>=1280 || input.y>=800)) throw new Error();
  if (input.type!=='click' && (typeof input.text!=='string' || input.text.length>2000)) throw new Error();
  if (input.type==='key' && !['Enter','Tab','Backspace','Escape','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(input.text)) throw new Error();
  return {typeOf:input.type,...(input.type==='click' ? {x:input.x,y:input.y} : {text:input.text})};
}
createServer(async(req,res)=>{
  const reply=(status,value)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
    res.end(JSON.stringify(value));
  };
  if (!allowed(req.headers.authorization)) return reply(401,{error:'unauthorized'});
  try {
    if (req.url==='/health' && req.method==='GET') return reply(200,{status:'ok'});
    const path=new URL(req.url,'http://localhost').pathname.split('/').filter(Boolean);
    if (path[0]!=='sessions') return reply(404,{error:'not_found'});
    if (path.length===1 && req.method==='POST') {
      const s=await start(await readJson(req)); return reply(201,{id:s.id});
    }
    const s=sessions.get(path[1]);
    if (!s || s.closed) return reply(404,{error:'not_found'});
    if (path.length===2 && req.method==='DELETE') { close(s); return reply(200,{ok:true}); }
    if (path.length!==3) return reply(404,{error:'not_found'});
    const action=path[2];
    if (action==='frame' && req.method==='GET' && s.mode==='login') return reply(200,await command(s,'frame'));
    if (action==='state' && req.method==='POST' && s.mode==='login') return reply(200,await command(s,'state'));
    if (action==='checkpoint' && req.method==='POST' && s.mode==='agent') return reply(200,await command(s,'checkpoint'));
    if (action==='input' && req.method==='POST' && s.mode==='login')
      return reply(200,await command(s,'input',validateInput(await readJson(req))));
    if (action==='action' && req.method==='POST' && s.mode==='agent') {
      const input=await readJson(req);
      if (!['open','read','click','fill','press'].includes(input.action) || typeof input.target!=='string' ||
          input.target.length>2048 || typeof input.text!=='string' || input.text.length>4000) throw new Error();
      return reply(200,await command(s,'action',{action:input.action,target:input.target,text:input.text}));
    }
    return reply(404,{error:'not_found'});
  } catch { return reply(503,{error:'browser_unavailable'}); }
}).listen(Number(env.PORT ?? 8042),env.AGENT_BROWSER_HOST ?? '127.0.0.1');
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{ for (const s of sessions.values()) close(s); process.exit(0); });
