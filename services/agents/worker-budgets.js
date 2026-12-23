import { Problem, uuid } from './security.js';

// All limits are workspace-wide except webhookWorker, which is keyed by worker ID.
const limits = Object.freeze({
  execution: [[60,60],[3600,600]],
  sync: [[60,60],[3600,600]],
  build: [[300,10],[86400,100]],
  webhookAdmission: [[60,60],[3600,600]],
  webhookWorkspace: [[60,1200]],
  webhookWorker: [[60,600]],
  syncOperations: [[60,25000],[3600,1000000]],
  pageMutation: [[60,60],[3600,600]],
});

export function budgetCharges(requests) {
  if (!Array.isArray(requests) || !requests.length || requests.length>10) throw new Problem(400,'invalid_worker');
  const charges=new Map();
  for (const {kind,scope='',units=1} of requests) {
    if (!Object.hasOwn(limits,kind) || (kind==='webhookWorker' ? !uuid(scope) : scope!=='') ||
        !Number.isSafeInteger(units) || units<1 || units>Math.min(...limits[kind].map(([,n])=>n)))
      throw new Problem(400,'invalid_worker');
    const key=JSON.stringify([kind,scope]), total=(charges.get(key)?.units ?? 0)+units;
    if (total>Math.min(...limits[kind].map(([,n])=>n))) throw new Problem(400,'invalid_worker');
    charges.set(key,{kind,scope,units:total,windows:limits[kind]});
  }
  return [...charges.values()];
}

export function makeWorkerBudgets({pool}) {
  let lastCleanup=0;
  async function reserve(workspace,requests,connection=pool) {
    const charges=budgetCharges(requests);
    const result=await connection.query('SELECT hambaft_workers.reserve_budget($1,$2::jsonb) AS delay',
      [workspace,JSON.stringify(charges)]);
    const delay=Number(result.rows[0].delay);
    if (delay>0) {
      const error=new Problem(429,'worker_rate_limited');
      error.retryAfterSeconds=delay;
      throw error;
    }
    // Cleanup is best effort and never changes a reservation's result.
    if (connection===pool && Date.now()-lastCleanup>3600000) {
      lastCleanup=Date.now();
      await pool.query(`DELETE FROM hambaft_workers.budget_seconds
        WHERE slot_second < floor(extract(epoch FROM clock_timestamp()))::bigint-86402`).catch(()=>{});
    }
  }
  return {reserve};
}
