import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { makeCodexGmailOAuth } from './codex-gmail-oauth.js';
import { makeGmailStore } from './codex-gmail-store.js';
import { makeMailbox } from './mailbox.js';
import { Problem } from './security.js';
import { pathToFileURL } from 'node:url';

const str={type:'string'};
const schema=(required=[],optional={})=>({type:'object',properties:{...Object.fromEntries(required.map(k=>[k,str])),...optional},required,additionalProperties:false});
const definitions=[
  ['gmail_accounts','List connected Gmail accounts. Tokens are never returned.',schema(),true],
  ['gmail_connect','Start Google sign-in for another account. Open the returned URL on this host and finish consent in the browser.',schema(),false],
  ['gmail_connection_status','Check Google OAuth configuration and the last sign-in attempt. Setup instructions are in doc/codex-gmail.fa.md.',schema(),true],
  ['gmail_disconnect','Remove a local account and attempt to revoke its Google grant. Only use when explicitly requested.',schema(['account'],{confirm:{type:'boolean'}}),false],
  ['gmail_inbox','Read recent inbox summaries across connected accounts. Optional query uses Gmail search syntax; cursors are per account.',schema([],{query:str,cursors:{type:'object',additionalProperties:str}}),true],
  ['gmail_search','Search one connected account using Gmail query syntax. Returns message and thread IDs and a next page token.',schema(['account'],{query:str,page:str}),true],
  ['gmail_thread','Read a conversation, including message bodies and attachment metadata.',schema(['account','id']),true],
  ['gmail_message','Read one message and attachment metadata.',schema(['account','id']),true],
  ['gmail_labels','List Gmail labels in one account.',schema(['account']),true],
  ['gmail_drafts','List drafts in one account with optional Gmail query and page token.',schema(['account'],{query:str,page:str}),true],
  ['gmail_draft_read','Read a draft by its draft ID.',schema(['account','id']),true],
  ['gmail_attachment','Retrieve one attachment as base64url. Use IDs from a message or thread.',schema(['account','id','attachment']),true],
  ['gmail_modify','Change labels or move a message. Use only for an explicitly requested change.',schema(['account','id','operation'],{label:str}),false],
  ['gmail_create_label','Create a label in the selected account. Use only when requested.',schema(['account','name']),false],
  ['gmail_draft','Create a draft. Use only when the user requests saving a draft.',schema(['account','to','subject','body'],{cc:str,bcc:str}),false],
  ['gmail_draft_update','Update a plain text draft. Use only when requested. Drafts with rich content are protected.',schema(['account','id','to','subject','body'],{cc:str,bcc:str}),false],
  ['gmail_send','Send a new email. Use only when the user explicitly authorizes sending these recipients and content.',schema(['account','to','subject','body'],{cc:str,bcc:str}),false],
  ['gmail_reply','Send a reply in the original thread. Use only when the user explicitly authorizes this reply.',schema(['account','id','to','body'],{cc:str,bcc:str}),false],
  ['gmail_forward','Forward a message and its attachments. Use only when the user explicitly authorizes forwarding.',schema(['account','id','to','subject','body'],{cc:str,bcc:str}),false],
  ['gmail_send_draft','Send a saved Gmail draft. Use only when the user explicitly requests sending this draft.',schema(['account','id']),false],
];
export function makeCodexGmailTools({oauth=makeCodexGmailOAuth(),mailbox=makeMailbox({oauth})}={}) {
  const tools=definitions.map(([name,description,inputSchema,readOnlyHint])=>({name,description,inputSchema,
      annotations:{readOnlyHint,destructiveHint:['gmail_disconnect','gmail_modify','gmail_send','gmail_reply','gmail_forward','gmail_send_draft'].includes(name),openWorldHint:true}}));
  async function call(name,args={}) {
    const def=tools.find(t=>t.name===name);
    if (!def || !args || typeof args!=='object' || Array.isArray(args)) throw new Problem(400,'invalid_arguments');
    const props=def.inputSchema.properties;
    if (Object.keys(args).some(k=>!Object.hasOwn(props,k)) || def.inputSchema.required.some(k=>typeof args[k]!=='string') ||
      Object.entries(args).some(([k,v])=>props[k].type==='string' && (typeof v!=='string' || v.length>20000) ||
        props[k].type==='boolean' && typeof v!=='boolean' || props[k].type==='object' && (!v || typeof v!=='object' || Array.isArray(v)))) throw new Problem(400,'invalid_arguments');
    if (name==='gmail_accounts') return await oauth.accounts();
    if (name==='gmail_connect') return {url:(await oauth.begin()).url,instruction:'Open the URL in a browser on the same host, then check gmail_connection_status.'};
    if (name==='gmail_connection_status') return {status:oauth.status(),...await oauth.configuration()};
    if (name==='gmail_disconnect') {
      if (args.confirm!==true) throw new Problem(400,'confirmation_required');
      return await oauth.disconnect(args.account);
    }
    if (name==='gmail_inbox') {
      const accounts=await oauth.accounts();
      if (accounts.length>50) throw new Problem(400,'too_many_accounts');
      if (args.cursors && Object.values(args.cursors).some(v=>typeof v!=='string' || v.length>2000)) throw new Problem(400,'invalid_arguments');
      const selected=args.cursors ? accounts.filter(a=>Object.hasOwn(args.cursors,a.id)) : accounts;
      const results=await Promise.all(selected.map(async a=>{
        try { const page=await mailbox.handle(null,a.id,'list',{query:args.query || 'in:inbox',page:args.cursors?.[a.id] ?? ''}); return {account:a,...page}; }
        catch(e) { return {account:a,error:e instanceof Problem ? e.code : 'integration_failed'}; }
      }));
      return {messages:results.flatMap(r=>(r.messages ?? []).map(m=>({...m,account:r.account.email}))).sort((a,b)=>b.date-a.date),
        nextCursors:Object.fromEntries(results.filter(r=>r.nextPage).map(r=>[r.account.id,r.nextPage])),
        errors:results.filter(r=>r.error).map(r=>({account:r.account.email,error:r.error}))};
    }
    if (name==='gmail_draft_update') return await mailbox.handle(null,args.account,'draft',{...args,draftId:args.id});
    if (name==='gmail_forward') return await mailbox.handle(null,args.account,'send',{...args,forwardId:args.id});
    const actions={gmail_search:'list',gmail_thread:'thread',gmail_message:'message',gmail_labels:'labels',gmail_attachment:'attachment',
      gmail_drafts:'draft-list',gmail_draft_read:'draft-read',
      gmail_modify:'modify',gmail_create_label:'create-label',gmail_draft:'draft',gmail_send:'send',gmail_reply:'reply',gmail_send_draft:'send-draft'};
    return await mailbox.handle(null,args.account,actions[name],args);
  }
  return {tools,call,close:()=>oauth.close()};
}
export async function serve() {
  const app=makeCodexGmailTools();
  const server=new Server({name:'codex-gmail',version:'1.0.0'},{capabilities:{tools:{}}});
  server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:app.tools}));
  server.setRequestHandler(CallToolRequestSchema,async({params})=>{
    try {const result=await app.call(params.name,params.arguments); return {content:[{type:'text',text:JSON.stringify(result)}]};}
    catch(e) {return {isError:true,content:[{type:'text',text:JSON.stringify({error:e instanceof Problem ? e.code : 'integration_failed'})}]};}
  });
  const transport=new StdioServerTransport();
  server.onclose=()=>app.close();
  await server.connect(transport);
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]==='setup') {
    try {
      if (!process.argv[3]) throw new Error();
      await makeGmailStore().installClient(process.argv[3]);
      process.stdout.write('تنظیم OAuth ذخیره شد. اکنون فرمان connect را اجرا کنید.\n');
    } catch {process.stderr.write('تنظیم ذخیره نشد. فایل Desktop app را بررسی کنید. اگر client.json وجود دارد، از جایگزینی خودکار خودداری شد.\n');process.exitCode=1;}
  } else if (process.argv[2]==='connect') {
    const oauth=makeCodexGmailOAuth();
    try {const flow=await oauth.begin(); process.stdout.write('این نشانی را در مرورگر همین میزبان باز کنید:\n'+flow.url+'\n');
      const result=await flow.completion; process.stdout.write(result==='connected' ? 'حساب متصل شد.\n' : 'اتصال کامل نشد.\n');
      if (result!=='connected') process.exitCode=1;
    } catch(e) {process.stderr.write('اتصال شروع نشد. فایل client.json و دسترسی پورت را بررسی کنید.\n'); process.exitCode=1;}
    finally {oauth.close();}
  } else await serve();
}
