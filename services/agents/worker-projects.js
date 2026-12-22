import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { capabilityPackage, validateProject } from '../workers/sdk/contract.js';
import { Problem, hash, requireId } from './security.js';

const invalid = () => { throw new Problem(400,'invalid_worker'); };
const conflict = () => { throw new Problem(409,'worker_conflict'); };
const missing = () => { throw new Problem(404,'worker_missing'); };
const oauthSettings=manifest=>Object.fromEntries(Object.entries(manifest.capabilities ?? {})
  .filter(([,cap])=>Object.keys(cap.oauthProviders ?? {}).length)
  .map(([key,cap])=>[key,cap.oauthProviders]));
const version = value => {
  if (!Number.isSafeInteger(value) || value < 1 || value > 2147483646) invalid();
  return value;
};
function projectValue(input) {
  try { return validateProject(input); } catch { return invalid(); }
}

// Each capability remains a normal worker for execution, permissions and placements.
// The project owns their source and publishes their versions together.
export function makeWorkerProjects({ pool, policy, sharing, runner, build:buildWorker=(_p,pkg)=>runner('/build',pkg),
  priorOperation, rememberOperation, secretStore, oauth }) {
  async function snapshot(p,id,requested,sourceRequired=true) {
    const project=await sharing.projectAccess(p,id);
    if (sourceRequired && !project.can_read_source) throw new Problem(403,'worker_denied');
    const number = requested === undefined ? project.current_version : version(requested);
    const snapshot = (await pool.query(`SELECT manifest,files,capabilities FROM hambaft_workers.project_versions
      WHERE project_id=$1 AND version=$2`,[id,number])).rows[0];
    if (!snapshot) missing();
    return { id:project.id, version:number, currentVersion:project.current_version,
      canManage:project.can_manage, isOwner:project.owner_id===p.user, ...snapshot };
  }
  async function get(p,id,requested) { return snapshot(p,id,requested); }
  async function list(p) {
    return (await pool.query(`SELECT p.id,p.name,p.current_version,(p.owner_id=$2) AS is_owner,
      (p.owner_id=$2 OR COALESCE(g.level,'')='manage') AS can_manage,
      (p.owner_id=$2 OR COALESCE(g.source_access,false)) AS can_read_source
      FROM hambaft_workers.projects p LEFT JOIN hambaft_workers.project_member_grants g
      ON g.project_id=p.id AND g.user_id=$2
      WHERE p.workspace_id=$1 AND (p.owner_id=$2 OR g.user_id IS NOT NULL) ORDER BY p.name,p.id`,
    [p.workspace,p.user])).rows;
  }
  async function summary(p,id) {
    const project=await sharing.projectAccess(p,id);
    const rows=(await pool.query(`SELECT c.key,d.id,d.current_version,d.kind FROM hambaft_workers.project_capabilities c
      JOIN hambaft_workers.definitions d ON d.id=c.worker_id WHERE c.project_id=$1 AND d.workspace_id=$2 ORDER BY c.key`,
    [id,p.workspace])).rows;
    return {id:project.id,name:project.name,version:project.current_version,canManage:project.can_manage,
      canReadSource:project.can_read_source,capabilities:Object.fromEntries(rows.map(row=>
        [row.key,{id:row.id,version:row.current_version,kind:row.kind}]))};
  }
  async function compile(p,input) {
    const pkg = projectValue(input), compiled = {};
    // A project build is one workspace build even when it contains several capabilities.
    let first = true;
    for (const key of Object.keys(pkg.manifest.capabilities)) {
      const result = first ? await buildWorker(p,capabilityPackage(pkg,key)) : await runner('/build',capabilityPackage(pkg,key));
      first = false;
      if (typeof result.bundle !== 'string' || Buffer.byteLength(result.bundle)>2*1024*1024) invalid();
      compiled[key] = result.bundle;
    }
    return { pkg, compiled };
  }
  async function build(p,input) {
    const { pkg } = await compile(p,input);
    return { digest:hash(JSON.stringify(pkg)), capabilities:Object.keys(pkg.manifest.capabilities) };
  }
  async function publish(p,input,id,hooks,restoredFrom) {
    const pkg = projectValue(input);
    if (id) {
      const project=await sharing.projectAccess(p,id);
      if (!project.can_manage) throw new Problem(403,'worker_denied');
      version(input.expectedVersion);
    } else await policy.requireCreate(p);
    const operation = { id:id ?? null, expectedVersion:input.expectedVersion ?? null, package:pkg,
      ...(restoredFrom===undefined ? {} : {restoredFrom}) };
    // A completed retry can return before compiling every capability again.
    if (input.idempotencyKey !== undefined) {
      if (hooks) await hooks.revalidate();
      const probe = await pool.connect();
      try {
        await probe.query('BEGIN');
        const prior = await priorOperation(probe,p,'project-publish',input.idempotencyKey,operation);
        if (hooks) await hooks.authorize(probe);
        await probe.query('COMMIT');
        if (prior?.result) return prior.result;
      } catch (error) {
        await probe.query('ROLLBACK'); throw error;
      } finally { probe.release(); }
    }
    const { compiled } = await compile(p,pkg);
    if (hooks) await hooks.revalidate();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await policy.lockCreation(client,p.workspace);
      const prior = await priorOperation(client,p,'project-publish',input.idempotencyKey,operation);
      if (hooks) await hooks.authorize(client);
      if (prior?.result) { await client.query('COMMIT'); return prior.result; }
      let projectId = id, number = 1, existing = new Map();
      if (id) {
        const row=await sharing.projectAccess(p,id,client,true);
        if (!row.can_manage) throw new Problem(403,'worker_denied');
        if (row.current_version !== input.expectedVersion) conflict();
        const current=(await client.query('SELECT manifest FROM hambaft_workers.project_versions WHERE project_id=$1 AND version=$2',
          [id,row.current_version])).rows[0];
        if (!current) conflict();
        const oauthChanged=!isDeepStrictEqual(oauthSettings(current.manifest),oauthSettings(pkg.manifest));
        if (oauthChanged && row.owner_id!==p.user) throw new Problem(403,'worker_denied');
        if (oauthChanged) await oauth.invalidate(client,p.workspace,id);
        number = row.current_version + 1;
        const rows = (await client.query(`SELECT c.key,c.worker_id,d.kind,d.current_version
          FROM hambaft_workers.project_capabilities c JOIN hambaft_workers.definitions d ON d.id=c.worker_id
          WHERE c.project_id=$1`,[id])).rows;
        existing = new Map(rows.map(row => [row.key,row]));
        // Removing a capability could break installed components or scheduled jobs.
        for (const [key,row] of existing) {
          if (!Object.hasOwn(pkg.manifest.capabilities,key) || pkg.manifest.capabilities[key].kind !== row.kind) conflict();
        }
      }
      if (!id || Object.keys(pkg.manifest.capabilities).some(key => !existing.has(key))) await policy.requireCreate(p,client);
      let projectOwner=p.user;
      if (id) projectOwner=(await client.query('SELECT owner_id FROM hambaft_workers.projects WHERE id=$1',[id])).rows[0].owner_id;
      if (!id) {
        projectId = randomUUID();
        await client.query(`INSERT INTO hambaft_workers.projects(id,workspace_id,owner_id,name,current_version)
          VALUES($1,$2,$3,$4,$5)`,[projectId,p.workspace,p.user,pkg.manifest.name,number]);
        await secretStore.create(client,p.workspace,p.user,projectId);
      }
      const capabilities = {};
      for (const key of Object.keys(pkg.manifest.capabilities)) {
        const child = capabilityPackage(pkg,key), priorChild = existing.get(key);
        const workerId = priorChild?.worker_id ?? randomUUID();
        let workerVersion = 1;
        if (priorChild) {
          const latest = (await client.query('SELECT MAX(version) AS version FROM hambaft_workers.versions WHERE worker_id=$1',[workerId])).rows[0];
          workerVersion = Number(latest.version) + 1;
          await client.query(`UPDATE hambaft_workers.definitions SET name=$2,current_version=$3,source_shared=false
            WHERE id=$1`,[workerId,child.manifest.name,workerVersion]);
        } else {
          await client.query(`INSERT INTO hambaft_workers.definitions(id,workspace_id,owner_id,name,kind,current_version)
            VALUES($1,$2,$3,$4,$5,1)`,[workerId,p.workspace,projectOwner,child.manifest.name,child.manifest.kind]);
          await client.query('INSERT INTO hambaft_workers.project_capabilities(project_id,key,worker_id) VALUES($1,$2,$3)',
            [projectId,key,workerId]);
        }
        await client.query(`INSERT INTO hambaft_workers.versions(worker_id,version,manifest,files,bundle,digest)
          VALUES($1,$2,$3,$4,$5,$6)`,
        [workerId,workerVersion,child.manifest,child.files,compiled[key],hash(JSON.stringify(child))]);
        capabilities[key] = { id:workerId, version:workerVersion, kind:child.manifest.kind };
      }
      if (id) await client.query('UPDATE hambaft_workers.projects SET name=$2,current_version=$3 WHERE id=$1',
        [id,pkg.manifest.name,number]);
      await client.query(`INSERT INTO hambaft_workers.project_versions(project_id,version,manifest,files,capabilities)
        VALUES($1,$2,$3,$4,$5)`,[projectId,number,pkg.manifest,pkg.files,capabilities]);
      const result = { id:projectId, version:number, capabilities };
      await rememberOperation(client,p,'project-publish',input.idempotencyKey,prior,result);
      await client.query(`INSERT INTO hambaft_workers.project_publish_events
        (workspace_id,project_id,credential_id,actor_id,channel,version,digest,action,restored_from_version)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [p.workspace,projectId,hooks?.credentialId ?? null,p.user,hooks ? 'ci' : 'session',number,hash(JSON.stringify(pkg)),
        restoredFrom===undefined ? 'publish' : 'restore',restoredFrom ?? null]);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  async function restore(p,id,input) {
    const project=await sharing.projectAccess(p,id);
    if (!project.can_manage) throw new Problem(403,'worker_denied');
    const sourceVersion=version(input.version);
    const saved = await snapshot(p,id,sourceVersion,false);
    return publish(p,{ manifest:saved.manifest, files:saved.files, expectedVersion:input.expectedVersion,
      idempotencyKey:input.idempotencyKey },id,undefined,sourceVersion);
  }
  return { get, list, summary, build, publish, restore };
}
