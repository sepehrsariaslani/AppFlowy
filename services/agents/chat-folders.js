import { randomUUID } from 'node:crypto';
import { authorizeChat } from './chat-library.js';
import { Problem, requireId, textValue } from './security.js';

function folderName(input) {
  const name=textValue(input?.name ?? '',80);
  if (!name) throw new Problem(400,'name_required');
  return name;
}
function version(input) {
  if (!Number.isSafeInteger(input?.version) || input.version<1) throw new Problem(400,'invalid_data');
  return input.version;
}
export async function listChatFolders(store,p) {
  const rows=(await store.pool.query(`SELECT f.id,f.name,f.version,coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.data->>'name','scoped',EXISTS (SELECT 1 FROM hambaft_agents.runs r
      WHERE r.workspace_id=c.workspace_id AND r.owner_id=c.owner_id AND r.chat_id=c.id AND r.data ? 'workerDraft'))
    ORDER BY c.updated_at DESC,c.id DESC) FILTER (WHERE c.id IS NOT NULL),
    '[]'::jsonb) AS chats FROM hambaft_agents.chat_folders f
    LEFT JOIN hambaft_agents.chat_folder_members m ON m.folder_id=f.id
    LEFT JOIN hambaft_agents.objects c ON c.id=m.chat_id AND c.workspace_id=f.workspace_id AND c.owner_id=f.owner_id
      AND c.kind='chat' AND NOT (c.data ? 'pageBuilderId')
    WHERE f.workspace_id=$1 AND f.owner_id=$2 GROUP BY f.id ORDER BY lower(f.name),f.id`,[p.workspace,p.user])).rows;
  for (const folder of rows) {
    const visible=[];
    for (const {scoped,...chat} of folder.chats) {
      if (scoped) {
        if (!store.authorizeChatScopes) continue;
        try { await store.authorizeChatScopes(p,chat.id); }
        catch (error) { if ([403,404].includes(error.status)) continue; throw error; }
      }
      visible.push(chat);
    }
    folder.chats=visible;
  }
  return rows;
}
export async function saveChatFolder(store,p,input,id) {
  const name=folderName(input);
  try {
    if (!id) {
      return (await store.pool.query(`INSERT INTO hambaft_agents.chat_folders(id,workspace_id,owner_id,name)
        VALUES($1,$2,$3,$4) RETURNING id,name,version`,[randomUUID(),p.workspace,p.user,name])).rows[0];
    }
    const row=(await store.pool.query(`UPDATE hambaft_agents.chat_folders SET name=$1,version=version+1
      WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND version=$5 RETURNING id,name,version`,
      [name,requireId(id),p.workspace,p.user,version(input)])).rows[0];
    if (!row) throw new Problem(409,'version_conflict');
    return row;
  } catch (error) {
    if (error.code==='23505') throw new Problem(409,'folder_exists');
    throw error;
  }
}
export async function deleteChatFolder(store,p,id,input) {
  const result=await store.pool.query(`DELETE FROM hambaft_agents.chat_folders
    WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND version=$4 RETURNING id`,
  [requireId(id),p.workspace,p.user,version(input)]);
  if (!result.rowCount) throw new Problem(409,'version_conflict');
  return {ok:true};
}
export async function moveChatToFolder(store,p,id,folderId) {
  await authorizeChat(store,p,id);
  if (folderId===null) {
    await store.pool.query('DELETE FROM hambaft_agents.chat_folder_members WHERE chat_id=$1',[id]);
    return {ok:true};
  }
  requireId(folderId);
  const result=await store.pool.query(`INSERT INTO hambaft_agents.chat_folder_members(chat_id,folder_id)
    SELECT c.id,f.id FROM hambaft_agents.objects c JOIN hambaft_agents.chat_folders f
      ON f.workspace_id=c.workspace_id AND f.owner_id=c.owner_id
    WHERE c.id=$1 AND c.workspace_id=$2 AND c.owner_id=$3 AND c.kind='chat'
      AND NOT (c.data ? 'pageBuilderId') AND f.id=$4
    ON CONFLICT(chat_id) DO UPDATE SET folder_id=excluded.folder_id RETURNING chat_id`,
  [id,p.workspace,p.user,folderId]);
  if (!result.rowCount) throw new Problem(404,'not_found');
  return {ok:true};
}
