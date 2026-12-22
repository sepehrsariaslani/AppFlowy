import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { capabilityPackage, isName, validateProject } from '../workers/sdk/contract.js';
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
function capabilityRenames(value) {
  if (value===undefined) return {};
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length>8) invalid();
  const entries=Object.entries(value).sort(([a],[b])=>a.localeCompare(b));
  if (entries.some(([from,to])=>!isName(from) || !isName(to) || from===to) ||
      new Set(entries.map(([,to])=>to)).size!==entries.length) invalid();
  return Object.fromEntries(entries);
}
function retiredCapabilities(value,confirmed) {
  if (value===undefined) return [];
  if (!Array.isArray(value) || value.length>8 || value.some(key=>!isName(key)) ||
      new Set(value).size!==value.length || value.length && confirmed!==true) invalid();
  return [...value].sort();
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
    const retired=requested===undefined && sourceRequired ? (await pool.query(`
      SELECT c.key,d.id,d.current_version,d.kind FROM hambaft_workers.project_capabilities c
      JOIN hambaft_workers.definitions d ON d.id=c.worker_id
      WHERE c.project_id=$1 AND d.workspace_id=$2 AND NOT c.active ORDER BY c.key`,[id,p.workspace])).rows : [];
    return { id:project.id, version:number, currentVersion:project.current_version,
      canManage:project.can_manage, isOwner:project.owner_id===p.user, ...snapshot,
      ...(requested===undefined && sourceRequired ? {retiredCapabilities:Object.fromEntries(retired.map(row=>
        [row.key,{id:row.id,version:row.current_version,kind:row.kind}]))} : {}) };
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
      JOIN hambaft_workers.definitions d ON d.id=c.worker_id WHERE c.project_id=$1 AND d.workspace_id=$2 AND c.active ORDER BY c.key`,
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
  async function publish(p,input,id,hooks,restoredFrom,restoredCapabilities) {
    const pkg = projectValue(input);
    const renames=capabilityRenames(input.capabilityRenames);
    const retired=retiredCapabilities(input.retireCapabilities,input.confirmRetirement);
    const reactivated=retiredCapabilities(input.reactivateCapabilities,input.confirmReactivation);
    if (!id && (Object.keys(renames).length || retired.length || reactivated.length)) invalid();
    if (retired.some(key=>Object.hasOwn(renames,key) || reactivated.includes(key)) ||
        reactivated.some(key=>Object.hasOwn(renames,key) || Object.values(renames).includes(key))) invalid();
    if (id) {
      const project=await sharing.projectAccess(p,id);
      if (!project.can_manage) throw new Problem(403,'worker_denied');
      version(input.expectedVersion);
    } else await policy.requireCreate(p);
    const operation = { id:id ?? null, expectedVersion:input.expectedVersion ?? null, package:pkg,
      ...(restoredFrom===undefined && Object.keys(renames).length ? {capabilityRenames:renames} : {}),
      ...(restoredFrom===undefined && retired.length ? {retireCapabilities:retired} : {}),
      ...(restoredFrom===undefined && reactivated.length ? {reactivateCapabilities:reactivated} : {}),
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
        number = row.current_version + 1;
        const rows = (await client.query(`SELECT c.key,c.worker_id,c.active,d.kind,d.current_version
          FROM hambaft_workers.project_capabilities c JOIN hambaft_workers.definitions d ON d.id=c.worker_id
          WHERE c.project_id=$1`,[id])).rows;
        const all=new Map(rows.map(child=>[child.key,child]));
        const changes=[], oauthRenames=Object.create(null);
        if (restoredCapabilities) {
          const byId=new Map(rows.map(child=>[child.worker_id,child]));
          const desired=new Set();
          for (const [key,child] of Object.entries(restoredCapabilities)) {
            const prior=byId.get(child.id), occupant=all.get(key);
            if (!prior || prior.kind!==pkg.manifest.capabilities[key]?.kind ||
                occupant && occupant.worker_id!==child.id || desired.has(child.id)) conflict();
            desired.add(child.id);existing.set(key,prior);
            if (prior.key!==key && prior.active) oauthRenames[prior.key]=key;
            if (prior.key!==key || !prior.active) changes.push({child:prior,key,active:true});
          }
          for (const child of rows) if (child.active && !desired.has(child.worker_id))
            changes.push({child,key:child.key,active:false});
        } else {
          for (const [from,to] of Object.entries(renames)) {
            if (!all.get(from)?.active || all.has(to) || Object.hasOwn(pkg.manifest.capabilities,from) ||
                !Object.hasOwn(pkg.manifest.capabilities,to)) conflict();
            oauthRenames[from]=to;
          }
          for (const key of retired) if (!all.get(key)?.active || Object.hasOwn(pkg.manifest.capabilities,key)) conflict();
          for (const key of reactivated) if (!all.has(key) || all.get(key).active ||
              !Object.hasOwn(pkg.manifest.capabilities,key) || pkg.manifest.capabilities[key].kind!==all.get(key).kind) conflict();
          for (const [key,child] of all) {
            if (!child.active) {
              if (reactivated.includes(key)) {
                existing.set(key,child);changes.push({child,key,active:true});continue;
              }
              if (Object.hasOwn(pkg.manifest.capabilities,key)) conflict();
              continue;
            }
            if (retired.includes(key)) {changes.push({child,key,active:false});continue;}
            const next=Object.hasOwn(renames,key) ? renames[key] : key;
            if (!Object.hasOwn(pkg.manifest.capabilities,next) || pkg.manifest.capabilities[next].kind!==child.kind) conflict();
            existing.set(next,child);
            if (next!==key) changes.push({child,key:next,active:true});
          }
        }
        const newKeys=Object.keys(pkg.manifest.capabilities).filter(key=>
          !all.has(key) || all.get(key).worker_id!==existing.get(key)?.worker_id);
        if (newKeys.length) {
          const used=(await client.query(`SELECT DISTINCT entry.key,entry.value->>'id' AS worker_id
            FROM hambaft_workers.project_versions v CROSS JOIN LATERAL jsonb_each(v.capabilities) AS entry
            WHERE v.project_id=$1 AND entry.key=ANY($2::text[])`,[id,newKeys])).rows;
          if (used.some(child=>existing.get(child.key)?.worker_id!==child.worker_id)) conflict();
        }
        const oldOAuth=Object.fromEntries(Object.entries(oauthSettings(current.manifest))
          .map(([key,value])=>[Object.hasOwn(oauthRenames,key) ? oauthRenames[key] : key,value]));
        const oauthChanged=!isDeepStrictEqual(oldOAuth,oauthSettings(pkg.manifest));
        if (oauthChanged && row.owner_id!==p.user) throw new Problem(403,'worker_denied');
        if (oauthChanged) await oauth.invalidate(client,p.workspace,id);
        if (changes.some(change=>change.active && !change.child.active)) await policy.requireCreate(p,client);
        // Keep the worker identity used by placements, jobs and grants.
        for (const {child,key,active} of changes) {
          const updated=await client.query(`UPDATE hambaft_workers.project_capabilities SET key=$3,active=$5
            WHERE project_id=$1 AND key=$2 AND worker_id=$4`,[id,child.key,key,child.worker_id,active]);
          if (updated.rowCount!==1) conflict();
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
      idempotencyKey:input.idempotencyKey },id,undefined,sourceVersion,saved.capabilities);
  }
  return { get, list, summary, build, publish, restore };
}
