import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Agent, fetch as safeFetch } from 'undici';
import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { randomUUID } from 'node:crypto';
import { Problem, textValue } from './security.js';
import { makeGmailReply } from './gmail-reply.js';

const string={type:'string'};
const schema=keys=>({type:'object',properties:Object.fromEntries(keys.map(k=>[k,string])),required:keys,additionalProperties:false});
const specs={
  google:[
    ['gmail_search','Search Gmail messages by Gmail query.',['query'],false],
    ['gmail_read','Read a Gmail message.',['id'],false],
    ['gmail_draft','Create a Gmail draft.',['to','subject','body'],true],
    ['gmail_send','Send an email.',['to','subject','body'],true],
    ['gmail_reply','Reply to a Gmail message in its existing thread.',['id','to','body'],true],
    ['drive_list','Search Google Drive files by name.',['name'],false],
    ['drive_read','Read a Google document or text file.',['id'],false],
    ['drive_create','Create a text file in Google Drive.',['name','body'],true],
  ],
  github:[
    ['github_repos','List accessible GitHub repositories. ',[],false],
    ['github_issues','List repository issues.',['repo'],false],
    ['github_create_issue','Create a GitHub issue.',['repo','title','body'],true],
  ]
};
function publicAddress(address) {
  try { return ipaddr.process(address).range()==='unicast'; } catch { return false; }
}
export function allowedMcp(env) {
  let list;
  try { list=JSON.parse(env.AGENTS_MCP_SERVERS || '{}'); } catch { throw new Problem(503,'provider_unavailable'); }
  if (!list || typeof list!=='object' || Array.isArray(list)) throw new Problem(503,'provider_unavailable');
  return Object.entries(list).filter(([name,url])=>{
    try { const u=new URL(url); return /^[a-z0-9_-]{1,60}$/.test(name) && u.protocol==='https:' && !u.username && !u.password && !u.hash && !u.port && !ipaddr.isValid(u.hostname.replace(/^\[|\]$/g,'')); } catch { return false; }
  });
}
async function withMcp(url,token,fn) {
  const host=new URL(url).hostname;
  const dispatcher=new Agent({connect:{lookup(hostname,options,callback) {
    if (hostname!==host) { callback(new Error('host denied')); return; }
    dns.lookup(hostname,{all:true}).then(records=>{
      if (!records.length || records.some(r=>!publicAddress(r.address))) throw new Error('address denied');
      if (options?.all) callback(null,records);
      else callback(null,records[0].address,records[0].family);
    }).catch(callback);
  }}});
  const transport=new StreamableHTTPClientTransport(new URL(url),{
    requestInit:{redirect:'error',headers:token ? {authorization:'Bearer '+token} : {}},
    fetch:(input,init)=> {
      const u=new URL(typeof input==='string' || input instanceof URL ? input : input.url);
      if (u.origin!==new URL(url).origin) throw new Error('origin denied');
      return safeFetch(input,{...init,redirect:'error',dispatcher,signal:AbortSignal.timeout(20000)});
    }
  });
  const client=new Client({name:'hambaft-agents',version:'1.0.0'});
  try { await client.connect(transport); return await fn(client); }
  finally { await client.close().catch(()=>{}); await dispatcher.close(); }
}
export function makeIntegrations({pool,store,vault,oauth,env,fetchImpl=fetch}) {
  async function listRemoteTools(client) {
    const tools=[], cursors=new Set();
    let cursor;
    do {
      const page=await client.listTools(cursor ? {cursor} : undefined);
      tools.push(...page.tools);
      cursor=page.nextCursor;
      if (tools.length>1000 || cursor && cursors.has(cursor)) throw new Problem(502,'mcp_unavailable');
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return {tools};
  }
  async function createMcp(p,{server,token,tools}) {
    const entry=allowedMcp(env).find(([name])=>name===server);
    if (!entry || typeof token!=='string' || token.length>8192 || !Array.isArray(tools) || tools.length>1000) throw new Problem(400,'invalid_connection');
    const catalog=await withMcp(entry[1],token,listRemoteTools);
    const names=new Set(catalog.tools.map(t=>t.name));
    if (tools.some(t=>!names.has(t))) throw new Problem(400,'invalid_connection');
    const id=randomUUID(), data={name:server,provider:'mcp',server,endpoint:entry[1],tools:[...new Set(tools)],
      secret:vault.seal({token},p.workspace+':'+p.user+':'+id)};
    await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'connection',$4)",[id,p.workspace,p.user,data]);
    return {id,data:{name:server,provider:'mcp',tools:data.tools}};
  }
  async function discoverMcp(server,token) {
    const entry=allowedMcp(env).find(([name])=>name===server);
    if (!entry || typeof token!=='string' || token.length>8192) throw new Problem(400,'invalid_connection');
    return await withMcp(entry[1],token,async c=>(await listRemoteTools(c)).tools.map(t=>({name:t.name,description:t.description})));
  }
  async function catalog(p,ids) {
    const result=[];
    for (const [index,id] of ids.entries()) {
      const row=await store.get(p,'connection',id), d=row.data;
      if (d.provider==='mcp') {
        const entry=allowedMcp(env).find(([name])=>name===d.server);
        if (!entry || entry[1]!==d.endpoint) continue;
        const {token}=vault.open(d.secret,p.workspace+':'+p.user+':'+id);
        const remote=await withMcp(entry[1],token,listRemoteTools);
        for (const [j,t] of remote.tools.entries()) if (d.tools.includes(t.name)) {
          result.push({name:'ext_'+index+'_'+j,description:t.description ?? t.name,parameters:t.inputSchema,write:true,forceApproval:true,connection:id,remoteName:t.name,endpoint:entry[1]});
        }
      } else {
        for (const [name,description,keys,write] of specs[d.provider] ?? []) result.push({name:'ext_'+index+'_'+name,description,parameters:schema(keys),write,connection:id,remoteName:name,provider:d.provider});
      }
    }
    return result;
  }
  async function execute(p,tool,args) {
    if (tool.remoteName && !tool.provider) {
      const row=await store.get(p,'connection',tool.connection), d=row.data;
      if (d.provider!=='mcp' || !d.tools.includes(tool.remoteName)) throw new Problem(403,'tool_denied');
      const entry=allowedMcp(env).find(([name])=>name===d.server);
      if (!entry || entry[1]!==d.endpoint || entry[1]!==tool.endpoint) throw new Problem(403,'tool_denied');
      const {token}=vault.open(d.secret,p.workspace+':'+p.user+':'+tool.connection);
      return await withMcp(entry[1],token,c=>c.callTool({name:tool.remoteName,arguments:args}));
    }
    const keys=tool.parameters.required;
    if (!args || Object.keys(args).length!==keys.length || keys.some(k=>typeof args[k]!=='string'||args[k].length>20000)) throw new Problem(400,'invalid_arguments');
    const {provider,token}=await oauth.credentials(p,tool.connection);
    if (provider!==tool.provider) throw new Problem(403,'tool_denied');
    const request=async(url,options={})=>{
      const r=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+token,accept:'application/json','user-agent':'Hambaft-Agents',...(options.body ? {'content-type':'application/json'} : {})}});
      if (!r.ok) throw new Problem(r.status===401 ? 401 : 502,r.status===401 ? 'provider_reconnect' : 'integration_failed');
      const type=r.headers.get('content-type') ?? '';
      if (type.includes('json')) return await r.json();
      return (await r.text()).slice(0,100000);
    };
    const enc=encodeURIComponent, gmail='https://gmail.googleapis.com/gmail/v1/users/me', drive='https://www.googleapis.com/drive/v3/files', github='https://api.github.com';
    const name=tool.remoteName;
    if (name==='gmail_search') return request(gmail+'/messages?maxResults=50&q='+enc(args.query));
    if (name==='gmail_read') { if (!/^[a-zA-Z0-9_-]+$/.test(args.id)) throw new Problem(400,'invalid_arguments'); return request(gmail+'/messages/'+args.id+'?format=full'); }
    if (name==='gmail_reply') {
      if (!/^[a-zA-Z0-9_-]+$/.test(args.id)) throw new Problem(400,'invalid_arguments');
      const original=await request(gmail+'/messages/'+args.id+'?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject');
      const reply=makeGmailReply(original,args.to,args.body);
      return request(gmail+'/messages/send',{method:'POST',body:JSON.stringify(reply)});
    }
    if (name==='gmail_draft' || name==='gmail_send') {
      if (/[\r\n]/.test(args.to+args.subject) || !/^[^\s@]+@[^\s@]+$/.test(args.to)) throw new Problem(400,'invalid_arguments');
      const raw=Buffer.from('To: '+args.to+'\r\nSubject: =?UTF-8?B?'+Buffer.from(args.subject).toString('base64')+'?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n'+args.body).toString('base64url');
      return request(gmail+(name==='gmail_draft' ? '/drafts' : '/messages/send'),{method:'POST',body:JSON.stringify(name==='gmail_draft' ? {message:{raw}} : {raw})});
    }
    if (name==='drive_list') return request(drive+'?fields=files(id,name,mimeType,webViewLink)&pageSize=50&q='+enc("trashed=false and name contains '"+args.name.replace(/['\\]/g,'\\$&')+"'"));
    if (name==='drive_read') {
      if (!/^[a-zA-Z0-9_-]+$/.test(args.id)) throw new Problem(400,'invalid_arguments');
      const meta=await request(drive+'/'+args.id+'?fields=id,name,mimeType');
      if (meta.mimeType==='application/vnd.google-apps.document') return request(drive+'/'+args.id+'/export?mimeType=text%2Fplain');
      if (meta.mimeType==='text/plain' || meta.mimeType==='text/markdown') return request(drive+'/'+args.id+'?alt=media');
      throw new Problem(400,'unsupported_file');
    }
    if (name==='drive_create') {
      const boundary='hambaft_'+randomUUID();
      const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name:args.name,mimeType:'text/plain'})+'\r\n--'+boundary+'\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n'+args.body+'\r\n--'+boundary+'--';
      const r=await fetchImpl('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{authorization:'Bearer '+token,'content-type':'multipart/related; boundary='+boundary},body});
      if (!r.ok) throw new Problem(502,'integration_failed'); return r.json();
    }
    if (name==='github_repos') return request(github+'/user/repos?per_page=100');
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(args.repo ?? '') || args.repo.split('/').some(x=>x==='.'||x==='..')) throw new Problem(400,'invalid_arguments');
    if (name==='github_issues') return request(github+'/repos/'+args.repo+'/issues?per_page=50');
    if (name==='github_create_issue') return request(github+'/repos/'+args.repo+'/issues',{method:'POST',body:JSON.stringify({title:args.title,body:args.body})});
    throw new Problem(403,'tool_denied');
  }
  return {createMcp,discoverMcp,catalog,execute};
}
