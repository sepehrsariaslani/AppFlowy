import { Problem, requireId, textValue } from './security.js';

const normalized = expression => "translate(lower(coalesce(" + expression + ",'')), 'يىك', 'ییک')";

export async function searchChats(store, p, input) {
  const query = textValue(input?.query ?? '', 120);
  const offset = input?.offset ?? 0;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10000) throw new Problem(400,'invalid_data');
  if (query.length < 2) return { chats:[], nextOffset:null };
  const needle=normalized('$3::text'), name=normalized("c.data->>'name'");
  const prompt=normalized("r.data->>'prompt'"), answer=normalized("r.data->>'result'");
  const rows=(await store.pool.query(`SELECT c.id,c.data->>'name' AS name,c.updated_at,hit.excerpt,
    EXISTS (SELECT 1 FROM hambaft_agents.runs s WHERE s.workspace_id=c.workspace_id
      AND s.owner_id=c.owner_id AND s.chat_id=c.id AND s.data ? 'workerDraft') AS scoped
    FROM hambaft_agents.objects c
    LEFT JOIN LATERAL (
      SELECT substring(CASE WHEN strpos(${prompt},${needle})>0 THEN coalesce(r.data->>'prompt','')
          ELSE coalesce(r.data->>'result','') END
        FROM greatest(1,CASE WHEN strpos(${prompt},${needle})>0 THEN strpos(${prompt},${needle})
          ELSE strpos(${answer},${needle}) END-60) FOR 240) AS excerpt
      FROM hambaft_agents.runs r WHERE r.workspace_id=c.workspace_id AND r.owner_id=c.owner_id
        AND r.chat_id=c.id AND (strpos(${prompt},${needle})>0 OR strpos(${answer},${needle})>0)
      ORDER BY r.created_at DESC,r.id DESC LIMIT 1
    ) hit ON true
    WHERE c.workspace_id=$1 AND c.owner_id=$2 AND c.kind='chat' AND NOT (c.data ? 'pageBuilderId')
      AND (strpos(${name},${needle})>0 OR hit.excerpt IS NOT NULL)
    ORDER BY c.updated_at DESC,c.id DESC LIMIT 41 OFFSET $4`,[p.workspace,p.user,query,offset])).rows;
  const chats=[];
  for (const row of rows.slice(0,40)) {
    if (row.scoped) {
      if (!store.authorizeChatScopes) continue;
      try { await store.authorizeChatScopes(p,row.id); }
      catch (error) { if ([403,404].includes(error.status)) continue; throw error; }
    }
    chats.push({id:row.id,name:row.name,updated_at:row.updated_at,excerpt:row.excerpt ?? ''});
  }
  return {chats,nextOffset:rows.length>40 ? offset+40 : null};
}

export async function authorizeChat(store,p,id) {
  const chat=await store.get(p,'chat',requireId(id));
  if (chat.data.pageBuilderId) throw new Problem(404,'not_found');
  if (!store.authorizeChatScopes) throw new Problem(403,'access_denied');
  await store.authorizeChatScopes(p,id);
}

export async function chatPins(store,p,id) {
  await authorizeChat(store,p,id);
  return (await store.pool.query(`SELECT id,created_at,data->>'prompt' AS prompt,data->>'result' AS response
    FROM hambaft_agents.runs WHERE workspace_id=$1 AND owner_id=$2 AND chat_id=$3
      AND status='completed' AND data->>'pinned'='true' AND NOT (data ? 'workerDraft')
    ORDER BY created_at DESC,id DESC LIMIT 200`,[p.workspace,p.user,id])).rows;
}

export async function setChatPin(store,p,id,input) {
  await authorizeChat(store,p,id);
  const runId=requireId(input?.runId);
  if (typeof input?.pinned!=='boolean') throw new Problem(400,'invalid_data');
  const result=await store.pool.query(`UPDATE hambaft_agents.runs
    SET data=CASE WHEN $1::boolean THEN jsonb_set(data,'{pinned}','true'::jsonb,true) ELSE data-'pinned' END
    WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND chat_id=$5 AND status='completed'
      AND NOT (data ? 'workerDraft') RETURNING id`,[input.pinned,runId,p.workspace,p.user,id]);
  if (!result.rowCount) throw new Problem(404,'not_found');
  return {ok:true};
}

export async function setChatReaction(store,p,id,input) {
  await authorizeChat(store,p,id);
  const runId=requireId(input?.runId);
  const { role, reaction, active }=input ?? {};
  if (!['user','assistant'].includes(role) || !['👍','❤️','🎉','💡','👀'].includes(reaction) || typeof active!=='boolean')
    throw new Problem(400,'invalid_data');
  const result=await store.pool.query(`UPDATE hambaft_agents.runs SET data=jsonb_set(data,'{reactions}',
    coalesce(data->'reactions','{}'::jsonb) || jsonb_build_object($1::text,
      (coalesce(data->'reactions'->$1::text,'[]'::jsonb) - $2::text) ||
      CASE WHEN $3::boolean THEN jsonb_build_array($2::text) ELSE '[]'::jsonb END),true)
    WHERE id=$4 AND workspace_id=$5 AND owner_id=$6 AND chat_id=$7 AND status='completed'
      AND NOT (data ? 'workerDraft') RETURNING id`,
  [role,reaction,active,runId,p.workspace,p.user,id]);
  if (!result.rowCount) throw new Problem(404,'not_found');
  return {ok:true};
}

export async function chatInbox(store,p) {
  const rows=(await store.pool.query(`SELECT r.id,r.chat_id,r.status,r.updated_at,r.data->>'prompt' AS prompt,
    c.data->>'name' AS name, EXISTS (SELECT 1 FROM hambaft_agents.runs s WHERE s.workspace_id=r.workspace_id
      AND s.owner_id=r.owner_id AND s.chat_id=r.chat_id AND s.data ? 'workerDraft') AS scoped
    FROM hambaft_agents.runs r JOIN hambaft_agents.objects c ON c.id=r.chat_id
      AND c.workspace_id=r.workspace_id AND c.owner_id=r.owner_id AND c.kind='chat'
    WHERE r.workspace_id=$1 AND r.owner_id=$2 AND NOT (c.data ? 'pageBuilderId')
      AND r.data->>'notifyOnCompletion'='true' AND NOT (r.data ? 'workerDraft')
      AND r.status IN ('approval','completed','failed','uncertain')
      AND (r.status='approval' OR coalesce(r.data->>'inboxReadStatus','')<>r.status)
    ORDER BY r.updated_at DESC,r.id DESC LIMIT 100`,[p.workspace,p.user])).rows;
  const items=[];
  for (const {scoped,...row} of rows) {
    if (scoped) {
      if (!store.authorizeChatScopes) continue;
      try { await store.authorizeChatScopes(p,row.chat_id); }
      catch (error) { if ([403,404].includes(error.status)) continue; throw error; }
    }
    items.push(row);
  }
  return items;
}

export async function readInboxItem(store,p,id) {
  const run=await store.run(p,requireId(id));
  await authorizeChat(store,p,run.chat_id);
  if (!['completed','failed','uncertain'].includes(run.status) || !run.data.notifyOnCompletion || run.data.workerDraft)
    throw new Problem(409,'inbox_item_unavailable');
  const result=await store.pool.query(`UPDATE hambaft_agents.runs
    SET data=jsonb_set(data,'{inboxReadStatus}',to_jsonb(status::text),true)
    WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND status=$4 RETURNING id`,
  [id,p.workspace,p.user,run.status]);
  if (!result.rowCount) throw new Problem(409,'inbox_item_unavailable');
  return {ok:true};
}
