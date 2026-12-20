import { randomUUID } from 'node:crypto';
import { executeExtended, databaseAccess } from '../local-mcp/workspace-tools.js';
import { cellKeys } from '../local-mcp/tool-query.js';
import { validatePackage, validateBindings, isName } from '../workers/sdk/contract.js';
import { Problem, requireId, hash, random } from './security.js';
import { publicWorkerUrl, workerFetch } from './worker-http.js';
import { makeWorkerOAuth } from './worker-oauth.js';
import { makeWorkerSync } from './worker-sync.js';
import { makeWorkerManaged } from './worker-managed.js';
import { makeWorkerPacer } from './worker-pacer.js';
import { redactWorkerValue, workerRowCells } from './worker-values.js';

const jsonSize = value => Buffer.byteLength(JSON.stringify(value ?? null));
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const denied = () => { throw new Problem(403,'worker_denied'); };
const missing = () => { throw new Problem(404,'worker_missing'); };
const conflict = () => { throw new Problem(409,'worker_conflict'); };
function packageValue(value) { try { return validatePackage(value); } catch { return invalid(); } }
function bindingsValue(manifest,value) { try { return validateBindings(manifest,value); } catch { return invalid(); } }
function safeJson(value, limit=256*1024) {
  try { if (jsonSize(value) > limit) invalid(); return JSON.parse(JSON.stringify(value ?? null)); } catch { return invalid(); }
}
function keyValue(key) { if (!isName(key)) invalid(); return key; }
function versionValue(n) { if (!Number.isSafeInteger(n) || n < 1) invalid(); return n; }
function queryVersion(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value)) invalid();
  return versionValue(Number(value));
}
function runnerUrl(value) {
  try {
    const u = new URL(value);
    if ((u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname))) ||
      u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error();
    return u.origin;
  } catch { throw new Problem(503,'worker_runner_unavailable'); }
}
export function makeWorkers({ pool, auth, vault, env, fetchImpl=fetch }) {
  const oauth = makeWorkerOAuth({ pool, auth, vault, env });
  const sync = makeWorkerSync({ pool, auth });
  const managed = makeWorkerManaged({ pool, auth });
  const pacer = makeWorkerPacer({ pool });
  async function secretValues(p,def) {
    if (def.owner_id !== p.user || !def.manifest.secrets.length) return [];
    const rows = (await pool.query(`SELECT name,sealed FROM hambaft_workers.secrets
      WHERE workspace_id=$1 AND user_id=$2 AND name=ANY($3::text[])`,[p.workspace,p.user,def.manifest.secrets])).rows;
    return rows.map(row=>vault.open(row.sealed,[p.workspace,p.user,row.name].join(':')));
  }
  async function runner(path, data) {
    const origin = runnerUrl(env.WORKER_RUNNER_URL);
    if (!env.WORKER_RUNNER_SECRET || env.WORKER_RUNNER_SECRET.length < 32)
      throw new Problem(503,'worker_runner_unavailable');
    let response;
    try {
      response = await fetchImpl(origin + path,{ method:'POST', redirect:'error',
        headers:{ authorization:'Bearer ' + env.WORKER_RUNNER_SECRET,'content-type':'application/json' },
        body:JSON.stringify(data), signal:AbortSignal.timeout(55000) });
      if (!response.ok) throw new Error();
      const raw = await response.text();
      if (Buffer.byteLength(raw) > 3 * 1024 * 1024) throw new Error();
      return JSON.parse(raw);
    } catch { throw new Problem(503,'worker_runner_unavailable'); }
  }
  async function definition(p,id,owner=false,version) {
    requireId(id);
    const row = (await pool.query(`SELECT d.*,v.version,v.manifest,v.files,v.bundle,v.digest
      FROM hambaft_workers.definitions d JOIN hambaft_workers.versions v ON v.worker_id=d.id
      AND v.version=COALESCE($4,d.current_version)
      WHERE d.workspace_id=$1 AND d.id=$2 AND (d.owner_id=$3 OR (d.shared AND NOT $5))`,
      [p.workspace,id,p.user,version === undefined ? null : versionValue(version),owner])).rows[0];
    if (!row) missing();
    return row;
  }
  async function authorizeBindings(p,manifest,value) {
    const bindings = bindingsValue(manifest,value), token = await auth.workspace(p);
    for (const [name,id] of Object.entries(bindings))
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,id,manifest.databases[name] === 'write');
    return bindings;
  }
  async function target(p,type,id,write=false) {
    requireId(id);
    const token = await auth.workspace(p), base = '/api/workspace/' + p.workspace;
    if (type === 'database') await databaseAccess(auth.cloud,token,base,id,write);
    else if (type === 'page' || type === 'row') {
      const collabType = type === 'page' ? 0 : 4;
      const permission = await auth.cloud(base + '/collab/' + id + '/permission?collab_type=' + collabType,token);
      if (permission?.object_id !== id || permission.collab_type !== collabType || permission.can_read !== true ||
          write && permission.can_write !== true) denied();
      if (write && type === 'page') {
        const view = await auth.cloud(base + '/view/' + id + '?depth=1',token);
        if (view?.view_id !== id || view.is_locked === true) denied();
      }
    } else invalid();
  }
  async function publish(p,input,id) {
    const pkg = packageValue(input);
    if (id) await definition(p,id,true);
    const compiled = await runner('/build',pkg);
    if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle) > 2 * 1024 * 1024)
      throw new Problem(502,'worker_build_failed');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let workerId = id, version = 1;
      if (id) {
        const locked = (await client.query('SELECT * FROM hambaft_workers.definitions WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 FOR UPDATE',
          [id,p.workspace,p.user])).rows[0];
        if (!locked) missing();
        if (input.expectedVersion !== locked.current_version) conflict();
        if (locked.kind !== pkg.manifest.kind) conflict();
        const latest = (await client.query('SELECT MAX(version) AS version FROM hambaft_workers.versions WHERE worker_id=$1',[id])).rows[0];
        version = Number(latest.version) + 1;
        await client.query('UPDATE hambaft_workers.definitions SET current_version=$2,name=$3,kind=$4 WHERE id=$1',
          [id,version,pkg.manifest.name,pkg.manifest.kind]);
      } else {
        workerId = randomUUID();
        await client.query(`INSERT INTO hambaft_workers.definitions(id,workspace_id,owner_id,name,kind,current_version)
          VALUES($1,$2,$3,$4,$5,1)`,[workerId,p.workspace,p.user,pkg.manifest.name,pkg.manifest.kind]);
      }
      const digest = hash(JSON.stringify(pkg));
      await client.query(`INSERT INTO hambaft_workers.versions(worker_id,version,manifest,files,bundle,digest)
        VALUES($1,$2,$3,$4,$5,$6)`,[workerId,version,pkg.manifest,pkg.files,compiled.bundle,digest]);
      await client.query('COMMIT');
      return { id:workerId, version, digest };
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
  async function rpc(p,def,bindings,method,args={},runId) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) invalid();
    const manifest = def.manifest;
    if (method.startsWith('database.')) {
      const name = keyValue(args.binding), db = bindings[name], access = manifest.databases[name];
      if (!db || !access || !['database.schema','database.query','database.get','database.create','database.update'].includes(method)) denied();
      const write = ['database.create','database.update'].includes(method);
      if (write && access !== 'write') denied();
      const token = await auth.workspace(p);
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db,write);
      const context = { cloud:auth.cloud, token, workspaceId:p.workspace, userId:p.user, scope:write ? 'write' : 'read' };
      if (method === 'database.schema') {
        const schema = await executeExtended('get_database_schema',{database_id:db},context);
        return safeJson({ id:db, fields:schema.fields.map(({id,name,field_type}) => ({id,name,field_type})) },1024*1024);
      }
      let nameOp, input;
      if (method === 'database.query') {
        const { limit, cursor, search, filters, sorts } = args;
        nameOp = 'query_database'; input = { database_id:db, ...(limit === undefined ? {} : {limit}),
          ...(cursor === undefined ? {} : {cursor}), ...(search === undefined ? {} : {search}),
          ...(filters === undefined ? {} : {filters}), ...(sorts === undefined ? {} : {sorts}) };
      } else if (method === 'database.get') {
        nameOp = 'get_database_row'; input = { database_id:db, row_id:requireId(args.rowId), include_revision:true };
      } else {
        const cells = safeJson(args.cells);
        if (!cells || typeof cells !== 'object' || Array.isArray(cells)) invalid();
        nameOp = method === 'database.create' ? 'create_database_row' : 'update_database_row';
        input = { database_id:db, cells, idempotency_key:randomUUID(),
          ...(method === 'database.update' ? { row_id:requireId(args.rowId), expected_revision:args.revision } : {}) };
      }
      const result = await executeExtended(nameOp,input,context);
      if (method === 'database.query' || method === 'database.get') {
        const fields = await auth.cloud('/api/workspace/' + p.workspace + '/database/' + db + '/fields',token);
        if (!Array.isArray(fields)) denied();
        const keys = cellKeys(fields);
        return safeJson(method === 'database.query' ? { ...result, rows:result.rows.map(row => workerRowCells(row,keys)) }
          : workerRowCells(result,keys),1024*1024);
      }
      return safeJson(result,1024*1024);
    }
    if (!runId) denied();
    if (method === 'pacer.status') return pacer.status(p,def,args.name);
    if (method === 'sync.reconcile') return sync.reconcile(p,def,bindings,args);
    if (method === 'state.get') {
      const result = await pool.query(`SELECT value,revision FROM hambaft_workers.state
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND key=$4`,[p.workspace,p.user,def.id,keyValue(args.key)]);
      return result.rows[0] ? { value:result.rows[0].value, revision:Number(result.rows[0].revision) } : null;
    }
    if (method === 'state.set') {
      const key = keyValue(args.key), value = safeJson(args.value), revision = args.revision;
      if (!Number.isSafeInteger(revision) || revision < 0) invalid();
      const result = revision === 0
        ? await pool.query(`INSERT INTO hambaft_workers.state(workspace_id,user_id,worker_id,key,value)
            VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING revision`,[p.workspace,p.user,def.id,key,JSON.stringify(value)])
        : await pool.query(`UPDATE hambaft_workers.state SET value=$5,revision=revision+1
            WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND key=$4 AND revision=$6 RETURNING revision`,
            [p.workspace,p.user,def.id,key,JSON.stringify(value),revision]);
      if (!result.rowCount) conflict();
      return { revision:Number(result.rows[0].revision) };
    }
    if (method === 'secret.get') {
      const name = keyValue(args.name);
      if (!manifest.secrets.includes(name) || def.owner_id !== p.user) denied();
      const result = await pool.query('SELECT sealed FROM hambaft_workers.secrets WHERE workspace_id=$1 AND user_id=$2 AND name=$3',
        [p.workspace,p.user,name]);
      if (!result.rowCount) missing();
      return vault.open(result.rows[0].sealed,[p.workspace,p.user,name].join(':'));
    }
    if (method === 'http.fetch' || method === 'oauth.fetch') {
      if (method === 'oauth.fetch' && !manifest.oauth?.includes(args.provider)) denied();
      const url = publicWorkerUrl(args.url,manifest.origins);
      await pacer.reserve(p,def,url.origin);
      return method === 'http.fetch' ? workerFetch(args.url,args,manifest.origins) : oauth.request(p,manifest,args);
    }
    if (method === 'log') {
      const values = redactWorkerValue(safeJson(args.values,8192),await secretValues(p,def));
      await pool.query(`UPDATE hambaft_workers.runs SET logs=(logs || $2::jsonb)
        WHERE id=$1 AND jsonb_array_length(logs)<100`,[runId,JSON.stringify([{at:new Date().toISOString(),values}])]);
      return null;
    }
    denied();
  }
  async function execute(p,id,input={},bindingInput={},version) {
    const def = await definition(p,id,false,version);
    if (['customBlock','customView','customPage'].includes(def.kind)) denied();
    if (def.owner_id !== p.user && def.manifest.secrets.length) denied();
    const bindings = await authorizeBindings(p,def.manifest,bindingInput);
    const runId = randomUUID(), token = random();
    await pool.query(`INSERT INTO hambaft_workers.runs
      (id,workspace_id,user_id,session_id,principal,worker_id,version,bindings,broker_hash,expires_at,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '90 seconds','running')`,
      [runId,p.workspace,p.user,p.session,p,def.id,def.version,bindings,hash(token)]);
    try {
      const response = await runner('/execute',{ bundle:def.bundle, brokerToken:token, input:safeJson(input), kind:def.kind });
      const result = redactWorkerValue(safeJson(response.result),await secretValues(p,def));
      await pool.query("UPDATE hambaft_workers.runs SET status='completed',result=$2,broker_hash=NULL,finished_at=now() WHERE id=$1",
        [runId,JSON.stringify(result)]);
      return { runId, result };
    } catch (e) {
      await pool.query("UPDATE hambaft_workers.runs SET status='uncertain',broker_hash=NULL,finished_at=now() WHERE id=$1",[runId]);
      throw e;
    }
  }
  async function broker(token,input) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || typeof input.method !== 'string') denied();
    const run = (await pool.query(`UPDATE hambaft_workers.runs SET call_count=call_count+1
      WHERE broker_hash=$1 AND status='running' AND expires_at>now() AND call_count<200 RETURNING *`,[hash(token)])).rows[0];
    if (!run) denied();
    const p = run.principal, def = await definition(p,run.worker_id,false,run.version);
    await auth.workspace(p);
    return rpc(p,def,run.bindings,input.method,input.args,run.id);
  }
  async function instance(p,id) {
    requireId(id);
    const row = (await pool.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2',
      [p.workspace,id])).rows[0];
    if (!row) missing();
    const def = await definition(p,row.worker_id,false,row.version);
    if (!['customBlock','customView','customPage'].includes(def.kind)) denied();
    await target(p,row.target_type,row.target_id);
    return { row, def };
  }
  async function granted(p,id) {
    return Boolean((await pool.query('SELECT 1 FROM hambaft_workers.instance_grants WHERE instance_id=$1 AND user_id=$2',
      [id,p.user])).rowCount);
  }
  async function requireGrant(p,id) {
    if (!await granted(p,id)) throw new Problem(403,'worker_grant_required');
  }
  async function preview(p,input) {
    const pkg = packageValue(input.package);
    if (!['customBlock','customView','customPage'].includes(pkg.manifest.kind) ||
        pkg.manifest.kind === 'customView' && input.targetType !== 'database' ||
        pkg.manifest.kind === 'customPage' && input.targetType !== 'page') denied();
    await target(p,input.targetType,input.targetId,true);
    const bindings = await authorizeBindings(p,pkg.manifest,input.bindings);
    const compiled = await runner('/build',pkg);
    if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle)>2*1024*1024) invalid();
    const id = randomUUID();
    await pool.query('DELETE FROM hambaft_workers.previews WHERE expires_at<now()');
    await pool.query(`INSERT INTO hambaft_workers.previews
      (id,workspace_id,owner_id,manifest,bundle,target_type,target_id,bindings,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '15 minutes')`,
      [id,p.workspace,p.user,pkg.manifest,compiled.bundle,input.targetType,input.targetId,bindings]);
    return { id };
  }
  async function previewRow(p,id) {
    requireId(id);
    const row = (await pool.query(`SELECT * FROM hambaft_workers.previews
      WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND expires_at>now()`,[id,p.workspace,p.user])).rows[0];
    if (!row) missing();
    await target(p,row.target_type,row.target_id);
    return row;
  }
  async function createJob(p,input) {
    if (input.consent !== true || !['schedule','webhook'].includes(input.kind)) invalid();
    const def = await definition(p,input.workerId,false,input.version);
    if (def.owner_id !== p.user || ['customBlock','customView','customPage'].includes(def.kind)) denied();
    if (input.kind === 'webhook' && def.kind !== 'webhook' ||
        input.kind === 'schedule' && def.kind !== 'sync') denied();
    const interval = input.kind === 'webhook' ? 10 : input.intervalSeconds;
    if (!Number.isSafeInteger(interval) || interval < 60 && input.kind === 'schedule' || interval > 31536000) invalid();
    const bindings = await authorizeBindings(p,def.manifest,input.bindings);
    const id = randomUUID(), hook = input.kind === 'webhook' ? random() : null;
    await pool.query(`INSERT INTO hambaft_workers.jobs
      (id,workspace_id,user_id,principal,worker_id,version,bindings,input,interval_seconds,next_at,enabled,kind,hook_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),true,$10,$11)`,
      [id,p.workspace,p.user,p,def.id,def.version,bindings,JSON.stringify(safeJson(input.input)),interval,input.kind,hook ? hash(hook) : null]);
    return { id, ...(hook ? { hookToken:hook } : {}) };
  }
  async function tick() {
    // Claim and advance the schedule before execution. A crashed run is never replayed automatically.
    const job = (await pool.query(`UPDATE hambaft_workers.jobs SET
      next_at=now()+(interval_seconds * interval '1 second'),lease_until=now()+interval '2 minutes'
      WHERE id=(SELECT id FROM hambaft_workers.jobs WHERE enabled AND kind='schedule' AND next_at<=now()
        AND (lease_until IS NULL OR lease_until<now()) ORDER BY next_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING *`)).rows[0];
    if (!job) return;
    try {
      await execute(job.principal,job.worker_id,job.input,job.bindings,job.version);
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error=NULL WHERE id=$1',[job.id]);
    } catch (e) {
      // Revoked sessions and access require renewed consent. Uncertain actions must be reviewed.
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,enabled=false,last_error=$2 WHERE id=$1',
        [job.id,e.code ?? 'worker_failed']);
    }
  }
  async function webhook(id,token,input) {
    requireId(id);
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) denied();
    const job = (await pool.query(`UPDATE hambaft_workers.jobs SET
      next_at=now()+(interval_seconds * interval '1 second'),lease_until=now()+interval '2 minutes'
      WHERE id=$1 AND hook_hash=$2 AND kind='webhook' AND enabled AND next_at<=now()
        AND (lease_until IS NULL OR lease_until<now()) RETURNING *`,[id,hash(token)])).rows[0];
    if (!job) denied();
    try {
      const result = await execute(job.principal,job.worker_id,safeJson(input),job.bindings,job.version);
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error=NULL WHERE id=$1',[id]);
      // Do not return privileged worker results to the public caller.
      return { accepted:true, runId:result.runId };
    } catch (e) {
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,enabled=false,last_error=$2 WHERE id=$1',
        [id,e.code ?? 'worker_failed']);
      throw new Problem(502,'worker_failed');
    }
  }
  async function handle(p,route,method,input={}) {
    const [resource,id,action] = route;
    if (resource === 'build' && !id && method === 'POST') {
      const pkg = packageValue(input);
      const compiled = await runner('/build',pkg);
      if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle)>2*1024*1024) invalid();
      return { digest:hash(JSON.stringify(pkg)),bundle:compiled.bundle };
    }
    if (resource === 'previews' && !id && method === 'POST') return preview(p,input);
    if (resource === 'previews' && id && !action && method === 'GET') {
      const row = await previewRow(p,id);
      return { bundle:row.bundle,name:row.manifest.name,kind:row.manifest.kind };
    }
    if (resource === 'previews' && id && action === 'call' && method === 'POST') {
      const row = await previewRow(p,id);
      if (!['database.schema','database.query','database.get','database.create','database.update'].includes(input.method)) denied();
      if (['database.create','database.update'].includes(input.method)) await target(p,row.target_type,row.target_id,true);
      return rpc(p,{ manifest:row.manifest },row.bindings,input.method,input.args);
    }
    if (resource === 'definitions' && !id && method === 'GET') {
      return (await pool.query(`SELECT d.id,d.name,d.kind,d.shared,d.current_version,d.owner_id,v.manifest
        FROM hambaft_workers.definitions d JOIN hambaft_workers.versions v
        ON v.worker_id=d.id AND v.version=d.current_version
        WHERE d.workspace_id=$1 AND (d.owner_id=$2 OR d.shared) ORDER BY d.name`,[p.workspace,p.user])).rows;
    }
    if (resource === 'definitions' && !id && method === 'POST') return publish(p,input);
    if (resource === 'definitions' && id && !action && method === 'PUT') return publish(p,input,id);
    if (resource === 'definitions' && id && !action && method === 'GET') {
      const def = await definition(p,id,false,queryVersion(input.version));
      return { id:def.id, version:def.version, manifest:def.manifest, files:def.files, shared:def.shared, digest:def.digest };
    }
    if (resource === 'definitions' && id && action === 'share' && method === 'POST') {
      const def = await definition(p,id,true);
      if (typeof input.shared !== 'boolean') invalid();
      await pool.query('UPDATE hambaft_workers.definitions SET shared=$2 WHERE id=$1',[def.id,input.shared]);
      return { ok:true };
    }
    if (resource === 'definitions' && id && action === 'rollback' && method === 'POST') {
      const old = await definition(p,id,true,versionValue(input.version));
      const current = await definition(p,id,true);
      if (input.expectedVersion !== current.version) conflict();
      const result = await pool.query(`UPDATE hambaft_workers.definitions SET current_version=$3,name=$4,kind=$5
        WHERE id=$1 AND current_version=$2`,[id,current.version,old.version,old.manifest.name,old.manifest.kind]);
      if (!result.rowCount) conflict();
      return { id, version:old.version };
    }
    if (resource === 'run' && id && !action && method === 'POST')
      return execute(p,id,input.input,input.bindings,input.version);
    if (resource === 'managed' && id && action === 'status' && method === 'GET') {
      const def = await definition(p,id,true);
      return managed.status(p,def.id);
    }
    if (resource === 'managed' && id && ['provision','attach'].includes(action) && method === 'POST') {
      const def = await definition(p,id,true);
      return managed.handle(p,def,action,input);
    }
    if (resource === 'sync' && id && action === 'status' && method === 'GET') {
      const def = await definition(p,id,true);
      if (def.kind !== 'sync') denied();
      return sync.status(p,def.id);
    }
    if (resource === 'sync' && id && action === 'recover' && method === 'POST') {
      const def = await definition(p,id,true);
      if (def.kind !== 'sync' || def.manifest.databases[input.binding] !== 'write') denied();
      return sync.recover(p,def,{[input.binding]:requireId(input.databaseId)},input);
    }
    if (resource === 'jobs' && !id && method === 'POST') return createJob(p,input);
    if (resource === 'jobs' && !id && method === 'GET')
      return (await pool.query(`SELECT id,worker_id,version,kind,interval_seconds,next_at,enabled,last_error
        FROM hambaft_workers.jobs WHERE workspace_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 100`,
        [p.workspace,p.user])).rows;
    if (resource === 'jobs' && id && !action && method === 'POST') {
      requireId(id);
      if (typeof input.enabled !== 'boolean' || input.enabled && input.consent !== true) invalid();
      await auth.workspace(p);
      const result = await pool.query(`UPDATE hambaft_workers.jobs SET enabled=$4,principal=$5,lease_until=NULL,
        last_error=NULL,next_at=now() WHERE id=$1 AND workspace_id=$2 AND user_id=$3 RETURNING id`,
        [id,p.workspace,p.user,input.enabled,p]);
      if (!result.rowCount) missing();
      return { ok:true };
    }
    if (resource === 'runs' && !id && method === 'GET')
      return (await pool.query(`SELECT id,worker_id,version,status,result,logs,created_at,finished_at
        FROM hambaft_workers.runs WHERE workspace_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 100`,[p.workspace,p.user])).rows;
    if (resource === 'oauth' && id === 'connections' && !action && method === 'GET') return oauth.list(p);
    if (resource === 'oauth' && id === 'disconnect' && action && method === 'POST') return oauth.disconnect(p,action);
    if (resource === 'secrets' && id && !action && method === 'PUT') {
      const name = keyValue(id);
      if (typeof input.value !== 'string' || !input.value || input.value.length > 16000) invalid();
      const sealed = vault.seal(input.value,[p.workspace,p.user,name].join(':'));
      await pool.query(`INSERT INTO hambaft_workers.secrets(workspace_id,user_id,name,sealed) VALUES($1,$2,$3,$4)
        ON CONFLICT(workspace_id,user_id,name) DO UPDATE SET sealed=EXCLUDED.sealed`,[p.workspace,p.user,name,sealed]);
      return { ok:true };
    }
    if (resource === 'secrets' && id && !action && method === 'DELETE') {
      await pool.query('DELETE FROM hambaft_workers.secrets WHERE workspace_id=$1 AND user_id=$2 AND name=$3',
        [p.workspace,p.user,keyValue(id)]);
      return {ok:true};
    }
    if (resource === 'secrets' && !id && method === 'GET')
      return (await pool.query('SELECT name FROM hambaft_workers.secrets WHERE workspace_id=$1 AND user_id=$2 ORDER BY name',
        [p.workspace,p.user])).rows;
    if (resource === 'instances' && !id && method === 'POST') {
      const def = await definition(p,input.workerId,false,input.version);
      if (!['customBlock','customView','customPage'].includes(def.kind)) denied();
      if (def.kind === 'customView' && input.targetType !== 'database') denied();
      if (def.kind === 'customPage' && input.targetType !== 'page') denied();
      await target(p,input.targetType,input.targetId,true);
      const bindings = await authorizeBindings(p,def.manifest,input.bindings);
      const instanceId = randomUUID();
      await pool.query(`WITH instance AS (
        INSERT INTO hambaft_workers.instances(id,workspace_id,owner_id,worker_id,version,target_type,target_id,bindings)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id
      ) INSERT INTO hambaft_workers.instance_grants(instance_id,user_id) SELECT id,$3 FROM instance`,
      [instanceId,p.workspace,p.user,def.id,def.version,input.targetType,input.targetId,bindings]);
      return { id:instanceId };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'GET') {
      const { row,def } = await instance(p,id), token=await auth.workspace(p);
      for (const db of Object.values(row.bindings)) await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db);
      return { approved:await granted(p,id), name:def.manifest.name, databases:def.manifest.databases, bindings:row.bindings };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'POST') {
      if (input.confirm !== true) denied();
      const { row } = await instance(p,id), token=await auth.workspace(p);
      for (const db of Object.values(row.bindings)) await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db);
      await pool.query('INSERT INTO hambaft_workers.instance_grants(instance_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,p.user]);
      return { ok:true };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'DELETE') {
      await instance(p,id);
      await pool.query('DELETE FROM hambaft_workers.instance_grants WHERE instance_id=$1 AND user_id=$2',[id,p.user]);
      return { ok:true };
    }
    if (resource === 'instances' && id && !action && method === 'GET') {
      const { row,def } = await instance(p,id);
      await requireGrant(p,id);
      return { id, name:def.manifest.name, bundle:def.bundle, version:row.version, databases:def.manifest.databases };
    }
    if (resource === 'instances' && id && action === 'call' && method === 'POST') {
      const { row,def } = await instance(p,id);
      await requireGrant(p,id);
      if (!['database.schema','database.query','database.get','database.create','database.update'].includes(input.method)) denied();
      if (['database.create','database.update'].includes(input.method)) await target(p,row.target_type,row.target_id,true);
      return rpc(p,def,row.bindings,input.method,input.args);
    }
    missing();
  }
  return { handle, broker, execute, tick, webhook, oauth };
}
