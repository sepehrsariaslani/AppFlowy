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
export async function workerFetch(value, options, origins, { lookup=dns.lookup, fetchImpl=fetch }={}) {
  const url = publicWorkerUrl(value, origins);
  const method = options.method ?? 'GET', headers = options.headers ?? {}, body = options.body;
  if (!['GET','HEAD','POST','PUT','PATCH','DELETE'].includes(method) ||
      !headers || typeof headers !== 'object' || Array.isArray(headers) || Object.keys(headers).length > 20 ||
      Object.entries(headers).some(([k,v]) => !/^(content-type|authorization|x-[a-z0-9-]+)$/i.test(k) ||
        /^x-(forwarded|real-|original-|rewrite-)/i.test(k) || typeof v !== 'string' || /[\r\n\0]/.test(v) || v.length > 2000) ||
      body !== undefined && (typeof body !== 'string' || Buffer.byteLength(body) > 256 * 1024) ||
      ['GET','HEAD'].includes(method) && body !== undefined) throw new Problem(400,'worker_denied');
  const dispatcher = new Agent({ connect:{ lookup(hostname, opts, callback) {
    if (hostname !== url.hostname) return callback(new Error('denied'));
    Promise.resolve(lookup(hostname,{ all:true })).then(records => {
      if (!records.length || records.some(r => { try { return ipaddr.process(r.address).range() !== 'unicast'; } catch { return true; } }))
        throw new Error('denied');
      if (opts?.all) callback(null,records);
      else callback(null,records[0].address,records[0].family);
    }).catch(callback);
  } } });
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
