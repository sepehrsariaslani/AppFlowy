import { createHash } from 'node:crypto';
import { isName } from '../workers/sdk/contract.js';
import { Problem } from './security.js';

const denied=()=>{throw new Problem(403,'worker_denied');};
const conflict=()=>{throw new Problem(409,'worker_sync_conflict');};
const uuid=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function upstreamTime(value) {
  if (typeof value!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value))
    throw new TypeError('invalid_sync_value');
  const day=value.slice(0,10), date=new Date(day+'T00:00:00Z'), time=Date.parse(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day ||
      !Number.isFinite(time) || Number(value.slice(11,13))>23) throw new TypeError('invalid_sync_value');
  const normalized=new Date(time).toISOString();
  if (normalized.length!==24) throw new TypeError('invalid_sync_value');
  return normalized;
}
export function validSharedState(state) {
  if (state?.shared!==true || !Array.isArray(state.rows) || !Array.isArray(state.tombstones) ||
      state.rows.length>10000 || state.tombstones.length>10000) return false;
  const keys=new Set(),keyValid=key=>typeof key==='string' && key.trim() && key.length<=200 && !/[\0-\x1f]/.test(key);
  const timeValid=time=>{try {return upstreamTime(time)===time;} catch {return false;}};
  for (const row of state.rows) {
    if (!row || !keyValid(row.key) || keys.has(row.key) || !uuid(row.rowId) || typeof row.revision!=='string' ||
        !row.revision || typeof row.fingerprint!=='string' || !timeValid(row.upstreamUpdatedAt)) return false;
    keys.add(row.key);
  }
  for (const entry of state.tombstones) {
    if (!Array.isArray(entry) || entry.length!==2 || !keyValid(entry[0]) || keys.has(entry[0]) || !timeValid(entry[1])) return false;
    keys.add(entry[0]);
  }
  return true;
}
function groupId(project,group) {
  const b=createHash('sha1').update(Buffer.from(project.replaceAll('-',''),'hex')).update('hambaft-sync:'+group)
    .digest().subarray(0,16);
  b[6]=(b[6]&15)|80;b[8]=(b[8]&63)|128;
  const h=b.toString('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
export function syncNamespace(p,def,binding,db) {
  const group=def.manifest.sync?.group;
  if (group===undefined) return {keys:[p.workspace,p.user,def.id,binding,db],shared:false};
  if (!isName(group) || !uuid(def.project_id) || !uuid(def.owner_id) ||
      (def.owner_id!==p.user && !['connect','manage'].includes(def.member_level))) denied();
  return {keys:[p.workspace,def.owner_id,groupId(def.project_id,group),'shared',db],shared:true};
}
// The worker binding cannot be redirected after it has started writing.
export async function inspectSyncLink(client,p,def,binding,db,namespace,{insert=false,required=false}={}) {
  const owners=(await client.query(`SELECT DISTINCT user_id,namespace_id FROM hambaft_workers.sync_links
    WHERE workspace_id=$1 AND database_id=$2`,[p.workspace,db])).rows;
  if (owners.some(owner=>!namespace.shared || owner.user_id!==namespace.keys[1] || owner.namespace_id!==namespace.keys[2])) conflict();
  if (namespace.shared) {
    const foreign=(await client.query(`SELECT 1 FROM hambaft_workers.sync_state WHERE workspace_id=$1 AND database_id=$2
      AND NOT (user_id=$3 AND worker_id=$4 AND binding='shared') LIMIT 1`,[p.workspace,db,namespace.keys[1],namespace.keys[2]])).rowCount;
    if (foreign) conflict();
  }
  if (!def.project_id) {
    if (namespace.shared) denied();
    return;
  }
  const alias=[p.workspace,namespace.keys[1],def.id,binding,db];
  const link=(await client.query(`SELECT namespace_id FROM hambaft_workers.sync_links
    WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,alias)).rows[0];
  if (link && (!namespace.shared || link.namespace_id!==namespace.keys[2])) conflict();
  if (required && !link) conflict();
  if (!namespace.shared || link) return;
  const prior=(await client.query(`SELECT 1 FROM hambaft_workers.sync_state
    WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,alias)).rowCount;
  if (prior) conflict();
  if (insert) await client.query(`INSERT INTO hambaft_workers.sync_links
    (workspace_id,user_id,worker_id,binding,database_id,namespace_id) VALUES($1,$2,$3,$4,$5,$6)`,
    [...alias,namespace.keys[2]]);
}
export async function lockSyncAlias(client,p,def,binding,db) {
  // Serialize ownership decisions for the entire database before locking an alias.
  const locks=[[JSON.stringify([p.workspace,db]),4]];
  if (def.project_id) locks.push([JSON.stringify([p.workspace,def.manifest.sync?.group!==undefined ? def.owner_id : p.user,def.id,binding,db]),3]);
  const held=[];
  const release=async()=>{
    for (const [key,salt] of held.reverse())
      await client.query(`SELECT pg_advisory_unlock(hashtextextended($1,${salt}))`,[key]).catch(()=>{});
  };
  try {
    for (const [key,salt] of locks) {
      const locked=(await client.query(`SELECT pg_try_advisory_lock(hashtextextended($1,${salt})) AS locked`,[key])).rows[0].locked;
      if (!locked) conflict();
      held.push([key,salt]);
    }
    return release;
  } catch (error) {await release();throw error;}
}
