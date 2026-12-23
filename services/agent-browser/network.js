import { lookup } from 'node:dns/promises';
import https from 'node:https';
import ipaddr from 'ipaddr.js';

export function originOf(value) {
  const url=new URL(value);
  if (url.protocol!=='https:' || url.username || url.password || url.port || !url.hostname.includes('.') ||
      /^\[|^\d+(?:\.\d+){3}$/.test(url.hostname)) throw new Error('site_denied');
  return url.origin;
}
export function publicAddress(address) {
  try {
    let parsed=ipaddr.parse(address);
    if (parsed.kind()==='ipv6' && parsed.isIPv4MappedAddress()) parsed=parsed.toIPv4Address();
    return parsed.range()==='unicast';
  } catch { return false; }
}
async function publicAddresses(host,resolve) {
  const addresses=await resolve(host,{all:true,verbatim:true});
  if (!addresses.length || addresses.some(a=>!publicAddress(a.address))) throw new Error('site_denied');
  const valid=[...new Map([...addresses.filter(a=>a.family===4),...addresses.filter(a=>a.family===6)]
    .map(a=>[a.address,a])).values()];
  if (!valid.length) throw new Error('site_denied');
  return valid;
}
export async function resolvePublic(host,resolve=lookup) {
  return (await publicAddresses(host,resolve))[0];
}
export async function requestPublic(input,origins,{resolve=lookup,request=https.request}={}) {
  const url=new URL(input.url);
  if (!origins.includes(originOf(url.href)) || !['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(input.method))
    throw new Error('site_denied');
  const body=input.body ? Buffer.from(input.body,'base64') : undefined;
  if (body && body.length>2*1024*1024) throw new Error('body_too_large');
  const addresses=await publicAddresses(url.hostname,resolve);
  const headers={};
  for (const [key,value] of Object.entries(input.headers ?? {})) {
    const name=key.toLowerCase();
    if (typeof value==='string' && !/[\r\n]/.test(value) && !['host','connection','content-length','accept-encoding',
      'transfer-encoding','upgrade','proxy-authorization','proxy-connection'].includes(name)) headers[name]=value;
  }
  headers['accept-encoding']='identity';
  if (body) headers['content-length']=String(body.length);
  const attempt=address=>new Promise((resolveResponse,reject)=>{
    let secure=false, timer;
    const fail=error=>{ clearTimeout(timer); reject({error,secure}); };
    const req=request(url,{method:input.method,headers,servername:url.hostname,agent:false,
      lookup:(_host,options,callback)=>options?.all ? callback(null,[address]) : callback(null,address.address,address.family),
      timeout:20000},res=>{
      secure=true; clearTimeout(timer);
      const chunks=[]; let size=0;
      res.on('data',chunk=>{
        if ((size+=chunk.length)>8*1024*1024) { res.destroy(); reject(new Error('body_too_large')); }
        else chunks.push(chunk);
      });
      res.on('error',fail);
      res.on('end',()=>{
        const safe={};
        for (const [key,value] of Object.entries(res.headers)) {
          if (value!==undefined && !['connection','transfer-encoding','upgrade','content-length'].includes(key))
            safe[key]=Array.isArray(value) ? value.join('\n') : String(value);
        }
        resolveResponse({status:res.statusCode,headers:safe,body:Buffer.concat(chunks).toString('base64')});
      });
    });
    const timeout=()=>req.destroy(Object.assign(new Error('timeout'),{code:'ETIMEDOUT'}));
    timer=setTimeout(timeout,4000); timer.unref?.();
    req.on('socket',socket=>socket.once('secureConnect',()=>{secure=true;clearTimeout(timer);}));
    req.on('timeout',timeout);
    req.on('error',fail);
    req.end(body);
  });
  // Retry only before TLS completes: a request sent to a server may have side effects.
  const retryable=new Set(['ETIMEDOUT','ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH','EADDRNOTAVAIL']);
  for (const address of addresses.slice(0,3)) {
    try { return await attempt(address); }
    catch (failure) {
      const error=failure.error ?? failure;
      if (failure.secure || !retryable.has(error.code)) throw error;
    }
  }
  throw Object.assign(new Error('connection_failed'),{code:'ETIMEDOUT'});
}
