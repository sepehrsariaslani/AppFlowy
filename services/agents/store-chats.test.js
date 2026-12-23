import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.js';

const workspace='00000000-0000-4000-8000-000000000001';
const user='00000000-0000-4000-8000-000000000002';
const chat='00000000-0000-4000-8000-000000000003';
const principal={workspace,user};

test('lists only chats owned by the signed-in workspace member',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    if (sql.startsWith('SELECT count(*) AS total FROM hambaft_agents.objects')) return {rows:[{total:'1'}]};
    return {rows:[{id:chat,name:'پژوهش',agent_id:null}]};
  }});

  assert.deepEqual(await store.chats(principal),{chats:[{id:chat,name:'پژوهش',agent_id:null}],next_offset:null});
  assert.match(calls[0][0],/workspace_id=\$1 AND owner_id=\$2 AND kind='chat'/);
  assert.deepEqual(calls[0][1],[workspace,user]);
  assert.match(calls[1][0],/workspace_id=\$1 AND owner_id=\$2 AND kind='chat'/);
  assert.deepEqual(calls[1][1],[workspace,user,50,0]);
  assert.match(calls[1][0],/LIMIT \$3 OFFSET \$4/);
});

test('reads a bounded chat transcript using owner and workspace scope',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    if (sql.startsWith('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects'))
      return {rows:[{id:chat,version:1,data:{name:'پژوهش'}}]};
    if (sql.startsWith("SELECT DISTINCT data->'workerDraft'")) return {rows:[]};
    if (sql.startsWith('SELECT count(*) AS total FROM hambaft_agents.runs')) return {rows:[{total:'1'}]};
    if (sql.startsWith('SELECT id,status,created_at,data->>'))
      return {rows:[{id:'run-1',status:'completed',prompt:'سلام',response:'درود'}]};
    throw new Error('Unexpected query: '+sql);
  }});

  assert.deepEqual(await store.chatTranscript(principal,chat),{
    id:chat,name:'پژوهش',agent_id:null,
    messages:[{id:'run-1',status:'completed',prompt:'سلام',response:'درود'}],next_offset:null,
  });
  assert.deepEqual(calls.map(([,params])=>params),[[workspace,user,'chat',chat],[workspace,user,chat],
    [workspace,user,chat],[workspace,user,chat,40,0]]);
  assert.match(calls[3][0],/LIMIT \$4 OFFSET \$5/);
});

test('a chat with scoped workspace data requires authorization before reading messages',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    if (sql.startsWith('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects'))
      return {rows:[{id:chat,version:1,data:{name:'پژوهش'}}]};
    if (sql.startsWith("SELECT DISTINCT data->'workerDraft'"))
      return {rows:[{page_id:chat,database_id:null}]};
    throw new Error('Messages must remain inaccessible');
  }});
  await assert.rejects(store.chatTranscript(principal,chat),{code:'access_denied'});
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1][1],[workspace,user,chat]);
});

test('auto title only replaces a pending first chat title still owned by this member',async()=>{
  const calls=[];
  const store=new Store({async query(sql,params){
    calls.push([sql,params]);
    return {rowCount:1,rows:[{id:chat}]};
  }});

  assert.equal(await store.autoTitle(principal,'00000000-0000-4000-8000-000000000004',{
    title:'برنامه‌ریزی سفر به شیراز',candidates:['سلام، سفر را برنامه‌ریزی کن','پژوهشگر'],
  }),true);
  assert.match(calls[0][0],/r\.workspace_id=\$3 AND r\.owner_id=\$4 AND r\.status='running'/);
  assert.match(calls[0][0],/r\.data->>'autoTitle'='true'/);
  assert.match(calls[0][0],/chat\.data->>'name'=ANY\(\$5::text\[\]\)/);
  assert.deepEqual(calls[0][1],['برنامه‌ریزی سفر به شیراز','00000000-0000-4000-8000-000000000004',workspace,user,
    ['سلام، سفر را برنامه‌ریزی کن','پژوهشگر']]);
});

test('marks only a first interactive run for automatic title generation',async()=>{
  for (const [hasPriorRun,expected] of [[false,true],[true,false]]) {
    let inserted;
    const client={async query(sql,params){
      if (sql.startsWith('SELECT 1 FROM hambaft_agents.runs')) return {rows:hasPriorRun ? [{'?column?':1}] : [],rowCount:Number(hasPriorRun)};
      if (sql.startsWith('INSERT INTO hambaft_agents.runs')) inserted=params[5];
      return {rows:[],rowCount:1};
    },release(){}};
    const store=new Store({async connect(){return client;}});

    await store.createRun(principal,{chatId:chat,prompt:'درخواست نخست',model:'model'});
    assert.equal(inserted.autoTitle,expected);
  }
});

test('stores the owner-selected workspace scope and approval policy with each run',async()=>{
  let inserted;
  const client={async query(sql,params){
    if (sql.startsWith('SELECT 1 FROM hambaft_agents.runs')) return {rows:[],rowCount:0};
    if (sql.startsWith('INSERT INTO hambaft_agents.runs')) inserted=params[5];
    return {rows:[],rowCount:1};
  },release(){}};
  const store=new Store({async connect(){return client;}});

  await store.createRun(principal,{chatId:chat,prompt:'بررسی جدول‌ها',model:'model',workspaceAccess:true,approvalMode:'run'});

  assert.equal(inserted.workspaceAccess,true);
  assert.equal(inserted.approvalMode,'run');
});
