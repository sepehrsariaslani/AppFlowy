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
export async function resolvePublic(host,resolve=lookup) {
  const addresses=await resolve(host,{all:true,verbatim:true});
  if (!addresses.length || addresses.some(a=>!publicAddress(a.address))) throw new Error('site_denied');
  // Prefer IPv4 where IPv6 egress is unavailable on the host. Every answer
  // has already been checked and the selected address is pinned below.
  return addresses.find(address=>address.family===4) ?? addresses[0];
}
export async function requestPublic(input,origins,{resolve=lookup,request=https.request}={}) {
  const url=new URL(input.url);
  if (!origins.includes(originOf(url.href)) || !['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(input.method))
    throw new Error('site_denied');
  const body=input.body ? Buffer.from(input.body,'base64') : undefined;
  if (body && body.length>2*1024*1024) throw new Error('body_too_large');
  const address=await resolvePublic(url.hostname,resolve);
  const headers={};
  for (const [key,value] of Object.entries(input.headers ?? {})) {
    const name=key.toLowerCase();
    if (typeof value==='string' && !/[\r\n]/.test(value) && !['host','connection','content-length','accept-encoding',
      'transfer-encoding','upgrade','proxy-authorization','proxy-connection'].includes(name)) headers[name]=value;
  }
  headers['accept-encoding']='identity';
  if (body) headers['content-length']=String(body.length);
  return await new Promise((resolveResponse,reject)=>{
    const req=request(url,{method:input.method,headers,servername:url.hostname,agent:false,
      lookup:(_host,options,callback)=>options?.all ? callback(null,[address]) : callback(null,address.address,address.family),
      timeout:20000},res=>{
      const chunks=[]; let size=0;
      res.on('data',chunk=>{
        if ((size+=chunk.length)>8*1024*1024) { res.destroy(); reject(new Error('body_too_large')); }
        else chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>{
        const safe={};
        for (const [key,value] of Object.entries(res.headers)) {
          if (value!==undefined && !['connection','transfer-encoding','upgrade','content-length'].includes(key))
            safe[key]=Array.isArray(value) ? value.join('\n') : String(value);
        }
        resolveResponse({status:res.statusCode,headers:safe,body:Buffer.concat(chunks).toString('base64')});
      });
    });
    req.on('timeout',()=>req.destroy(new Error('timeout')));
    req.on('error',reject);
    req.end(body);
  });
}
