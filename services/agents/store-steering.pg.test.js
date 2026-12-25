import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Store } from './store.js';

const url=process.env.AGENTS_STEERING_TEST_DATABASE_URL;
test('steering is scoped, idempotent and serialized with completion', {skip:!url}, async()=>{
  const pool=new pg.Pool({connectionString:url});
  let created=false;
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_steering_test_/);
    // Refuse to touch any existing application schema.
    const exists=(await pool.query("SELECT 1 FROM pg_namespace WHERE nspname='hambaft_agents'")).rowCount;
    assert.equal(exists,0);
    await pool.query(`CREATE SCHEMA hambaft_agents;
      CREATE TABLE hambaft_agents.runs(id uuid PRIMARY KEY,workspace_id uuid,owner_id uuid,status text,
        data jsonb,steering_version bigint NOT NULL DEFAULT 0,updated_at timestamptz,lease_until timestamptz);
      CREATE TABLE hambaft_agents.events(seq bigserial PRIMARY KEY,run_id uuid REFERENCES hambaft_agents.runs(id),data jsonb);`);
    created=true;
    const p={workspace:randomUUID(),user:randomUUID()},id=randomUUID(),messageId=randomUUID();
    await pool.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,status,data) VALUES($1,$2,$3,'running','{}')",
      [id,p.workspace,p.user]);
    const store=new Store(pool);
    await assert.rejects(store.steer({...p,user:randomUUID()},id,{messageId,text:'private'}),{code:'not_found'});
    const results=await Promise.all(Array.from({length:5},()=>store.steer(p,id,{messageId,text:'اصلاح مسیر'})));
    assert.ok(results.every(r=>r.version===1));
    await assert.rejects(store.steer(p,id,{messageId,text:'different'}),{code:'steering_conflict'});
    assert.equal((await store.steeringAfter(id,0)).length,1);
    assert.equal(await store.transition(id,['running'],'completed',{}),false);
    assert.equal(await store.transition(id,['running'],'approval',{}),false);
    assert.equal(await store.transition(id,['running'],'completed',{steeringVersion:1}),true);
    await assert.rejects(store.steer(p,id,{messageId:randomUUID(),text:'late'}),{code:'steering_unavailable'});
  } finally {
    if (created) await pool.query('DROP SCHEMA hambaft_agents CASCADE');
    await pool.end();
  }
});
