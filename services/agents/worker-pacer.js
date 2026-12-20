import { Problem } from './security.js';
import { isName } from '../workers/sdk/contract.js';

const denied = () => { throw new Problem(403,'worker_denied'); };
export function makeWorkerPacer({pool}) {
  function declaration(def,name) {
    if (!isName(name) || !Object.hasOwn(def.manifest.pacers ?? {},name)) denied();
    return def.manifest.pacers[name];
  }
  async function status(p,def,name) {
    declaration(def,name);
    const row=(await pool.query(`SELECT GREATEST(0,ceil(extract(epoch FROM (next_at-clock_timestamp()))*1000))::integer AS ms
      FROM hambaft_workers.pacers WHERE workspace_id=$1 AND worker_id=$2 AND name=$3`,[p.workspace,def.id,name])).rows[0];
    return {retryAfterMs:row?.ms ?? 0};
  }
  async function reserve(p,def,origin) {
    const entry=Object.entries(def.manifest.pacers ?? {}).find(([,value])=>value.origin===origin);
    if (!entry) return;
    const [name,{intervalMs}]=entry;
    const result=await pool.query(`INSERT INTO hambaft_workers.pacers(workspace_id,worker_id,name,next_at)
      VALUES($1,$2,$3,clock_timestamp()+($4::integer * interval '1 millisecond'))
      ON CONFLICT(workspace_id,worker_id,name) DO UPDATE
      SET next_at=clock_timestamp()+($4::integer * interval '1 millisecond')
      WHERE hambaft_workers.pacers.next_at<=clock_timestamp() RETURNING next_at`,[p.workspace,def.id,name,intervalMs]);
    if (!result.rowCount) throw new Problem(429,'worker_rate_limited');
  }
  return {status,reserve};
}
