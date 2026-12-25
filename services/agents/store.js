import { randomUUID } from 'node:crypto';
import { Problem, requireId, textValue, validateObject } from './security.js';

export class Store {
  constructor(pool) { this.pool = pool; }
  async activeChatgpt(p) {
    const row=(await this.pool.query(`SELECT o.id FROM hambaft_agents.objects o
      LEFT JOIN hambaft_agents.chatgpt_active a ON a.workspace_id=o.workspace_id AND a.owner_id=o.owner_id
      WHERE o.workspace_id=$1 AND o.owner_id=$2 AND o.kind='connection' AND o.data->>'provider'='chatgpt'
      ORDER BY (o.id=a.connection_id) DESC NULLS LAST,o.updated_at DESC LIMIT 1`,[p.workspace,p.user])).rows[0];
    return row?.id ?? null;
  }
  async selectChatgpt(p,id) {
    const connection=await this.get(p,'connection',id);
    if (connection.data.provider!=='chatgpt') throw new Problem(400,'invalid_connection');
    await this.pool.query(`INSERT INTO hambaft_agents.chatgpt_active(workspace_id,owner_id,connection_id)
      VALUES($1,$2,$3) ON CONFLICT(workspace_id,owner_id) DO UPDATE SET connection_id=excluded.connection_id`,
      [p.workspace,p.user,id]);
  }
  async list(p, kind) {
    return (await this.pool.query('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind=$3 ORDER BY updated_at DESC LIMIT 200', [p.workspace,p.user,kind])).rows;
  }
  async connectionIds(p) {
    return (await this.pool.query("SELECT id FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind='connection' ORDER BY id", [p.workspace,p.user])).rows.map(row=>row.id);
  }
  async chats(p,{offset=0,limit=50}={}) {
    const total=Number((await this.pool.query(`SELECT count(*) AS total FROM hambaft_agents.objects
      WHERE workspace_id=$1 AND owner_id=$2 AND kind='chat' AND NOT (data ? 'pageBuilderId')`,[p.workspace,p.user])).rows[0].total);
    const chats=(await this.pool.query(`SELECT id,data->>'name' AS name,data->>'agentId' AS agent_id,created_at,updated_at
      FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind='chat' AND NOT (data ? 'pageBuilderId')
      ORDER BY updated_at DESC,id DESC LIMIT $3 OFFSET $4`,[p.workspace,p.user,limit,offset])).rows;
    return {chats,next_offset:offset+chats.length<total ? offset+chats.length : null};
  }
  async chatTranscript(p,id,{offset=0,limit=40}={}) {
    const chat=await this.get(p,'chat',id);
    if (chat.data.pageBuilderId) throw new Problem(404,'not_found');
    if ((await this.chatScopes(p,id)).length) {
      if (!this.authorizeChatScopes) throw new Problem(403,'access_denied');
      await this.authorizeChatScopes(p,id);
    }
    const total=Number((await this.pool.query(`SELECT count(*) AS total FROM hambaft_agents.runs
      WHERE workspace_id=$1 AND owner_id=$2 AND chat_id=$3`,[p.workspace,p.user,id])).rows[0].total);
    const messages=(await this.pool.query(`SELECT id,status,created_at,data->>'prompt' AS prompt,data->>'result' AS response
      FROM hambaft_agents.runs WHERE workspace_id=$1 AND owner_id=$2 AND chat_id=$3
      ORDER BY created_at DESC,id DESC LIMIT $4 OFFSET $5`,[p.workspace,p.user,id,limit,offset])).rows.reverse();
    return {id:chat.id,name:chat.data.name,agent_id:chat.data.agentId ?? null,messages,
      next_offset:offset+messages.length<total ? offset+messages.length : null};
  }
  async chatScopes(p,id) {
    requireId(id);
    return (await this.pool.query(`SELECT DISTINCT data->'workerDraft'->>'pageId' AS page_id,
      data->'workerDraft'->>'databaseId' AS database_id FROM hambaft_agents.runs
      WHERE workspace_id=$1 AND owner_id=$2 AND chat_id=$3 AND data ? 'workerDraft'`,
    [p.workspace,p.user,id])).rows;
  }
  async renameChat(p,id,name) {
    const current=await this.get(p,'chat',id);
    if (current.data.pageBuilderId) throw new Problem(404,'not_found');
    return await this.save(p,'chat',{...current.data,name:textValue(name,160)},id,current.version);
  }
  async autoTitle(p,runId,{title,candidates=[]}) {
    requireId(runId);
    const name=textValue(title,72);
    const safeCandidates=[...new Set(candidates.filter(value=>typeof value==='string' && value.trim()).map(value=>value.trim()))];
    if (!name || !safeCandidates.length) return false;
    const updated=await this.pool.query(`UPDATE hambaft_agents.objects AS chat
      SET data=jsonb_set(chat.data,'{name}',to_jsonb($1::text),true),version=version+1,updated_at=now()
      WHERE chat.id=(SELECT r.chat_id FROM hambaft_agents.runs r
        WHERE r.id=$2 AND r.workspace_id=$3 AND r.owner_id=$4 AND r.status='running' AND r.data->>'autoTitle'='true')
        AND chat.workspace_id=$3 AND chat.owner_id=$4 AND chat.kind='chat'
        AND chat.data->>'name'=ANY($5::text[]) RETURNING chat.id`,[name,runId,p.workspace,p.user,safeCandidates]);
    return Boolean(updated.rowCount);
  }
  async get(p, kind, id) {
    requireId(id);
    const row = (await this.pool.query('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind=$3 AND id=$4', [p.workspace,p.user,kind,id])).rows[0];
    if (!row) throw new Problem(404,'not_found');
    return row;
  }
  async getMany(p, kind, ids) {
    if (!ids.length) return [];
    ids.forEach(requireId);
    const rows=(await this.pool.query(`SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects
      WHERE workspace_id=$1 AND owner_id=$2 AND kind=$3 AND id=ANY($4::uuid[])`,[p.workspace,p.user,kind,ids])).rows;
    const byId=new Map(rows.map(row=>[row.id,row]));
    return ids.map(id=>{
      const row=byId.get(id.toLowerCase());
      if (!row) throw new Problem(404,'not_found');
      return row;
    });
  }
  async versions(p, refs) {
    if (!refs.length) return [];
    const ids=refs.map(([,id])=>requireId(id));
    const kinds=[...new Set(refs.map(([kind])=>kind))];
    const rows=(await this.pool.query(`SELECT id,kind,version FROM hambaft_agents.objects
      WHERE workspace_id=$1 AND owner_id=$2 AND id=ANY($3::uuid[]) AND kind=ANY($4::text[])`,
      [p.workspace,p.user,ids,kinds])).rows;
    const versions=new Map(rows.map(row=>[row.kind+':'+row.id,row.version]));
    return refs.map(([kind,id])=>versions.get(kind+':'+id.toLowerCase()) ?? null);
  }
  async save(p, kind, input, id, version) {
    const data = validateObject(kind,input);
    if (!id) {
      return (await this.pool.query('INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,$4,$5) RETURNING id,version,data,created_at,updated_at', [randomUUID(),p.workspace,p.user,kind,data])).rows[0];
    }
    requireId(id);
    const row = (await this.pool.query(`UPDATE hambaft_agents.objects SET data=CASE
    WHEN kind='skill' AND NOT ($1::jsonb ? 'category') AND data ? 'category'
    THEN $1::jsonb || jsonb_build_object('category',data->'category') ELSE $1::jsonb END,
    version=version+1,updated_at=now() WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND kind=$5 AND version=$6 RETURNING id,version,data,created_at,updated_at`, [data,id,p.workspace,p.user,kind,version])).rows[0];
    if (!row) throw new Problem(409,'version_conflict');
    return row;
  }
  async remove(p, kind, id) {
    requireId(id);
    const result = await this.pool.query('DELETE FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind=$4', [id,p.workspace,p.user,kind]);
    if (!result.rowCount) throw new Problem(404,'not_found');
  }
  async createRun(p, { chatId, agentId, prompt, model, effort, mode='default', skillIds=[], attachments=[], triggerId, occurrence, autoTitle, workspaceAccess, approvalMode, workerDraft, workspaceTask, requestId, requestHash, pageContext }, transaction) {
    const client = transaction ?? await this.pool.connect();
    try {
      if (!transaction) await client.query('BEGIN');
      if (triggerId) {
        const inserted = await client.query('INSERT INTO hambaft_agents.firings VALUES($1,$2) ON CONFLICT DO NOTHING', [triggerId,occurrence]);
        if (!inserted.rowCount) { if (!transaction) await client.query('ROLLBACK'); return null; }
      }
      const priorRuns=await client.query('SELECT 1 FROM hambaft_agents.runs WHERE workspace_id=$1 AND owner_id=$2 AND chat_id=$3 LIMIT 1',[p.workspace,p.user,chatId]);
      const id = requestId ? requireId(requestId) : randomUUID();
      const data = { principal: p, prompt, model, mode, ...(effort ? { effort } : {}), ...(skillIds.length ? {skillIds} : {}), ...(attachments.length ? {attachments} : {}), history: [], steps: 0,
        ...(workspaceAccess===undefined ? {} : {workspaceAccess:workspaceAccess===true}),
        ...(approvalMode ? {approvalMode:['ask','run','always'].includes(approvalMode) ? approvalMode : 'ask'} : {}),
        triggerId: triggerId ?? null, autoTitle: autoTitle ?? (!triggerId && !priorRuns.rowCount),
        ...(workerDraft ? {workerDraft} : {}), ...(workspaceTask ? {workspaceTask} : {}), ...(pageContext ? {pageContext} : {}),
        ...(chatId && !triggerId && !workspaceTask && !workerDraft ? {notifyOnCompletion:true} : {}),
        ...(requestId ? {requestHash} : {}) };
      const inserted=await client.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data) VALUES($1,$2,$3,$4,$5,'queued',$6)" +
        (requestId ? ' ON CONFLICT(id) DO NOTHING RETURNING id' : ''), [id,p.workspace,p.user,chatId,agentId ?? null,data]);
      if (requestId && !inserted.rowCount) {
        const previous=(await client.query('SELECT status,data FROM hambaft_agents.runs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND chat_id=$4',
          [id,p.workspace,p.user,chatId])).rows[0];
        if (!previous || previous.data.requestHash!==requestHash) throw new Problem(409,'request_conflict');
        if (!transaction) await client.query('COMMIT');
        return {id,status:previous.status};
      }
      await client.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)', [id,{type:'user',text:prompt}]);
      if (!transaction) await client.query('COMMIT');
      return {id,status:'queued'};
    } catch (e) {
      if (!transaction) await client.query('ROLLBACK');
      if (e.code === '23505') throw new Problem(409,'chat_busy');
      throw e;
    } finally { if (!transaction) client.release(); }
  }
  async run(p,id) {
    requireId(id);
    const r = (await this.pool.query('SELECT * FROM hambaft_agents.runs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',[id,p.workspace,p.user])).rows[0];
    if (!r) throw new Problem(404,'not_found');
    return r;
  }
  async forkChat(p,chatId,runId,{prompt,model,effort,mode='default',skillIds=[],name,workspaceAccess,approvalMode,pageContext}) {
    requireId(chatId); requireId(runId);
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const source=(await client.query("SELECT data FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind='chat' FOR SHARE",[chatId,p.workspace,p.user])).rows[0];
      const target=(await client.query("SELECT created_at::text AS created_at,data FROM hambaft_agents.runs WHERE id=$1 AND chat_id=$2 AND workspace_id=$3 AND owner_id=$4 AND status='completed'",[runId,chatId,p.workspace,p.user])).rows[0];
      if (!source || !target) throw new Problem(404,'not_found');
      const chat=randomUUID(), run=randomUUID(), agentId=source.data.agentId ?? null;
      const title=textValue(name || source.data.name,160);
      await client.query("INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,'chat',$4)",[chat,p.workspace,p.user,
        {name:title,agentId,workspaceAccess:workspaceAccess!==false,
          approvalMode:['ask','run','always'].includes(source.data.approvalMode) ? source.data.approvalMode : 'ask'}]);
      // Copy completed text into the new chat without replaying any tools.
      const previous=(await client.query(`SELECT data,created_at FROM hambaft_agents.runs
        WHERE chat_id=$1 AND workspace_id=$2 AND owner_id=$3 AND status='completed'
        AND (created_at,id)<($4::timestamptz,$5::uuid) ORDER BY created_at DESC,id DESC LIMIT 200`,[chatId,p.workspace,p.user,target.created_at,runId])).rows.reverse();
      let batch=[], batchSize=0;
      const flush=async()=>{
        if (!batch.length) return;
        const runValues=[],runParams=[],eventValues=[],eventParams=[];
        for (const {id,data,createdAt} of batch) {
          const r=runParams.length, e=eventParams.length;
          runValues.push(`($${r+1},$${r+2},$${r+3},$${r+4},$${r+5},'completed',$${r+6},$${r+7})`);
          runParams.push(id,p.workspace,p.user,chat,agentId,data,createdAt);
          eventValues.push(`($${e+1},$${e+2}),($${e+1},$${e+3}),($${e+1},$${e+4})`);
          eventParams.push(id,{type:'user',text:data.prompt},{type:'delta',text:data.result},{type:'completed'});
        }
        await client.query('INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data,created_at) VALUES'+runValues.join(','),runParams);
        await client.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES'+eventValues.join(','),eventParams);
        batch=[]; batchSize=0;
      };
      for (const old of previous) {
        const data={principal:p,prompt:old.data.prompt,result:old.data.result ?? '',...(old.data.attachments?.length ? {attachments:old.data.attachments} : {}),history:[],steps:0};
        const size=JSON.stringify(data).length;
        // Bound the query payload when a history contains image attachments.
        if (batch.length && batchSize+size>8*1024*1024) await flush();
        batch.push({id:randomUUID(),data,createdAt:old.created_at}); batchSize+=size;
      }
      await flush();
      const data={principal:p,prompt,model,mode,...(effort ? {effort} : {}),...(skillIds.length ? {skillIds} : {}),...(target.data?.attachments?.length ? {attachments:target.data.attachments} : {}),
        ...(workspaceAccess===undefined ? {} : {workspaceAccess:workspaceAccess===true}),
        ...(approvalMode ? {approvalMode:['ask','run','always'].includes(approvalMode) ? approvalMode : 'ask'} : {}),
        ...(pageContext ? {pageContext} : {}),history:[],steps:0,triggerId:null,autoTitle:false};
      await client.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data) VALUES($1,$2,$3,$4,$5,'queued',$6)",[run,p.workspace,p.user,chat,agentId,data]);
      await client.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)',[run,{type:'user',text:prompt}]);
      await client.query('COMMIT');
      return {id:chat,runId:run};
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  async runs(p,chatId) {
    if (chatId) requireId(chatId);
    return (await this.pool.query(`SELECT id,chat_id,agent_id,status,created_at,updated_at,data->>'prompt' AS prompt,
      data->'workerDraft'->>'pageId' AS builder_page_id,data->'workerDraft'->>'targetKey' AS builder_target_key,
      data->'workerDraft'->>'kind' AS builder_kind,
      data->>'feedback' AS feedback,
      (coalesce(data->>'pinned','false')='true') AS pinned,
      coalesce(data->'reactions','{}'::jsonb) AS reactions,
      (status IN ('failed','cancelled') AND coalesce(data->>'sideEffects','false')<>'true'
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(data->'history','[]'::jsonb)) history_item(value)
         WHERE history_item.value->>'type'='function_call_output')) AS retryable,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('name',a->>'name','mediaType',a->>'mediaType')),'[]'::jsonb)
       FROM jsonb_array_elements(coalesce(data->'attachments','[]'::jsonb)) a) AS attachments
      FROM hambaft_agents.runs r WHERE workspace_id=$1 AND owner_id=$2 AND ($3::uuid IS NULL OR chat_id=$3)
      AND ($3::uuid IS NOT NULL OR (NOT (data ? 'workspaceTask') AND NOT EXISTS (
        SELECT 1 FROM hambaft_agents.runs scoped WHERE scoped.workspace_id=r.workspace_id AND scoped.owner_id=r.owner_id
          AND scoped.chat_id=r.chat_id AND scoped.data ? 'workerDraft')))
      ORDER BY created_at DESC LIMIT 200`,[p.workspace,p.user,chatId ?? null])).rows;
  }
  async claimBuilderNotifications(p,openChats=[]) {
    // An approval and its eventual result can each be delivered once.
    return (await this.pool.query(`WITH pending AS (
      SELECT id FROM hambaft_agents.runs
      WHERE workspace_id=$1 AND owner_id=$2
        AND (data->'workerDraft'->>'notifyOnCompletion'='true' OR data->>'notifyOnCompletion'='true')
        AND coalesce(data->>'builderNotificationClaimed','')<>status
        AND status IN ('completed','failed','uncertain','approval')
        AND (status<>'approval' OR NOT (chat_id=ANY($3::uuid[])))
      ORDER BY updated_at LIMIT 20 FOR UPDATE SKIP LOCKED
    ) UPDATE hambaft_agents.runs r
      SET data=jsonb_set(r.data,'{builderNotificationClaimed}',to_jsonb(r.status::text),true)
      FROM pending WHERE r.id=pending.id
      RETURNING r.id,r.chat_id,r.status,r.data->'workerDraft'->>'pageId' AS page_id`,
    [p.workspace,p.user,openChats])).rows;
  }
  async setFeedback(p,id,feedback) {
    requireId(id);
    const query=feedback===null
      ? "UPDATE hambaft_agents.runs SET data=data-'feedback',updated_at=now() WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND status='completed' RETURNING id,data->>'feedback' AS feedback"
      : "UPDATE hambaft_agents.runs SET data=jsonb_set(data,'{feedback}',to_jsonb($1::text),true),updated_at=now() WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND status='completed' RETURNING id,data->>'feedback' AS feedback";
    const params=feedback===null ? [id,p.workspace,p.user] : [feedback,id,p.workspace,p.user];
    const row=(await this.pool.query(query,params)).rows[0];

    if (!row) {
      await this.run(p,id);
      throw new Problem(409,'feedback_unavailable');
    }

    return row;
  }
  async retryRun(p,id,{model,effort,mode,skillIds,workspaceAccess,approvalMode}) {
    const original=await this.run(p,id);

    if (original.data.workspaceTask) throw new Problem(409,'retry_unavailable');
    if (!['failed','cancelled'].includes(original.status)) throw new Problem(409,'retry_unavailable');
    if (!original.data?.prompt) throw new Problem(409,'retry_unavailable');
    const hasToolOutput=Array.isArray(original.data.history) && original.data.history.some(item=>item.type==='function_call_output');
    if (original.data.sideEffects===true || hasToolOutput)
      throw new Problem(409,'retry_unavailable');
    return this.createRun(p,{chatId:original.chat_id,agentId:original.agent_id,prompt:original.data.prompt,
      model,effort,mode:mode ?? original.data.mode ?? 'default',skillIds:skillIds ?? original.data.skillIds ?? [],attachments:original.data.attachments ?? [],
      workspaceAccess,approvalMode,autoTitle:original.data.autoTitle===true,workerDraft:original.data.workerDraft,pageContext:original.data.pageContext});
  }
  async eventPage(p,id,after) {
    requireId(id);
    const valid=/^\d{1,18}$/.test(String(after));
    // Validate the live session and read only its own run in one round trip.
    // The guard also distinguishes an expired session from a missing run.
    const rows=(await this.pool.query(`WITH valid AS MATERIALIZED (
        SELECT 1 FROM hambaft_agents.valid_session($5::uuid,$3::uuid)
      ), target AS MATERIALIZED (
        SELECT id,status FROM hambaft_agents.runs
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND EXISTS (SELECT 1 FROM valid)
      ) SELECT EXISTS (SELECT 1 FROM valid) AS session_valid,r.status,e.seq,e.data
      FROM (VALUES (1)) AS guard(n) LEFT JOIN target r ON true
      LEFT JOIN LATERAL (
        SELECT seq,data FROM hambaft_agents.events WHERE run_id=r.id AND seq>$4 ORDER BY seq LIMIT 500
      ) e ON true ORDER BY e.seq`,
      [id,p.workspace,p.user,valid ? after : '0',p.session])).rows;
    if (!rows[0]?.session_valid) throw new Problem(401,'session_expired');
    if (!rows[0].status) throw new Problem(404,'not_found');
    if (!valid) throw new Problem(400,'invalid_cursor');
    return {status:rows[0].status,events:rows[0].seq===null ? [] : rows.map(({seq,data})=>({seq,data}))};
  }
  async events(p,id,after) { return (await this.eventPage(p,id,after)).events; }
  async event(id,data) {
    await this.pool.query(`WITH inserted AS (
      INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2) RETURNING run_id
    ) SELECT pg_notify('hambaft_agents_events',run_id::text) FROM inserted LIMIT 1`,[id,data]);
  }
  async steer(p,id,{messageId,text}) {
    requireId(id); requireId(messageId);
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const run=(await client.query(
        'SELECT status,steering_version FROM hambaft_agents.runs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 FOR UPDATE',
        [id,p.workspace,p.user])).rows[0];
      if (!run) throw new Problem(404,'not_found');
      const previous=(await client.query(
        "SELECT data FROM hambaft_agents.events WHERE run_id=$1 AND data->>'type'='steering' AND data->>'messageId'=$2",
        [id,messageId])).rows[0]?.data;
      if (previous) {
        if (previous.text!==text) throw new Problem(409,'steering_conflict');
        await client.query('COMMIT');
        return {version:previous.version};
      }
      if (!['queued','running'].includes(run.status)) throw new Problem(409,'steering_unavailable');
      const version=Number(run.steering_version)+1;
      if (!Number.isSafeInteger(version)) throw new Problem(409,'steering_unavailable');
      await client.query('UPDATE hambaft_agents.runs SET steering_version=$2 WHERE id=$1',[id,version]);
      await client.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)',
        [id,{type:'steering',messageId,text,version}]);
      await client.query("SELECT pg_notify('hambaft_agents_events',$1)",[id]);
      await client.query('COMMIT');
      return {version};
    } catch (error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
  }
  async steeringAfter(id,version=0) {
    return (await this.pool.query(
      "SELECT data FROM hambaft_agents.events WHERE run_id=$1 AND data->>'type'='steering' AND (data->>'version')::bigint>$2 ORDER BY seq",
      [id,version])).rows.map(row=>row.data);
  }
  async eventBatch(id,events) {
    if (!events.length) return;
    const values=events.map((_,i)=>`($${i+2}::jsonb,${i})`).join(',');
    // Serialize the insert with cancellation so no delta follows a terminal event.
    await this.pool.query(`WITH target AS MATERIALIZED (
      SELECT id FROM hambaft_agents.runs WHERE id=$1 AND status='running' FOR SHARE
    ), inserted AS (INSERT INTO hambaft_agents.events(run_id,data)
      SELECT target.id,batch.data FROM target CROSS JOIN (VALUES ${values}) AS batch(data,position)
      ORDER BY batch.position RETURNING run_id
    ) SELECT pg_notify('hambaft_agents_events',run_id::text) FROM inserted LIMIT 1`,[id,...events]);
  }
  async transition(id,from,to,data) {
    // The row lock also serializes this check with steer(). A message accepted
    // before completion must be consumed before the run can finish.
    return (await this.pool.query("UPDATE hambaft_agents.runs SET status=$1,data=$2,updated_at=now(),lease_until=CASE WHEN $1='running' THEN now()+interval '10 minutes' ELSE NULL END WHERE id=$3 AND status=ANY($4::text[]) AND ($1 NOT IN ('completed','approval') OR steering_version=$5) RETURNING id",[to,data,id,from,data.steeringVersion ?? 0])).rowCount > 0;
  }
  async nextWakeDelay(includeLeases) {
    const result=await this.pool.query(`SELECT EXTRACT(EPOCH FROM (min(due)-clock_timestamp()))::float8*1000 AS delay
      FROM (
        SELECT min(next_at) AS due FROM hambaft_agents.schedules WHERE enabled
        UNION ALL
        SELECT min(lease_until) AS due FROM hambaft_agents.runs
        WHERE $1::boolean AND status='running' AND lease_until IS NOT NULL
      ) deadlines`,[includeLeases]);
    return result.rows[0]?.delay;
  }
  async claim() {
    // A lost worker may have made an external change. Never replay it automatically.
    return (await this.pool.query(`WITH expired AS (
      UPDATE hambaft_agents.runs SET status='uncertain',updated_at=now()
      WHERE status='running' AND lease_until<now() RETURNING id
    ) UPDATE hambaft_agents.runs SET status='running',lease_until=now()+interval '10 minutes',updated_at=now()
      WHERE id=(SELECT id FROM hambaft_agents.runs WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING *`)).rows[0];
  }
  async active(id) {
    return (await this.pool.query("SELECT 1 FROM hambaft_agents.runs WHERE id=$1 AND status='running'",[id])).rowCount > 0;
  }
  async requestCount(p) {
    return Number((await this.pool.query("SELECT count(*) AS n FROM hambaft_agents.events e JOIN hambaft_agents.runs r ON r.id=e.run_id WHERE r.workspace_id=$1 AND r.owner_id=$2 AND e.data->>'type'='request' AND e.created_at>=date_trunc('day',now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'",[p.workspace,p.user])).rows[0].n);
  }
  async oauthPut(stateHash,data) {
    await this.pool.query("DELETE FROM hambaft_agents.oauth WHERE expires_at<now()");
    await this.pool.query("INSERT INTO hambaft_agents.oauth VALUES($1,$2,now()+interval '10 minutes')",[stateHash,JSON.stringify(data)]);
  }
  async oauthTake(stateHash) {
    return (await this.pool.query('DELETE FROM hambaft_agents.oauth WHERE state_hash=$1 AND expires_at>now() RETURNING data',[stateHash])).rows[0]?.data;
  }
}
