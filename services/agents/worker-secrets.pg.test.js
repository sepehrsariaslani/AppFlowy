import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { vault } from './security.js';
import { makeWorkerSecrets } from './worker-secrets.js';
import { makeWorkers } from './workers.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('worker and project secrets are isolated, encrypted and explicitly migrated',{skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:5});
  const workspace=randomUUID(), user=randomUUID(), other=randomUUID();
  const p={workspace,user}, wrong={workspace,user:other};
  const a=randomUUID(), b=randomUUID(), legacy=randomUUID(), project=randomUUID(), child=randomUUID();
  const oldProject=randomUUID(), oldChild=randomUUID(), broken=randomUUID();
  const box=vault(randomBytes(32).toString('base64')), store=makeWorkerSecrets({pool,vault:box});
  const def=(id,project_id)=>({id,project_id,owner_id:user,manifest:{secrets:['key','old']}});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    for (const id of [a,b,legacy,child,oldChild,broken]) {
      await pool.query(`INSERT INTO hambaft_workers.definitions(id,workspace_id,owner_id,name,kind,current_version)
        VALUES($1,$2,$3,'Test','tool',1)`,[id,workspace,user]);
      await pool.query(`INSERT INTO hambaft_workers.versions(worker_id,version,manifest,files,bundle,digest)
        VALUES($1,1,$2,'{}','bundle','digest')`,[id,{secrets:id===broken ? ['bad'] : ['key','old']}]);
    }
    await pool.query(`INSERT INTO hambaft_workers.projects(id,workspace_id,owner_id,name,current_version)
      VALUES($1,$2,$3,'Project',1)`,[project,workspace,user]);
    await pool.query('INSERT INTO hambaft_workers.project_capabilities(project_id,key,worker_id) VALUES($1,$2,$3)',[project,'tool',child]);
    await pool.query(`INSERT INTO hambaft_workers.projects(id,workspace_id,owner_id,name,current_version)
      VALUES($1,$2,$3,'Old project',1)`,[oldProject,workspace,user]);
    await pool.query('INSERT INTO hambaft_workers.project_capabilities(project_id,key,worker_id) VALUES($1,$2,$3)',
      [oldProject,'tool',oldChild]);
    await store.create(pool,workspace,user,a); await store.create(pool,workspace,user,b);
    await store.create(pool,workspace,user,project);
    const sa=await store.resolve(p,'worker',a), sb=await store.resolve(p,'worker',b);
    const sp=await store.resolve(p,'project',project), sl=await store.resolve(p,'worker',legacy);
    await assert.rejects(store.resolve(wrong,'worker',a),/worker_missing/);
    await assert.rejects(store.resolve(p,'worker',child),/worker_missing/);
    await store.set(p,sa,'key','first'); await store.set(p,sb,'key','second'); await store.set(p,sp,'key','project');
    assert.equal((await store.read(p,def(a))).key,'first');
    assert.equal((await store.read(p,def(a))).old,undefined);
    assert.equal((await store.read(p,def(b))).key,'second');
    assert.equal((await store.read(p,def(child,project))).key,'project');
    await assert.rejects(store.read(wrong,def(a)),/worker_denied/);
    await assert.rejects(store.read(p,def(a),['undeclared']),/worker_denied/);
    const raw=(await pool.query('SELECT sealed FROM hambaft_workers.scoped_secrets WHERE workspace_id=$1 AND scope_id=$2',[workspace,a])).rows[0].sealed;
    assert.ok(!raw.includes('first'));
    assert.throws(()=>box.open(raw,['worker-secret',workspace,user,b,'key'].join(':')));
    for (const key of ['key','old','unrelated']) {
      await pool.query('INSERT INTO hambaft_workers.secrets(workspace_id,user_id,name,sealed) VALUES($1,$2,$3,$4)',
        [workspace,user,key,box.seal('legacy-'+key,[workspace,user,key].join(':'))]);
    }
    assert.deepEqual(await store.list(p,sl),{mode:'legacy',names:['key','old']});
    assert.equal((await store.read(p,def(legacy))).key,'legacy-key');
    await assert.rejects(store.set(p,sl,'key','new'),/worker_secret_migration_required/);
    await assert.rejects(store.migrate(p,sl,false),/invalid_worker/);
    await store.migrate(p,sl,true); await store.migrate(p,sl,true);
    assert.deepEqual(await store.list(p,sl),{mode:'scoped',names:['key','old']});
    await store.remove(p,sl,'key');
    assert.equal((await store.read(p,def(legacy))).key,undefined);
    assert.equal((await store.read(p,def(legacy))).old,'legacy-old');
    assert.equal((await store.read(p,def(a))).key,'first');
    await store.set(p,sl,'key','replacement');
    assert.equal((await store.read(p,def(legacy))).key,'replacement');
    const oldProjectScope=await store.resolve(p,'project',oldProject);
    await store.migrate(p,oldProjectScope,true);
    assert.equal((await store.read(p,def(oldChild,oldProject))).key,'legacy-key');
    await pool.query('INSERT INTO hambaft_workers.secrets(workspace_id,user_id,name,sealed) VALUES($1,$2,$3,$4)',
      [workspace,user,'bad','invalid ciphertext']);
    const brokenScope=await store.resolve(p,'worker',broken);
    await assert.rejects(store.migrate(p,brokenScope,true));
    assert.equal((await store.list(p,brokenScope)).mode,'legacy');
    await assert.rejects(store.set(p,sa,'bad name','x'),/invalid_worker/);
  } finally {
    await pool.query('DELETE FROM hambaft_workers.project_capabilities WHERE project_id=ANY($1::uuid[])',[[project,oldProject]]);
    await pool.query('DELETE FROM hambaft_workers.projects WHERE id=ANY($1::uuid[])',[[project,oldProject]]);
    await pool.query('DELETE FROM hambaft_workers.definitions WHERE workspace_id=$1',[workspace]);
    await pool.query('DELETE FROM hambaft_workers.secret_scopes WHERE workspace_id=$1',[workspace]);
    await pool.query('DELETE FROM hambaft_workers.secrets WHERE workspace_id=$1',[workspace]);
    await pool.end();
  }
});

test('published worker and project capabilities use their own secrets through the broker',{skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const box=vault(randomBytes(32).toString('base64'));
  const auth={token:async()=>p.user,workspace:async()=>p.user};
  let service, expected;
  service=makeWorkers({pool,auth,vault:box,env:{WORKER_RUNNER_URL:'https://runner.example',
    WORKER_RUNNER_SECRET:'s'.repeat(40)},fetchImpl:async(url,options)=>{
    if (url.endsWith('/build')) return Response.json({bundle:'compiled'});
    const {brokerToken}=JSON.parse(options.body);
    const value=await service.broker(brokerToken,{method:'secret.get',args:{name:'apiKey'}});
    assert.equal(value,expected);
    return Response.json({result:{message:'value '+value}});
  }});
  const call=(path,method,input)=>service.handle(p,path,method,input);
  const capability={kind:'tool',entry:'index.ts',secrets:['apiKey']};
  const files={'index.ts':'export default () => null'};
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema);
    const worker=await call(['definitions'],'POST',{manifest:{...capability,name:'Standalone'},files});
    const project=await call(['projects'],'POST',{manifest:{schemaVersion:2,name:'Project',
      capabilities:{first:capability,second:capability}},files});
    await call(['secret-scopes','worker',worker.id,'apiKey'],'PUT',{value:'standalone-value'});
    await call(['secret-scopes','project',project.id,'apiKey'],'PUT',{value:'project-value'});
    expected='standalone-value';
    assert.deepEqual((await service.execute(p,worker.id)).result,{message:'value [redacted]'});
    expected='project-value';
    for (const child of Object.values(project.capabilities))
      assert.deepEqual((await service.execute(p,child.id)).result,{message:'value [redacted]'});
    await assert.rejects(call(['secret-scopes','worker',project.capabilities.first.id],'GET'),{code:'worker_missing'});
    await call(['secret-scopes','project',project.id,'apiKey'],'DELETE');
    await assert.rejects(service.execute(p,project.capabilities.first.id));
  } finally {
    await pool.query('DELETE FROM hambaft_workers.runs WHERE workspace_id=$1',[p.workspace]);
    await pool.query(`DELETE FROM hambaft_workers.project_capabilities WHERE project_id IN
      (SELECT id FROM hambaft_workers.projects WHERE workspace_id=$1)`,[p.workspace]);
    await pool.query('DELETE FROM hambaft_workers.projects WHERE workspace_id=$1',[p.workspace]);
    await pool.query('DELETE FROM hambaft_workers.definitions WHERE workspace_id=$1',[p.workspace]);
    await pool.query('DELETE FROM hambaft_workers.secret_scopes WHERE workspace_id=$1',[p.workspace]);
    await pool.query('DELETE FROM hambaft_workers.idempotency WHERE workspace_id=$1',[p.workspace]);
    await pool.end();
  }
});
