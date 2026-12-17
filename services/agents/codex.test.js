import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeCodex, codexConfigured } from './codex.js';
import { vault } from './security.js';

const p={workspace:randomUUID(),user:randomUUID()};
const credentials={tokens:{access_token:'access',refresh_token:'refresh'}};
function fixture() {
  const box=vault(randomBytes(32).toString('base64'));
  let record,active,rpc,mode='text',reply,thread,turn,goalStart,goalSettings;
  const pool={
    async query(sql,args) {
      if (sql.includes('chatgpt_vm_owner')) return {rows:[{owner_id:p.user}]};
      if (sql.startsWith('INSERT INTO hambaft_agents.objects')) {
        record={id:args[0],data:args[3]}; return {rows:[],rowCount:1};
      }
      throw new Error('Unexpected query');
    },
    async connect() {
      return {
        async query(sql,args) {
          if (sql.startsWith('SELECT data')) return {rows:record?.id===args[0] ? [record] : []};
          if (sql.startsWith('UPDATE')) { record.data=args[0]; return {rowCount:1}; }
          return {rows:[]};
        },
        release() {}
      };
    }
  };
  const store={
    async selectChatgpt(_,id) { active=id; },
    async activeChatgpt() { return active; },
    async get(_,kind,id) { assert.equal(kind,'connection'); assert.equal(id,record.id); return record; }
  };
  class FakeRpc extends EventEmitter {
    constructor(dir) { super(); this.dir=dir; rpc=this; }
    async init() {}
    async close() {}
    reply(id,value) { reply={id,value}; }
    async request(method,params) {
      if (method==='account/login/start') return {type:'chatgptDeviceCode',loginId:'login',verificationUrl:'https://auth.openai.com/codex/device',userCode:'ABCD-1234'};
      if (method==='account/read') return {account:{type:'chatgpt',email:'owner@example.test'}};
      if (method==='model/list') return params.cursor ? {data:[{id:'m2',displayName:'Second'}],nextCursor:null}
        : {data:[{id:'m1',displayName:'First',defaultReasoningEffort:'low',
          supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'medium'}]},
          {id:'hidden',hidden:true}],nextCursor:'next'};
      if (method==='thread/start') { thread=params; return {thread:{id:'thread'}}; }
      if (method==='thread/settings/update') { goalSettings=params; return {}; }
      if (method==='thread/goal/set') {
        goalStart=params;
        setImmediate(()=>{
          this.emit('notification',{method:'item/agentMessage/delta',params:{threadId:'thread',delta:'Goal done'}});
          this.emit('notification',{method:'thread/goal/updated',params:{threadId:'thread',turnId:'turn',goal:{threadId:'thread',objective:params.objective,status:'complete',tokensUsed:12}}});
        });
        return {goal:{threadId:'thread',objective:params.objective,status:'active'}};
      }
      if (method==='turn/start') {
        turn=params;
        setImmediate(()=>{
          if (mode==='tool') this.emit('request',{id:99,method:'item/tool/call',params:{threadId:'thread',namespace:'hambast',tool:'read_page',arguments:{page_id:'page'}}});
          else {
            this.emit('notification',{method:'item/agentMessage/delta',params:{threadId:'thread',delta:'Hello'}});
            this.emit('notification',{method:'turn/completed',params:{threadId:'thread',turn:{status:'completed'}}});
          }
        });
        return {turn:{id:'turn'}};
      }
      throw new Error('Unexpected RPC '+method);
    }
    async authorize() {
      await writeFile(join(this.dir,'home','auth.json'),JSON.stringify(credentials),{mode:0o600});
      this.emit('notification',{method:'account/login/completed',params:{loginId:'login',success:true}});
    }
  }
  const api=makeCodex({pool,store,vault:box,env:{AGENTS_CHATGPT_CODEX_BIN:'/trusted/codex',
    AGENTS_CHATGPT_SELF_HOSTED_VM:'true',AGENTS_CHATGPT_HOST_ID:'urn:uuid:'+randomUUID()},
    createRpc:dir=>new FakeRpc(dir),checkBinary:async()=>{}});
  return {api,box,get rpc(){return rpc;},get record(){return record;},get reply(){return reply;},
    get thread(){return thread;},get turn(){return turn;},get goalStart(){return goalStart;},get goalSettings(){return goalSettings;},set mode(v){mode=v;}};
}
test('a configured but missing Codex executable disables the connection',async()=>{
  const api=makeCodex({pool:{},store:{},vault:vault(randomBytes(32).toString('base64')),
    env:{AGENTS_CHATGPT_CODEX_BIN:'/missing/codex'},checkBinary:async()=>{throw new Error('missing executable');}});
  assert.equal(await api.allowed(p),false);
  await assert.rejects(api.start(p),{code:'codex_unavailable'});
  await api.close();
});
async function connected(f) {
  const login=await f.api.start(p);
  assert.deepEqual(Object.keys(login).sort(),['id','userCode','verificationUrl']);
  assert.equal((await f.api.status(p,login.id)).state,'pending');
  await assert.rejects(f.api.status({...p,user:randomUUID()},login.id),{code:'login_missing'});
  await f.rpc.authorize();
  let state='pending';
  for (let n=0;n<100;n++) {
    state=(await f.api.status(p,login.id)).state;
    if (state!=='pending') break;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(state,'completed');
}
test('device login seals credentials and lists the active account catalog',async()=>{
  assert.equal(codexConfigured({AGENTS_CHATGPT_CODEX_BIN:'relative'}),false);
  const f=fixture(); await connected(f);
  assert.equal(f.record.data.authMode,'codex');
  assert.ok(!JSON.stringify(f.record).includes('refresh"'));
  assert.deepEqual(f.box.open(f.record.data.secret,p.workspace+':'+p.user+':'+f.record.id),{codexAuth:credentials});
  assert.equal(await f.api.isActive(p),true);
  assert.deepEqual(await f.api.models(p),[
    {id:'m1',name:'First',isDefault:false,hidden:false,supportedEfforts:['low','medium'],defaultEffort:'low'},
    {id:'m2',name:'Second',isDefault:false,hidden:false,supportedEfforts:[]},
    {id:'hidden',name:'hidden',isDefault:false,hidden:true,supportedEfforts:[]}
  ]);
  const firstCatalogRpc=f.rpc;
  await f.api.models(p);
  assert.equal(f.rpc,firstCatalogRpc,'catalog should not wait for an in-progress turn');
});
test('Codex streams text and returns tool requests for Hambaft approval',async()=>{
  const f=fixture(); await connected(f);
  const deltas=[];
  const opts={model:'m1',effort:'medium',instructions:'Answer',history:[{role:'user',content:'Hi'}],
    tools:[{name:'read_page',description:'Read',parameters:{type:'object'}}],
    signal:new AbortController().signal,onDelta:async d=>deltas.push(d)};
  assert.deepEqual(await f.api.turn(p,opts),{text:'Hello'});
  assert.deepEqual(deltas,['Hello']);
  assert.equal(f.thread.sandbox,undefined);
  assert.notEqual(f.thread.cwd,f.rpc.dir+'/home');
  assert.equal(f.thread.permissions,'hambaft');
  assert.equal(f.thread.dynamicTools[0].name,'hambast');
  assert.equal(f.thread.dynamicTools[0].tools[0].name,'read_page');
  assert.equal(f.turn.effort,'medium');
  assert.equal(f.turn.sandboxPolicy,undefined);
  await f.api.turn(p,{...opts,mode:'plan'});
  assert.deepEqual(f.turn.collaborationMode,{mode:'plan',settings:{model:'m1',reasoning_effort:'medium',developer_instructions:null}});
  await f.api.turn(p,{...opts,history:[{role:'user',content:[{type:'input_text',text:'Describe'},
    {type:'input_image',image_url:'data:image/png;base64,abc='}]}]});
  assert.deepEqual(f.turn.input.at(-1),{type:'image',url:'data:image/png;base64,abc='});
  assert.ok(!f.turn.input[0].text.includes('abc='));
  f.mode='tool';
  const result=await f.api.turn(p,opts);
  assert.equal(result.call.name,'read_page');
  assert.deepEqual(JSON.parse(result.call.arguments),{page_id:'page'});
  assert.equal(f.reply.value.result.success,false);
});

test('Plan uses Codex collaboration mode and Goal uses the native bounded goal API',async()=>{
  const f=fixture(); await connected(f);
  const deltas=[];
  const result=await f.api.turn(p,{model:'m1',effort:'high',mode:'goal',objective:'Finish the task',instructions:'Answer safely',
    history:[{role:'user',content:'Finish the task'}],tools:[],signal:new AbortController().signal,onDelta:async d=>deltas.push(d)});
  assert.deepEqual(result,{text:'Goal done',goal:{threadId:'thread',objective:'Finish the task',status:'complete',tokensUsed:12}});
  assert.equal(f.thread.ephemeral,false);
  assert.deepEqual(f.goalSettings,{threadId:'thread',model:'m1',effort:'high'});
  assert.equal(f.goalStart.origin,'user');
  assert.equal(f.goalStart.objective,'Finish the task');
  assert.equal(f.goalStart.status,'active');
  assert.equal(f.goalStart.tokenBudget,20000);
  assert.deepEqual(deltas,['Goal done']);
});

test('active Codex connections are checked without requesting legacy OAuth credentials',async()=>{
  const {makeRuntime}=await import('./runtime.js');
  let active=true,allowed=true,legacy=0;
  const runtime=makeRuntime({store:{async activeChatgpt(){return 'connection';}},
    oauth:{async credentials(){legacy++; return {token:'legacy'};}},
    codex:{async isActive(){return active;},async allowed(){return allowed;}}});
  await runtime.ensureChatAccount(p);
  assert.equal(legacy,0);
  await runtime.ensureCodexMode(p,'plan');
  allowed=false;
  await assert.rejects(runtime.ensureChatAccount(p),{code:'codex_unavailable'});
  assert.equal(legacy,0);
  active=false;
  await assert.rejects(runtime.ensureCodexMode(p,'goal'),{code:'codex_mode_required'});
  await runtime.ensureChatAccount(p);
  assert.equal(legacy,1);
});

test('@ skill references are resolved in owner scope and added to Codex instructions',async()=>{
  const {makeRuntime}=await import('./runtime.js');
  const skillId=randomUUID(), runId=randomUUID();
  const skill={id:skillId,version:2,data:{name:'Research',instructions:'Cite trusted sources.'}};
  let final;
  const store={
    async get(_,kind,id) { assert.equal(kind,'skill'); assert.equal(id,skillId); return skill; },
    async list() { return []; },
    async active() { return true; },
    async event() {},
    async transition(_,from,to,data) { if (to==='completed') final=data; return true; },
  };
  const pool={
    async query() { return {rows:[]}; },
    async connect() { return {async query(sql) {
      if (sql.includes('coalesce(sum')) return {rows:[{n:0}]};
      return {rows:[],rowCount:1};
    },release(){}}; },
  };
  const runtime=makeRuntime({pool,store,auth:{async workspace(){return 'token';}},codex:{
    async isActive(){return true;},
    async turn(_,args) { assert.match(args.instructions,/Cite trusted sources/); return {text:'Done'}; },
  },integrations:{async catalog(){return [];}}});
  const row={id:runId,chat_id:randomUUID(),created_at:new Date(),agent_id:null,
    data:{principal:p,prompt:'Research this',model:'m1',skillIds:[skillId],history:[],steps:0}};

  await runtime.run(row);
  assert.equal(final.result,'Done');
  assert.deepEqual(final.skillVersions,[[skillId,2]]);
});

test('Codex agent writes follow the existing approval and permission path',async()=>{
  const {makeRuntime}=await import('./runtime.js');
  const page=randomUUID(), agentId=randomUUID(), runId=randomUUID();
  const agent={id:agentId,version:1,data:{instructions:'Help',skills:[],connections:[],tools:['create_page'],
    sources:[],workspaceAccess:true,maxSteps:3}};
  const events=[], transitions=[];
  let writes=0, turns=0;
  const store={
    async get(_,kind) { assert.equal(kind,'agent'); return agent; },
    async list() { return []; },
    async active() { return true; },
    async event(_,e) { events.push(e); },
    async transition(_,from,to,data) { transitions.push({to,data:structuredClone(data)}); return true; }
  };
  const pool={
    async query() { return {rows:[]}; },
    async connect() { return {async query(sql) {
      if (sql.includes('coalesce(sum')) return {rows:[{n:0}]};
      return {rows:[],rowCount:1};
    },release(){}}; }
  };
  const auth={async workspace(){return 'token';},async cloud(path,token,options={}) {
    assert.equal(token,'token');
    if (path==='/api/workspace?include_role=true') return [{workspace_id:p.workspace,role:'Owner'}];
    if (path.includes('/folder?root_view_id=')) return {view_id:page,access_level:50,is_locked:false};
    assert.equal(options.method,'POST'); writes++; return {view_id:page};
  }};
  const codex={async isActive(){return true;},async turn(_,args) {
    assert.equal(args.effort,'medium');
    assert.equal(args.mode,'goal');
    turns++;
    if (turns===1) return {text:'',call:{type:'function_call',name:'create_page',call_id:'call',
      arguments:JSON.stringify({parent_id:page,name:'New',body:'Text'})}};
    assert.ok(args.history.some(x=>x.type==='function_call_output'));
    await args.onDelta('Done'); return {text:'Done'};
  }};
  const runtime=makeRuntime({pool,store,auth,codex,integrations:{async catalog(){return [];}}});
  const row={id:runId,agent_id:agentId,chat_id:randomUUID(),created_at:new Date(),
    data:{principal:p,prompt:'Create',model:'m1',effort:'medium',mode:'goal',history:[],steps:0}};
  await runtime.run(row);
  assert.equal(writes,0);
  assert.equal(transitions.at(-1).to,'approval');
  const data=transitions.at(-1).data;
  assert.ok(data.pending.digest);
  await runtime.run({...row,data:{...data,decision:{digest:data.pending.digest,approved:true}}});
  assert.equal(writes,1);
  assert.equal(transitions.at(-1).to,'completed');
  assert.equal(transitions.at(-1).data.result,'Done');
  assert.ok(events.some(e=>e.type==='approval'));
});
