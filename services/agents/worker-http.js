import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, fetch } from 'undici';
import ipaddr from 'ipaddr.js';
import { Problem } from './security.js';

export function publicWorkerUrl(value, origins) {
  let url;
  try { url = new URL(value); } catch { throw new Problem(400,'worker_denied'); }
  const host = url.hostname.replace(/^\[|\]$/g,'');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      isIP(host) || !host.includes('.') || host.endsWith('.') || !origins.includes(url.origin))
    throw new Problem(403,'worker_denied');
  return url;
}
function publicDispatcher(url,lookup) {
  return new Agent({connect:{lookup(hostname,opts,callback) {
    if (hostname!==url.hostname) return callback(new Error('denied'));
    Promise.resolve(lookup(hostname,{all:true})).then(records=>{
      if (!records.length || records.some(r=>{try {return ipaddr.process(r.address).range()!=='unicast';} catch {return true;}}))
        throw new Error('denied');
      if (opts?.all) callback(null,records);
      else callback(null,records[0].address,records[0].family);
    }).catch(callback);
  }}});
}
// Only called with the avatar URL from a permission-checked Cloud profile.
export async function workerAvatar(value,{lookup=dns.lookup,fetchImpl=fetch}={}) {
  let url,dispatcher;
  try {
    if (typeof value!=='string') return null;
    url=publicWorkerUrl(value,[new URL(value).origin]);dispatcher=publicDispatcher(url,lookup);
    const response=await fetchImpl(url.href,{redirect:'error',dispatcher,signal:AbortSignal.timeout(10000)});
    const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || !['image/png','image/jpeg','image/webp','image/gif'].includes(mime) || !response.body) {
      await response.body?.cancel?.();return null;
    }
    let size=0;const chunks=[];
    for await (const chunk of response.body) {
      if ((size+=chunk.length)>256*1024) return null;
      chunks.push(Buffer.from(chunk));
    }
    const bytes=Buffer.concat(chunks);
    const valid=mime==='image/png' ? bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) :
      mime==='image/jpeg' ? bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')) :
      mime==='image/gif' ? ['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString()) :
      bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP';
    return valid ? 'data:'+mime+';base64,'+bytes.toString('base64') : null;
  } catch {return null;} finally {if (dispatcher) await dispatcher.close();}
}
export async function workerFetch(value, options, origins, { lookup=dns.lookup, fetchImpl=fetch }={}) {
  const url = publicWorkerUrl(value, origins);
  const method = options.method ?? 'GET', headers = options.headers ?? {}, body = options.body;
  if (!['GET','HEAD','POST','PUT','PATCH','DELETE'].includes(method) ||
      !headers || typeof headers !== 'object' || Array.isArray(headers) || Object.keys(headers).length > 20 ||
      Object.entries(headers).some(([k,v]) => !/^(content-type|authorization|x-[a-z0-9-]+)$/i.test(k) ||
        /^x-(forwarded|real-|original-|rewrite-)/i.test(k) || typeof v !== 'string' || /[\r\n\0]/.test(v) || v.length > 2000) ||
      body !== undefined && (typeof body !== 'string' || Buffer.byteLength(body) > 256 * 1024) ||
      ['GET','HEAD'].includes(method) && body !== undefined) throw new Problem(400,'worker_denied');
  const dispatcher=publicDispatcher(url,lookup);
  try {
    const response = await fetchImpl(url.href,{ method, headers, ...(body === undefined ? {} : {body}),
      redirect:'error', dispatcher, signal:AbortSignal.timeout(15000) });
    let size = 0; const chunks = [];
    if (response.body) for await (const chunk of response.body) {
      if ((size += chunk.length) > 1024 * 1024) throw new Error('too_large');
      chunks.push(Buffer.from(chunk));
    }
    return { status:response.status, body:Buffer.concat(chunks).toString('utf8') };
  } catch { throw new Problem(502,'worker_network_failed'); }
  finally { await dispatcher.close(); }
}
