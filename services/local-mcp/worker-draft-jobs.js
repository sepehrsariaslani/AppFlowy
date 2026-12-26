import { createHash, randomUUID } from 'node:crypto';
import { readStoreEntry, reserveStoreOperation, updateStoreOperation } from './store.js';
import { ToolError } from './tool-query.js';

// Keep long model calls outside the MCP response deadline. The store contains
// only status and the draft summary, never the access token or generated source.
const keyFor = (context,id) => createHash('sha256')
  .update(JSON.stringify(['worker-draft-job',context.workspaceId,context.userId,id])).digest('hex');
const leaseMs = 10 * 60 * 1000;

export async function readDraftJob(context,id) {
  if (!context.store || !context.userId) return null;
  const job=await readStoreEntry(context.store,'operations',keyFor(context,id));
  if (!job || job.name!=='worker-draft-job' || job.userId!==context.userId ||
      job.workspaceId!==context.workspaceId) return null;
  if (job.status==='complete') return {status:'complete',...job.result};
  if (job.status==='failed') return {status:'failed',error_code:job.error_code};
  if (Date.now()>job.lease_until) return {status:'interrupted',error_code:'UPSTREAM_ERROR'};
  return {status:'generating',job_id:id,poll_tool:'get_worker_draft'};
}

export async function runDraftJob(context,work,{waitMs=5000}={}) {
  if (!context.store || !context.userId) throw new ToolError('UNSUPPORTED_CAPABILITY','ذخیرهٔ امن وضعیت پیش‌نویس در دسترس نیست.');
  const id=randomUUID(), key=keyFor(context,id);
  await reserveStoreOperation(context.store,key,existing=>{
    if (existing) throw new Error('Duplicate job');
    return {operation:{name:'worker-draft-job',userId:context.userId,workspaceId:context.workspaceId,
      status:'generating',lease_until:Date.now()+leaseMs},result:null};
  });
  const task=(async()=>{
    try {
      const result=await work();
      await updateStoreOperation(context.store,key,job=>{ job.status='complete'; job.result=result; });
      return {ok:true,result};
    } catch (error) {
      try {
        await updateStoreOperation(context.store,key,job=>{ job.status='failed';
          job.error_code=error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'; });
      } catch { /* The lease will expire if storage is unavailable. */ }
      return {ok:false,error};
    }
  })();
  let timer;
  const timeout=new Promise(resolve=>{ timer=setTimeout(()=>resolve(null),waitMs); });
  let outcome;
  try { outcome=await Promise.race([task,timeout]); }
  finally { clearTimeout(timer); }
  if (!outcome) return {status:'generating',job_id:id,poll_tool:'get_worker_draft'};
  if (!outcome.ok) throw outcome.error;
  return outcome.result;
}
