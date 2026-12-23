import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Store } from './store.js';
import { deleteSkill, deleteSkillView, findSkillNames, listSkills, listSkillViews, saveSkillView, skillOptions } from './skill-library.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('skill library persists scoped views, edits and paginates real skills', {skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url}), store=new Store(pool);
  const p={workspace:randomUUID(),user:randomUUID()}, other={...p,user:randomUUID()};
  const otherWorkspace={...p,workspace:randomUUID()};
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false)');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,created_at timestamptz DEFAULT now())');
    await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    const skill=await store.save(p,'skill',{name:'پژوهش',description:'منابع معتبر',instructions:'بررسی کن',category:'تحقیق'});
    const foreign=await store.save(other,'skill',{name:'خصوصی',category:'تحقیق'});
    await store.save(otherWorkspace,'skill',{name:'فضای دیگر'});
    const agent=await store.save(p,'agent',{name:'پژوهشگر',skills:[skill.id]});
    let result=await listSkills(pool,p,{q:'منابع',sort:'name',direction:'asc',category:'تحقیق'});
    assert.equal(result.total,1);
    assert.deepEqual(result.items[0].agents,[{id:agent.id,name:'پژوهشگر'}]);
    assert.deepEqual(result.categories,['تحقیق']);
    assert.equal((await listSkills(pool,other,{q:'پژوهش'})).total,0);
    assert.equal((await listSkills(pool,p,{q:'%_'})).total,0);
    await assert.rejects(listSkills(pool,p,{sort:'constructor'}),{code:'invalid_data'});
    assert.deepEqual((await findSkillNames(pool,p,'پژوهش')).map(x=>x.id),[skill.id]);
    assert.deepEqual(await findSkillNames(pool,p,'خصوصی'),[]);
    const legacy=await store.save(p,'skill',{name:'پژوهش',description:'منابع معتبر',instructions:'بررسی کن'},skill.id,skill.version);
    assert.equal(legacy.data.category,'تحقیق');
    const updated=await store.save(p,'skill',{...legacy.data,category:'نوشتن'},skill.id,legacy.version);
    await assert.rejects(deleteSkill(pool,p,skill.id,{version:skill.version}),{code:'version_conflict'});
    await assert.rejects(deleteSkill(pool,other,skill.id,{version:updated.version}),{code:'version_conflict'});
    const config={name:'نمای پژوهش',layout:'board',sort:'category',direction:'asc',category:'نوشتن'};
    const view=await saveSkillView(pool,p,config);
    await assert.rejects(saveSkillView(pool,p,config),{code:'view_exists'});
    assert.deepEqual(await listSkillViews(pool,other),[]);
    assert.deepEqual((await listSkillViews(pool,p))[0],view);
    await assert.rejects(saveSkillView(pool,other,{...config,version:1},view.id),{code:'version_conflict'});
    const changed=await saveSkillView(pool,p,{...config,layout:'gallery',version:1},view.id);
    assert.equal(changed.version,2);
    await assert.rejects(deleteSkillView(pool,p,view.id,{version:1}),{code:'version_conflict'});
    await deleteSkillView(pool,p,view.id,{version:2});
    assert.deepEqual(await listSkillViews(pool,p),[]);
    await assert.rejects(saveSkillView(pool,p,{...config,sort:['name']}),{code:'invalid_data'});
    await pool.query(`INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data)
      SELECT gen_random_uuid(),$1,$2,'skill',jsonb_build_object('name','Skill ' || n)
      FROM generate_series(1,205) n`,[p.workspace,p.user]);
    const first=await skillOptions(pool,p,0), second=await skillOptions(pool,p,first.nextOffset);
    assert.equal(first.items.length,200);
    assert.equal(second.items.length,6);
    assert.equal(second.nextOffset,null);
    assert.equal((await listSkills(pool,p,{offset:'200'})).items.length,6);
    await assert.rejects(deleteSkill(pool,p,skill.id,{version:updated.version}),{code:'skill_in_use'});
    await store.save(p,'agent',{...agent.data,skills:[]},agent.id,agent.version);
    await deleteSkill(pool,p,skill.id,{version:updated.version});
    assert.equal((await store.get(other,'skill',foreign.id)).id,foreign.id);
  } finally { await pool.end(); }
});
