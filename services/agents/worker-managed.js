import { randomUUID } from 'node:crypto';
import { databaseAccess, executeExtended, extendedSpec, validateSchema } from '../local-mcp/workspace-tools.js';
import { Problem, requireId } from './security.js';
import { isName } from '../workers/sdk/contract.js';

const deny = () => { throw new Problem(403,'worker_denied'); };
const conflict = () => { throw new Problem(409,'worker_managed_conflict'); };

export function makeWorkerManaged({pool,auth,schemas}) {
  async function handle(p,def,action,input) {
    if (Object.hasOwn(def.manifest.managedDatabases ?? {},input.binding) ||
        ['plan','migrate','detach','recover'].includes(action)) return schemas.handle(p,def,action,input);
    const binding=input.binding;
    if (def.owner_id!==p.user || !['database','sync'].includes(def.kind) || !isName(binding) ||
        def.manifest.databases[binding]!=='write' || input.confirm!==true) deny();
    const token=await auth.workspace(p), base='/api/workspace/' + p.workspace;
    const context={cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'write'};
    const keys=[p.workspace,p.user,def.id,binding], lock=JSON.stringify(keys);
    const client=await pool.connect();
    let held=false;
    try {
      held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,1)) AS locked',[lock])).rows[0].locked;
      if (!held) conflict();
      const existing=async()=>(await client.query(`SELECT * FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,keys)).rows[0];
      if (action==='attach') {
        const row=await existing();
        // A pending operation can only remain after its process lost the lock.
        if (!row || !['pending','uncertain'].includes(row.status)) conflict();
        const db=requireId(input.databaseId), view=requireId(input.viewId);
        await databaseAccess(auth.cloud,token,base,db,true);
        const views=await executeExtended('list_database_views',{database_id:db},context);
        if (!views.some(v=>v.view_id===view)) deny();
        await schemas.claim(client,keys,db,async()=>{
          const result=await client.query(`UPDATE hambaft_workers.managed_databases SET database_id=$5,view_id=$6,status='ready'
            WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND status IN ('pending','uncertain')`,[...keys,db,view]);
          if (!result.rowCount) conflict();
        });
        return {database_id:db,view_id:view};
      }
      const args={parent_id:requireId(input.parentId),name:input.name,idempotency_key:randomUUID(),
        ...(input.fields===undefined ? {} : {fields:input.fields})};
      validateSchema(extendedSpec('create_database').inputSchema,args);
      const previous=await existing();
      if (previous) {
        if (previous.status!=='ready' || !previous.database_id) conflict();
        await databaseAccess(auth.cloud,token,base,previous.database_id,true);
        return {database_id:previous.database_id,view_id:previous.view_id};
      }
      const reserved=await client.query(`INSERT INTO hambaft_workers.managed_databases
        (workspace_id,user_id,worker_id,binding,status) VALUES($1,$2,$3,$4,'pending') ON CONFLICT DO NOTHING`,keys);
      if (!reserved.rowCount) conflict();
      try {
        const result=await executeExtended('create_database',args,context);
        await schemas.claim(client,keys,result.database_id,()=>client.query(`UPDATE hambaft_workers.managed_databases
          SET database_id=$5,view_id=$6,status='ready'
          WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,[...keys,result.database_id,result.view_id]));
        return result;
      } catch {
        await client.query(`UPDATE hambaft_workers.managed_databases SET status='uncertain'
          WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,keys);
        conflict();
      }
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,1))',[lock]).catch(()=>{});
      client.release();
    }
  }
  async function status(p,workerId) {
    const rows=(await pool.query(`SELECT binding,database_id,view_id,status,declaration,properties,operation,controlled
      FROM hambaft_workers.managed_databases WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3`,
    [p.workspace,p.user,workerId])).rows;
    const backups=await schemas.backups(p,workerId);
    return rows.map(row=>({...row,backups:backups.filter(item=>item.binding===row.binding && item.database_id===row.database_id)}));
  }
  return {handle,status};
}
