import { isName } from '../workers/sdk/contract.js';
import { hash, Problem, requireId } from './security.js';

const denied=()=>{ throw new Problem(403,'worker_denied'); };
const missing=()=>{ throw new Problem(404,'worker_missing'); };
const invalid=()=>{ throw new Problem(400,'invalid_worker'); };
const migrationRequired=()=>{ throw new Problem(409,'worker_secret_migration_required'); };
const nameValue=name=>{ if (!isName(name)) invalid(); return name; };
const legacyContext=(workspace,user,name)=>[workspace,user,name].join(':');
const scopeContext=(workspace,owner,id,name)=>['worker-secret',workspace,owner,id,name].join(':');

// Existing workers keep their personal secrets until their owner explicitly migrates them.
// New workers and projects receive an isolated scope when they are created.
export function makeWorkerSecrets({pool,vault,access}) {
  async function create(client,workspace,owner,id) {
    const result=await client.query(`INSERT INTO hambaft_workers.secret_scopes(workspace_id,owner_id,scope_id)
      VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING scope_id`,[workspace,owner,id]);
    if (!result.rowCount) denied();
  }
  async function resolve(p,kind,id) {
    requireId(id);
    if (!['worker','project'].includes(kind)) invalid();
    const table=kind==='project' ? 'projects' : 'definitions';
    const standalone=kind==='worker' ? ' AND NOT EXISTS (SELECT 1 FROM hambaft_workers.project_capabilities c WHERE c.worker_id=d.id)' : '';
    const row=(await pool.query(`SELECT d.id FROM hambaft_workers.${table} d
      WHERE d.workspace_id=$1 AND d.owner_id=$2 AND d.id=$3${standalone}`,[p.workspace,p.user,id])).rows[0];
    if (!row) missing();
    return {kind,id:row.id};
  }
  function check(p,scope) {
    if (!scope || !['worker','project'].includes(scope.kind)) denied();
    requireId(scope.id);
    if (!p.workspace || !p.user) denied();
  }
  async function scoped(client,p,scope) {
    return Boolean((await client.query(`SELECT 1 FROM hambaft_workers.secret_scopes
      WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3`,[p.workspace,p.user,scope.id])).rowCount);
  }
  async function declared(client,scope) {
    const source=scope.kind==='project'
      ? 'JOIN hambaft_workers.project_capabilities c ON c.worker_id=v.worker_id WHERE c.project_id=$1'
      : 'WHERE v.worker_id=$1';
    const rows=(await client.query(`SELECT DISTINCT jsonb_array_elements_text(COALESCE(v.manifest->'secrets','[]'::jsonb)) AS name
      FROM hambaft_workers.versions v ${source}`,[scope.id])).rows;
    return rows.map(row=>row.name).filter(isName);
  }
  async function list(p,scope) {
    check(p,scope);
    if (await scoped(pool,p,scope)) {
      const rows=(await pool.query(`SELECT name FROM hambaft_workers.scoped_secrets
        WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3 ORDER BY name`,[p.workspace,p.user,scope.id])).rows;
      return {mode:'scoped',names:rows.map(row=>row.name)};
    }
    const names=await declared(pool,scope);
    const rows=(await pool.query(`SELECT name FROM hambaft_workers.secrets
      WHERE workspace_id=$1 AND user_id=$2 AND name=ANY($3::text[]) ORDER BY name`,[p.workspace,p.user,names])).rows;
    return {mode:'legacy',names:rows.map(row=>row.name)};
  }
  async function set(p,scope,name,value) {
    check(p,scope); nameValue(name);
    if (typeof value!=='string' || !value || value.length>16000) invalid();
    if (!await scoped(pool,p,scope)) migrationRequired();
    const sealed=vault.seal(value,scopeContext(p.workspace,p.user,scope.id,name));
    await pool.query(`INSERT INTO hambaft_workers.scoped_secrets(workspace_id,owner_id,scope_id,name,sealed)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(workspace_id,owner_id,scope_id,name)
      DO UPDATE SET sealed=EXCLUDED.sealed`,[p.workspace,p.user,scope.id,name,sealed]);
    return {ok:true};
  }
  async function remove(p,scope,name) {
    check(p,scope); nameValue(name);
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const table=scope.kind==='project' ? 'projects' : 'definitions';
      const locked=await client.query(`SELECT id FROM hambaft_workers.${table}
        WHERE workspace_id=$1 AND owner_id=$2 AND id=$3 FOR UPDATE`,[p.workspace,p.user,scope.id]);
      if (!locked.rowCount) missing();
      if (!await scoped(client,p,scope)) migrationRequired();
      await client.query(`DELETE FROM hambaft_workers.scoped_secrets
        WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3 AND name=$4`,[p.workspace,p.user,scope.id,name]);
      // Recreating a removed secret must not revive an earlier delegation.
      const workers=scope.kind==='project'
        ? 'IN (SELECT worker_id FROM hambaft_workers.project_capabilities WHERE project_id=$3)' : '= $3';
      await client.query(`DELETE FROM hambaft_workers.worker_secret_access g USING hambaft_workers.versions v,hambaft_workers.definitions d
        WHERE g.worker_id=v.worker_id AND g.version=v.version AND d.id=g.worker_id
        AND d.workspace_id=$1 AND d.owner_id=$2 AND g.worker_id ${workers}
        AND (v.manifest->'secrets') ? $4`,[p.workspace,p.user,scope.id,name]);
      await client.query('COMMIT');
      return {ok:true};
    } catch (error) {await client.query('ROLLBACK');throw error;}
    finally {client.release();}
  }
  async function migrate(p,scope,confirm) {
    check(p,scope);
    if (confirm!==true) invalid();
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const table=scope.kind==='project' ? 'projects' : 'definitions';
      const standalone=scope.kind==='worker' ? ' AND NOT EXISTS (SELECT 1 FROM hambaft_workers.project_capabilities c WHERE c.worker_id=d.id)' : '';
      const locked=await client.query(`SELECT d.id FROM hambaft_workers.${table} d
        WHERE d.workspace_id=$1 AND d.owner_id=$2 AND d.id=$3${standalone} FOR UPDATE`,[p.workspace,p.user,scope.id]);
      if (!locked.rowCount) missing();
      if (await scoped(client,p,scope)) { await client.query('COMMIT'); return {ok:true}; }
      const names=await declared(client,scope);
      const rows=(await client.query(`SELECT name,sealed FROM hambaft_workers.secrets
        WHERE workspace_id=$1 AND user_id=$2 AND name=ANY($3::text[]) FOR SHARE`,[p.workspace,p.user,names])).rows;
      await create(client,p.workspace,p.user,scope.id);
      for (const row of rows) {
        const value=vault.open(row.sealed,legacyContext(p.workspace,p.user,row.name));
        const sealed=vault.seal(value,scopeContext(p.workspace,p.user,scope.id,row.name));
        await client.query(`INSERT INTO hambaft_workers.scoped_secrets(workspace_id,owner_id,scope_id,name,sealed)
          VALUES($1,$2,$3,$4,$5)`,[p.workspace,p.user,scope.id,row.name,sealed]);
      }
      await client.query('COMMIT');
      return {ok:true};
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async function read(p,def,names=def.manifest.secrets) {
    const delegated=def.owner_id!==p.user;
    if (delegated) {
      if (!access || !await access.canExecute(p,def)) denied();
      p={...p,user:def.owner_id};
    }
    if (!Array.isArray(names) || names.some(name=>!isName(name) || !def.manifest.secrets.includes(name))) denied();
    if (!names.length) return {};
    const id=def.project_id ?? def.id;
    // One statement selects either the scoped values or the legacy values.
    // A missing scoped value never falls back to a personal secret.
    const rows=(await pool.query(`WITH scope AS (
      SELECT 1 FROM hambaft_workers.secret_scopes WHERE workspace_id=$1 AND scope_id=$3
    ) SELECT name,sealed,true AS scoped FROM hambaft_workers.scoped_secrets
      WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3 AND name=ANY($4::text[]) AND EXISTS(SELECT 1 FROM scope)
    UNION ALL
      SELECT name,sealed,false AS scoped FROM hambaft_workers.secrets
      WHERE workspace_id=$1 AND user_id=$2 AND name=ANY($4::text[]) AND NOT $5 AND NOT EXISTS(SELECT 1 FROM scope)`,
    [p.workspace,p.user,id,names,delegated])).rows;
    return Object.fromEntries(rows.map(row=>[row.name,vault.open(row.sealed,row.scoped
      ? scopeContext(p.workspace,p.user,id,row.name) : legacyContext(p.workspace,p.user,row.name))]));
  }
  // OAuth credentials are resolved only by the server for an authorized definition.
  // They are never exposed through secret.get unless separately declared there.
  async function providerCredentials(def,provider) {
    const config=def.manifest.oauthProviders?.[provider];
    if (!config || !isName(config.clientIdSecret) || config.clientSecret && !isName(config.clientSecret)) denied();
    const names=[config.clientIdSecret,...(config.clientSecret ? [config.clientSecret] : [])];
    const id=def.project_id ?? def.id, workspace=def.workspace_id, owner=def.owner_id;
    const rows=(await pool.query(`SELECT name,sealed FROM hambaft_workers.scoped_secrets
      WHERE workspace_id=$1 AND owner_id=$2 AND scope_id=$3 AND name=ANY($4::text[]) ORDER BY name`,
    [workspace,owner,id,names])).rows;
    if (rows.length!==names.length) throw new Problem(409,'worker_oauth_credentials_missing');
    const values=Object.fromEntries(rows.map(row=>[row.name,vault.open(row.sealed,scopeContext(workspace,owner,id,row.name))]));
    return {clientId:values[config.clientIdSecret],...(config.clientSecret ? {clientSecret:values[config.clientSecret]} : {}),
      revision:hash(JSON.stringify(rows.map(row=>[row.name,row.sealed])))};
  }
  return {create,resolve,list,set,remove,migrate,read,providerCredentials};
}
