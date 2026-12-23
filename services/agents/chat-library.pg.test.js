import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { chatInbox, chatPins, readInboxItem, searchChats, setChatPin, setChatReaction } from './chat-library.js';
import { Problem } from './security.js';
import { deleteChatFolder, listChatFolders, moveChatToFolder, saveChatFolder } from './chat-folders.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('private chat search and pins enforce workspace, owner and scoped access', {skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url});
  const p={workspace:randomUUID(),user:randomUUID()}, other={...p,user:randomUUID()};
  const store=new Store(pool);
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    const insertChat=async(owner,name,extra={})=>{
      const id=randomUUID();
      await pool.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'chat',$4)",
        [id,owner.workspace,owner.user,{name,...extra}]);
      return id;
    };
    const insertRun=async(owner,chat,data)=>{
      const id=randomUUID();
      await pool.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,status,data) VALUES($1,$2,$3,$4,'completed',$5)",
        [id,owner.workspace,owner.user,chat,data]);
      return id;
    };
    const own=await insertChat(p,'گفت‌وگو'), foreign=await insertChat(other,'کلید');
    const scoped=await insertChat(p,'محدود'), builder=await insertChat(p,'سازنده',{pageBuilderId:randomUUID()});
    const run=await insertRun(p,own,{prompt:'کلید پژوهش',result:'پاسخ مهم'});
    await insertRun(other,foreign,{prompt:'کلید',result:'خصوصی'});
    await insertRun(p,scoped,{prompt:'کلید',result:'محدود',workerDraft:{pageId:randomUUID()}});
    await insertRun(p,builder,{prompt:'کلید',result:'سازنده'});
    store.authorizeChatScopes=async(_,id)=>{ if (id===scoped) throw new Problem(403,'access_denied'); };
    const found=await searchChats(store,p,{query:'كليد'});
    assert.deepEqual(found.chats.map(c=>c.id),[own]);
    assert.match(found.chats[0].excerpt,/کلید/);
    assert.deepEqual((await searchChats(store,p,{query:'مهم'})).chats.map(c=>c.id),[own]);
    assert.equal((await searchChats(store,p,{query:'%_'})).chats.length,0);
    await assert.rejects(setChatPin(store,other,own,{runId:run,pinned:true}),{code:'not_found'});
    await assert.rejects(setChatPin(store,p,scoped,{runId:run,pinned:true}),{code:'access_denied'});
    await setChatPin(store,p,own,{runId:run,pinned:true});
    assert.equal((await chatPins(store,p,own))[0].id,run);
    await setChatPin(store,p,own,{runId:run,pinned:false});
    assert.deepEqual(await chatPins(store,p,own),[]);
    await assert.rejects(setChatPin(store,p,own,{runId:run,pinned:'yes'}),{code:'invalid_data'});
    await setChatReaction(store,p,own,{runId:run,role:'user',reaction:'💡',active:true});
    await setChatReaction(store,p,own,{runId:run,role:'assistant',reaction:'👍',active:true});
    await setChatReaction(store,p,own,{runId:run,role:'user',reaction:'💡',active:false});
    assert.deepEqual((await store.run(p,run)).data.reactions,{user:[],assistant:['👍']});
    await assert.rejects(setChatReaction(store,other,own,{runId:run,role:'user',reaction:'👍',active:true}),{code:'not_found'});
    await assert.rejects(setChatReaction(store,p,own,{runId:run,role:'user',reaction:'<script>',active:true}),{code:'invalid_data'});
    const inboxRun=await insertRun(p,own,{prompt:'کار',result:'نتیجه',notifyOnCompletion:true});
    await insertRun(p,scoped,{prompt:'محدود',notifyOnCompletion:true,workerDraft:{pageId:randomUUID()}});
    assert.deepEqual((await chatInbox(store,p)).map(item=>item.id),[inboxRun]);
    await readInboxItem(store,p,inboxRun);
    assert.deepEqual(await chatInbox(store,p),[]);
    await assert.rejects(readInboxItem(store,other,inboxRun),{code:'not_found'});
    const folder=await saveChatFolder(store,p,{name:'پژوهش'});
    await assert.rejects(saveChatFolder(store,p,{name:'پژوهش'}),{code:'folder_exists'});
    const foreignFolder=await saveChatFolder(store,other,{name:'خصوصی'});
    await assert.rejects(moveChatToFolder(store,p,own,foreignFolder.id),{code:'not_found'});
    await assert.rejects(moveChatToFolder(store,p,scoped,folder.id),{code:'access_denied'});
    await moveChatToFolder(store,p,own,folder.id);
    assert.deepEqual((await listChatFolders(store,p))[0].chats,[{id:own,name:'گفت‌وگو'}]);
    const renamed=await saveChatFolder(store,p,{name:'بررسی',version:folder.version},folder.id);
    await assert.rejects(deleteChatFolder(store,p,folder.id,{version:folder.version}),{code:'version_conflict'});
    await deleteChatFolder(store,p,folder.id,{version:renamed.version});
    assert.deepEqual(await listChatFolders(store,p),[]);
    assert.equal((await store.get(p,'chat',own)).data.name,'گفت‌وگو');
    await moveChatToFolder(store,p,own,null);
  } finally { await pool.end(); }
});
