import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Problem, hash, requireId } from './security.js';
import { isWebhookHeader } from '../workers/sdk/contract.js';

const denied=()=>{ throw new Problem(403,'worker_denied'); };
const invalid=()=>{ throw new Problem(400,'invalid_webhook'); };
const unavailable=()=>{ throw new Problem(503,'webhook_origin_unavailable'); };
const context=(job,id)=>[job.workspace_id,job.user_id,job.id,id,'webhook'].join(':');
const tokenValid=token=>typeof token==='string' && /^[A-Za-z0-9_-]{43}$/.test(token);
export const WEBHOOK_BODY_LIMIT=96*1024;

export function webhookOrigin(value) {
  try {
    const url=new URL(value);
    if (url.username || url.password || url.search || url.hash || url.pathname!=='/' ||
        url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) throw new Error();
    return url.origin;
  } catch { return unavailable(); }
}

// Preserve the UTF-8 bytes used for signature verification. Never forward credentials.
export function webhookEvent(method,headers,bytes,deliveryId) {
  if (!['GET','HEAD','POST'].includes(method) || !Buffer.isBuffer(bytes) || bytes.length>WEBHOOK_BODY_LIMIT ||
      method!=='POST' && bytes.length) invalid();
  let rawBody;
  try { rawBody=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes); } catch { return invalid(); }
  const safe={};
  let total=0;
  for (const [name,value] of Object.entries(headers ?? {})) {
    const key=name.toLowerCase();
    if (!isWebhookHeader(key)) continue;
    const text=Array.isArray(value) ? value.join(',') : value;
    if (typeof text!=='string' || text.length>4096 || /[\r\n\0]/.test(text)) invalid();
    if (++total>64) invalid();
    safe[key]=text;
  }
  let body={};
  try {
    const parsed=JSON.parse(rawBody);
    if (parsed && typeof parsed==='object' && !Array.isArray(parsed)) body=parsed;
  } catch {}
  const event={deliveryId,method,body,rawBody,headers:safe};
  if (Buffer.byteLength(JSON.stringify([event]))>256*1024) invalid();
  return event;
}
export function webhookVerificationRequest(event,path,origin) {
  if (typeof path!=='string' || !path.startsWith('/agent-api/worker-hooks/') || path.length>4096) invalid();
  const url=new URL(webhookOrigin(origin)+path);
  const entries=[...url.searchParams];
  if (entries.length>64 || entries.some(([key,value])=>key.length>256 || value.length>4096)) invalid();
  return {method:event.method,url:url.href,query:Object.fromEntries(entries),headers:event.headers,rawBody:event.rawBody};
}
export function webhookVerificationResponse(value,secrets={}) {
  if (!value || typeof value!=='object' || Array.isArray(value) ||
      Object.keys(value).some(key=>!['status','body','contentType','deliver'].includes(key)) ||
      !Number.isInteger(value.status) || !(value.status>=200 && value.status<=299 || value.status>=400 && value.status<=499) ||
      value.body!==undefined && (typeof value.body!=='string' || Buffer.byteLength(value.body)>8192 ||
        Object.values(secrets).some(secret=>secret && value.body.includes(secret))) ||
      value.contentType!==undefined && !['application/json','text/plain'].includes(value.contentType) ||
      value.deliver!==undefined && typeof value.deliver!=='boolean' ||
      [204,205].includes(value.status) && Boolean(value.body)) invalid();
  return {status:value.status,body:value.body ?? '',contentType:value.contentType ?? 'text/plain',
    deliver:value.deliver ?? value.status<300};
}
export function verifyWebhookSignature(signature,headers,bytes,secret) {
  if (!signature) return;
  if (typeof secret!=='string' || !secret) denied();
  const value=headers[signature.header];
  const expected=signature.prefix+createHmac('sha256',secret).update(bytes).digest('hex');
  const a=Buffer.from(typeof value==='string' ? value : ''), b=Buffer.from(expected);
  if (a.length!==b.length || !timingSafeEqual(a,b)) throw new Problem(401,'webhook_signature_invalid');
}

export function makeWorkerWebhooks({pool,auth,vault,policy,personalDefinition,execute,verify,env,secretStore,budgets}) {
  let lastCleanup=0;
  function url(id,token) { return webhookOrigin(env.AGENTS_PUBLIC_ORIGIN)+'/agent-api/worker-hooks/'+id+'/'+token; }
  async function ingest(id,token,request) {
    requireId(id);
    if (!tokenValid(token)) denied();
    const job=(await pool.query(`SELECT * FROM hambaft_workers.jobs WHERE id=$1 AND hook_hash=$2
      AND kind='webhook' AND enabled AND NOT admin_paused`,[id,hash(token)])).rows[0];
    if (!job) denied();
    await policy.requireEnabled(job.principal);
    const def=await personalDefinition(job.principal,job.worker_id,job.version);
    const config=def.manifest.webhook;
    const verifying=Boolean(config?.verify && job.verification_enabled);
    if (!config || !['GET','HEAD','POST'].includes(request.method) || request.method!=='POST' && !verifying)
      throw new Problem(405,'webhook_method');
    if (verifying && job.verification_failures>=5) throw new Problem(503,'webhook_verification_blocked');
    await auth.workspace(job.principal);
    await budgets.reserve(job.workspace_id,[{kind:'webhookWorkspace'},{kind:'webhookWorker',scope:def.id}]);
    // A fixed window is reserved atomically across all agent processes.
    const limit=await pool.query(`INSERT INTO hambaft_workers.webhook_limits(job_id,window_start,count)
      VALUES($1,date_trunc('minute',clock_timestamp()),1)
      ON CONFLICT(job_id) DO UPDATE SET window_start=EXCLUDED.window_start,
      count=CASE WHEN hambaft_workers.webhook_limits.window_start<>EXCLUDED.window_start THEN 1
        ELSE hambaft_workers.webhook_limits.count+1 END
      WHERE hambaft_workers.webhook_limits.window_start<>EXCLUDED.window_start OR hambaft_workers.webhook_limits.count<$2
      RETURNING count`,[id,config.ratePerMinute]);
    if (!limit.rowCount) {
      const error=new Problem(429,'worker_rate_limited'); error.retryAfterSeconds=60; throw error;
    }
    const bytes=await request.readBody(), deliveryId=randomUUID();
    const event=webhookEvent(request.method,request.headers,bytes,deliveryId);
    let reply;
    if (verifying) {
      const names=config.verify.secrets;
      const secrets=await secretStore.read(job.principal,def,names);
      if (Object.keys(secrets).length!==names.length) denied();
      const input=webhookVerificationRequest(event,request.path,env.AGENTS_PUBLIC_ORIGIN);
      try {
        reply=webhookVerificationResponse(await verify(def.bundle,input,secrets),secrets);
      } catch (error) {
        if (error?.code==='webhook_verification_failed' || error?.code==='invalid_webhook') {
          await pool.query(`UPDATE hambaft_workers.jobs SET verification_failures=LEAST(5,verification_failures+1)
            WHERE id=$1 AND verification_enabled`,[id]);
          throw new Problem(400,'webhook_verification_failed');
        }
        throw error;
      }
      const current=await pool.query(`UPDATE hambaft_workers.jobs SET verification_failures=0
        WHERE id=$1 AND enabled AND NOT admin_paused AND verification_enabled AND verification_failures<5
        RETURNING id`,[id]);
      if (!current.rowCount) throw new Problem(409,'worker_conflict');
      if (!reply.deliver) return {response:reply};
    }
    if (config.signature) {
      const name=config.signature.secret;
      const secret=(await secretStore.read(job.principal,def,[name]))[name];
      if (!secret) denied();
      verifyWebhookSignature(config.signature,event.headers,bytes,secret);
    }
    const key=config.dedupeHeader && event.headers[config.dedupeHeader];
    if (config.dedupeHeader && (typeof key!=='string' || !key || key.length>256)) invalid();
    const dedupeHash=key ? hash(key) : null;
    const sealed=vault.seal(event,context(job,deliveryId));
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize admission for this job so concurrent requests cannot exceed the queue limit.
      const current=await client.query(`SELECT id FROM hambaft_workers.jobs WHERE id=$1 AND enabled
        AND NOT admin_paused AND hook_hash=$2 AND ($3::boolean IS NULL OR
          verification_enabled=$3 AND (NOT $3 OR verification_failures<5)) FOR UPDATE`,
      [id,hash(token),config.verify ? verifying : null]);
      if (!current.rowCount) denied();
      if (dedupeHash) {
        const prior=(await client.query(`SELECT id,sealed FROM hambaft_workers.webhook_deliveries
          WHERE job_id=$1 AND dedupe_hash=$2`,[id,dedupeHash])).rows[0];
        if (prior) {
          const previous=vault.open(prior.sealed,context(job,prior.id));
          if (previous.rawBody!==event.rawBody || previous.method!==event.method) throw new Problem(409,'worker_conflict');
          await client.query('COMMIT');
          return {accepted:true,deliveryId:prior.id,duplicate:true,...(reply ? {response:reply} : {})};
        }
      }
      const backlog=(await client.query(`SELECT count(*)::integer AS count FROM hambaft_workers.webhook_deliveries
        WHERE job_id=$1 AND status IN ('pending','running')`,[id])).rows[0].count;
      if (backlog>=1000) throw new Problem(429,'worker_rate_limited');
      await budgets.reserve(job.workspace_id,[{kind:'webhookAdmission'}],client);
      await client.query(`INSERT INTO hambaft_workers.webhook_deliveries(id,job_id,sealed,retry_safe,dedupe_hash)
        VALUES($1,$2,$3,$4,$5)`,[deliveryId,id,sealed,config.retrySafe,dedupeHash]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
    return {accepted:true,deliveryId,...(reply ? {response:reply} : {})};
  }
  async function process() {
    if (Date.now()-lastCleanup>3600000) {
      await pool.query(`DELETE FROM hambaft_workers.webhook_deliveries WHERE status IN ('completed','failed','uncertain')
        AND finished_at<now()-interval '7 days'`);
      lastCleanup=Date.now();
    }
    // A lost lease can have performed external writes. Replay only with explicit consent.
    await pool.query(`UPDATE hambaft_workers.webhook_deliveries SET status='uncertain',lease_until=NULL,
      error_code='interrupted',finished_at=now() WHERE status='running' AND lease_until<now()
      AND (NOT retry_safe OR attempts>=3)`);
    const leaseToken=randomUUID();
    const delivery=(await pool.query(`UPDATE hambaft_workers.webhook_deliveries d SET
      status='running',attempts=attempts+1,lease_until=now()+interval '3 minutes',lease_token=$1
      WHERE d.id=(SELECT q.id FROM hambaft_workers.webhook_deliveries q
        JOIN hambaft_workers.jobs j ON j.id=q.job_id
        WHERE j.enabled AND NOT j.admin_paused
          AND NOT EXISTS(SELECT 1 FROM hambaft_workers.workspace_policy p WHERE p.workspace_id=j.workspace_id AND NOT p.enabled)
          AND ((q.status='pending' AND q.next_at<=now()) OR
            (q.status='running' AND q.lease_until<now() AND q.retry_safe AND q.attempts<3))
        ORDER BY q.next_at FOR UPDATE OF q SKIP LOCKED LIMIT 1)
      RETURNING d.*`,[leaseToken])).rows[0];
    if (!delivery) return false;
    let started=false;
    const renew=()=>pool.query(`UPDATE hambaft_workers.webhook_deliveries SET lease_until=now()+interval '3 minutes'
      WHERE id=$1 AND status='running' AND lease_token=$2`,[delivery.id,leaseToken]);
    const heartbeat=setInterval(()=>{void renew().catch(()=>{});},30000);
    heartbeat.unref();
    try {
      const job=(await pool.query('SELECT * FROM hambaft_workers.jobs WHERE id=$1',[delivery.job_id])).rows[0];
      if (!job || !job.enabled || job.admin_paused) denied();
      await policy.requireEnabled(job.principal);
      const def=await personalDefinition(job.principal,job.worker_id,job.version);
      if (!def.manifest.webhook) denied();
      const event=vault.open(delivery.sealed,context(job,delivery.id));
      const result=await execute(job.principal,job.worker_id,[event],job.bindings,job.version,true,async()=>{
        const owned=await pool.query(`UPDATE hambaft_workers.webhook_deliveries d
          SET lease_until=now()+interval '3 minutes' FROM hambaft_workers.jobs j
          WHERE d.id=$1 AND d.lease_token=$2 AND d.status='running' AND d.lease_until>now()
            AND j.id=d.job_id AND j.enabled AND NOT j.admin_paused
            AND NOT EXISTS(SELECT 1 FROM hambaft_workers.workspace_policy p WHERE p.workspace_id=j.workspace_id AND NOT p.enabled)
          RETURNING d.id`,[delivery.id,leaseToken]);
        if (!owned.rowCount) denied();
        started=true;
      });
      await pool.query(`UPDATE hambaft_workers.webhook_deliveries SET status='completed',lease_until=NULL,
        run_id=$2,error_code=NULL,finished_at=now(),lease_token=NULL
        WHERE id=$1 AND status='running' AND lease_token=$3`,[delivery.id,result.runId,leaseToken]);
    } catch (error) {
      if (error.code==='worker_rate_limited' && error.retryAfterSeconds && !started) {
        await pool.query(`UPDATE hambaft_workers.webhook_deliveries SET status='pending',attempts=greatest(0,attempts-1),
          lease_until=NULL,lease_token=NULL,error_code='rate_limit_error',run_id=COALESCE($4,run_id),
          next_at=now()+($3::integer * interval '1 second') WHERE id=$1 AND lease_token=$2`,
        [delivery.id,leaseToken,error.retryAfterSeconds,error.runId ?? null]);
        return true;
      }
      const retry=started && delivery.retry_safe && delivery.attempts<3;
      const status=retry ? 'pending' : started ? 'uncertain' : 'failed';
      await pool.query(`UPDATE hambaft_workers.webhook_deliveries SET status=$2,lease_until=NULL,
        error_code=$3,next_at=now()+($4::integer * interval '1 second'),run_id=COALESCE($6,run_id),
        finished_at=CASE WHEN $2='pending' THEN NULL ELSE now() END,lease_token=NULL
        WHERE id=$1 AND status='running' AND lease_token=$5`,
      [delivery.id,status,started ? 'execution_failed' : 'access_or_configuration',5*2**(delivery.attempts-1),leaseToken,
        error?.runId ?? null]);
    } finally { clearInterval(heartbeat); }
    return true;
  }
  async function ownedJob(p,id) {
    requireId(id);
    const job=(await pool.query(`SELECT * FROM hambaft_workers.jobs WHERE id=$1 AND workspace_id=$2
      AND user_id=$3 AND kind='webhook'`,[id,p.workspace,p.user])).rows[0];
    if (!job) denied();
    await auth.workspace(p);
    return job;
  }
  async function list(p,id) {
    await ownedJob(p,id);
    return (await pool.query(`SELECT id,status,attempts,run_id,error_code,created_at,finished_at
      FROM hambaft_workers.webhook_deliveries WHERE job_id=$1 ORDER BY created_at DESC LIMIT 100`,[id])).rows;
  }
  async function retry(p,id,deliveryId,confirm) {
    if (confirm!==true) invalid();
    requireId(deliveryId);
    const job=await ownedJob(p,id);
    if (!job.enabled || job.admin_paused) denied();
    await policy.requireEnabled(p);
    await personalDefinition(p,job.worker_id,job.version);
    const result=await pool.query(`UPDATE hambaft_workers.webhook_deliveries SET status='pending',next_at=now(),
      lease_until=NULL,lease_token=NULL,finished_at=NULL,error_code=NULL WHERE id=$1 AND job_id=$2
      AND status IN ('failed','uncertain') RETURNING id`,[deliveryId,id]);
    if (!result.rowCount) throw new Problem(409,'worker_conflict');
    return {ok:true};
  }
  async function verification(p,id,input) {
    const job=await ownedJob(p,id);
    const def=await personalDefinition(p,job.worker_id,job.version);
    if (!def.manifest.webhook?.verify) throw new Problem(409,'worker_conflict');
    if (input!==undefined) {
      if (input.confirm!==true || typeof input.enabled!=='boolean') invalid();
      await policy.requireEnabled(p);
      const updated=await pool.query(`UPDATE hambaft_workers.jobs SET verification_enabled=$2,verification_failures=0
        WHERE id=$1 AND workspace_id=$3 AND user_id=$4 RETURNING verification_enabled,verification_failures`,
      [id,input.enabled,p.workspace,p.user]);
      if (!updated.rowCount) denied();
      return {enabled:updated.rows[0].verification_enabled,failures:updated.rows[0].verification_failures,blocked:false};
    }
    return {enabled:job.verification_enabled,failures:job.verification_failures,blocked:job.verification_failures>=5};
  }
  return {url,ingest,process,list,retry,verification};
}
