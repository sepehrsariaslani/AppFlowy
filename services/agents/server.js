import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { makeAuth } from './auth.js';
import { makeOAuth, providerConfig } from './oauth.js';
import { makeIntegrations, allowedMcp } from './integrations.js';
import { makeMailbox } from './mailbox.js';
import { makeMessaging } from './messaging.js';
import { makeRuntime } from './runtime.js';
import { makeScheduler } from './scheduler.js';
import { makeWorker } from './worker.js';
import { makeEventHub } from './event-hub.js';
import { Problem, vault, requireId, textValue, random, hash } from './security.js';
import { toolCatalog, createComponentField } from './tools.js';
import { chatgptVmAccess, enrollChatgptVm, importChatgpt, selfHostedChatgpt } from './chatgpt.js';
import { makeCodex } from './codex.js';
import { validateAttachments } from './attachments.js';
import { executeBlockAction } from './block-actions.js';
import { makeSearchConsole } from './search-console.js';
import { makeWorkers } from './workers.js';
import { WEBHOOK_BODY_LIMIT } from './worker-webhooks.js';
import { compileWorkerDraft, generateCheckedWorkerDraft, parseWorkerDraft, workerDraftInstructions } from './worker-generation.js';
import { databaseBindingSchemaInstructions, viewSchemaInstructions } from './worker-view-data.js';
import { parsePageConversation } from './page-conversation.js';
import { placementsFor, validatePackage } from '../workers/sdk/contract.js';
import { makeSkillsAnalytics } from './skills-analytics.js';
import { makeAgentStudio } from './agent-studio.js';
import { browserTool, makeStudioBrowser } from './agent-studio-browser.js';
import { makeWorkspaceMcp, workspaceMcpTools } from './workspace-capabilities.js';
import { parsePageContext } from './page-context.js';
import { chatInbox, chatPins, readInboxItem, searchChats, setChatPin, setChatReaction } from './chat-library.js';
import { deleteChatFolder, listChatFolders, moveChatToFolder, saveChatFolder } from './chat-folders.js';
import { deleteMemory, listMemories, memorySources, saveMemory } from './agent-memory.js';
import { listSkills, listSkillViews, saveSkillView, deleteSkillView, skillOptions, findSkillNames } from './skill-library.js';
import { makeNativeSkillLibrary } from './native-skill-library.js';
import { makeNativeDatabaseLibrary } from './native-database-library.js';
import { makeLocalDictation, readDictationAudio } from './local-dictation.js';

const kinds=['agent','skill','chat','connection','trigger','settings'];
const terminal=['completed','failed','cancelled','uncertain','approval'];
const safeObject=row=> {
  if (row?.data?.secret) { const {secret,...data}=row.data; return {...row,data}; }
  return row;
};
async function body(req,limit=1024*1024) {
  let size=0; const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>limit) throw new Problem(413,'body_too_large');
    chunks.push(chunk);
  }
  try {
    const value=JSON.parse(Buffer.concat(chunks).toString() || '{}');
    if (!value || Array.isArray(value) || typeof value!=='object') throw new Error();
    return value;
  } catch { throw new Problem(400,'invalid_json'); }
}
async function webhookBody(req) {
  if (Number(req.headers['content-length'])>WEBHOOK_BODY_LIMIT) throw new Problem(413,'body_too_large');
  let size=0; const chunks=[];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size+=chunk.length;
    if (size>WEBHOOK_BODY_LIMIT) { req.pause(); throw new Problem(413,'body_too_large'); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function json(res,status,data,headers={}) {
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers});
  res.end(JSON.stringify(data));
}
function waitForDrain(res) {
  if (res.destroyed) return Promise.resolve();
  return new Promise(resolve=>{
    const done=()=>{
      res.removeListener('drain',done);
      res.removeListener('close',done);
      res.removeListener('error',done);
      resolve();
    };
    res.once('drain',done);
    res.once('close',done);
    res.once('error',done);
  });
}
function cookie(req,name) {
  return (req.headers.cookie ?? '').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
}
function encodedFilename(name) {
  return encodeURIComponent(name).replace(/[!'()*]/g,character=>'%'+character.charCodeAt(0).toString(16).toUpperCase());
}
function parseChatMode(value) {
  const mode=value ?? 'default';
  if (!['default','plan','goal'].includes(mode)) throw new Problem(400,'invalid_mode');
  return mode;
}
function parseSkillIds(value) {
  if (value===undefined) return [];
  if (!Array.isArray(value) || value.length>5) throw new Problem(400,'invalid_skill');
  return [...new Set(value.map(requireId))];
}
export function createAgentServer({pool,env,fetchImpl=fetch,logger=console}) {
  const box=vault(env.AGENTS_VAULT_KEY);
  if (!env.APPFLOWY_GOTRUE_JWT_SECRET || !env.APPFLOWY_CLOUD_BASE_URL || !env.AGENTS_PUBLIC_ORIGIN) throw new Error('Missing agent configuration');
  const origin=new URL(env.AGENTS_PUBLIC_ORIGIN).origin;
  const store=new Store(pool), auth=makeAuth({pool,secret:env.APPFLOWY_GOTRUE_JWT_SECRET,cloudUrl:env.APPFLOWY_CLOUD_BASE_URL,
    hambaftCoreUrl:env.AGENTS_HAF_CORE_URL,fetchImpl,logger});
  const nativeSkills=makeNativeSkillLibrary({pool,auth});
  const nativeDatabases=makeNativeDatabaseLibrary({pool,auth,origin});
  const localDictation=makeLocalDictation({env,fetchImpl});
  // All skill consumers, including background runs and chat imports, see the
  // current native rows before they read the execution cache.
  for (const method of ['list','get','getMany']) {
    const original=store[method].bind(store);
    store[method]=async(p,kind,...args)=>{
      if (kind==='skill') await nativeSkills.sync(p);
      return original(p,kind,...args);
    };
  }
  const saveObject=store.save.bind(store);
  store.save=(p,kind,...args)=>kind==='skill' ? nativeSkills.save(p,...args) : saveObject(p,kind,...args);
  const oauth=makeOAuth({store,pool,vault:box,env,fetchImpl});
  const searchConsole=makeSearchConsole({pool,auth,oauth,env,fetchImpl});
  const skillsAnalytics=makeSkillsAnalytics({pool,auth});
  const workers=makeWorkers({pool,auth,vault:box,env,fetchImpl});
  let workerTimer, workerTick;
  const codex=makeCodex({pool,store,vault:box,env});
  const integrations=makeIntegrations({pool,store,vault:box,oauth,env,fetchImpl});
  const mailbox=makeMailbox({oauth,fetchImpl});
  const messaging=makeMessaging({pool,auth});
  const browser=makeStudioBrowser({pool,store,vault:box,env,fetchImpl});
  async function authorizeChatScopes(p,chatId) {
    const scopes=await store.chatScopes(p,chatId);
    for (const scope of scopes) {
      await workers.handle(p,['page-drafts',requireId(scope.page_id)],'GET');
      if (scope.database_id) await workers.handle(p,['catalog','database',requireId(scope.database_id)],'GET');
    }
    return scopes;
  }
  store.authorizeChatScopes=authorizeChatScopes;
  const mcp=makeWorkspaceMcp({auth,secret:env.APPFLOWY_GOTRUE_JWT_SECRET,url:env.AGENTS_LOCAL_MCP_URL,fetchImpl});
  const runtime=makeRuntime({pool,store,auth,oauth,integrations,codex,workers,browser,mcp,fetchImpl,
    authorizeChatScopes,
    authorizeWorkerDraft:async (principal,pageId,databaseId)=>{
      await workers.handle(principal,['page-drafts',pageId],'GET');
      if (databaseId) return workers.handle(principal,['catalog','database',databaseId],'GET');
    }});
  const scheduler=makeScheduler({pool,store,auth,runtime});
  const events=makeEventHub();
  const worker=makeWorker({store,runtime,events,scheduler:{tick:async()=>{
    await Promise.all([scheduler.tick(),studio.tick()]);
  }}});
  const studio=makeAgentStudio({pool,store,auth,runtime,browser,wake:()=>worker.wake()});
  const secure=origin.startsWith('https:');
  const cookieName=secure ? '__Host-hambaft-agent-oauth' : 'hambaft-agent-oauth';
  const workerCookie=secure ? '__Host-hambaft-worker-oauth' : 'hambaft-worker-oauth';
  const cookieFlags='; Path=/; HttpOnly; SameSite=Lax'+(secure ? '; Secure' : '');
  const server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,origin), parts=url.pathname.split('/').filter(Boolean);
      if (url.pathname==='/health' && req.method==='GET') {
        try {
          await pool.query('SELECT 1 FROM hambaft_agents.objects LIMIT 0');
          return json(res,200,{status:'ok'});
        } catch { return json(res,503,{status:'unavailable'}); }
      }
      if (url.pathname==='/agent-api/chatgpt/connector' && req.method==='GET' && selfHostedChatgpt(env)) {
        const source=await readFile(new URL('./chatgpt-connect.mjs',import.meta.url),'utf8');
        const script=source.replace('__HAMBAFT_VM_HOST_ID__',env.AGENTS_CHATGPT_HOST_ID);
        res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store',
          'content-disposition':'attachment; filename="hambaft-chatgpt-connect.mjs"','x-content-type-options':'nosniff'});
        res.end(script); return;
      }
      if (parts.join('/')==='agent-api/oauth/callback' && req.method==='GET') {
        let ws, provider, failed=false, failure;
        try { const result=await oauth.finish(url.searchParams.get('state'),cookie(req,cookieName),url.searchParams.get('code'),auth,
          url.searchParams.get('error'));
          ws=result.workspace; provider=result.provider; }
        catch (error) {
          if (!error.oauthWorkspace) throw error;
          ws=error.oauthWorkspace; provider=error.oauthProvider; failed=true;
          if (provider==='google-search-console') {
            failure=typeof error.oauthFailure==='string' ? error.oauthFailure : 'google_oauth_failed';
            const detail=typeof error.oauthDetail==='string' ? error.oauthDetail : 'unknown';
            logger.warn('Google Search Console OAuth callback failed',{failure,detail});
          }
        }
        if (provider==='google-search-console') {
          const nonce=random();
          res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
            'referrer-policy':'no-referrer','x-content-type-options':'nosniff',
            'set-cookie':cookieName+'=; Max-Age=0'+cookieFlags,
            'content-security-policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'"});
          res.end('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>اتصال Google</title>'+
            '<p>پنجره را ببندید و به تنظیمات اتصالات بازگردید.</p><script nonce="'+nonce+'">'+
            'if(window.opener){window.opener.postMessage('+JSON.stringify({type:'hambaft:search-console-oauth',ok:!failed,...(failed ? {error:failure} : {})})+','+
            JSON.stringify(origin)+');window.close();}</script></html>');
          return;
        }
        res.writeHead(303,{'location':origin+'/app/'+ws+'?agents='+(provider==='google-mail' ? 'mail' : 'connections')+(failed ? '&connectionError=1' : ''),'cache-control':'no-store','referrer-policy':'no-referrer','set-cookie':cookieName+'=; Max-Age=0'+cookieFlags});
        res.end(); return;
      }
      if (url.pathname==='/agent-api/worker-oauth/callback' && req.method==='GET') {
        let ws;
        try {
          ws=await workers.oauth.callback(url.searchParams.get('state'),url.searchParams.get('code'),cookie(req,workerCookie));
        } catch {}
        const nonce=random(), destination=origin+(ws ? '/app/'+ws+'?setting=WORKERS' : '/app');
        res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
          'referrer-policy':'no-referrer','x-content-type-options':'nosniff',
          'content-security-policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'",
          'set-cookie':workerCookie+'=; Max-Age=0'+cookieFlags});
        res.end('<!doctype html><meta charset="utf-8"><script nonce="'+nonce+'">'+
          'if("BroadcastChannel" in window){const c=new BroadcastChannel("hambaft-worker-oauth");'+
          'c.postMessage('+JSON.stringify({type:'worker-oauth-complete',ok:Boolean(ws)})+');c.close();}'+
          'window.close();setTimeout(()=>location.replace('+JSON.stringify(destination)+'),300);</script>'); return;
      }
      if (url.pathname==='/agent-api/worker-broker' && req.method==='POST') {
        const bearer=req.headers.authorization;
        if (!bearer?.startsWith('Bearer ')) throw new Problem(403,'worker_denied');
        return json(res,200,await workers.broker(bearer.slice(7),await body(req)));
      }
      if (parts[0]==='agent-api' && parts[1]==='worker-publish' && parts.length===4 && req.method==='POST') {
        const bearer=req.headers.authorization;
        if (!bearer?.startsWith('Bearer ')) throw new Problem(403,'worker_denied');
        return json(res,200,await workers.publishProject(parts[2],parts[3],bearer.slice(7),await body(req)));
      }
      if (parts[0]==='agent-api' && parts[1]==='workflow-hooks' && parts.length===3 && req.method==='POST') {
        const bearer=req.headers.authorization;
        if (!bearer?.startsWith('Bearer ')) throw new Problem(401,'workflow_hook_denied');
        return json(res,202,await studio.hook(parts[2],bearer.slice(7),await body(req,16384)),{'referrer-policy':'no-referrer'});
      }
      if (parts[0]==='agent-api' && parts[1]==='worker-hooks' && parts.length===4) {
        const result=await workers.webhookRequest(parts[2],parts[3],{
          method:req.method,headers:req.headers,path:url.pathname+url.search,readBody:()=>webhookBody(req)
        });
        if (result.accepted) tickWorkers();
        if (result.response) {
          const {status,body:responseBody,contentType}=result.response;
          res.writeHead(status,{'content-type':contentType+'; charset=utf-8','cache-control':'no-store',
            'x-content-type-options':'nosniff','referrer-policy':'no-referrer'});
          res.end(req.method==='HEAD' ? undefined : responseBody); return;
        }
        return json(res,202,result,{'referrer-policy':'no-referrer'});
      }
      if (parts[0]==='agent-api' && parts[1]==='worker-hooks' && parts[2] && parts.length===3 && req.method==='POST') {
        const bearer=req.headers.authorization;
        if (!bearer?.startsWith('Bearer ')) throw new Problem(403,'worker_denied');
        return json(res,200,await workers.webhook(parts[2],bearer.slice(7),await body(req)));
      }
      if (parts[0]!=='agent-api' || parts[1]!=='w' || !parts[2]) throw new Problem(404,'not_found');
      const placementRoute=parts[3]==='workers' && parts[4]==='instances' && Boolean(parts[5]) &&
        (parts.length===6 && req.method==='GET' || parts.length===7 &&
          (parts[6]==='grants' && ['GET','POST','DELETE'].includes(req.method) || parts[6]==='call' && req.method==='POST'));
      const builderNotificationRoute=parts[3]==='builder-notifications' && parts.length===4 && req.method==='POST';
      const p=placementRoute ? await auth.authenticatePlacement(req.headers.authorization,parts[2])
        : builderNotificationRoute ? await auth.authenticateBuilderNotifications(req.headers.authorization,parts[2])
          : await auth.authenticate(req.headers.authorization,parts[2]);
      const [, , ,resource, id, action] = parts;
      if (resource==='local-dictation' && id==='capabilities' && !action && req.method==='GET')
        return json(res,200,await localDictation.capabilities());
      if (resource==='local-dictation' && id==='transcriptions' && !action && req.method==='POST') {
        if (!localDictation.configured) throw new Problem(503,'dictation_not_configured');
        const contentType=String(req.headers['content-type'] ?? '').split(';',1)[0].trim().toLowerCase();
        const language=String(req.headers['x-audio-language'] ?? '');
        return json(res,200,await localDictation.transcribe(await readDictationAudio(req),contentType,language));
      }
      if (resource==='database-library' && id==='native' && !action && req.method==='POST') {
        return json(res,200,await nativeDatabases.open(p,await body(req,4096)));
      }
      if (resource==='database-library' && id==='native' && action==='details' && req.method==='POST') {
        return json(res,200,await nativeDatabases.details(p,await body(req,4096)));
      }
      if (resource==='database-library' && id==='native' && action==='property' && parts[6]==='update' && req.method==='POST') {
        return json(res,200,await nativeDatabases.updateProperty(p,await body(req,4096)));
      }
      if (resource==='database-library' && id==='native' && action==='property' && parts[6]==='create' && req.method==='POST') {
        return json(res,200,await nativeDatabases.addProperty(p,await body(req,4096)));
      }
      if (resource==='database-library' && id==='native' && action==='delete' && req.method==='POST') {
        return json(res,200,await nativeDatabases.trashRows(p,await body(req,8192)));
      }
      if (resource==='skill-library' && !action) {
        if (id==='native' && req.method==='POST') return json(res,200,await nativeSkills.open(p,(await body(req,4096)).locale));
        if (['options','lookup','items'].includes(id) && req.method==='GET') await nativeSkills.sync(p);
        if (id==='options' && req.method==='GET') return json(res,200,await skillOptions(pool,p,url.searchParams.get('offset')));
        if (id==='lookup' && req.method==='GET') return json(res,200,await findSkillNames(pool,p,url.searchParams.get('name')));
        if (id==='items' && req.method==='GET') return json(res,200,await listSkills(pool,p,Object.fromEntries(url.searchParams)));
        if (id==='views' && req.method==='GET') return json(res,200,await listSkillViews(pool,p));
        if (id==='views' && req.method==='POST') {
          const input=await body(req,4096);
          return json(res,201,await nativeSkills.legacyView(p,()=>saveSkillView(pool,p,input)));
        }
      }
      if (resource==='skill-library' && id==='items' && action && req.method==='DELETE')
        return json(res,200,await nativeSkills.remove(p,action,(await body(req,4096)).version));
      if (resource==='skill-library' && id==='views' && action) {
        if (req.method==='PUT' || req.method==='DELETE') {
          const input=await body(req,4096);
          return json(res,200,await nativeSkills.legacyView(p,()=>req.method==='PUT'
            ? saveSkillView(pool,p,input,action) : deleteSkillView(pool,p,action,input)));
        }
      }
      if (resource==='agent-memory' && id) {
        if (action==='sources' && req.method==='GET') return json(res,200,await memorySources(store,p,id,Number(url.searchParams.get('offset') ?? 0)));
        if (!action && req.method==='GET') return json(res,200,await listMemories(store,p,id));
        if (!action && req.method==='POST') return json(res,201,await saveMemory(store,p,id,await body(req,8192)));
        if (action && req.method==='PUT') return json(res,200,await saveMemory(store,p,id,await body(req,8192),action));
        if (action && req.method==='DELETE') return json(res,200,await deleteMemory(store,p,id,action,await body(req,8192)));
      }
      if (resource==='chat-library' && id==='search' && !action && req.method==='POST')
        return json(res,200,await searchChats(store,p,await body(req,4096)));
      if (resource==='chat-library' && id==='inbox') {
        if (!action && req.method==='GET') return json(res,200,await chatInbox(store,p));
        if (action && req.method==='POST') return json(res,200,await readInboxItem(store,p,action));
      }
      if (resource==='chat-folders' && !action) {
        if (!id && req.method==='GET') return json(res,200,await listChatFolders(store,p));
        if (!id && req.method==='POST') return json(res,201,await saveChatFolder(store,p,await body(req,4096)));
        if (id && req.method==='PUT') return json(res,200,await saveChatFolder(store,p,await body(req,4096),id));
        if (id && req.method==='DELETE') return json(res,200,await deleteChatFolder(store,p,id,await body(req,4096)));
      }
      if (resource==='chats' && id && action==='folder' && req.method==='POST') {
        const input=await body(req,4096);
        return json(res,200,await moveChatToFolder(store,p,id,input.folderId));
      }
      if (resource==='chats' && id && action==='pins') {
        if (req.method==='GET') return json(res,200,await chatPins(store,p,id));
        if (req.method==='POST') return json(res,200,await setChatPin(store,p,id,await body(req,4096)));
      }
      if (resource==='chats' && id && action==='reactions' && req.method==='POST')
        return json(res,200,await setChatReaction(store,p,id,await body(req,4096)));
      if (resource==='studio' && ['GET','POST','PUT','DELETE'].includes(req.method)) {
        const input=req.method==='GET' ? Object.fromEntries(url.searchParams) : await body(req);
        return json(res,200,await studio.handle(p,req.method,parts.slice(4),input));
      }
      if (resource==='builder-notifications' && !id && req.method==='POST') {
        const input=await body(req);
        if (input.openChats!==undefined && (!Array.isArray(input.openChats) || input.openChats.length>100))
          throw new Problem(400,'invalid_arguments');
        return json(res,200,await store.claimBuilderNotifications(p,(input.openChats ?? []).map(requireId)));
      }
      if (resource==='component-fields' && id && !action && req.method==='POST') {
        const input=await body(req);
        if (input.confirm!==true) throw new Problem(400,'confirmation_required');
        await workers.handle(p,['page-drafts',requireId(input.pageId)],'GET');
        return json(res,200,await createComponentField({pool,auth,principal:p,databaseId:requireId(id),
          name:input.name,type:input.type}));
      }
      if (resource==='workers') {
        if (id==='oauth' && action==='connect' && parts.length===7 && req.method==='POST') {
          const browser=random(), provider=parts[6];
          const input=await body(req);
          const result=await workers.oauth.connect(p,provider,browser,input.workerId);
          return json(res,200,result,{'set-cookie':workerCookie+'='+browser+'; Max-Age=600'+cookieFlags});
        }
        const workerRoute=parts.slice(4);
        const bodyLimit=workerRoute[0]==='print-templates' ? 3*1024*1024 : undefined;
        const input=['POST','PUT','DELETE','GET'].includes(req.method) && req.method!=='GET' ? await body(req,bodyLimit) :
          Object.fromEntries(url.searchParams);
        const result=await workers.handle(p,parts.slice(4),req.method,input);
        if (id==='run' && result?.result?.queued || id==='webhook-deliveries' && req.method==='POST') tickWorkers();
        return json(res,200,result);
      }
      if (resource==='search-console') {
        const route=parts.slice(4);
        if (route[0]==='connections' && route.length===1 && req.method==='GET')
          return json(res,200,await searchConsole.connections(p));
        if (route[0]==='connections' && route[1] && route.length===3 && route[2]==='sites' && req.method==='GET')
          return json(res,200,await searchConsole.sites(p,requireId(route[1])));
        if (route[0]==='connections' && route[1] && route.length===3 && route[2]==='report' && req.method==='POST')
          return json(res,200,await searchConsole.preview(p,requireId(route[1]),await body(req)));
        if (route[0]==='databases' && route.length===1 && req.method==='GET')
          return json(res,200,await searchConsole.databases(p));
        if (route[0]==='databases' && route[1] && route.length===2 && req.method==='GET')
          return json(res,200,await searchConsole.getSchema(p,requireId(route[1])));
        if (route[0]==='jobs' && route.length===1 && req.method==='GET')
          return json(res,200,await searchConsole.listJobs(p));
        if (route[0]==='jobs' && route.length===1 && req.method==='POST')
          return json(res,201,await searchConsole.createJob(p,await body(req)));
        if (route[0]==='jobs' && route[1] && route.length===2 && req.method==='POST')
          return json(res,200,await searchConsole.changeJob(p,requireId(route[1]),await body(req)));
        if (route[0]==='jobs' && route[1] && route.length===2 && req.method==='DELETE')
          return json(res,200,await searchConsole.deleteJob(p,requireId(route[1]),await body(req)));
      }
      if (resource==='block-actions' && !id && req.method==='POST') {
        return json(res,200,await executeBlockAction(await body(req),p,{auth,store,messaging,integrations,oauth,env}));
      }
      if (resource==='messaging') {
        const route=parts.slice(4);
        if (route[0]==='conversations' && route.length===1 && req.method==='GET')
          return json(res,200,await messaging.listConversations(p));
        if (route[0]==='conversations' && route.length===1 && req.method==='POST')
          return json(res,201,await messaging.createDirect(p,(await body(req)).recipient_uid));
        if (route[0]==='groups' && route.length===1 && req.method==='POST')
          return json(res,201,await messaging.createGroup(p,await body(req)));
        if (route[0]==='messages' && route[1]==='search' && route.length===2 && req.method==='GET')
          return json(res,200,await messaging.searchMessages(p,url.searchParams.get('q') ?? ''));
        if (route[0]==='conversations' && route[1] && route[2]==='messages' && route.length===3 && req.method==='GET')
          return json(res,200,await messaging.pageMessages(p,route[1],{
            before_id:url.searchParams.get('before_id') ?? undefined,
            parent_message_id:url.searchParams.get('parent_message_id') ?? undefined,
          }));
        if (route[0]==='conversations' && route[1] && route[2]==='messages' && route.length===3 && req.method==='POST')
          return json(res,201,await messaging.sendMessage(p,route[1],await body(req)));
        if (route[0]==='conversations' && route[1] && route[2]==='messages' && route[3] && route.length===4 && req.method==='PATCH')
          return json(res,200,await messaging.editMessage(p,route[1],route[3],await body(req)));
        if (route[0]==='conversations' && route[1] && route[2]==='messages' && route[3] && route.length===4 && req.method==='DELETE')
          return json(res,200,await messaging.deleteMessage(p,route[1],route[3]));
        if (route[0]==='conversations' && route[1] && route[2]==='read' && route.length===3 && req.method==='POST')
          return json(res,200,await messaging.markRead(p,route[1]));
        if (route[0]==='conversations' && route[1] && route[2]==='typing' && route.length===3 && req.method==='POST')
          return json(res,200,await messaging.setTyping(p,route[1],(await body(req)).typing));
        if (route[0]==='conversations' && route[1] && route[2]==='attachments' && route.length===3 && req.method==='POST')
          return json(res,201,await messaging.uploadAttachment(p,route[1],await body(req,8*1024*1024)));
        if (route[0]==='conversations' && route[1] && route[2]==='attachments' && route[3] && route.length===4 && req.method==='GET') {
          const file=await messaging.getAttachment(p,route[1],route[3]);
          res.writeHead(200,{
            'content-type':file.mime_type,
            'content-length':file.size,
            'content-disposition':`${file.inline ? 'inline' : 'attachment'}; filename="attachment"; filename*=UTF-8''${encodedFilename(file.name)}`,
            'cache-control':'private, no-store',
            'x-content-type-options':'nosniff',
          });
          res.end(file.content);
          return;
        }
        if (route[0]==='conversations' && route[1] && route[2]==='messages' && route[3] && route[4]==='reactions' && route.length===5 && ['POST','DELETE'].includes(req.method))
          return json(res,200,await messaging.react(p,route[1],route[3],(await body(req)).emoji,req.method==='DELETE'));
      }
      if (resource==='mail' && id==='accounts' && req.method==='GET') {
        let available=false;
        try { providerConfig('google-mail',env); available=true; } catch {}
        const accounts=(await store.list(p,'connection')).filter(c=>c.data.provider==='google-mail').map(safeObject);
        return json(res,200,{available,accounts});
      }
      if (resource==='mail' && id && action && req.method==='POST') {
        const input=await body(req,['send','draft','reply'].includes(action) ? 15*1024*1024 : undefined);
        return json(res,200,await mailbox.handle(p,requireId(id),action,input));
      }
      if (req.method==='GET' && resource==='status') {
        const connections=(await store.list(p,'connection')).map(safeObject);
        let chatgptAvailable=false,googleAvailable=false,githubAvailable=false,slackAvailable=false;
        for (const [name,set] of [['chatgpt',v=>chatgptAvailable=v],['google',v=>googleAvailable=v],['github',v=>githubAvailable=v],['slack',v=>slackAvailable=v]]) {
          try { providerConfig(name,env); set(true); } catch {}
        }
        const activeChatgptId=await store.activeChatgpt(p);
        const vm=await chatgptVmAccess(pool,p,env);
        return json(res,200,{chatgptAvailable,chatgptCodexAvailable:await codex.allowed(p),chatgptImportAvailable:vm.allowed,chatgptEnrollmentAvailable:vm.enrollment,activeChatgptId,
          googleAvailable,githubAvailable,slackAvailable,connections,mcpServers:allowedMcp(env).map(([name])=>name),
          tools:[...toolCatalog,...workspaceMcpTools,...(browser.configured ? [browserTool] : []),...await workers.toolCatalog(p)]});
      }
      if (resource==='chatgpt' && req.method==='POST') {
        const input=await body(req);
        if (id==='codex-login') return json(res,200,await codex.start(p));
        if (id==='import') return json(res,201,await importChatgpt({
          file:input.file,passphrase:input.passphrase,p,env,pool,vault:box,fetchImpl
        }));
        if (id==='enroll') { await enrollChatgptVm(pool,p,env,input.code); return json(res,200,{ok:true}); }
        if (id==='select') { await store.selectChatgpt(p,requireId(input.id)); return json(res,200,{ok:true}); }
      }
      if (resource==='chatgpt' && id==='codex-login' && action && req.method==='GET')
        return json(res,200,await codex.status(p,requireId(action)));
      if (resource==='models' && req.method==='GET') return json(res,200,await runtime.models(p));
      if (resource==='worker-generation' && !id && req.method==='POST') {
        await workers.requireEnabled(p);
        const input=await body(req,2*1024*1024);
        const prompt=textValue(input.prompt,4000), model=textValue(input.model,100);
        if (!prompt || !model) throw new Problem(400,'invalid_text');
        const kind=input.kind, placement=input.placement;
        if (kind!==undefined && !['customBlock','customView','customPage'].includes(kind)) throw new Problem(400,'invalid_text');
        if (placement!==undefined && !['block','view','page','row'].includes(placement)) throw new Problem(400,'invalid_text');
        if (placement && !kind) throw new Problem(400,'invalid_text');
        let instructions=workerDraftInstructions(kind,placement);
        const databaseBindings=input.databaseBindings===undefined ? {} : input.databaseBindings;
        if (!databaseBindings || Array.isArray(databaseBindings) || typeof databaseBindings!=='object' ||
            Object.keys(databaseBindings).length>20 || Object.entries(databaseBindings).some(([alias,databaseId])=>
              !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(alias) || typeof databaseId!=='string' ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(databaseId)))
          throw new Problem(400,'invalid_worker');
        if (input.databaseId!==undefined) {
          if (kind!=='customView' || placement!=='view') throw new Problem(400,'invalid_worker');
          const databaseId=requireId(input.databaseId);
          if (databaseBindings.source && databaseBindings.source!==databaseId) throw new Problem(400,'invalid_worker');
          databaseBindings.source=databaseId;
        }
        for (const [alias,databaseId] of Object.entries(databaseBindings)) {
          requireId(databaseId);
          const fields=await workers.handle(p,['catalog','database',databaseId],'GET');
          instructions+='\n'+(kind==='customView' && placement==='view' && alias==='source'
            ? viewSchemaInstructions(databaseId,fields) : databaseBindingSchemaInstructions(alias,databaseId,fields));
        }
        const controller=new AbortController();
        const abort=()=>{ if (!res.writableEnded) controller.abort(); };
        res.once('close',abort);
        try {
          const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(210000)]);
          const pkg=await generateCheckedWorkerDraft({
            prompt,previous:input.package,kind,placement,signal,
            generate:prompt=>runtime.generateContent(p,{model,prompt,signal,instructions,timeoutMs:180000}),
            build:pkg=>compileWorkerDraft(workers,p,pkg)
          });
          return json(res,200,pkg);
        } finally { res.off('close',abort); }
      }
      if (resource==='html-generation' && !id && req.method==='POST') {
        const input=await body(req);
        const prompt=textValue(input.prompt,4000), model=textValue(input.model,100);
        if (!prompt || !model) throw new Problem(400,'invalid_text');
        const controller=new AbortController();
        const abort=()=>{ if (!res.writableEnded) controller.abort(); };
        res.once('close',abort);
        try { return json(res,200,await runtime.generateHtml(p,{model,prompt,signal:controller.signal})); }
        finally { res.off('close',abort); }
      }
      if (resource==='usage' && req.method==='GET') {
        const rows=(await pool.query("SELECT day,requests,tokens FROM hambaft_agents.usage_days WHERE workspace_id=$1 AND owner_id=$2 ORDER BY day DESC LIMIT 90",[p.workspace,p.user])).rows;
        return json(res,200,rows);
      }
      if (resource==='skills' && id==='analytics' && req.method==='GET') {
        return json(res,200,await skillsAnalytics.report(p,Object.fromEntries(url.searchParams)));
      }
      if (resource==='oauth' && id && req.method==='POST') {
        const input=await body(req);
        const {url:location,browser}=await oauth.begin(id,p,input.reconnectId ? requireId(input.reconnectId) : undefined);
        return json(res,200,{url:location},{'set-cookie':cookieName+'='+browser+cookieFlags+'; Max-Age=600'});
      }
      if (resource==='mcp' && req.method==='POST') {
        const input=await body(req);
        if (id==='discover') return json(res,200,await integrations.discoverMcp(input.server,input.token ?? ''));
        if (id==='connect') return json(res,201,await integrations.createMcp(p,{...input,token:input.token ?? ''}));
      }
      if (resource==='objects' && kinds.includes(id)) {
        const kind=id, objectId=action;
        if (kind==='chat' && objectId && (await store.get(p,kind,objectId)).data.pageBuilderId)
          throw new Problem(404,'not_found');
        if (req.method==='GET') {
          const rows=objectId ? safeObject(await store.get(p,kind,objectId)) :
            (await store.list(p,kind)).filter(row=>kind!=='chat' || !row.data.pageBuilderId).map(safeObject);
          return json(res,200,rows);
        }
        if (req.method==='POST' && !objectId && kind!=='connection') {
          const input=await body(req);
          if (kind==='chat' && input.pageBuilderId!==undefined) {
            if (input.agentId || input.workspaceAccess!==false) throw new Problem(400,'invalid_data');
            await workers.handle(p,['page-drafts',requireId(input.pageBuilderId)],'GET');
          }
          if (kind==='chat' && input.agentId) await store.get(p,'agent',input.agentId);
          if (kind==='trigger') await store.get(p,'agent',input.agentId);
          return json(res,201,await store.save(p,kind,input));
        }
        if (req.method==='PUT' && objectId && kind!=='connection') {
          const input=await body(req);
          if (kind==='chat' && input.data?.pageBuilderId!==undefined) throw new Problem(400,'invalid_data');
          if (kind==='trigger') {
            await store.get(p,'agent',input.data?.agentId);
            await scheduler.enable(p,objectId,false);
          }
          return json(res,200,await store.save(p,kind,input.data,objectId,input.version));
        }
        if (req.method==='DELETE' && objectId) {
          if (kind==='connection') return json(res,200,await oauth.disconnect(p,requireId(objectId)));
          if (kind==='skill') {
            const skill=await store.get(p,'skill',objectId);
            return json(res,200,await nativeSkills.remove(p,objectId,skill.version));
          }
          await store.remove(p,kind,objectId);
          return json(res,200,{ok:true});
        }
      }
      if (resource==='schedules' && id) {
        if (req.method==='POST') {
          const input=await body(req);
          if (input.confirm!==true || typeof input.enabled!=='boolean') throw new Problem(400,'confirmation_required');
          await scheduler.enable(p,id,input.enabled);
          return json(res,200,{ok:true});
        }
        if (req.method==='GET') {
          await store.get(p,'trigger',id);
          const row=(await pool.query('SELECT enabled,next_at,error FROM hambaft_agents.schedules WHERE trigger_id=$1',[id])).rows[0];
          return json(res,200,row ?? {enabled:false});
        }
      }
      if (resource==='component-conversations' && id && action==='seed' && req.method==='GET') {
        await workers.handle(p,['page-drafts',requireId(id)],'GET');
        const instanceId=requireId(url.searchParams.get('instanceId'));
        const targetId=requireId(url.searchParams.get('targetId'));
        const placement=url.searchParams.get('placement');
        if (!['block','view','row'].includes(placement)) throw new Problem(400,'invalid_worker');
        const grants=await workers.handle(p,['instances',instanceId,'grants'],'GET');
        if (grants.targetId!==targetId || grants.placement!==placement) throw new Problem(403,'worker_denied');
        const row=(await pool.query('SELECT worker_id FROM hambaft_workers.instances WHERE id=$1 AND workspace_id=$2 AND target_id=$3',
          [instanceId,p.workspace,targetId])).rows[0];
        if (!row) throw new Problem(404,'worker_missing');
        const source=await workers.handle(p,['definitions',row.worker_id],'GET',{version:String(grants.version)});
        return json(res,200,{package:{manifest:source.manifest,files:source.files},
          definition:{id:source.id,version:source.version,canManage:source.canManage},bindings:grants.bindings,
          pages:grants.configuration.pages,properties:grants.configuration.properties});
      }
      if (resource==='page-conversations' && id && action==='seed' && req.method==='GET') {
        await workers.handle(p,['page-drafts',requireId(id)],'GET');
        const instanceId=requireId(url.searchParams.get('instanceId'));
        const grants=await workers.handle(p,['instances',instanceId,'grants'],'GET');
        if (grants.targetId!==id || grants.placement!=='page') throw new Problem(403,'worker_denied');
        const row=(await pool.query('SELECT worker_id FROM hambaft_workers.instances WHERE id=$1 AND workspace_id=$2 AND target_id=$3',
          [instanceId,p.workspace,id])).rows[0];
        if (!row) throw new Problem(404,'worker_missing');
        const source=await workers.handle(p,['definitions',row.worker_id],'GET',{version:String(grants.version)});
        return json(res,200,{package:{manifest:source.manifest,files:source.files},bindings:grants.bindings,
          pages:grants.pages,properties:grants.configuration.properties});
      }
      if (resource==='chats' && id && action==='component-draft' && req.method==='POST') {
        const chat=await store.get(p,'chat',id), input=await body(req);
        const pageId=requireId(input.pageId), requestId=requireId(input.requestId);
        const prompt=textValue(input.prompt,4000), model=textValue(input.model,100);
        const {kind,placement}=input;
        if (!((kind==='customBlock' && placement==='block') ||
            (kind==='customView' && ['view','row'].includes(placement))) ||
            !prompt || !model || (chat.data.pageBuilderId && chat.data.pageBuilderId!==pageId))
          throw new Problem(400,'invalid_text');
        if (chat.data.pageBuilderId && (chat.data.agentId || chat.data.workspaceAccess!==false))
          throw new Problem(400,'invalid_text');
        await authorizeChatScopes(p,id);
        await workers.handle(p,['page-drafts',pageId],'GET');
        await runtime.ensureChatAccount(p);
        if (!(await runtime.models(p)).some(item=>item.id===model)) throw new Problem(400,'model_required');
        let pkg;
        if (input.package != null) {
          try { pkg=validatePackage(input.package); } catch { throw new Problem(400,'invalid_worker'); }
          if (pkg.manifest.kind!==kind || !placementsFor(pkg.manifest).includes(placement)) throw new Problem(400,'invalid_worker');
        }
        const databaseId=input.databaseId===undefined ? undefined : requireId(input.databaseId);
        if (databaseId && kind!=='customView') throw new Problem(400,'invalid_worker');
        if (databaseId) await workers.handle(p,['catalog','database',databaseId],'GET');
        const targetKey=input.targetKey===undefined ? undefined : textValue(input.targetKey,200);
        const workerDraft={pageId,kind,placement,package:pkg ?? null,conversation:true,notifyOnCompletion:true,
          ...(targetKey ? {targetKey} : {}),
          ...(databaseId ? {databaseId} : {})};
        const requestHash=hash(JSON.stringify({id,prompt,model,workerDraft}));
        const result=await store.createRun(p,{chatId:id,agentId:chat.data.agentId,prompt,model,autoTitle:false,workspaceAccess:false,
          approvalMode:'ask',workerDraft,requestId,requestHash});
        worker.wake();
        return json(res,201,result);
      }
      if (resource==='chats' && id && action==='page-draft' && req.method==='POST') {
        const chat=await store.get(p,'chat',id), input=await body(req);
        const pageId=requireId(input.pageId), requestId=requireId(input.requestId);
        const prompt=textValue(input.prompt,4000), model=textValue(input.model,100);
        const saved=await workers.handle(p,['page-drafts',pageId],'GET');
        if (!prompt || !model || (chat.data.pageBuilderId && (chat.data.pageBuilderId!==pageId ||
            chat.data.agentId || chat.data.workspaceAccess!==false)) || saved?.data?.chatId!==id)
          throw new Problem(400,'invalid_text');
        await authorizeChatScopes(p,id);
        await runtime.ensureChatAccount(p);
        if (!(await runtime.models(p)).some(item=>item.id===model)) throw new Problem(400,'model_required');
        let pkg;
        if (input.package != null) {
          try { pkg=validatePackage(input.package); } catch { throw new Problem(400,'invalid_worker'); }
          if (pkg.manifest.kind!=='customPage' || !pkg.manifest.placements.includes('page')) throw new Problem(400,'invalid_worker');
        }
        const workerDraft={pageId,package:pkg ?? null,conversation:true,notifyOnCompletion:true};
        const requestHash=hash(JSON.stringify({id,prompt,model,workerDraft}));
        const result=await store.createRun(p,{chatId:id,agentId:chat.data.agentId,prompt,model,autoTitle:false,workspaceAccess:false,
          approvalMode:'ask',workerDraft,requestId,requestHash});
        worker.wake();
        return json(res,201,result);
      }
      if (resource==='chats' && id && action==='worker-draft' && req.method==='POST') {
        const chat=await store.get(p,'chat',id), input=await body(req);
        const prompt=textValue(input.prompt,4000), model=textValue(input.model,100), pageId=requireId(input.pageId);
        const selectedAgent=requireId(input.agentId);
        if (!prompt || !model || chat.data.pageBuilderId || chat.data.agentId !== selectedAgent) throw new Problem(400,'invalid_text');
        const agent=await store.get(p,'agent',chat.data.agentId);
        await workers.handle(p,['page-drafts',pageId],'GET');
        await runtime.ensureChatAccount(p);
        if (!(await runtime.models(p)).some(item=>item.id===model)) throw new Problem(400,'model_required');
        let pkg;
        if (input.package !== undefined && input.package !== null) {
          try { pkg=validatePackage(input.package); } catch { throw new Problem(400,'invalid_worker'); }
          if (pkg.manifest.kind!=='customPage' || !pkg.manifest.placements.includes('page'))
            throw new Problem(400,'invalid_worker');
        }
        const result=await store.createRun(p,{chatId:id,agentId:agent.id,prompt,model,autoTitle:false,
          workspaceAccess:false,approvalMode:'ask',workerDraft:{pageId,package:pkg ?? null}});
        worker.wake();
        return json(res,201,result);
      }
      if (resource==='chats' && id && ['run','fork'].includes(action) && req.method==='POST') {
        const chat=await store.get(p,'chat',id), input=await body(req,9*1024*1024);
        if (chat.data.pageBuilderId) throw new Problem(404,'not_found');
        const scopes=await authorizeChatScopes(p,id);
        if (action==='fork' && scopes.length) throw new Problem(403,'access_denied');
        const prompt=textValue(input.prompt,20000);
        if (!prompt) throw new Problem(400,'invalid_text');
        const agentId=chat.data.agentId;
        const agent=agentId ? await store.get(p,'agent',agentId) : null;
        const workspaceAccess=agent ? agent.data.workspaceAccess===true : chat.data.workspaceAccess!==false;
        const pageContext=workspaceAccess ? parsePageContext(input.pageContext) : undefined;
        const approvalMode=agent?.data.approvalMode ?? chat.data.approvalMode ?? 'ask';
        await runtime.ensureChatAccount(p);
        const model=textValue(input.model ?? '',100), effort=textValue(input.effort ?? '',30);
        const mode=parseChatMode(input.mode), skillIds=parseSkillIds(input.skillIds);
        await runtime.ensureCodexMode(p,mode);
        if (effort) {
          const selected=(await runtime.models(p)).find(m=>m.id===(model || agent?.data.model));
          if (!selected?.supportedEfforts?.includes(effort)) throw new Problem(400,'invalid_effort');
        }
        if (action==='fork') {
          const name=textValue(input.name ?? '',160);
          const result=await store.forkChat(p,id,requireId(input.runId),{prompt,model,effort,mode,skillIds,name,workspaceAccess,approvalMode,pageContext});
          worker.wake();
          return json(res,201,result);
        }
        const result=await store.createRun(p,{chatId:id,agentId,prompt,model,effort,mode,skillIds,attachments:validateAttachments(input.attachments),workspaceAccess,approvalMode,pageContext});
        worker.wake();
        return json(res,201,result);
      }
      if (resource==='runs') {
        if (!id && req.method==='GET') {
          const chatId=url.searchParams.get('chatId');
          if (chatId) await authorizeChatScopes(p,requireId(chatId));
          return json(res,200,await store.runs(p,chatId));
        }
        const run=await store.run(p,id);
        await authorizeChatScopes(p,run.chat_id);
        if (action==='page-draft' && req.method==='GET') {
          if (!run.data.workerDraft?.conversation || run.status!=='completed') throw new Problem(409,'worker_draft_not_ready');
          if (run.data.workerDraft.pageId!==requireId(url.searchParams.get('pageId'))) throw new Problem(403,'worker_denied');
          await workers.handle(p,['page-drafts',run.data.workerDraft.pageId],'GET');
          if (run.data.workerDraft.databaseId)
            await workers.handle(p,['catalog','database',run.data.workerDraft.databaseId],'GET');
          return json(res,200,parsePageConversation(run.data.result ?? '',{kind:run.data.workerDraft.kind ?? 'customPage',
            placement:run.data.workerDraft.placement ?? 'page'}));
        }
        if (action==='worker-draft' && req.method==='GET') {
          if (!run.data.workerDraft || run.status!=='completed') throw new Problem(409,'worker_draft_not_ready');
          await workers.handle(p,['page-drafts',run.data.workerDraft.pageId],'GET');
          return json(res,200,parseWorkerDraft(run.data.result ?? '',{kind:'customPage',placement:'page'}));
        }
        if (!action && req.method==='GET') return json(res,200,{id:run.id,status:run.status,chatId:run.chat_id});
        if (action==='retry' && req.method==='POST') {
          if (!['failed','cancelled'].includes(run.status)) throw new Problem(409,'retry_unavailable');
          if (run.data.workerDraft) await workers.handle(p,['page-drafts',run.data.workerDraft.pageId],'GET');
          const input=await body(req);
          await store.get(p,'chat',run.chat_id);
          const agent=run.agent_id ? await store.get(p,'agent',run.agent_id) : null;
          const chat=await store.get(p,'chat',run.chat_id);
          await runtime.ensureChatAccount(p);
          const model=textValue(input.model ?? run.data.model ?? '',100);
          const effort=textValue(input.effort ?? run.data.effort ?? '',30);
          const mode=parseChatMode(input.mode ?? run.data.mode ?? 'default');
          const skillIds=parseSkillIds(input.skillIds ?? run.data.skillIds ?? []);
          await runtime.ensureCodexMode(p,mode);
          const selected=(await runtime.models(p)).find(item=>item.id===(model || agent?.data.model));
          if (!selected) throw new Problem(400,'model_required');
          if (effort && !selected.supportedEfforts?.includes(effort)) throw new Problem(400,'invalid_effort');
          const workspaceAccess=agent ? agent.data.workspaceAccess===true : chat.data.workspaceAccess!==false;
          const approvalMode=agent?.data.approvalMode ?? chat.data.approvalMode ?? 'ask';
          const result=await store.retryRun(p,id,{model,effort,mode,skillIds,workspaceAccess,approvalMode});
          worker.wake();
          return json(res,201,result);
        }
        if (action==='feedback' && req.method==='POST') {
          const input=await body(req);
          if (input.feedback!==null && !['positive','negative'].includes(input.feedback)) throw new Problem(400,'invalid_feedback');
          if (run.status!=='completed') throw new Problem(409,'feedback_unavailable');
          return json(res,200,await store.setFeedback(p,id,input.feedback));
        }
        if (action==='events' && req.method==='GET') {
          let cursor=url.searchParams.get('after') ?? '0';
          // Subscribe before reading so a commit during the read cannot be missed.
          const subscription=events.subscribe(id);
          res.once('close',subscription.close);
          try {
            let page=await store.eventPage(p,id,cursor), terminalDeadline;
            if (res.destroyed) return;
            res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-accel-buffering':'no'});
            while (!res.destroyed) {
              const current=page ?? await store.eventPage(p,id,cursor);
              page=null;
              if (res.destroyed) break;
              const batch=current.events;
              // Send ready frames together without delaying the next page or live event.
              let output='';
              for (const e of batch) {
                if (res.destroyed) break;
                const frame='id: '+e.seq+'\ndata: '+JSON.stringify(e.data)+'\n\n';
                if (output && output.length+frame.length>32768) {
                  if (!res.write(output)) await waitForDrain(res);
                  output='';
                  if (res.destroyed) break;
                }
                cursor=e.seq;
                output+=frame;
              }
              if (output && !res.destroyed && !res.write(output)) await waitForDrain(res);
              if (res.destroyed) break;
              if (batch.length===500) continue;
              if (terminal.includes(current.status)) {
                const finalType=['failed','uncertain'].includes(current.status) ? 'error' : current.status;
                if (batch.some(e=>e.data.type===finalType)) break;
                // The terminal state can be committed just before its event.
                terminalDeadline ??= Date.now()+2000;
                if (Date.now()>=terminalDeadline) break;
              } else terminalDeadline=undefined;
              // Poll if the listener is disconnected or a notification was lost.
              await subscription.wait(terminalDeadline ? 100 : events.ready ? 5000 : 700);
            }
            res.end(); return;
          } finally {
            res.removeListener('close',subscription.close);
            subscription.close();
          }
        }
        if (action==='steer' && req.method==='POST') {
          if (run.data.workerDraft || run.data.workspaceTask) throw new Problem(409,'steering_unavailable');
          const input=await body(req);
          const text=textValue(input.text,4000);
          if (!text) throw new Problem(400,'name_required');
          const result=await store.steer(p,id,{messageId:requireId(input.messageId),text});
          return json(res,200,result);
        }
        if (action==='cancel' && req.method==='POST') {
          const uncertain=run.status==='running' && run.data.decision?.approved===true && Boolean(run.data.pending);
          const changed=await store.transition(id,['queued','running','approval'],uncertain ? 'uncertain' : 'cancelled',run.data);
          if (changed) await store.event(id,uncertain ? {type:'error',code:'action_uncertain'} : {type:'cancelled'});
          return json(res,200,{ok:true});
        }
        if (action==='approval' && req.method==='POST') {
          const input=await body(req);
          if (run.status!=='approval' || !run.data.pending || input.digest!==run.data.pending.digest || typeof input.approved!=='boolean' ||
              (input.forRun!==undefined && typeof input.forRun!=='boolean') || (!input.approved && input.forRun===true)) throw new Problem(409,'approval_changed');
          const forRun=input.approved && (input.forRun===true || run.data.pending.approvalMode==='run');
          const data={...run.data,decision:{digest:input.digest,approved:input.approved,forRun}};
          if (!(await store.transition(id,['approval'],'queued',data))) throw new Problem(409,'approval_changed');
          await store.event(id,{type:'decision',approved:input.approved});
          worker.wake();
          return json(res,200,{ok:true});
        }
      }
      throw new Problem(404,'not_found');
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      const toolErrors={PERMISSION_DENIED:[403,'access_denied'],RESOURCE_NOT_FOUND:[404,'resource_missing'],
        VERSION_CONFLICT:[409,'version_conflict'],VALIDATION_ERROR:[400,'invalid_mapping'],PARTIAL_FAILURE:[409,'search_console_provision']};
      const mapped=toolErrors[e?.code];
      json(res,e instanceof Problem ? e.status : mapped?.[0] ?? 500,{error:e instanceof Problem ? e.code : mapped?.[1] ?? 'internal_error',
        ...(e instanceof Problem && e.code==='worker_build_failed' && e.diagnostic ? {diagnostic:e.diagnostic} : {}),
        ...(e instanceof Problem && e.retryAfterSeconds ? {retryAfterSeconds:e.retryAfterSeconds} : {})},
        e instanceof Problem && e.code==='body_too_large' ? {connection:'close'} :
          e instanceof Problem && e.status===429 ? {'retry-after':String(e.retryAfterSeconds ?? 60)} :
          e instanceof Problem && ['webhook_verification_unavailable','webhook_verification_blocked'].includes(e.code)
            ? {'retry-after':'5'} : {});
    }
  });
  const tickWorkers=()=>{
    if (workerTick) return;
    workerTick=(async()=>{ for (let i=0;i<10;i++) {
      const scheduled=await workers.tick(), delivered=await workers.tickWebhooks();
      if (!scheduled && !delivered) break;
    } })()
      .catch(()=>{}).finally(()=>{workerTick=undefined;});
  };
  return {server,startWorker:()=>{ worker.start(); searchConsole.start();
      workerTimer=setInterval(tickWorkers,30000); tickWorkers();
      workerTimer.unref();
    },
    stopWorker:async()=>{ clearInterval(workerTimer); await Promise.all([worker.stop(),searchConsole.stop(),workerTick]); },closeCodex:()=>codex.close()};
}
if (process.argv[1] && new URL(import.meta.url).pathname===process.argv[1]) {
  const env=process.env;
  if (!env.AGENTS_DATABASE_URL) throw new Error('AGENTS_DATABASE_URL is required');
  const pool=new pg.Pool({connectionString:env.AGENTS_DATABASE_URL,max:10});
  const app=createAgentServer({pool,env});
  app.server.listen(Number(env.PORT ?? 8030),'0.0.0.0',()=>app.startWorker());
  for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>{
    const stopped=app.stopWorker(), closed=new Promise(resolve=>app.server.close(resolve));
    void Promise.all([stopped,closed]).then(()=>app.closeCodex()).finally(()=>pool.end());
  });
}
