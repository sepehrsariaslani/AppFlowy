import { hash, Problem } from './security.js';
import { readDocument } from './tools.js';

async function databaseSnapshot(auth,base,id,token) {
  const refs=await auth.cloud(base+'/database/'+id+'/row',token);
  if (!Array.isArray(refs)) throw new Problem(502,'cloud_unavailable');
  const ids=refs.slice(0,100).map(r=>r.id).filter(Boolean);
  if (!ids.length) return [];
  return await auth.cloud(base+'/database/'+id+'/row/detail?'+new URLSearchParams({ids:ids.join(','),with_doc:'false'}),token);
}
export function makeScheduler({pool,store,auth,runtime}) {
  async function enable(p,id,enabled) {
    const trigger=await store.get(p,'trigger',id);
    if (!enabled) {
      await pool.query('UPDATE hambaft_agents.schedules SET enabled=false WHERE trigger_id=$1',[id]);
      return;
    }
    const agent=await store.get(p,'agent',trigger.data.agentId);
    if (!agent.data.model || !trigger.data.prompt) throw new Problem(400,'model_required');
    if (trigger.data.type==='change' && !agent.data.workspaceAccess && !agent.data.sources.includes(trigger.data.objectId)) throw new Problem(403,'source_denied');
    await auth.workspace(p);
    await runtime.ensureChatAccount(p);
    await pool.query(`INSERT INTO hambaft_agents.schedules(trigger_id,principal,enabled) VALUES($1,$2,true)
      ON CONFLICT(trigger_id) DO UPDATE SET principal=EXCLUDED.principal,enabled=true,next_at=now(),fingerprint=NULL,error=NULL`,[id,p]);
  }
  async function tick() {
    // Avoid opening a transaction while no schedule is due. The locked query below
    // still decides which worker owns a schedule when multiple workers wake up.
    if (!(await pool.query('SELECT 1 FROM hambaft_agents.schedules WHERE enabled AND next_at<=now() LIMIT 1')).rowCount) return;
    // Only one worker owns a due schedule at a time. A crashed transaction rolls back.
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const row=(await client.query(`SELECT s.*,o.data FROM hambaft_agents.schedules s JOIN hambaft_agents.objects o ON o.id=s.trigger_id
        WHERE s.enabled AND s.next_at<=now() ORDER BY s.next_at FOR UPDATE OF s SKIP LOCKED LIMIT 1`)).rows[0];
      if (!row) { await client.query('COMMIT'); return; }
      const p=row.principal, t=row.data;
      try {
        await auth.workspace(p);
        const agent=await store.get(p,'agent',t.agentId);
        if (t.type==='change' && !agent.data.workspaceAccess && !agent.data.sources.includes(t.objectId)) throw new Problem(403,'source_denied');
        if (!agent.data.model) throw new Problem(400,'model_required');
        let fire=true, fingerprint=row.fingerprint, occurrence=String(row.next_at.toISOString());
        if (t.type==='change') {
          const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
          // Cloud checks the selected object's read permission for every poll.
          const value=t.objectType==='database'
            ? await databaseSnapshot(auth,base,t.objectId,token)
            : (await readDocument(auth,base,t.objectId,token)).collab;
          fingerprint=hash(JSON.stringify(value));
          fire=Boolean(row.fingerprint && row.fingerprint!==fingerprint);
          occurrence=String(row.next_at.toISOString());
        }
        if (fire) {
          const chat=await store.save(p,'chat',{name:t.name,agentId:t.agentId});
          await store.createRun(p,{chatId:chat.id,agentId:t.agentId,prompt:t.prompt,model:agent.data.model,triggerId:row.trigger_id,occurrence});
        }
        await client.query("UPDATE hambaft_agents.schedules SET next_at=now()+($2::integer * interval '1 minute'),fingerprint=$3,error=NULL WHERE trigger_id=$1",[row.trigger_id,t.type==='change' ? 1 : t.minutes,fingerprint]);
      } catch (e) {
        await client.query('UPDATE hambaft_agents.schedules SET enabled=false,error=$2 WHERE trigger_id=$1',[row.trigger_id,e.code ?? 'schedule_failed']);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  return {enable,tick};
}
