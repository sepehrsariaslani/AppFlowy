import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { executeExtended, databaseAccess } from '../local-mcp/workspace-tools.js';
import { cellKeys } from '../local-mcp/tool-query.js';
import { validatePackage, validateBindings, isName } from '../workers/sdk/contract.js';
import { matchesToolSchema } from '../workers/sdk/tool-schema.js';
import { workerToolDefinition, workerToolName } from './worker-agent-tools.js';
import { placementFor, placementConfiguration, compatiblePlacement, placementScope, sameWorkerFieldType } from './worker-placement.js';
import { workerExamples, workerExample } from './worker-generation.js';
import { readsLiveViewData } from './worker-view-data.js';
import { Problem, requireId, hash, random } from './security.js';
import { publicWorkerUrl, workerFetch, workerAvatar } from './worker-http.js';
import { makeWorkerOAuth } from './worker-oauth.js';
import { makeWorkerSync } from './worker-sync.js';
import { makeWorkerSyncJobs } from './worker-sync-jobs.js';
import { syncPage } from './worker-sync-cycle.js';
import { makeWorkerManaged } from './worker-managed.js';
import { makeManagedSchemas } from './worker-managed-schema.js';
import { makeWorkerPacer } from './worker-pacer.js';
import { makeWorkerAdmin } from './worker-admin.js';
import { makeWorkerPolicy } from './worker-policy.js';
import { makeWorkerProjects } from './worker-projects.js';
import { makeWorkerPageActions } from './worker-page-actions.js';
import { makeWorkerPageReferences } from './worker-page-references.js';
import { makeWorkerDatabasePages } from './worker-database-pages.js';
import { pageSnapshot } from './worker-page-metadata.js';
import { makeComponentDrafts } from './worker-component-drafts.js';
import { makeWorkerMcpDrafts } from './worker-mcp-drafts.js';
import { makeWorkerPrintTemplates } from './worker-print-templates.js';
import { makeWorkerPublishCredentials } from './worker-publish-credentials.js';
import { PUBLICATION_PAGE_SIZE, publicationCursor, publicationPage } from './worker-publication-page.js';
import { makeWorkerSharing } from './worker-sharing.js';
import { makeWorkerWebhooks } from './worker-webhooks.js';
import { makeWorkerSecrets } from './worker-secrets.js';
import { makeWorkerSecretAccess } from './worker-secret-access.js';
import { makeWorkerBudgets } from './worker-budgets.js';
import { redactWorkerValue, workerRowCells } from './worker-values.js';
import { externalWorkerUrl, workerUsers } from './worker-users.js';

const jsonSize = value => Buffer.byteLength(JSON.stringify(value ?? null));
const canonicalJson = value => JSON.stringify(value,(_key,item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const denied = () => { throw new Problem(403,'worker_denied'); };
const missing = () => { throw new Problem(404,'worker_missing'); };
const conflict = () => { throw new Problem(409,'worker_conflict'); };
const previewMethods = new Set([
  'database.schema','database.query','database.get','database.pageContent','page.get','page.content','row.get','navigation.open','user.get','user.list','user.avatar',
]);
function packageValue(value) { try { return validatePackage(value); } catch { return invalid(); } }
function bindingsValue(manifest,value) { try { return validateBindings(manifest,value); } catch { return invalid(); } }
function safeJson(value, limit=256*1024) {
  try { if (jsonSize(value) > limit) invalid(); return JSON.parse(JSON.stringify(value ?? null)); } catch { return invalid(); }
}
function keyValue(key) { if (!isName(key)) invalid(); return key; }
export function workerDatabaseQueryInput(databaseId,args={}) {
  if (!args || typeof args!=='object' || Array.isArray(args) ||
      args.include_relations!==undefined && typeof args.include_relations!=='boolean') invalid();
  const {limit,cursor,search,filters,sorts,include_relations}=args;
  return {database_id:databaseId,...(limit===undefined ? {} : {limit}),...(cursor===undefined ? {} : {cursor}),
    ...(search===undefined ? {} : {search}),...(filters===undefined ? {} : {filters}),
    ...(sorts===undefined ? {} : {sorts}),...(include_relations===undefined ? {} : {include_relations})};
}
export function workerDatabaseCreateRequestId(value) {
  if (value===undefined) return randomUUID();
  if (typeof value!=='string' || !/^[A-Za-z0-9_.:-]{8,128}$/.test(value)) invalid();
  return value;
}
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
export function makeWorkers({ pool, auth, vault, env, fetchImpl=fetch, oauthFetchWorker, budgets=makeWorkerBudgets({pool}) }) {
  const policy = makeWorkerPolicy({ pool, auth });
  const secretAccess=makeWorkerSecretAccess({pool,policy,auth});
  const schemas = makeManagedSchemas({ pool, auth });
  const sync = makeWorkerSync({ pool, auth, budgets, managed:schemas });
  const syncJobs = makeWorkerSyncJobs({ pool, auth, sync, secretAccess });
  const managed = makeWorkerManaged({ pool, auth, schemas });
  const pacer = makeWorkerPacer({ pool });
  const admin = makeWorkerAdmin({ pool, auth, policy });
  const sharing = makeWorkerSharing({pool,policy});
  const secretStore = makeWorkerSecrets({pool,vault,access:secretAccess});
  const oauth = makeWorkerOAuth({ pool, auth, vault, env, requireEnabled:policy.requireEnabled,
    resolveDefinition:personalDefinition,secretStore,fetchWorker:oauthFetchWorker });
  const projects = makeWorkerProjects({ pool, policy, sharing, runner, build:buildWorker, priorOperation, rememberOperation, secretStore, oauth });
  const publishCredentials = makeWorkerPublishCredentials({pool,auth,policy,sharing,projects});
  const webhooks = makeWorkerWebhooks({pool,auth,vault,policy,personalDefinition,execute,env,secretStore,budgets,
    verify:async(bundle,request,secrets)=>(await runner('/verify',{bundle,request,secrets})).result});
  // Placement routes verify the host and each bound resource through Cloud permissions.
  const access = p => p.placementOnly ? auth.token(p) : auth.workspace(p);
  const pageReferences=makeWorkerPageReferences({access,cloud:auth.cloud,target});
  const pageActions=makeWorkerPageActions({pool,access,cloud:auth.cloud,target,budgets,references:pageReferences,executeExtended});
  const databasePages=makeWorkerDatabasePages({auth,access,target,budgets});
  async function secretValues(p,def) {
    if (!def.manifest.secrets.length) return [];
    return Object.values(await secretStore.read(p,def));
  }
  async function runner(path, data) {
    const origin = runnerUrl(env.WORKER_RUNNER_URL);
    if (!env.WORKER_RUNNER_SECRET || env.WORKER_RUNNER_SECRET.length < 32)
      throw new Problem(503,'worker_runner_unavailable');
    let response;
    try {
      response = await fetchImpl(origin + path,{ method:'POST', redirect:'error',
        headers:{ authorization:'Bearer ' + env.WORKER_RUNNER_SECRET,'content-type':'application/json' },
        body:JSON.stringify(data), signal:AbortSignal.timeout(path==='/verify' ? 4500 : 55000) });
      if (path==='/verify' && response.status===422) throw new Problem(400,'webhook_verification_failed');
      if (path==='/verify' && !response.ok) throw new Problem(503,'webhook_verification_unavailable');
      if (path==='/build' && response.status===422) {
        const detail=await response.json().catch(()=>({})), d=detail?.diagnostic;
        const labels={syntax:'Syntax error',unsupported_import:'Unsupported import',missing_file:'Missing source file',build:'Compilation failed'};
        const error=new Problem(422,'worker_build_failed');
        if (d && Object.hasOwn(labels,d.kind)) {
          const file=typeof d.file==='string' && /^(?:[\w-]+\/)*[\w-]+\.(?:tsx?|jsx?|mjs|css)$/.test(d.file) && d.file.length<=120 ? d.file : '';
          const line=Number.isSafeInteger(d.line) && d.line>0 && d.line<=100000 ? d.line : 0;
          error.diagnostic=labels[d.kind]+(file ? ' at '+file+(line ? ':'+line : '') : '');
        }
        throw error;
      }
      if (!response.ok) throw new Error();
      const raw = await response.text();
      if (Buffer.byteLength(raw) > 3 * 1024 * 1024) throw new Error();
      return JSON.parse(raw);
    } catch (error) {
      if (error instanceof Problem && error.code==='worker_build_failed') throw error;
      if (path==='/verify') {
        if (error instanceof Problem && error.code.startsWith('webhook_verification_')) throw error;
        throw new Problem(503,'webhook_verification_unavailable');
      }
      throw new Problem(503,'worker_runner_unavailable');
    }
  }
  async function buildWorker(p,pkg) {
    await budgets.reserve(p.workspace,[{kind:'build'}]);
    return runner('/build',pkg);
  }
  async function definition(p,id,owner=false,version) {
    requireId(id);
    const row = (await pool.query(`SELECT d.*,v.version,v.manifest,v.files,v.bundle,v.digest,
      (SELECT project_id FROM hambaft_workers.project_capabilities WHERE worker_id=d.id) AS project_id,
      (SELECT active FROM hambaft_workers.project_capabilities WHERE worker_id=d.id) AS project_active,
      COALESCE(wg.level,pg.level) AS member_level,COALESCE(wg.source_access,pg.source_access,false) AS member_source
      FROM hambaft_workers.definitions d JOIN hambaft_workers.versions v ON v.worker_id=d.id
      AND v.version=COALESCE($4,d.current_version)
      LEFT JOIN hambaft_workers.worker_member_grants wg ON wg.worker_id=d.id AND wg.user_id=$3
      LEFT JOIN hambaft_workers.project_capabilities pc ON pc.worker_id=d.id
      LEFT JOIN hambaft_workers.project_member_grants pg ON pg.project_id=pc.project_id AND pg.user_id=$3
      WHERE d.workspace_id=$1 AND d.id=$2 AND (d.owner_id=$3 OR (NOT $5 AND
        (d.shared OR wg.user_id IS NOT NULL OR pg.user_id IS NOT NULL)))`,
      [p.workspace,id,p.user,version === undefined ? null : versionValue(version),owner])).rows[0];
    if (!row) missing();
    return row;
  }
  const canManage = (p,def) => def.owner_id===p.user || def.member_level==='manage';
  const canReadSource = (p,def) => def.owner_id===p.user || def.shared && def.source_shared || def.member_source===true;
  async function requireActiveCapability(client,id) {
    const row=(await client.query('SELECT active FROM hambaft_workers.project_capabilities WHERE worker_id=$1 FOR SHARE',[id])).rows[0];
    if (row && !row.active) denied();
  }
  async function manageable(p,id,version) {
    const def=await definition(p,id,false,version);
    if (!canManage(p,def)) denied();
    return def;
  }
  async function personalDefinition(p,id,version) {
    const def=await definition(p,id,false,version);
    if (def.owner_id!==p.user && (!def.member_level || !await secretAccess.canExecute(p,def))) denied();
    return def;
  }
  async function toolCatalog(p) {
    await auth.workspace(p);
    let rows;
    try {
      if (!await policy.status(p.workspace)) return [];
      rows=(await pool.query(`SELECT d.id,d.kind,d.owner_id,v.version,v.manifest,
        COALESCE(wg.level,pg.level) AS member_level
        FROM hambaft_workers.definitions d JOIN hambaft_workers.versions v
          ON v.worker_id=d.id AND v.version=d.current_version
        LEFT JOIN hambaft_workers.worker_member_grants wg ON wg.worker_id=d.id AND wg.user_id=$2
        LEFT JOIN hambaft_workers.project_capabilities pc ON pc.worker_id=d.id
        LEFT JOIN hambaft_workers.project_member_grants pg ON pg.project_id=pc.project_id AND pg.user_id=$2
        WHERE d.workspace_id=$1 AND d.kind='tool' AND (pc.active IS NULL OR pc.active) AND
          (d.owner_id=$2 OR wg.user_id IS NOT NULL OR pg.user_id IS NOT NULL)`,[p.workspace,p.user])).rows;
    } catch (error) {
      if (error?.code==='42P01') return [];
      throw error;
    }
    return (await Promise.all(rows.map(async row=>{
      if (row.owner_id!==p.user && row.manifest?.secrets?.length) {
        if (!await secretAccess.canExecute(p,row,true)) return null;
        return workerToolDefinition({...row,secret_access:true},p.user);
      }
      return workerToolDefinition(row,p.user);
    }))).filter(Boolean);
  }
  async function executeAgentTool(p,tool,args,bindings) {
    if (tool.name!==workerToolName(tool.workerId)) denied();
    const def=await personalDefinition(p,tool.workerId,tool.workerVersion);
    if (def.kind!=='tool' || !def.manifest.tool) denied();
    return (await execute(p,def.id,args,bindings,def.version,true)).result;
  }
  // All sharing changes lock the definition before changing its grants.
  async function lockManageable(client,p,id) {
    const row=(await client.query(`SELECT * FROM hambaft_workers.definitions
      WHERE id=$1 AND workspace_id=$2 FOR UPDATE`,[id,p.workspace])).rows[0];
    if (!row) missing();
    if (row.owner_id!==p.user) {
      const grant=(await client.query(`SELECT level FROM hambaft_workers.worker_member_grants
        WHERE worker_id=$1 AND user_id=$2`,[id,p.user])).rows[0];
      if (grant?.level!=='manage') denied();
    }
    return row;
  }
  async function authorizeBindings(p,manifest,value,checkWrite=true) {
    const bindings = bindingsValue(manifest,value), token = await access(p);
    for (const [name,id] of Object.entries(bindings))
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,id,
        checkWrite && manifest.databases[name] === 'write');
    return bindings;
  }
  function placementValue(manifest,requested,targetType) {
    let placement;
    try { placement = placementFor(manifest,requested); } catch { return invalid(); }
    if ((['view','row'].includes(placement) && targetType !== 'database') ||
        (['block','page'].includes(placement) && targetType !== 'page')) denied();
    return placement;
  }
  async function authorizeConfiguration(p,manifest,bindings,value,checkWrite=true) {
    let configuration;
    try { configuration = placementConfiguration(manifest,bindings,value).configuration; } catch { return invalid(); }
    for (const [name,id] of Object.entries(configuration.pages))
      await target(p,'page',id,checkWrite && manifest.pages[name] === 'write');
    const token = await access(p);
    for (const [name,level] of Object.entries(manifest.databasePages ?? {}))
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,bindings[name],checkWrite && level==='write');
    for (const [name,mapping] of Object.entries(configuration.properties)) {
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,bindings[name]);
      const fields = await auth.cloud('/api/workspace/' + p.workspace + '/database/' + bindings[name] + '/fields',token);
      if (!Array.isArray(fields)) denied();
      for (const [key,id] of Object.entries(mapping)) {
        const field = fields.find(f => f.id === id);
        if (!field || !sameWorkerFieldType(field.field_type,manifest.properties[name][key].type)) invalid();
      }
    }
    return configuration;
  }
  async function target(p,type,id,write=false) {
    requireId(id);
    const token = await access(p), base = '/api/workspace/' + p.workspace;
    if (type === 'database') await databaseAccess(auth.cloud,token,base,id,write);
    else if (type === 'page' || type === 'row') {
      const collabType = type === 'page' ? 0 : 4;
      const permission = await auth.cloud(base + '/collab/' + id + '/permission?collab_type=' + collabType,token);
      if (permission?.object_id !== id || permission.collab_type !== collabType || permission.can_read !== true ||
          write && permission.can_write !== true) denied();
      if (write && type === 'page') {
        const view = await auth.cloud(base + '/folder?' + new URLSearchParams({ root_view_id:id,depth:'1' }),token);
        if (view?.view_id !== id || view.is_locked === true) denied();
      }
    } else invalid();
  }
  async function priorOperation(client,p,operation,key,request) {
    if (key === undefined) return null;
    requireId(key);
    const digest = hash(canonicalJson(request));
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [[p.workspace,p.user,operation,key].join(':')]);
    const row = (await client.query(`SELECT request_hash,result FROM hambaft_workers.idempotency
      WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4`,
    [p.workspace,p.user,operation,key])).rows[0];
    // Preserve retries recorded before canonical ordering was introduced.
    if (row && row.request_hash !== digest && row.request_hash !== hash(JSON.stringify(request))) conflict();
    return { digest,result:row?.result };
  }
  async function rememberOperation(client,p,operation,key,prior,result) {
    if (!prior) return;
    await client.query(`INSERT INTO hambaft_workers.idempotency
      (workspace_id,owner_id,operation,operation_key,request_hash,result) VALUES($1,$2,$3,$4,$5,$6)`,
    [p.workspace,p.user,operation,key,prior.digest,result]);
  }
  async function recordPublication(client,p,workerId,action,version,previousVersion,digest) {
    await client.query(`INSERT INTO hambaft_workers.worker_publication_events
      (workspace_id,worker_id,actor_id,action,version,previous_version,digest) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [p.workspace,workerId,p.user,action,version,previousVersion,digest]);
  }
  async function publicationHistory(p,id,input={}) {
    const worker=await manageable(p,id);
    if (worker.project_id) conflict();
    if (input.page!==undefined && input.page!=='1') invalid();
    const before=publicationCursor(input.before,9223372036854775807n);
    const rows=(await pool.query(`SELECT e.id::text,e.actor_id,e.action,e.version,e.previous_version,e.digest,e.created_at
      FROM hambaft_workers.worker_publication_events e JOIN hambaft_workers.definitions d
      ON d.id=e.worker_id AND d.workspace_id=e.workspace_id
      LEFT JOIN hambaft_workers.worker_member_grants g ON g.worker_id=d.id AND g.user_id=$3
      WHERE e.workspace_id=$1 AND e.worker_id=$2 AND (d.owner_id=$3 OR g.level='manage')
      AND ($4::bigint IS NULL OR e.id<$4::bigint)
      ORDER BY e.id DESC LIMIT ${PUBLICATION_PAGE_SIZE+1}`,[p.workspace,id,p.user,before])).rows;
    const page=publicationPage(rows,'id');
    return input.page==='1' || before!==null ? page : page.events;
  }
  async function publish(p,input,id) {
    const pkg = packageValue(input);
    if (pkg.manifest.sync?.group!==undefined) invalid(); // Shared groups require a project identity.
    if (id) {
      const current = await manageable(p,id);
      if (current.project_id) conflict();
    }
    else await policy.requireCreate(p);
    if (!id || input.idempotencyKey!==undefined) {
      const probe=await pool.connect();
      try {
        await probe.query('BEGIN');
        if (!id) {
          await policy.lockCreation(probe,p.workspace);
          await policy.requireCreate(p,probe);
        }
        const prior=await priorOperation(probe,p,'publish',input.idempotencyKey,
          {id:id ?? null,expectedVersion:input.expectedVersion ?? null,package:pkg});
        await probe.query('COMMIT');
        if (prior?.result) return prior.result;
      } catch (error) { await probe.query('ROLLBACK'); throw error; }
      finally { probe.release(); }
    }
    const compiled=await buildWorker(p,pkg);
    if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle) > 2 * 1024 * 1024)
      throw new Problem(502,'worker_build_failed');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (!id) {
        // Serialize creation with owner policy changes and recheck inside the transaction.
        await policy.lockCreation(client,p.workspace);
        await policy.requireCreate(p,client);
      }
      const prior = await priorOperation(client,p,'publish',input.idempotencyKey,
        { id:id ?? null,expectedVersion:input.expectedVersion ?? null,package:pkg });
      if (prior?.result) { await client.query('COMMIT'); return prior.result; }
      let workerId = id, version = 1, previousVersion = null;
      if (id) {
        const locked = await lockManageable(client,p,id);
        if (input.expectedVersion !== locked.current_version) conflict();
        if (locked.kind !== pkg.manifest.kind) conflict();
        previousVersion=locked.current_version;
        const current=(await client.query('SELECT manifest FROM hambaft_workers.versions WHERE worker_id=$1 AND version=$2',
          [id,locked.current_version])).rows[0];
        if (!current) conflict();
        const oauthChanged=!isDeepStrictEqual(current.manifest.oauthProviders ?? {},pkg.manifest.oauthProviders ?? {});
        if (oauthChanged && locked.owner_id!==p.user) denied();
        if (oauthChanged) await oauth.invalidate(client,p.workspace,id);
        const latest = (await client.query('SELECT MAX(version) AS version FROM hambaft_workers.versions WHERE worker_id=$1',[id])).rows[0];
        version = Number(latest.version) + 1;
        await client.query('UPDATE hambaft_workers.definitions SET current_version=$2,name=$3,kind=$4 WHERE id=$1',
          [id,version,pkg.manifest.name,pkg.manifest.kind]);
      } else {
        workerId = randomUUID();
        await client.query(`INSERT INTO hambaft_workers.definitions(id,workspace_id,owner_id,name,kind,current_version)
          VALUES($1,$2,$3,$4,$5,1)`,[workerId,p.workspace,p.user,pkg.manifest.name,pkg.manifest.kind]);
        await secretStore.create(client,p.workspace,p.user,workerId);
      }
      const digest = hash(JSON.stringify(pkg));
      await client.query(`INSERT INTO hambaft_workers.versions(worker_id,version,manifest,files,bundle,digest)
        VALUES($1,$2,$3,$4,$5,$6)`,[workerId,version,pkg.manifest,pkg.files,compiled.bundle,digest]);
      const result = { id:workerId, version, digest };
      await rememberOperation(client,p,'publish',input.idempotencyKey,prior,result);
      await recordPublication(client,p,workerId,'publish',version,previousVersion,digest);
      await client.query('COMMIT');
      return result;
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
  async function rpc(p,def,bindings,method,args={},runId,placementContext) {
    if (['database.create','database.update'].includes(method) && def.manifest.managedDatabases?.[args?.binding]) {
      await policy.requireEnabled(p);
      if (placementContext?.readOnly) denied();
      const db=bindings[args.binding];
      if (!db) denied();
      return schemas.directWrite(p,def,args.binding,db,method,args,
        row=>rpcInternal(p,def,bindings,method,args,runId,placementContext,row));
    }
    if (['database.create','database.update'].includes(method) && !def.manifest.managedDatabases?.[args?.binding]) {
      await policy.requireEnabled(p);
      const db=bindings[args?.binding];
      if (!db || def.manifest.databases[args.binding]!=='write') denied();
      return schemas.withUnmanagedWrite(p,db,()=>rpcInternal(p,def,bindings,method,args,runId,placementContext),[args.cells]);
    }
    return rpcInternal(p,def,bindings,method,args,runId,placementContext);
  }
  async function rpcInternal(p,def,bindings,method,args={},runId,placementContext,managedRow) {
    await policy.requireEnabled(p);
    if (!args || typeof args !== 'object' || Array.isArray(args)) invalid();
    if (placementContext?.readOnly && !previewMethods.has(method)) denied();
    const manifest = def.manifest;
    if (placementContext && method==='user.avatar') {
      if (Object.keys(args).some(key=>key!=='userId')) invalid();
      const user=await workerUsers(p,auth.workspace,auth.cloud,manifest,'user.get',args);
      return workerAvatar(user.avatarUrl);
    }
    if (placementContext && ['user.get','user.list'].includes(method))
      return workerUsers(p,auth.workspace,auth.cloud,manifest,method,args);
    if (placementContext && ['database.pageContent','database.pageAppend','database.pageUpdateBlock'].includes(method))
      return safeJson(await databasePages(p,manifest,bindings,method,args),1024*1024);
    if (method.startsWith('database.')) {
      const name = keyValue(args.binding), db = bindings[name], level = manifest.databases[name];
      if (!db || !level || !['database.schema','database.query','database.get','database.create','database.update'].includes(method)) denied();
      const write = ['database.create','database.update'].includes(method);
      if (write && level !== 'write') denied();
      if (manifest.managedDatabases?.[name]) {
        await schemas.assertBindings(p,def,bindings);
        if (write && !managedRow) denied();
      }
      const token = await access(p);
      await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db,write);
      const context = { cloud:auth.cloud, token, workspaceId:p.workspace, userId:p.user, scope:write ? 'write' : 'read',
        workerPlacement:p.placementOnly === true };
      if (method === 'database.schema') {
        const schema = await executeExtended('get_database_schema',{database_id:db},context);
        const properties = manifest.managedDatabases?.[name]
          ? await schemas.withBinding(p,def,name,db,row=>row.properties)
          : placementContext?.configuration?.properties?.[name] ?? {};
        for (const [key,id] of Object.entries(properties)) {
          const field = schema.fields.find(item => item.id === id);
          if (!field || !manifest.managedDatabases?.[name] &&
              !sameWorkerFieldType(field.field_type,manifest.properties?.[name]?.[key]?.type)) conflict();
        }
        return safeJson({ id:db, fields:schema.fields.map(({id,name,field_type}) => ({id,name,field_type})),
          properties },1024*1024);
      }
      let nameOp, input;
      if (method === 'database.query') {
        nameOp = 'query_database'; input = workerDatabaseQueryInput(db,args);
      } else if (method === 'database.get') {
        if (args.include_relations!==undefined && typeof args.include_relations!=='boolean') invalid();
        nameOp = 'get_database_row'; input = { database_id:db, row_id:requireId(args.rowId), include_revision:true,
          ...(args.include_relations===undefined ? {} : {include_relations:args.include_relations}) };
      } else {
        const cells = safeJson(args.cells);
        if (!cells || typeof cells !== 'object' || Array.isArray(cells)) invalid();
        nameOp = method === 'database.create' ? 'create_database_row' : 'update_database_row';
        input = { database_id:db, cells, idempotency_key:method==='database.create'
          ? workerDatabaseCreateRequestId(args.requestId) : randomUUID(),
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
    if (placementContext && method.startsWith('page.')) {
      if (['page.create','page.appendBlocks','page.insertBlocks','page.metadata','page.archivePreview','page.archive','page.restorePreview','page.restore'].includes(method))
        return safeJson(await pageActions(p,manifest,placementContext.configuration,method,args,placementContext.confirmed===true));
      const name = keyValue(args.binding), bound = placementContext.configuration.pages[name];
      if (!bound || !manifest.pages?.[name] || !['page.get','page.content','page.rename','page.updateBlock'].includes(method)) denied();
      const write = ['page.rename','page.updateBlock'].includes(method);
      if (write && manifest.pages[name] !== 'write') denied();
      if (method==='page.updateBlock' && Object.hasOwn(args,'changes') &&
          !manifest.pageActions?.[name]?.includes('content')) denied();
      const id=Object.hasOwn(args,'pageId')
        ? await pageReferences(p,manifest,placementContext.configuration,name,args.pageId,write) : bound;
      if (!Object.hasOwn(args,'pageId')) await target(p,'page',id,write);
      const token = await access(p);
      const context = { cloud:auth.cloud, token, workspaceId:p.workspace, userId:p.user, scope:write ? 'write' : 'read',
        workerPlacement:p.placementOnly === true };
      if (write) {
        if (method === 'page.updateBlock') {
          if (typeof args.blockId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(args.blockId) ||
              typeof args.revision !== 'string' || !/^[a-f0-9]{64}$/.test(args.revision)) invalid();
          if (Object.hasOwn(args,'changes')) {
            if (Object.keys(args).some(key=>!['binding','pageId','blockId','revision','changes'].includes(key)) ||
                !args.changes || typeof args.changes!=='object' || Array.isArray(args.changes) ||
                Object.keys(args.changes).some(key=>!['text','level','checked','runs'].includes(key))) invalid();
            return executeExtended('update_block',{page_id:id,block_id:args.blockId,expected_revision:args.revision,...args.changes},context);
          }
          if (Object.keys(args).some(key=>!['binding','pageId','blockId','revision','text'].includes(key)) ||
              typeof args.text !== 'string' || args.text.length > 20000) invalid();
          return executeExtended('update_block',{page_id:id,block_id:args.blockId,expected_revision:args.revision,text:args.text},context);
        }
        if (typeof args.title !== 'string' || !args.title.trim() || args.title.length > 200) invalid();
        return executeExtended('update_page',{page_id:id,name:args.title.trim()},context);
      }
      if (method === 'page.content') return safeJson(await executeExtended('get_document_blocks',{page_id:id},context),1024*1024);
      const page = await executeExtended('get_page',{page_id:id},context);
      return safeJson(pageSnapshot(page));
    }
    if (placementContext && method.startsWith('row.')) {
      const { placement, targetId, rowId } = placementContext;
      if (placement !== 'row' || !rowId || !['row.get','row.update'].includes(method)) denied();
      if (method === 'row.update' && manifest.rowAccess !== 'write') denied();
      await target(p,'database',targetId,method === 'row.update');
      return rpc(p,{manifest:{databases:{current:manifest.rowAccess ?? 'read'}}},{current:targetId},
        method === 'row.get' ? 'database.get' : 'database.update',
        { binding:'current',rowId,cells:args.cells,revision:args.revision });
    }
    if (placementContext && method === 'navigation.open') {
      if (args.resource==='external') {
        if (Object.keys(args).some(key=>!['resource','url'].includes(key))) invalid();
        return externalWorkerUrl(args.url,manifest.navigationOrigins ?? []);
      }
      const name = keyValue(args.binding);
      const type = args.resource;
      const id = type === 'page' ? placementContext.configuration.pages[name]
        : ['database','row'].includes(type) ? bindings[name] : null;
      if (!id) denied();
      if (type === 'row') {
        const rowId = requireId(args.rowId);
        // The row must resolve inside the approved database binding before it can be opened.
        await rpc(p,def,bindings,'database.get',{binding:name,rowId},undefined,placementContext);
      } else await target(p,type,id);
      if (type === 'database' || type === 'row') {
        const token = await access(p);
        const permission = await auth.cloud('/api/workspace/' + p.workspace + '/collab/' + id + '/permission?collab_type=1',token);
        return { type:type === 'row' ? 'row' : 'database',id:requireId(permission.governing_view_id),
          ...(type === 'row' ? {rowId:requireId(args.rowId)} : {}) };
      }
      return { type,id };
    }
    if (!runId) denied();
    if (method === 'pacer.status') return pacer.status(p,def,args.name);
    if (method === 'sync.reconcile') {
      if (manifest.sync) denied();
      return sync.reconcile(p,def,bindings,args);
    }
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
      if (!manifest.secrets.includes(name)) denied();
      const values=await secretStore.read(p,def,[name]);
      if (!Object.hasOwn(values,name)) missing();
      return values[name];
    }
    if (method === 'http.fetch' || method === 'oauth.fetch') {
      if (method === 'oauth.fetch' && !manifest.oauth?.includes(args.provider)) denied();
      const url = publicWorkerUrl(args.url,manifest.origins);
      await pacer.reserve(p,def,url.origin);
      return method === 'http.fetch' ? workerFetch(args.url,args,manifest.origins) : oauth.request(p,def,args);
    }
    if (method === 'log') {
      const values = redactWorkerValue(safeJson(args.values,8192),await secretValues(p,def));
      await pool.query(`UPDATE hambaft_workers.runs SET logs=(logs || $2::jsonb)
        WHERE id=$1 AND jsonb_array_length(logs)<100`,[runId,JSON.stringify([{at:new Date().toISOString(),values}])]);
      return null;
    }
    denied();
  }
  async function executeOnce(p,def,bindings,input,state,internal=false,readOnly=false,memberRequired=false,beforeRun) {
    readOnly=readOnly || def.kind==='tool' && def.manifest.tool?.readOnlyHint===true;
    const runId = randomUUID(), token = random();
    const kind=def.kind==='sync' ? 'sync' : ['tool','webhook'].includes(def.kind) ? 'execution' : null;
    if (kind) {
      try { await budgets.reserve(p.workspace,[{kind}]); }
      catch (error) {
        if (error.code!=='worker_rate_limited') throw error;
        await pool.query(`INSERT INTO hambaft_workers.runs
          (id,workspace_id,user_id,session_id,principal,worker_id,version,bindings,expires_at,status,result,finished_at,read_only,member_required)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),'rate_limited',$9,now(),$10,$11)`,
        [runId,p.workspace,p.user,p.session,p,def.id,def.version,bindings,
          {error:'rate_limit_error',retryAfterSeconds:error.retryAfterSeconds},readOnly,memberRequired]);
        error.runId=runId;
        throw error;
      }
    }
    if (beforeRun) await beforeRun();
    await pool.query(`INSERT INTO hambaft_workers.runs
      (id,workspace_id,user_id,session_id,principal,worker_id,version,bindings,broker_hash,expires_at,status,read_only,member_required)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '90 seconds','running',$10,$11)`,
      [runId,p.workspace,p.user,p.session,p,def.id,def.version,bindings,hash(token),readOnly,memberRequired]);
    try {
      const response = await runner('/execute',{ bundle:def.bundle, brokerToken:token, input:safeJson(input),
        kind:def.kind, ...(state !== undefined ? { state:safeJson(state,16384) } : {}) });
      const raw = safeJson(response.result);
      if (def.kind==='tool' && def.manifest.tool?.outputSchema &&
          !matchesToolSchema(def.manifest.tool.outputSchema,raw)) throw new Problem(502,'worker_tool_output_invalid');
      const result = redactWorkerValue(raw,await secretValues(p,def));
      await pool.query("UPDATE hambaft_workers.runs SET status='completed',result=$2,broker_hash=NULL,finished_at=now() WHERE id=$1",
        [runId,JSON.stringify(result)]);
      return { runId, result:internal ? raw : result };
    } catch (e) {
      await pool.query("UPDATE hambaft_workers.runs SET status='uncertain',broker_hash=NULL,finished_at=now() WHERE id=$1",[runId]);
      if (e && typeof e==='object') e.runId=runId;
      throw e;
    }
  }
  async function execute(p,id,input={},bindingInput={},version,memberRequired=false,beforeRun) {
    await policy.requireEnabled(p);
    const def = await definition(p,id,false,version);
    if (['customBlock','customView','customPage'].includes(def.kind)) denied();
    if (memberRequired && def.owner_id!==p.user && !def.member_level) denied();
    if (def.owner_id !== p.user && ((def.manifest.secrets.length || def.manifest.sync) &&
        (!def.member_level || !await secretAccess.canExecute(p,def)))) denied();
    if (def.kind==='tool' && def.manifest.tool &&
        !matchesToolSchema(def.manifest.tool.inputSchema,safeJson(input))) throw new Problem(400,'worker_tool_input_invalid');
    const bindings = await authorizeBindings(p,def.manifest,bindingInput,!def.manifest.tool?.readOnlyHint);
    await schemas.assertBindings(p,def,bindings);
    if (def.manifest.sync) return { runId:null,result:await syncJobs.enqueue(p,def,bindings,safeJson(input)) };
    return executeOnce(p,def,bindings,input,undefined,false,false,memberRequired,beforeRun);
  }
  async function broker(token,input) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || typeof input.method !== 'string') denied();
    const run = (await pool.query(`UPDATE hambaft_workers.runs SET call_count=call_count+1
      WHERE broker_hash=$1 AND status='running' AND expires_at>now() AND call_count<200 RETURNING *`,[hash(token)])).rows[0];
    if (!run) denied();
    const p = run.principal, def = await definition(p,run.worker_id,false,run.version);
    await access(p);
    if (def.owner_id!==p.user && ((def.manifest.secrets.length || def.manifest.sync || run.member_required) &&
        (!def.member_level || !await secretAccess.canExecute(p,def)))) denied();
    if (run.read_only) {
      const readMethods=['database.schema','database.query','database.get','state.get','secret.get','pacer.status','log'];
      const fetchRead=['http.fetch','oauth.fetch'].includes(input.method) &&
        ['GET','HEAD'].includes(input.args?.method ?? 'GET') && input.args?.body === undefined;
      if (!readMethods.includes(input.method) && !fetchRead) denied();
    }
    return rpc(p,def,run.bindings,input.method,input.args,run.id);
  }
  async function instance(p,id) {
    requireId(id);
    const row = (await pool.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2',
      [p.workspace,id])).rows[0];
    if (!row) missing();
    await target(p,row.target_type,row.target_id);
    // Placement access follows the host resource, even when the author did not share the source.
    const load = async version => (await pool.query(
      'SELECT d.*,v.version,v.manifest,v.bundle FROM hambaft_workers.definitions d ' +
      'JOIN hambaft_workers.versions v ON v.worker_id=d.id AND v.version=COALESCE($3,d.current_version) ' +
      'WHERE d.workspace_id=$1 AND d.id=$2',[p.workspace,row.worker_id,version])).rows[0];
    let def = await load(row.version);
    if (!def) missing();
    if (!['customBlock','customView','customPage'].includes(def.kind)) denied();
    const placement = placementValue(def.manifest,row.placement,row.target_type);
    let configuration;
    try { configuration = placementConfiguration(def.manifest,row.bindings,row.configuration ?? {}).configuration; } catch { return invalid(); }
    let latestVersion = def.version, updateAvailable = false;
    const latest = await load(null);
    if (latest) {
      latestVersion = latest.version;
      if (row.follow_latest && compatiblePlacement(latest.manifest,placement,row.bindings,configuration,def.manifest)) {
        if (latest.version !== def.version) {
          const changed = await pool.query('UPDATE hambaft_workers.instances SET version=$3 ' +
            'WHERE workspace_id=$1 AND id=$2 AND follow_latest AND version=$4',[p.workspace,id,latest.version,def.version]);
          if (!changed.rowCount) return conflict();
          row.version=latest.version;
        }
        def = latest;
      }
      updateAvailable = latest.version !== def.version;
    }
    const scope = placementScope(def.manifest,placement,row.bindings,configuration);
    return { row, def, placement, configuration, scope, latestVersion, updateAvailable };
  }
  async function granted(p,id,scope) {
    return Boolean((await pool.query('SELECT 1 FROM hambaft_workers.instance_grants WHERE instance_id=$1 AND user_id=$2 AND scope_hash=$3',
      [id,p.user,scope])).rowCount);
  }
  async function requireGrant(p,id,scope) {
    if (!await granted(p,id,scope)) throw new Problem(403,'worker_grant_required');
  }
  async function preview(p,input) {
    const pkg = packageValue(input.package);
    if (!['customBlock','customView','customPage'].includes(pkg.manifest.kind)) denied();
    if (pkg.manifest.users && input.confirmUsers !== true) denied();
    const placement = placementValue(pkg.manifest,input.placement,input.targetType);
    let sourceDraftId, sourceDraftRevision;
    if (input.sourceDraftId!==undefined || input.sourceDraftRevision!==undefined) {
      sourceDraftId=requireId(input.sourceDraftId);
      if (!Number.isSafeInteger(input.sourceDraftRevision) || input.sourceDraftRevision<1) invalid();
      const saved=(await pool.query(`SELECT revision,data FROM hambaft_workers.mcp_component_drafts
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3`,[sourceDraftId,p.workspace,p.user])).rows[0];
      if (!saved) missing();
      if (saved.revision!==input.sourceDraftRevision || hash(canonicalJson(saved.data.package))!==hash(canonicalJson(pkg)) ||
          saved.data.placement!==placement || saved.data.databaseId && saved.data.databaseId!==input.targetId) conflict();
      sourceDraftRevision=saved.revision;
    }
    if (pkg.manifest.kind==='customView' && placement==='view' && !readsLiveViewData(pkg)) {
      const error=new Problem(422,'worker_build_failed');
      error.diagnostic='View must read live database rows through the worker SDK';
      throw error;
    }
    // Draft previews run with the viewer's read access only. Publishing and installing
    // the component are the explicit actions that can grant write capabilities.
    await target(p,input.targetType,input.targetId);
    const bindings = await authorizeBindings(p,pkg.manifest,input.bindings,false);
    const configuration = await authorizeConfiguration(p,pkg.manifest,bindings,input.configuration,false);
    const compiled = await buildWorker(p,pkg);
    if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle)>2*1024*1024) invalid();
    const id = randomUUID();
    await pool.query('DELETE FROM hambaft_workers.previews WHERE expires_at<now()');
    await pool.query(`INSERT INTO hambaft_workers.previews
      (id,workspace_id,owner_id,manifest,bundle,target_type,target_id,bindings,placement,configuration,
       source_draft_id,source_draft_revision,package_digest,bindings_digest,configuration_digest,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now()+interval '15 minutes')`,
      [id,p.workspace,p.user,pkg.manifest,compiled.bundle,input.targetType,input.targetId,bindings,placement,configuration,
        sourceDraftId ?? null,sourceDraftRevision ?? null,hash(canonicalJson(pkg)),hash(canonicalJson(bindings)),hash(canonicalJson(configuration))]);
    return { id, ...(sourceDraftId ? {sourceDraftId,sourceDraftRevision} : {}) };
  }
  async function previewRow(p,id) {
    requireId(id);
    const row = (await pool.query(`SELECT * FROM hambaft_workers.previews
      WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND expires_at>now()`,[id,p.workspace,p.user])).rows[0];
    if (!row) missing();
    await target(p,row.target_type,row.target_id);
    return row;
  }
  async function catalog(p,type,query) {
    if (!['database','page'].includes(type) || typeof query !== 'string' || query.length > 100) invalid();
    const token = await access(p), base = '/api/workspace/' + p.workspace;
    const folder = await auth.cloud(base + '/folder?depth=10',token), views = new Map();
    const visit = view => {
      if (!view || typeof view !== 'object') return;
      if (typeof view.view_id === 'string') views.set(view.view_id,view.name ?? '');
      if (Array.isArray(view.children)) view.children.forEach(visit);
    };
    visit(folder);
    let candidates;
    if (type === 'database') {
      const databases = await auth.cloud(base + '/database',token);
      if (!Array.isArray(databases)) denied();
      candidates = databases.map(db => ({ id:db.id,name:views.get(db.id) ??
        db.views?.map(v => views.get(v.view_id)).find(Boolean) ?? '' }));
    } else candidates = Array.from(views,([id,name]) => ({id,name}));
    const needle = query.trim().toLocaleLowerCase();
    candidates = candidates.filter(item => item.name && item.name.toLocaleLowerCase().includes(needle));
    const result = [];
    for (let offset=0;offset<candidates.length && result.length<50;offset+=4) {
      const batch = await Promise.all(candidates.slice(offset,offset+4).map(async item => {
        try { await target(p,type,item.id); return item; }
        catch (error) {
          if (['worker_denied','PERMISSION_DENIED','invalid_id','access_denied'].includes(error.code) || error.status === 403 || error.status === 404) return null;
          throw error;
        }
      }));
      result.push(...batch.filter(Boolean));
    }
    return result.slice(0,50);
  }
  async function catalogRows(p,databaseId,query) {
    requireId(databaseId);
    if (typeof query !== 'string' || query.length > 100) invalid();
    const token = await access(p), base = '/api/workspace/' + p.workspace;
    await databaseAccess(auth.cloud,token,base,databaseId);
    const context = { cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'read' };
    const fields = await auth.cloud(base + '/database/' + databaseId + '/fields',token);
    if (!Array.isArray(fields)) denied();
    const primary = fields.find(field => field.is_primary) ?? fields[0];
    const key = primary && cellKeys(fields).get(primary.id);
    const result = await executeExtended('query_database',{database_id:databaseId,limit:30,...(query ? {search:query} : {})},context);
    return result.rows.map(row => ({ id:row.id,name:typeof row.cells?.[key] === 'string' ? row.cells[key] : row.id }));
  }
  async function createJob(p,input) {
    if (input.consent !== true || !['schedule','webhook'].includes(input.kind)) invalid();
    const def = await definition(p,input.workerId,false,input.version);
    if (def.project_active===false) denied();
    if (def.owner_id !== p.user && (!def.member_level || !await secretAccess.canExecute(p,def)) ||
        ['customBlock','customView','customPage'].includes(def.kind)) denied();
    if (input.kind === 'webhook' && def.kind !== 'webhook' ||
        input.kind === 'schedule' && def.kind !== 'sync') denied();
    const interval = input.kind === 'webhook' ? 10 : input.intervalSeconds;
    if (!Number.isSafeInteger(interval) || interval < 60 && input.kind === 'schedule' || interval > 31536000) invalid();
    const bindings = await authorizeBindings(p,def.manifest,input.bindings);
    await schemas.assertBindings(p,def,bindings);
    if (input.kind==='webhook') {
      const config=def.manifest.webhook;
      const names=config?.signature ? [config.signature.secret] : config?.verify?.secrets ?? [];
      if (names.length && Object.keys(await secretStore.read(p,def,names)).length!==names.length)
        throw new Problem(409,'webhook_secret_missing');
    }
    const id = randomUUID(), hook = input.kind === 'webhook' ? random() : null;
    const hookUrl = hook && def.manifest.webhook ? webhooks.url(id,hook) : null;
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      await requireActiveCapability(client,def.id);
      await client.query(`INSERT INTO hambaft_workers.jobs
        (id,workspace_id,user_id,principal,worker_id,version,bindings,input,interval_seconds,next_at,enabled,kind,hook_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),true,$10,$11)`,
        [id,p.workspace,p.user,p,def.id,def.version,bindings,JSON.stringify(safeJson(input.input)),interval,input.kind,hook ? hash(hook) : null]);
      await client.query('COMMIT');
    } catch (error) {await client.query('ROLLBACK');throw error;}
    finally {client.release();}
    return { id, ...(hookUrl ? { hookUrl } : hook ? { hookToken:hook } : {}) };
  }
  async function tick() {
    // Claim and advance the schedule before execution. A crashed run is never replayed automatically.
    const job = (await pool.query(`UPDATE hambaft_workers.jobs SET
      next_at=now()+(interval_seconds * interval '1 second'),
      lease_until=now()+CASE WHEN kind='sync_run' THEN interval '15 minutes' ELSE interval '2 minutes' END
      WHERE id=(SELECT j.id FROM hambaft_workers.jobs j WHERE j.enabled AND j.kind IN ('schedule','sync_run') AND j.next_at<=now()
        AND NOT EXISTS (SELECT 1 FROM hambaft_workers.workspace_policy p WHERE p.workspace_id=j.workspace_id AND NOT p.enabled)
        AND (j.lease_until IS NULL OR j.lease_until<now()) ORDER BY j.next_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING *`)).rows[0];
    if (!job) return;
    try {
      if (job.kind==='sync_run') {
        await policy.requireEnabled(job.principal);
        const def=await personalDefinition(job.principal,job.worker_id,job.version);
        const bindings=await authorizeBindings(job.principal,def.manifest,job.bindings);
        await schemas.assertBindings(job.principal,def,bindings);
        const step=await syncJobs.process(job.principal,def,bindings,job.id,async state=>
          (await executeOnce(job.principal,def,bindings,job.input,state,true,true,true)).result);
        await pool.query(`UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error=NULL,next_at=now(),
          enabled=CASE WHEN $2 THEN enabled ELSE false END,finished_at=CASE WHEN $2 THEN NULL ELSE now() END WHERE id=$1`,
          [job.id,step.hasMore]);
      } else {
        await policy.requireEnabled(job.principal);
        await personalDefinition(job.principal,job.worker_id,job.version);
        await execute(job.principal,job.worker_id,job.input,job.bindings,job.version,true);
        await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error=NULL WHERE id=$1',[job.id]);
      }
      return true;
    } catch (e) {
      if (job.kind==='sync_run' && e.code==='worker_sync_busy') {
        await pool.query("UPDATE hambaft_workers.jobs SET lease_until=NULL,next_at=now()+interval '5 seconds' WHERE id=$1",[job.id]);
        return;
      }
      if (e.code==='worker_rate_limited' && e.retryAfterSeconds) {
        await pool.query(`UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error='worker_rate_limited',
          next_at=now()+($2::integer * interval '1 second') WHERE id=$1`,[job.id,e.retryAfterSeconds]);
        return;
      }
      if (e.code === 'worker_workspace_disabled') {
        await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL WHERE id=$1',[job.id]);
        return;
      }
      // Revoked sessions and access require renewed consent. Uncertain actions must be reviewed.
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,enabled=false,last_error=$2 WHERE id=$1',
        [job.id,e.code ?? 'worker_failed']);
    }
  }
  async function webhook(id,token,input) {
    requireId(id);
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) denied();
    const job = (await pool.query(`UPDATE hambaft_workers.jobs j SET
      next_at=now()+(interval_seconds * interval '1 second'),lease_until=now()+interval '2 minutes'
      WHERE j.id=$1 AND j.hook_hash=$2 AND j.kind='webhook' AND j.enabled AND j.next_at<=now()
        AND NOT EXISTS (SELECT 1 FROM hambaft_workers.versions v WHERE v.worker_id=j.worker_id
          AND v.version=j.version AND v.manifest ? 'webhook')
        AND NOT EXISTS (SELECT 1 FROM hambaft_workers.workspace_policy p WHERE p.workspace_id=j.workspace_id AND NOT p.enabled)
        AND (j.lease_until IS NULL OR j.lease_until<now()) RETURNING j.*`,[id,hash(token)])).rows[0];
    if (!job) denied();
    try {
      await policy.requireEnabled(job.principal);
      await personalDefinition(job.principal,job.worker_id,job.version);
      await budgets.reserve(job.workspace_id,[{kind:'webhookWorkspace'},{kind:'webhookWorker',scope:job.worker_id},
        {kind:'webhookAdmission'}]);
      const result = await execute(job.principal,job.worker_id,safeJson(input),job.bindings,job.version,true);
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error=NULL WHERE id=$1',[id]);
      // Do not return privileged worker results to the public caller.
      return { accepted:true, runId:result.runId };
    } catch (e) {
      if (e.code==='worker_rate_limited' && e.retryAfterSeconds) {
        await pool.query(`UPDATE hambaft_workers.jobs SET lease_until=NULL,last_error='worker_rate_limited',
          next_at=now()+($2::integer * interval '1 second') WHERE id=$1`,[id,e.retryAfterSeconds]);
        throw e;
      }
      if (e.code === 'worker_workspace_disabled') {
        await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL WHERE id=$1',[id]);
        throw e;
      }
      await pool.query('UPDATE hambaft_workers.jobs SET lease_until=NULL,enabled=false,last_error=$2 WHERE id=$1',
        [id,e.code ?? 'worker_failed']);
      throw new Problem(502,'worker_failed');
    }
  }
  async function handle(p,route,method,input={}) {
    const [resource,id,action] = route;
    if (resource === 'workspace-admin') return admin.handle(p,route.slice(1),method,input);
    // Keep history, credentials revocation and pausing available while workers are disabled.
    const readOnly = method === 'GET' && ['definitions','projects','jobs','runs','secrets','secret-scopes','creation-access','webhook-deliveries','mcp-component-drafts','print-templates'].includes(resource) ||
      method === 'GET' && resource === 'oauth' && id === 'connections';
    const revoke = ['secrets','secret-scopes'].includes(resource) && method === 'DELETE' ||
      resource==='definitions' && action==='secret-access' && method==='POST' && Array.isArray(input.users) && input.users.length===0 ||
      resource === 'projects' && action === 'publish-credentials' && route.length===4 && method==='DELETE' ||
      resource === 'oauth' && id === 'disconnect' && method === 'POST' ||
      resource === 'instances' && action === 'grants' && method === 'DELETE' ||
      ['definitions','projects'].includes(resource) && action === 'members' && method === 'POST' && Array.isArray(input.grants) && input.grants.length===0 ||
      resource === 'definitions' && action === 'share' && method === 'POST' && input.shared===false ||
      resource === 'definitions' && action === 'share-source' && method === 'POST' && input.shared===false ||
      resource === 'jobs' && id && !action && method === 'POST' && input.enabled === false;
    if (!readOnly && !revoke && resource!=='print-templates') await policy.requireEnabled(p);
    if (resource==='build' && route.length===1 && method==='POST') return buildWorker(p,packageValue(input));
    if (resource==='component-drafts' && id && action)
      return makeComponentDrafts({pool,authorizePage:(p,id)=>target(p,'page',id,true)})(p,route.slice(1),method,input);
    if (resource==='mcp-component-drafts')
      return makeWorkerMcpDrafts({pool,authorizeDatabase:(p,id,write)=>target(p,'database',id,write)})(p,route.slice(1),method,input);
    if (resource==='print-templates')
      return makeWorkerPrintTemplates({pool,authorizeDatabase:(p,id)=>target(p,'database',id,false)})(p,route.slice(1),method,input);
    if (resource === 'creation-access' && route.length === 1 && method === 'GET') return policy.creationAccess(p);
    if (resource === 'projects' && id === 'build' && route.length === 2 && method === 'POST') return projects.build(p,input);
    if (resource === 'projects' && route.length === 1 && method === 'GET') return projects.list(p);
    if (resource === 'projects' && route.length === 1 && method === 'POST') return projects.publish(p,input);
    if (resource === 'projects' && id && route.length === 2 && method === 'GET') return projects.get(p,id,queryVersion(input.version));
    if (resource === 'projects' && id && route.length === 2 && method === 'PUT') return projects.publish(p,input,id);
    if (resource === 'projects' && id && action === 'summary' && route.length===3 && method==='GET') return projects.summary(p,id);
    if (resource === 'projects' && id && action === 'publish-credentials') {
      if (route.length===3 && method==='GET') return publishCredentials.list(p,id,input);
      if (route.length===3 && method==='POST') return publishCredentials.create(p,id,input);
      if (route.length===4 && method==='DELETE') return publishCredentials.revoke(p,id,route[3],input);
    }
    if (resource === 'projects' && id && action === 'restore' && route.length === 3 && method === 'POST') return projects.restore(p,id,input);
    if (resource === 'page-drafts' && id && action === 'versions' && method === 'GET') {
      await target(p,'page',id,true);
      if (route.length === 3) return (await pool.query(`SELECT revision,created_at FROM hambaft_workers.page_draft_versions
        WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 ORDER BY revision DESC LIMIT 100`,
      [p.workspace,p.user,id])).rows;
      if (route.length !== 4 || !/^[1-9]\d{0,14}$/.test(route[3])) invalid();
      const revision = versionValue(Number(route[3]));
      const row = (await pool.query(`SELECT revision,data,created_at FROM hambaft_workers.page_draft_versions
        WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND revision=$4`,
      [p.workspace,p.user,id,revision])).rows[0];
      if (!row) missing();
      return row;
    }
    if (resource === 'page-drafts' && id && !action && ['GET','PUT','DELETE'].includes(method)) {
      await target(p,'page',id,true);
      if (method === 'GET') {
        const row = (await pool.query(`SELECT revision,data,updated_at FROM hambaft_workers.page_drafts
          WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3`,[p.workspace,p.user,id])).rows[0];
        return row ?? null;
      }
      if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) invalid();
      if (method === 'DELETE') {
        if (input.expectedRevision === 0) invalid();
        const deleted = await pool.query(`DELETE FROM hambaft_workers.page_drafts
          WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND revision=$4 RETURNING revision`,
        [p.workspace,p.user,id,input.expectedRevision]);
        if (!deleted.rowCount) conflict();
        return { ok:true };
      }
      if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) invalid();
      const data = safeJson(input.data,768*1024);
      const result = input.expectedRevision === 0
        ? await pool.query(`WITH saved AS (INSERT INTO hambaft_workers.page_drafts(workspace_id,owner_id,page_id,data)
            VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING workspace_id,owner_id,page_id,revision,data,updated_at),
            history AS (INSERT INTO hambaft_workers.page_draft_versions(workspace_id,owner_id,page_id,revision,data,created_at)
            SELECT workspace_id,owner_id,page_id,revision,data,updated_at FROM saved)
            SELECT revision,data,updated_at FROM saved`,
          [p.workspace,p.user,id,data])
        : await pool.query(`WITH saved AS (UPDATE hambaft_workers.page_drafts SET data=$4,revision=revision+1,updated_at=now()
            WHERE workspace_id=$1 AND owner_id=$2 AND page_id=$3 AND revision=$5
            RETURNING workspace_id,owner_id,page_id,revision,data,updated_at),
            history AS (INSERT INTO hambaft_workers.page_draft_versions(workspace_id,owner_id,page_id,revision,data,created_at)
            SELECT workspace_id,owner_id,page_id,revision,data,updated_at FROM saved)
            SELECT revision,data,updated_at FROM saved`,
          [p.workspace,p.user,id,data,input.expectedRevision]);
      if (!result.rowCount) conflict();
      return result.rows[0];
    }
    if (resource === 'examples' && !id && method === 'GET') return workerExamples();
    if (resource === 'examples' && id && !action && method === 'GET') return workerExample(id);
    if (resource === 'catalog' && !id && method === 'POST') return catalog(p,input.type,input.query ?? '');
    if (resource === 'catalog' && id === 'rows' && !action && method === 'POST') return catalogRows(p,input.databaseId,input.query ?? '');
    if (resource === 'catalog' && id === 'database' && action && method === 'GET') {
      await target(p,'database',action);
      const token = await access(p);
      const fields = await auth.cloud('/api/workspace/' + p.workspace + '/database/' + action + '/fields',token);
      if (!Array.isArray(fields)) denied();
      return fields.map(({id,name,field_type}) => ({id,name,field_type}));
    }
    if (resource === 'build' && !id && method === 'POST') {
      const pkg = packageValue(input);
      const compiled = await buildWorker(p,pkg);
      if (typeof compiled.bundle !== 'string' || Buffer.byteLength(compiled.bundle)>2*1024*1024) invalid();
      return { digest:hash(JSON.stringify(pkg)),bundle:compiled.bundle };
    }
    if (resource === 'previews' && !id && method === 'POST') return preview(p,input);
    if (resource === 'previews' && id && !action && method === 'GET') {
      const row = await previewRow(p,id);
      return { bundle:row.bundle,name:row.manifest.name,kind:row.manifest.kind,
        ...(row.source_draft_id ? {sourceDraftId:row.source_draft_id,sourceDraftRevision:row.source_draft_revision,
          packageDigest:row.package_digest,bindingsDigest:row.bindings_digest,configurationDigest:row.configuration_digest} : {}),
        context:{ placement:row.placement ?? placementFor(row.manifest), target:{ type:row.target_type,id:row.target_id }, viewer:{ id:p.user } } };
    }
    if (resource === 'previews' && id && action === 'call' && method === 'POST') {
      const row = await previewRow(p,id);
      if (!previewMethods.has(input.method)) denied();
      return rpc(p,{ manifest:row.manifest },row.bindings,input.method,input.args,undefined,{
        configuration:row.configuration ?? { pages:{},properties:{} }, placement:row.placement,
        targetId:row.target_id,rowId:input.rowId,readOnly:true,
      });
    }
    if (resource === 'definitions' && !id && method === 'GET') {
      return (await pool.query(`SELECT d.id,d.name,d.kind,d.shared,d.source_shared,d.current_version,d.owner_id,
        (SELECT project_id FROM hambaft_workers.project_capabilities WHERE worker_id=d.id) AS project_id,
        (SELECT key FROM hambaft_workers.project_capabilities WHERE worker_id=d.id) AS capability_key,
        (SELECT p.name FROM hambaft_workers.projects p JOIN hambaft_workers.project_capabilities c
          ON c.project_id=p.id WHERE c.worker_id=d.id) AS project_name,
        (SELECT p.current_version FROM hambaft_workers.projects p JOIN hambaft_workers.project_capabilities c
          ON c.project_id=p.id WHERE c.worker_id=d.id) AS project_version,
        (d.owner_id=$2 OR COALESCE(wg.level,pg.level,'')='manage') AS can_manage,
        (d.owner_id=$2 OR (d.shared AND d.source_shared) OR COALESCE(wg.source_access,pg.source_access,false)) AS can_read_source,
        (d.owner_id=$2) AS is_owner,v.manifest
        ,EXISTS(SELECT 1 FROM hambaft_workers.managed_databases md WHERE md.workspace_id=d.workspace_id
          AND md.user_id=d.owner_id AND md.worker_id=d.id AND md.controlled AND md.status<>'detached') AS has_controlled_databases
        FROM hambaft_workers.definitions d JOIN hambaft_workers.versions v
        ON v.worker_id=d.id AND v.version=d.current_version
        LEFT JOIN hambaft_workers.worker_member_grants wg ON wg.worker_id=d.id AND wg.user_id=$2
        LEFT JOIN hambaft_workers.project_capabilities pc ON pc.worker_id=d.id
        LEFT JOIN hambaft_workers.project_member_grants pg ON pg.project_id=pc.project_id AND pg.user_id=$2
        WHERE d.workspace_id=$1 AND (pc.active IS NULL OR pc.active)
        AND (d.owner_id=$2 OR d.shared OR wg.user_id IS NOT NULL OR pg.user_id IS NOT NULL) ORDER BY d.name`,[p.workspace,p.user])).rows;
    }
    if (resource === 'definitions' && !id && method === 'POST') return publish(p,input);
    if (resource === 'definitions' && id && !action && method === 'PUT') return publish(p,input,id);
    if (resource === 'definitions' && id && !action && method === 'GET') {
      const def = await definition(p,id,false,queryVersion(input.version));
      if (!canReadSource(p,def)) denied();
      return { id:def.id, version:def.version, manifest:def.manifest, files:def.files, shared:def.shared,
        canManage:canManage(p,def), isOwner:def.owner_id===p.user, digest:def.digest, projectId:def.project_id ?? null };
    }
    if (resource === 'definitions' && id && action === 'publications' && route.length===3 && method==='GET')
      return publicationHistory(p,id,input);
    if (resource === 'definitions' && id && action === 'members' && ['GET','POST'].includes(method))
      return method==='GET' ? sharing.get(p,'worker',id) : sharing.set(p,'worker',id,input);
    if (resource==='definitions' && id && action==='secret-access' && route.length===4 && ['GET','POST'].includes(method)) {
      const def=await definition(p,id,true,queryVersion(route[3]));
      return method==='GET' ? secretAccess.get(p,def) : secretAccess.set(p,def,input);
    }
    if (resource === 'projects' && id && action === 'members' && ['GET','POST'].includes(method))
      return method==='GET' ? sharing.get(p,'project',id) : sharing.set(p,'project',id,input);
    if (resource === 'definitions' && id && action === 'share' && method === 'POST') {
      const def = await definition(p,id,true);
      if (typeof input.shared !== 'boolean') invalid();
      await pool.query(`UPDATE hambaft_workers.definitions SET shared=$2,source_shared=CASE WHEN $2 THEN source_shared ELSE false END,
        share_revision=share_revision+1 WHERE id=$1`,
        [def.id,input.shared]);
      return { ok:true };
    }
    if (resource === 'definitions' && id && action === 'share-source' && method === 'POST') {
      const def = await definition(p,id,true);
      if (def.project_id && input.shared) denied();
      if (typeof input.shared !== 'boolean' || input.shared && !def.shared) invalid();
      const updated=await pool.query(`UPDATE hambaft_workers.definitions SET source_shared=$2,share_revision=share_revision+1
        WHERE id=$1 AND (NOT $2 OR shared) RETURNING id`,[def.id,input.shared]);
      if (!updated.rowCount) conflict();
      return { ok:true };
    }
    if (resource === 'definitions' && id && action === 'rollback' && method === 'POST') {
      const old = await manageable(p,id,versionValue(input.version));
      const current = await manageable(p,id);
      if (current.project_id) conflict();
      const expectedVersion=versionValue(input.expectedVersion);
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const locked=await lockManageable(client,p,id);
        const prior=await priorOperation(client,p,'worker-restore',input.idempotencyKey,
          {id,version:old.version,expectedVersion});
        if (prior?.result) {
          await client.query('COMMIT');
          return prior.result;
        }
        if (locked.current_version!==current.version || expectedVersion!==current.version) conflict();
        const oauthChanged=!isDeepStrictEqual(current.manifest.oauthProviders ?? {},old.manifest.oauthProviders ?? {});
        if (oauthChanged && locked.owner_id!==p.user) denied();
        if (oauthChanged) await oauth.invalidate(client,p.workspace,id);
        await client.query(`UPDATE hambaft_workers.definitions SET current_version=$2,name=$3,kind=$4 WHERE id=$1`,
          [id,old.version,old.manifest.name,old.manifest.kind]);
        await recordPublication(client,p,id,'restore',old.version,current.version,old.digest);
        const result={ id, version:old.version };
        await rememberOperation(client,p,'worker-restore',input.idempotencyKey,prior,result);
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    if (resource === 'run' && id && !action && method === 'POST') {
      if ((await definition(p,id,false,input.version)).project_active===false) denied();
      return execute(p,id,input.input,input.bindings,input.version);
    }
    if (resource === 'managed' && id && action === 'status' && method === 'GET') {
      const def = await personalDefinition(p,id);
      return managed.status(p,def.id);
    }
    if (resource === 'managed' && id && ['provision','attach','plan','migrate','detach','recover','restore-plan','restore'].includes(action) && method === 'POST') {
      const def = await personalDefinition(p,id);
      return managed.handle(p,def,action,input);
    }
    if (resource === 'sync' && id && action === 'status' && method === 'GET') {
      const def = await personalDefinition(p,id);
      if (def.kind !== 'sync') denied();
      return sync.status(p,def.id);
    }
    if (resource === 'sync' && id && action === 'cycles' && method === 'GET') {
      const def=await personalDefinition(p,id);
      return syncJobs.status(p,def);
    }
    if (resource === 'sync' && id && action === 'preview' && method === 'POST') {
      const def=await personalDefinition(p,id,input.version);
      if (!def.manifest.sync) denied();
      const bindings=await authorizeBindings(p,def.manifest,input.bindings,false);
      const state=await syncJobs.previewState(p,def,bindings);
      const {runId,result}=await executeOnce(p,def,bindings,input.input ?? {},state,true,true);
      syncPage(result,def.manifest.sync.mode,def.manifest.sync.allowDelete === true,
        def.manifest.sync.allowPageContent === true,def.manifest.sync.group!==undefined);
      return {runId,result:redactWorkerValue(result,await secretValues(p,def))};
    }
    if (resource === 'sync' && id && action === 'reset' && method === 'POST') {
      const def=await personalDefinition(p,id);
      return syncJobs.reset(p,def,input.binding,requireId(input.databaseId),input.confirm);
    }
    if (resource === 'sync' && id && action === 'recover' && method === 'POST') {
      const def = await personalDefinition(p,id);
      if (def.kind !== 'sync' || def.manifest.databases[input.binding] !== 'write') denied();
      return sync.recover(p,def,{[input.binding]:requireId(input.databaseId)},input);
    }
    if (resource === 'jobs' && !id && method === 'POST') return createJob(p,input);
    if (resource === 'webhook-deliveries' && id && route.length===2 && method==='GET') return webhooks.list(p,id);
    if (resource === 'webhook-deliveries' && id && action==='verification' && route.length===3 &&
        ['GET','POST'].includes(method)) return webhooks.verification(p,id,method==='POST' ? input : undefined);
    if (resource === 'webhook-deliveries' && id && action && route.length===4 && route[3]==='retry' && method==='POST')
      return webhooks.retry(p,id,action,input.confirm);
    if (resource === 'jobs' && !id && method === 'GET')
      return (await pool.query(`SELECT id,worker_id,version,kind,interval_seconds,next_at,enabled,last_error,admin_paused,finished_at
        FROM hambaft_workers.jobs WHERE workspace_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 100`,
        [p.workspace,p.user])).rows;
    if (resource === 'jobs' && id && !action && method === 'POST') {
      requireId(id);
      if (typeof input.enabled !== 'boolean' || input.enabled && input.consent !== true) invalid();
      await access(p);
      const result = await pool.query(`UPDATE hambaft_workers.jobs SET enabled=$4,principal=$5,lease_until=NULL,
        last_error=NULL,next_at=now() WHERE id=$1 AND workspace_id=$2 AND user_id=$3
        AND (NOT $4 OR (NOT admin_paused AND kind<>'sync_run')) RETURNING id`,
        [id,p.workspace,p.user,input.enabled,p]);
      if (!result.rowCount) {
        const job=input.enabled && (await pool.query(`SELECT kind,admin_paused FROM hambaft_workers.jobs
          WHERE id=$1 AND workspace_id=$2 AND user_id=$3`,[id,p.workspace,p.user])).rows[0];
        if (job?.admin_paused) throw new Problem(403,'worker_admin_paused');
        if (job?.kind==='sync_run') throw new Problem(409,'worker_sync_conflict');
        missing();
      }
      return { ok:true };
    }
    if (resource === 'runs' && !id && method === 'GET')
      return (await pool.query(`SELECT id,worker_id,version,status,result,logs,created_at,finished_at
        FROM hambaft_workers.runs WHERE workspace_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 100`,[p.workspace,p.user])).rows;
    if (resource === 'runs' && id === 'summary' && !action && method === 'GET')
      return (await pool.query(`SELECT id,worker_id,version,status,created_at,finished_at
        FROM hambaft_workers.runs WHERE workspace_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 100`,[p.workspace,p.user])).rows;
    if (resource === 'runs' && id && !action && method === 'GET') {
      requireId(id);
      const row = (await pool.query(`SELECT id,worker_id,version,status,result,logs,created_at,finished_at
        FROM hambaft_workers.runs WHERE workspace_id=$1 AND user_id=$2 AND id=$3`,[p.workspace,p.user,id])).rows[0];
      if (!row) missing();
      return row;
    }
    if (resource === 'oauth' && id === 'connections' && !action && method === 'GET') return oauth.list(p,input.workerId);
    if (resource === 'oauth' && id === 'disconnect' && action && method === 'POST') return oauth.disconnect(p,action,input.workerId);
    if (resource === 'secret-scopes' && id && action) {
      const scope=await secretStore.resolve(p,id,action), name=route[3];
      if (route.length===3 && method==='GET') return secretStore.list(p,scope);
      if (route.length===4 && name==='migrate' && method==='POST') return secretStore.migrate(p,scope,input.confirm);
      if (route.length===4 && name && method==='PUT') return secretStore.set(p,scope,name,input.value);
      if (route.length===4 && name && method==='DELETE') return secretStore.remove(p,scope,name);
      invalid();
    }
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
      if (def.project_active===false) denied();
      if (!['customBlock','customView','customPage'].includes(def.kind)) denied();
      const placement = placementValue(def.manifest,input.placement,input.targetType);
      await target(p,input.targetType,input.targetId,true);
      const bindings = await authorizeBindings(p,def.manifest,input.bindings);
      const configuration = await authorizeConfiguration(p,def.manifest,bindings,input.configuration);
      const scope = placementScope(def.manifest,placement,bindings,configuration);
      const client = await pool.connect();
      try {
      await client.query('BEGIN');
      await requireActiveCapability(client,def.id);
      const prior = await priorOperation(client,p,'instance',input.idempotencyKey,
        { workerId:def.id,version:def.version,targetType:input.targetType,targetId:input.targetId,placement,bindings,configuration });
      if (prior?.result) { await client.query('COMMIT'); return prior.result; }
      const instanceId = randomUUID();
      await client.query(`WITH instance AS (
        INSERT INTO hambaft_workers.instances(id,workspace_id,owner_id,worker_id,version,target_type,target_id,bindings,placement,configuration,follow_latest)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) RETURNING id
      ) INSERT INTO hambaft_workers.instance_grants(instance_id,user_id,scope_hash) SELECT id,$3,$11 FROM instance`,
      [instanceId,p.workspace,p.user,def.id,def.version,input.targetType,input.targetId,bindings,placement,configuration,scope]);
      const result = { id:instanceId };
      await rememberOperation(client,p,'instance',input.idempotencyKey,prior,result);
      await client.query('COMMIT');
      return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    if (resource === 'instances' && id && !action && method === 'PUT') {
      if (input.confirm!==true) invalid();
      const workerId=requireId(input.workerId), version=versionValue(input.version), expectedVersion=versionValue(input.expectedVersion);
      const row=(await pool.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2',
        [p.workspace,requireId(id)])).rows[0];
      if (!row) missing();
      if (row.worker_id!==workerId || row.target_type!=='database' || (row.placement && row.placement!=='view') ||
          row.target_id!==input.targetId) denied();
      const def=await manageable(p,workerId,version);
      if (def.kind!=='customView' || def.current_version!==version || def.project_id) conflict();
      await target(p,'database',row.target_id,true);
      const placement=placementValue(def.manifest,'view','database');
      const bindings=await authorizeBindings(p,def.manifest,input.bindings);
      if (!Object.values(bindings).includes(row.target_id)) denied();
      const configuration=await authorizeConfiguration(p,def.manifest,bindings,input.configuration);
      const scope=placementScope(def.manifest,placement,bindings,configuration);
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const locked=(await client.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2 FOR UPDATE',
          [p.workspace,id])).rows[0];
        if (!locked || locked.worker_id!==workerId || locked.target_id!==row.target_id) conflict();
        const previous={pages:locked.configuration?.pages ?? {},properties:locked.configuration?.properties ?? {}};
        if (!(locked.version===version && isDeepStrictEqual(locked.bindings,bindings) && isDeepStrictEqual(previous,configuration))) {
          if (![expectedVersion,version].includes(locked.version) ||
              !isDeepStrictEqual(locked.bindings,input.expectedBindings) ||
              !isDeepStrictEqual(previous,input.expectedConfiguration)) conflict();
          await client.query('UPDATE hambaft_workers.instances SET version=$3,bindings=$4,configuration=$5 WHERE workspace_id=$1 AND id=$2',
            [p.workspace,id,version,bindings,configuration]);
        }
        await client.query(`INSERT INTO hambaft_workers.instance_grants(instance_id,user_id,scope_hash)
          VALUES($1,$2,$3) ON CONFLICT(instance_id,user_id) DO UPDATE SET scope_hash=EXCLUDED.scope_hash,approved_at=now()`,
          [id,p.user,scope]);
        await client.query('COMMIT');
        return {id};
      } catch (error) {await client.query('ROLLBACK');throw error;}
      finally {client.release();}
    }
    if (resource === 'instances' && id && action === 'update' && method === 'POST') {
      if (input.confirm!==true || !input.expectedBindings || typeof input.expectedBindings!=='object' || Array.isArray(input.expectedBindings) ||
          !input.expectedConfiguration || typeof input.expectedConfiguration!=='object' || Array.isArray(input.expectedConfiguration)) invalid();
      const instanceId=requireId(id), workerId=requireId(input.workerId);
      const version=versionValue(input.version), expectedVersion=versionValue(input.expectedVersion);
      const row=(await pool.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2',
        [p.workspace,instanceId])).rows[0];
      if (!row) missing();
      if (row.worker_id!==workerId) denied();
      const def=await manageable(p,workerId,version);
      if (def.current_version!==version || def.project_id) conflict();
      if (def.manifest.users && input.confirmUsers!==true) denied();
      const placement=placementValue(def.manifest,row.placement,row.target_type);
      await target(p,row.target_type,row.target_id,true);
      const bindings=await authorizeBindings(p,def.manifest,input.bindings);
      const configuration=await authorizeConfiguration(p,def.manifest,bindings,input.configuration);
      const scope=placementScope(def.manifest,placement,bindings,configuration);
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const locked=(await client.query('SELECT * FROM hambaft_workers.instances WHERE workspace_id=$1 AND id=$2 FOR UPDATE',
          [p.workspace,instanceId])).rows[0];
        if (!locked || locked.worker_id!==workerId || locked.target_type!==row.target_type || locked.target_id!==row.target_id ||
            locked.placement!==row.placement) conflict();
        const previous={pages:locked.configuration?.pages ?? {},properties:locked.configuration?.properties ?? {}};
        const alreadyApplied=locked.version===version && isDeepStrictEqual(locked.bindings,bindings) &&
          isDeepStrictEqual(previous,configuration);
        if (!alreadyApplied) {
          if (locked.version!==expectedVersion || !isDeepStrictEqual(locked.bindings,input.expectedBindings) ||
              !isDeepStrictEqual(previous,input.expectedConfiguration)) conflict();
          const changed=await client.query('UPDATE hambaft_workers.instances SET version=$3,bindings=$4,configuration=$5,follow_latest=true '
            + 'WHERE workspace_id=$1 AND id=$2 AND version=$6',
          [p.workspace,instanceId,version,bindings,configuration,expectedVersion]);
          if (!changed.rowCount) conflict();
        }
        // The confirmation belongs to the current viewer and the newly validated
        // resource scope. Other viewers must approve again if this scope changed.
        await client.query(`INSERT INTO hambaft_workers.instance_grants(instance_id,user_id,scope_hash)
          VALUES($1,$2,$3) ON CONFLICT(instance_id,user_id) DO UPDATE SET scope_hash=EXCLUDED.scope_hash,approved_at=now()`,
        [instanceId,p.user,scope]);
        await client.query('COMMIT');
        return {id:instanceId,version};
      } catch (error) {await client.query('ROLLBACK');throw error;}
      finally {client.release();}
    }
    if (resource === 'instances' && id && action === 'version-policy' && method === 'POST') {
      if (input.confirm !== true || typeof input.followLatest !== 'boolean') invalid();
      const { row,def,placement,configuration } = await instance(p,id);
      await target(p,row.target_type,row.target_id,true);
      if (input.followLatest) {
        const latest = (await pool.query('SELECT v.manifest FROM hambaft_workers.versions v JOIN hambaft_workers.definitions d ' +
          'ON d.id=v.worker_id AND d.current_version=v.version WHERE d.workspace_id=$1 AND d.id=$2',
          [p.workspace,row.worker_id])).rows[0];
        if (!latest || !compatiblePlacement(latest.manifest,placement,row.bindings,configuration,def.manifest)) conflict();
      }
      await pool.query('UPDATE hambaft_workers.instances SET follow_latest=$3,version=$4 WHERE workspace_id=$1 AND id=$2',
        [p.workspace,id,input.followLatest,def.version]);
      return { ok:true };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'GET') {
      const { row,def,placement,configuration,scope,latestVersion,updateAvailable } = await instance(p,id), token=await access(p);
      for (const db of Object.values(row.bindings)) await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db);
      await authorizeConfiguration(p,def.manifest,row.bindings,configuration,false);
      return { approved:await granted(p,id,scope), workerId:def.id, name:def.manifest.block?.name ?? def.manifest.name, databases:def.manifest.databases, bindings:row.bindings,
        pages:def.manifest.pages ?? {}, pageActions:def.manifest.pageActions ?? {}, databasePages:def.manifest.databasePages ?? {}, configuration, placement, rowAccess:def.manifest.rowAccess ?? 'read',
        users:def.manifest.users, navigationOrigins:def.manifest.navigationOrigins ?? [],
        targetId:row.target_id, targetType:row.target_type, instanceVersion:row.version,
        followLatest:row.follow_latest === true, version:def.version, latestVersion, updateAvailable };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'POST') {
      if (input.confirm !== true) denied();
      const { row,def,configuration,scope } = await instance(p,id), token=await access(p);
      for (const db of Object.values(row.bindings)) await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db);
      await authorizeConfiguration(p,def.manifest,row.bindings,configuration,false);
      await pool.query('INSERT INTO hambaft_workers.instance_grants(instance_id,user_id,scope_hash) VALUES($1,$2,$3) ' +
        'ON CONFLICT(instance_id,user_id) DO UPDATE SET scope_hash=EXCLUDED.scope_hash,approved_at=now()',[id,p.user,scope]);
      return { ok:true };
    }
    if (resource === 'instances' && id && action === 'grants' && method === 'DELETE') {
      await instance(p,id);
      await pool.query('DELETE FROM hambaft_workers.instance_grants WHERE instance_id=$1 AND user_id=$2',[id,p.user]);
      return { ok:true };
    }
    if (resource === 'instances' && id && !action && method === 'GET') {
      const { row,def,placement,scope } = await instance(p,id);
      await requireGrant(p,id,scope);
      return { id, name:def.manifest.block?.name ?? def.manifest.name, bundle:def.bundle, version:def.version, databases:def.manifest.databases,
        context:{ placement, target:{ type:row.target_type,id:row.target_id }, viewer:{ id:p.user } } };
    }
    if (resource === 'instances' && id && action === 'call' && method === 'POST') {
      const { row,def,placement,configuration,scope } = await instance(p,id);
      await requireGrant(p,id,scope);
      if (!['database.schema','database.query','database.get','database.create','database.update','database.pageContent','database.pageAppend','database.pageUpdateBlock','page.get','page.content','page.rename','page.updateBlock',
        'page.create','page.metadata','page.archivePreview','page.archive','page.restorePreview','page.restore',
        'row.get','row.update','navigation.open','user.get','user.list','user.avatar'].includes(input.method)) denied();
      if (['database.create','database.update','database.pageAppend','database.pageUpdateBlock','row.update','page.rename','page.updateBlock','page.create','page.metadata','page.archivePreview',
        'page.archive','page.restorePreview','page.restore'].includes(input.method)) await target(p,row.target_type,row.target_id,true);
      return rpc(p,def,row.bindings,input.method,input.args,undefined,{
        configuration,placement,targetId:row.target_id,rowId:input.rowId,confirmed:input.confirmed===true,
      });
    }
    missing();
  }
  return { handle, broker, execute, toolCatalog, executeAgentTool, tick, webhook, webhookRequest:webhooks.ingest,
    tickWebhooks:webhooks.process, oauth, requireEnabled:policy.requireEnabled, publishProject:publishCredentials.publish };
}
