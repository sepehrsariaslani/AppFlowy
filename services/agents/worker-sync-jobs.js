import { randomUUID } from 'node:crypto';
import { databaseAccess } from '../local-mcp/workspace-tools.js';
import { Problem } from './security.js';
import { advanceSyncCycle } from './worker-sync-cycle.js';
import { syncNamespace } from './worker-sync-namespace.js';

const conflict = () => { throw new Problem(409,'worker_sync_conflict'); };
const denied = () => { throw new Problem(403,'worker_denied'); };
const keysFor = (p,def,binding,db) => [p.workspace,p.user,def.id,binding,db];
const lockFor = keys => JSON.stringify(['sync-cycle',...keys]);
export function makeWorkerSyncJobs({ pool, auth, sync, secretAccess }) {
  const allowed=async(p,def)=>def.owner_id===p.user ||
    Boolean(def.member_level && secretAccess && await secretAccess.canExecute(p,def));
  async function target(p,def,bindings) {
    const config=def.manifest.sync;
    if (def.kind!=='sync' || !await allowed(p,def) || !config ||
        def.manifest.databases[config.binding]!=='write' || !bindings[config.binding]) denied();
    syncNamespace(p,def,config.binding,bindings[config.binding]);
    return { config,keys:keysFor(p,def,config.binding,bindings[config.binding]) };
  }
  async function enqueue(p,def,bindings,input) {
    const { config,keys }=await target(p,def,bindings), client=await pool.connect();
    try {
      await client.query('BEGIN');
      const held=(await client.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',[lockFor(keys)])).rows[0].locked;
      // A running step may hold the lock. Returning its existing job is safe.
      const active=(await client.query(`SELECT id,admin_paused FROM hambaft_workers.jobs WHERE workspace_id=$1 AND user_id=$2
        AND worker_id=$3 AND kind='sync_run' AND (enabled OR admin_paused) AND bindings->>$4::text=$5::text
        ORDER BY admin_paused DESC,created_at LIMIT 1`,keys)).rows[0];
      if (active?.admin_paused) throw new Problem(403,'worker_admin_paused');
      if (active) { await client.query('COMMIT'); return { queued:true,jobId:active.id }; }
      if (!held) conflict();
      const id=randomUUID();
      await client.query(`INSERT INTO hambaft_workers.jobs
        (id,workspace_id,user_id,principal,worker_id,version,bindings,input,interval_seconds,next_at,enabled,kind)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,0,now(),true,'sync_run')`,
        [id,p.workspace,p.user,p,def.id,def.version,JSON.stringify(bindings),JSON.stringify(input ?? null)]);
      await client.query('COMMIT');
      return { queued:true,jobId:id,binding:config.binding };
    } catch (error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
  }
  async function process(p,def,bindings,jobId,execute) {
    const { config,keys }=await target(p,def,bindings), client=await pool.connect(), lock=lockFor(keys);
    let held=false;
    try {
      held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',[lock])).rows[0].locked;
      if (!held) throw new Problem(409,'worker_sync_busy');
      const row=(await client.query(`SELECT value FROM hambaft_workers.sync_cycles
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,keys)).rows[0];
      let state=row?.value ?? null;
      if (state?.phase==='idle' && state.jobId===jobId) return { hasMore:false };
      if (state && state.phase!=='idle' && state.workerVersion!==def.version) conflict();
      if (state?.phase==='idle' && state.mode!==config.mode) state=null;
      const save=async value=>client.query(`INSERT INTO hambaft_workers.sync_cycles
        (workspace_id,user_id,worker_id,binding,database_id,value) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(workspace_id,user_id,worker_id,binding,database_id)
        DO UPDATE SET value=EXCLUDED.value,updated_at=now()`,
        [...keys,JSON.stringify({ ...value,workerVersion:def.version,jobId })]);
      return await advanceSyncCycle({ state,mode:config.mode,allowDelete:config.allowDelete === true,
        allowPageContent:config.allowPageContent === true,shared:config.group!==undefined,execute,save,
        snapshot:()=>sync.snapshot(p,def,config.binding,bindings[config.binding]),
        upsert:records=>sync.reconcile(p,def,bindings,{ binding:config.binding,records,mode:'incremental' }),
        remove:rows=>sync.remove(p,def,bindings,config.binding,rows) });
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]).catch(()=>{});
      client.release();
    }
  }
  async function status(p,def) {
    if (!await allowed(p,def) || def.kind!=='sync') denied();
    return (await pool.query(`SELECT binding,database_id,updated_at,value->>'phase' AS phase,
      value->>'mode' AS mode,value->>'pages' AS pages,value->>'workerVersion' AS version,value->>'jobId' AS job_id
      FROM hambaft_workers.sync_cycles WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3`,
      [p.workspace,p.user,def.id])).rows;
  }
  async function previewState(p,def,bindings) {
    const { config,keys }=await target(p,def,bindings);
    const state=(await pool.query(`SELECT value FROM hambaft_workers.sync_cycles
      WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,keys)).rows[0]?.value;
    if (state && state.phase!=='idle' && (state.phase!=='pages' || state.workerVersion!==def.version || state.mode!==config.mode)) conflict();
    return state?.phase==='pages' || config.mode==='incremental' && state?.mode===config.mode ? state.cursor ?? null : null;
  }
  async function reset(p,def,binding,db,confirm) {
    if (confirm!==true || !await allowed(p,def) || def.kind!=='sync' ||
        def.manifest.sync?.binding!==binding || def.manifest.databases[binding]!=='write') denied();
    const token=await auth.workspace(p);
    await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db,true);
    const keys=keysFor(p,def,binding,db), client=await pool.connect(), lock=lockFor(keys);
    let held=false;
    try {
      held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',[lock])).rows[0].locked;
      if (!held) conflict();
      const active=(await client.query(`SELECT id FROM hambaft_workers.jobs WHERE workspace_id=$1 AND user_id=$2
        AND worker_id=$3 AND kind='sync_run' AND (enabled OR admin_paused) AND bindings->>$4::text=$5::text`,keys)).rows[0];
      if (active) conflict();
      await sync.snapshot(p,def,binding,db); // Resolve any uncertain Cloud write first.
      await client.query(`DELETE FROM hambaft_workers.sync_cycles WHERE workspace_id=$1 AND user_id=$2
        AND worker_id=$3 AND binding=$4 AND database_id=$5`,keys);
      return { ok:true };
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]).catch(()=>{});
      client.release();
    }
  }
  return { enqueue,process,status,previewState,reset };
}
