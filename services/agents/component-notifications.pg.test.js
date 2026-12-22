import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Store } from './store.js';

const url=process.env.AGENTS_COMPONENT_TEST_DATABASE_URL;
test('notifications are scoped, claimed once and resume after approval',{skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url});
  try {
    const database=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(database,/^hambaft_agents_test_/,'Use a dedicated test database');
    await pool.query(`CREATE SCHEMA hambaft_agents;
      CREATE TABLE hambaft_agents.runs(id uuid PRIMARY KEY,workspace_id uuid,owner_id uuid,chat_id uuid,
        status text,data jsonb,updated_at timestamptz DEFAULT now())`);
    const workspace=randomUUID(),user=randomUUID(),chat=randomUUID(),page=randomUUID(),run=randomUUID();
    const insert=async(id,owner,chatId,status,data)=>pool.query(
      'INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,status,data) VALUES($1,$2,$3,$4,$5,$6)',
      [id,workspace,owner,chatId,status,data]);
    await insert(run,user,chat,'approval',{workerDraft:{notifyOnCompletion:true,pageId:page}});
    await insert(randomUUID(),randomUUID(),randomUUID(),'completed',{notifyOnCompletion:true});
    const store=new Store(pool), principal={workspace,user};
    assert.deepEqual(await store.claimBuilderNotifications(principal,[chat]),[]);
    assert.deepEqual((await store.claimBuilderNotifications(principal)).map(row=>[row.id,row.status,row.page_id]),[[run,'approval',page]]);
    assert.deepEqual(await store.claimBuilderNotifications(principal),[]);
    await pool.query("UPDATE hambaft_agents.runs SET status='completed' WHERE id=$1",[run]);
    assert.equal((await store.claimBuilderNotifications(principal))[0].status,'completed');
    assert.deepEqual(await store.claimBuilderNotifications(principal),[]);
    const normal=randomUUID();
    await insert(normal,user,randomUUID(),'completed',{notifyOnCompletion:true});
    const [notification]=await store.claimBuilderNotifications(principal);
    assert.equal(notification.id,normal);
    assert.equal(notification.page_id,null);
  } finally { await pool.end(); }
});
