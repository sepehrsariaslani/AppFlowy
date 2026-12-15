import { createServer } from 'node:http';
import { hash, random, equal, Problem } from './security.js';
import { makeGmailStore } from './codex-gmail-store.js';

const scope='openid email https://www.googleapis.com/auth/gmail.modify';
const tokenUrl='https://oauth2.googleapis.com/token';
export function makeCodexGmailOAuth({store=makeGmailStore(),fetchImpl=fetch,port=Number(process.env.CODEX_GMAIL_PORT ?? 47831)}={}) {
  let pending, status='idle';
  async function tokenRequest(client,params) {
    const response=await fetchImpl(tokenUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,client_id:client.id,client_secret:client.secret})});
    if (!response.ok) throw new Problem(401,'provider_reconnect');
    const data=await response.json();
    if (!data.access_token) throw new Problem(401,'provider_reconnect');
    return data;
  }
  async function begin() {
    if (pending) throw new Problem(409,'authorization_in_progress');
    const client=await store.client(), state=random(), verifier=random();
    const server=createServer();
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
    const redirect='http://127.0.0.1:'+server.address().port+'/';
    let complete;
    const completion=new Promise(resolve=>{complete=resolve;});
    const finish=result=>{
      clearTimeout(timer); pending=undefined; status=result; server.close(); complete(result);
    };
    const timer=setTimeout(()=>finish('expired'),600000); timer.unref();
    pending={server,finish}; status='pending';
    server.on('request',async(req,res)=>{
      const u=new URL(req.url,'http://127.0.0.1');
      const reply=(code,message)=>{res.writeHead(code,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'});res.end(message);};
      if (req.method!=='GET' || u.pathname!=='/' || !equal(u.searchParams.get('state'),state)) return reply(400,'درخواست معتبر نیست.');
      // Consume the state before exchanging the authorization code.
      clearTimeout(timer);
      server.removeAllListeners('request');
      server.on('request',(_req,r)=>{r.writeHead(409);r.end();});
      try {
        const code=u.searchParams.get('code');
        if (!code) throw new Problem(400,'authorization_denied');
        const tokens=await tokenRequest(client,{grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:redirect});
        if (!tokens.refresh_token || !String(tokens.scope ?? '').split(/\s+/).includes('https://www.googleapis.com/auth/gmail.modify')) throw new Problem(403,'provider_reconnect');
        const response=await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'error',signal:AbortSignal.timeout(20000),headers:{authorization:'Bearer '+tokens.access_token}});
        if (!response.ok) throw new Problem(401,'provider_reconnect');
        const me=await response.json();
        if (!/^[a-zA-Z0-9_-]{1,200}$/.test(me.sub ?? '') || !me.email || me.email_verified!==true) throw new Problem(401,'provider_reconnect');
        await store.locked(async()=>{
          const accounts=await store.read();
          const account={id:me.sub,email:me.email,tokens:{...tokens,expiresAt:Date.now()+Number(tokens.expires_in ?? 3600)*1000}};
          await store.write([...accounts.filter(a=>a.id!==me.sub),account]);
        });
        reply(200,'حساب Gmail متصل شد. می‌توانید این برگه را ببندید.'); finish('connected');
      } catch { reply(400,'اتصال کامل نشد. دوباره از Codex تلاش کنید.'); finish('failed'); }
    });
    const params=new URLSearchParams({client_id:client.id,redirect_uri:redirect,response_type:'code',scope,state,
      code_challenge:Buffer.from(hash(verifier),'hex').toString('base64url'),code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account'});
    return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params,completion};
  }
  async function credentials(_p,id) {
    return await store.locked(async()=>{
      const accounts=await store.read(), account=accounts.find(a=>a.id===id || a.email.toLowerCase()===String(id).toLowerCase());
      if (!account) throw new Problem(404,'connection_missing');
      if (account.tokens.expiresAt<Date.now()+60000) {
        if (!account.tokens.refresh_token) throw new Problem(401,'provider_reconnect');
        const next=await tokenRequest(await store.client(),{grant_type:'refresh_token',refresh_token:account.tokens.refresh_token});
        account.tokens={...account.tokens,...next,refresh_token:next.refresh_token ?? account.tokens.refresh_token,expiresAt:Date.now()+Number(next.expires_in ?? 3600)*1000};
        await store.write(accounts);
      }
      return {provider:'google-mail',token:account.tokens.access_token};
    });
  }
  async function accounts() {return (await store.read()).map(({id,email})=>({id,email}));}
  async function disconnect(id) {
    return await store.locked(async()=>{
      const accounts=await store.read(), account=accounts.find(a=>a.id===id || a.email.toLowerCase()===String(id).toLowerCase());
      if (!account) throw new Problem(404,'connection_missing');
      let revoked=false;
      try {
        const response=await fetchImpl('https://oauth2.googleapis.com/revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
          headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:account.tokens.refresh_token ?? account.tokens.access_token})});
        revoked=response.ok;
      } catch {}
      await store.write(accounts.filter(a=>a.id!==account.id));
      return {removed:true,revoked};
    });
  }
  function close() {if (pending) pending.finish('cancelled');}
  async function configuration() {
    try {await store.client(); return {configured:true};}
    catch(e) {return {configured:false,reason:e instanceof Problem ? e.code : 'invalid_google_client'};}
  }
  return {begin,credentials,accounts,disconnect,configuration,status:()=>status,close};
}
