#!/usr/bin/env node
// Local, dependency-free connector for a personal self-hosted Hambaft VM.
import { createServer } from 'node:http';
import { createCipheriv, createDecipheriv, createPublicKey, randomBytes, randomUUID, scryptSync, timingSafeEqual, verify, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { pathToFileURL } from 'node:url';

const issuer='https://auth.openai.com', resource='https://api.openai.com/v1';
const scopes='openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const required=['offline_access','resource.invoke','chatgpt.tokens.use.direct'];
// Replaced by the Hambaft server when it serves the connector.
const assignedVmHostId='__HAMBAFT_VM_HOST_ID__';
const fa={
  'Passphrase must contain 12–256 characters.':'عبارت عبور باید ۱۲ تا ۲۵۶ نویسه داشته باشد.',
  'Invalid profile.':'نمایه معتبر نیست.',
  'Invalid identity token.':'توکن هویت معتبر نیست.',
  'Unsupported identity signature.':'امضای هویت پشتیبانی نمی‌شود.',
  'Identity signing key not found.':'کلید امضای هویت پیدا نشد.',
  'Invalid identity signature.':'امضای هویت معتبر نیست.',
  'Identity claims were not validated.':'اطلاعات هویت تأیید نشد.',
  'Download the connector from your Hambaft instance.':'رابط اتصال را از هم‌بافت خود دانلود کنید.',
  'Run this connector in an interactive terminal.':'این رابط را در پایانهٔ تعاملی اجرا کنید.',
  'Cancelled.':'لغو شد.',
  'Invalid callback.':'پاسخ بازگشت معتبر نیست.',
  'Authorization declined. Return to the terminal.':'مجوز داده نشد. به پایانه برگردید.',
  'Authorization declined.':'مجوز داده نشد.',
  'Invalid client registration.':'ثبت کلاینت معتبر نیست.',
  'Authorization received. You can close this tab and return to the terminal.':'مجوز دریافت شد. می‌توانید این برگه را ببندید و به پایانه برگردید.',
  'Open this URL in your browser and approve ChatGPT plan usage:':'این نشانی را در مرورگر باز کنید و استفاده از اشتراک ChatGPT را تأیید کنید.',
  'Authorization timed out.':'زمان دریافت مجوز به پایان رسید.',
  'ChatGPT token exchange failed.':'تبادل توکن ChatGPT ناموفق بود.',
  'ChatGPT plan usage was not granted.':'مجوز استفاده از اشتراک ChatGPT داده نشد.',
  'Cannot load identity configuration.':'تنظیمات هویت دریافت نشد.',
  'Invalid identity configuration.':'تنظیمات هویت معتبر نیست.',
  'Cannot load identity keys.':'کلیدهای هویت دریافت نشد.',
  'The selected account does not match the saved profile.':'حساب انتخاب‌شده با نمایهٔ ذخیره‌شده مطابقت ندارد.',
  'The profile belongs to a different Hambaft instance.':'این نمایه متعلق به هم‌بافت دیگری است.',
  'Profile passphrase: ':'عبارت عبور نمایه ',
  'New file passphrase (at least 12 characters): ':'عبارت عبور فایل تازه، دست‌کم ۱۲ نویسه ',
  'Confirm passphrase: ':'تکرار عبارت عبور ',
  'Passphrases do not match.':'عبارت‌های عبور یکسان نیستند.',
  'Encrypted file saved to ':'فایل رمزگذاری‌شده ذخیره شد در ',
  'Import it in Hambaft Connections. After a successful import, remove the local file securely.':'آن را در بخش اتصال‌های هم‌بافت وارد کنید. پس از ورود موفق، فایل محلی را به‌صورت امن پاک کنید.',
  'Usage: node hambaft-chatgpt-connect.mjs [--profile encrypted-file]':'روش اجرا  node hambaft-chatgpt-connect.mjs [--profile encrypted-file]'
};
export function translate(message,locale=process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale) {
  return /^fa(?:[_\-.]|$)/i.test(locale) ? (fa[message] ?? message) : message;
}
const t=translate;
const random=()=>randomBytes(32).toString('base64url');
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length && timingSafeEqual(x,y);};
const derive=(pass,salt)=>scryptSync(pass,salt,32,{N:65536,r:8,p:1,maxmem:128*1024*1024});

export function sealCredential(data, pass) {
  if (pass.length<12 || pass.length>256) throw new Error('Passphrase must contain 12–256 characters.');
  const salt=randomBytes(16),iv=randomBytes(12),key=derive(pass,salt);
  try {
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    const ciphertext=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
    return {version:1,salt:salt.toString('base64'),iv:iv.toString('base64'),
      tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
  } finally { key.fill(0); }
}

function openCredential(envelope,pass) {
  const salt=Buffer.from(envelope.salt,'base64'),iv=Buffer.from(envelope.iv,'base64');
  if (envelope.version!==1 || salt.length!==16 || iv.length!==12) throw new Error('Invalid profile.');
  const key=derive(pass,salt);
  try {
    const decipher=createDecipheriv('aes-256-gcm',key,iv);
    decipher.setAuthTag(Buffer.from(envelope.tag,'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,'base64')),decipher.final()]).toString());
  } finally { key.fill(0); }
}

export function verifyIdentity(token,clientId,nonce,jwks,now=Date.now()) {
  const parts=String(token).split('.');
  if (parts.length!==3) throw new Error('Invalid identity token.');
  const header=JSON.parse(Buffer.from(parts[0],'base64url')),claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  if (!['RS256','ES256'].includes(header.alg) || !header.kid) throw new Error('Unsupported identity signature.');
  const jwk=jwks.keys?.find(k=>k.kid===header.kid && (!k.use || k.use==='sig') && (!k.alg || k.alg===header.alg));
  if (!jwk || (header.alg==='RS256' && jwk.kty!=='RSA') ||
      (header.alg==='ES256' && (jwk.kty!=='EC' || jwk.crv!=='P-256'))) throw new Error('Identity signing key not found.');
  const key=createPublicKey({key:jwk,format:'jwk'});
  const options=header.alg==='ES256' ? {key,dsaEncoding:'ieee-p1363'} : key;
  if (!verify('sha256',Buffer.from(parts[0]+'.'+parts[1]),options,Buffer.from(parts[2],'base64url'))) throw new Error('Invalid identity signature.');
  const aud=Array.isArray(claims.aud) ? claims.aud : [claims.aud], seconds=Math.floor(now/1000);
  if (claims.iss!==issuer || !aud.includes(clientId) || (aud.length>1 && claims.azp!==clientId) ||
      !Number.isInteger(claims.exp) || claims.exp<=seconds || !Number.isInteger(claims.iat) || claims.iat>seconds+60 ||
      !claims.sub || !same(claims.nonce,nonce)) throw new Error('Identity claims were not validated.');
  return claims;
}

function hostId() {
  if (!/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assignedVmHostId)) {
    throw new Error('Download the connector from your Hambaft instance.');
  }
  return assignedVmHostId;
}

function password(prompt) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run this connector in an interactive terminal.');
  process.stdout.write(prompt);
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((resolve,reject)=>{
    let value='';
    const finish=(error)=>{
      process.stdin.off('keypress',onKey); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const onKey=(s,key)=>{
      if (key?.ctrl && key.name==='c') return finish(new Error('Cancelled.'));
      if (key?.name==='return' || key?.name==='enter') return finish();
      if (key?.name==='backspace') { value=Array.from(value).slice(0,-1).join(''); return; }
      if (!key?.ctrl && !key?.meta && s && value.length<256) value+=s;
    };
    process.stdin.on('keypress',onKey);
  });
}

async function authorize(previous,localHost) {
  const state=random(),nonce=random(),verifier=randomBytes(64).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  let redirect,resolveCode,rejectCode;
  const callback=new Promise((res,rej)=>{resolveCode=res;rejectCode=rej;});
  const server=createServer((req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1');
    const reply=(status,message)=>{res.writeHead(status,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'});res.end(message);};
    if (req.method!=='GET' || u.pathname!=='/auth/callback' || !same(u.searchParams.get('state'),state)) return reply(400,t('Invalid callback.'));
    const code=u.searchParams.get('code'),returned=u.searchParams.get('client_id');
    if (u.searchParams.has('error') || !code) { reply(400,t('Authorization declined. Return to the terminal.')); rejectCode(new Error('Authorization declined.')); return; }
    const clientId=previous?.clientId || returned;
    if (!clientId || clientId==='dynamic_agent_client' || (previous?.clientId && returned && returned!==previous.clientId)) {
      reply(400,t('Invalid client registration.')); rejectCode(new Error('Invalid client registration.')); return;
    }
    reply(200,t('Authorization received. You can close this tab and return to the terminal.'));
    resolveCode({code,clientId});
  });
  const listen=port=>new Promise((res,rej)=>{
    server.once('error',rej);server.listen(port,'127.0.0.1',()=>{server.off('error',rej);res();});
  });
  try { await listen(1455); } catch (e) { if (e.code!=='EADDRINUSE') throw e; await listen(0); }
  redirect='http://127.0.0.1:'+server.address().port+'/auth/callback';
  const params=new URLSearchParams({response_type:'code',client_id:previous?.clientId || 'dynamic_agent_client',
    redirect_uri:redirect,scope:scopes,resource,ext_agent_host_id:localHost,
    code_challenge:challenge,code_challenge_method:'S256',state,nonce});
  if (!previous?.clientId) params.set('agent_name_hint','Hambaft');
  else {
    // The URL is displayed in the terminal for the user to open.
    // Keep ID tokens out of terminal output and browser history.
    if (previous.email) params.set('login_hint',previous.email);
  }
  process.stdout.write(t('Open this URL in your browser and approve ChatGPT plan usage:')+'\n'+issuer+'/api/accounts/authorize?'+params+'\n');
  const timer=setTimeout(()=>rejectCode(new Error('Authorization timed out.')),600000);
  let result;
  try { result=await callback; } finally { clearTimeout(timer); server.close(); }
  const response=await fetch(issuer+'/api/accounts/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'authorization_code',client_id:result.clientId,code:result.code,
      code_verifier:verifier,redirect_uri:redirect,resource})});
  if (!response.ok) throw new Error('ChatGPT token exchange failed.');
  const tokens=await response.json(),granted=new Set(String(tokens.scope ?? '').split(/\s+/));
  if (!tokens.access_token || !tokens.refresh_token || !tokens.id_token || !required.every(s=>granted.has(s))) throw new Error('ChatGPT plan usage was not granted.');
  const discovery=await fetch(issuer+'/.well-known/openid-configuration',{redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!discovery.ok) throw new Error('Cannot load identity configuration.');
  const metadata=await discovery.json(),url=new URL(metadata.jwks_uri);
  if (metadata.issuer!==issuer || url.origin!==issuer || url.protocol!=='https:') throw new Error('Invalid identity configuration.');
  const keys=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!keys.ok) throw new Error('Cannot load identity keys.');
  const claims=verifyIdentity(tokens.id_token,result.clientId,nonce,await keys.json());
  if (previous?.subject && previous.subject!==claims.sub) throw new Error('The selected account does not match the saved profile.');
  return {clientId:result.clientId,hostId:localHost,nonce,subject:claims.sub,email:claims.email,
    idToken:tokens.id_token,refreshToken:tokens.refresh_token,scope:tokens.scope};
}

async function main() {
  const localHost=hostId();
  let previous;
  if (process.argv[2]==='--profile' && process.argv[3]) {
    const envelope=JSON.parse(await readFile(resolve(process.argv[3]),'utf8'));
    previous=openCredential(envelope,await password(t('Profile passphrase: ')));
    if (previous.hostId!==localHost) throw new Error('The profile belongs to a different Hambaft instance.');
  } else if (process.argv.length>2) throw new Error('Usage: node hambaft-chatgpt-connect.mjs [--profile encrypted-file]');
  const data=await authorize(previous,localHost);
  const pass=await password(t('New file passphrase (at least 12 characters): '));
  if (pass!==await password(t('Confirm passphrase: '))) throw new Error('Passphrases do not match.');
  const file=resolve('hambaft-chatgpt-'+randomUUID()+'.json');
  await writeFile(file,JSON.stringify(sealCredential(data,pass)),{flag:'wx',mode:0o600});
  process.stdout.write(t('Encrypted file saved to ')+file+'\n'+t('Import it in Hambaft Connections. After a successful import, remove the local file securely.')+'\n');
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{process.stderr.write(t(error.message)+'\n');process.exitCode=1;});
}
