import { randomUUID } from 'node:crypto';
import { executeExtended, databaseAccess, listDatabases } from '../local-mcp/workspace-tools.js';
import { readNativeRow, updateNativeRowMetadata } from '../local-mcp/native-row.js';
import { readNativeDatabase, updateRowOrders } from '../local-mcp/native-database.js';
import { Problem, hash } from './security.js';
import { isName } from '../workers/sdk/contract.js';
import { syncMetadata } from '../workers/sdk/sync-metadata.js';
import { parseSyncPageContent, syncRowContent } from '../local-mcp/sync-row-content.js';

const deny = () => { throw new Problem(403,'worker_denied'); };
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const conflict = () => { throw new Problem(409,'worker_sync_conflict'); };

export function makeWorkerSync({ pool, auth, budgets, managed }) {
  async function reconcile(p,def,bindings,args,internal = {}) {
    const binding=args?.binding;
    if (!def.manifest.managedDatabases?.[binding]) {
      const db=bindings[binding];
      if (!db) deny();
      return managed.withUnmanagedWrite(p,db,client=>reconcileRaw(p,def,bindings,args,{...internal,client}),
        Array.isArray(args.records) ? args.records.map(row=>row?.cells) : []);
    }
    if (!Array.isArray(args.records) || args.records.length>20 || args.records.some(row=>!row || !row.cells ||
        typeof row.cells!=='object' || Array.isArray(row.cells) || Object.keys(row.cells).length>100) ||
        Buffer.byteLength(JSON.stringify(args.records))>256*1024) invalid();
    return managed.withBinding(p,def,binding,bindings[binding],async(row,targets,client)=>{
      const records=await managed.records(p,def,binding,args.records,row,targets,client);
      const fields=new Set(Object.entries(def.manifest.managedDatabases[binding].schema.properties)
        .filter(([,spec])=>spec.type==='relation' && spec.twoWay).map(([name])=>row.properties[name]));
      return reconcileRaw(p,def,bindings,{...args,records},{...internal,twoWayFields:fields,client});
    });
  }
  async function reconcileRaw(p,def,bindings,args,internal = {}) {
    const { binding,records:inputRecords,mode } = args;
    if (def.manifest.kind !== 'sync' || !isName(binding) || def.manifest.databases[binding] !== 'write' ||
        !bindings[binding] || !['incremental','replace'].includes(mode) ||
        mode === 'replace' && !def.manifest.allowReplace) deny();
    if (!Array.isArray(inputRecords) || inputRecords.length>20 || inputRecords.some(r => !r || typeof r.key !== 'string' ||
      !r.key.trim() || r.key.length>200 || /[\0-\x1f]/.test(r.key) || !r.cells || typeof r.cells !== 'object' ||
      Array.isArray(r.cells) || Object.keys(r.cells).length>100 ||
      Object.keys(r).some(key=>!['key','cells','icon','cover','pageContentMarkdown'].includes(key))) ||
      new Set(inputRecords.map(r=>r.key)).size!==inputRecords.length || Buffer.byteLength(JSON.stringify(inputRecords))>256*1024) invalid();
    let records;
    const content=new Map();
    try {records=inputRecords.map(row=>{
      if (Object.hasOwn(row,'pageContentMarkdown')) {
        if (def.manifest.sync?.allowPageContent!==true) invalid();
        content.set(row.key,parseSyncPageContent(row.pageContentMarkdown));
      }
      return {key:row.key,cells:row.cells,...syncMetadata(row),
        ...(content.has(row.key) ? {pageContentMarkdown:row.pageContentMarkdown} : {})};
    });} catch {invalid();}
    const db=bindings[binding], token=await auth.workspace(p), base='/api/workspace/' + p.workspace;
    await databaseAccess(auth.cloud,token,base,db,true);
    const context={cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'write'};
    const native={cloud:auth.cloud,token,workspaceId:p.workspace,databaseId:db};
    let actorUid;
    if (records.some(row=>Object.hasOwn(row,'icon') || Object.hasOwn(row,'cover'))) {
      const profile=await auth.cloud('/api/user/profile',token);
      if (profile?.uuid!==p.user || typeof profile.uid_string!=='string' || !/^\d+$/.test(profile.uid_string)) deny();
      actorUid=profile.uid_string;
    }
    const keys=[p.workspace,p.user,def.id,binding,db];
    const client=internal.client ?? await pool.connect();
    const lock=JSON.stringify(keys);
    let held=false;
    try {
      held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',[lock])).rows[0].locked;
      if (!held) conflict();
      const saved=(await client.query(`SELECT value FROM hambaft_workers.sync_state
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,keys)).rows[0];
      const state=saved?.value ?? { rows:[],pending:null };
      if (!Array.isArray(state.rows) || state.pending) conflict();
      const map=new Map(state.rows.map(row=>[row.key,row]));
      if (map.size>10000 || mode==='replace' && map.size>20) invalid();
      if (map.size + records.filter(record=>!map.has(record.key)).length>10000) invalid();
      const persist=async()=>client.query(`INSERT INTO hambaft_workers.sync_state
        (workspace_id,user_id,worker_id,binding,database_id,value) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(workspace_id,user_id,worker_id,binding,database_id) DO UPDATE SET value=EXCLUDED.value`,
        [...keys,JSON.stringify({rows:[...map.values()],pending:state.pending})]);
      const get=async id=>executeExtended('get_database_row',{database_id:db,row_id:id,include_revision:true},context);
      const verify=async row=>{
        const current=await get(row.rowId);
        if (!current.revision || current.revision!==row.revision) conflict();
      };
      const count={created:0,updated:0,removed:0};
      for (const record of records) {
        const {cells,pageContentMarkdown,...metadata}=record;
        delete metadata.key;
        const previous=map.get(record.key), fingerprint=hash(JSON.stringify(
          content.has(record.key) ? {cells,metadata,pageContentMarkdown} : Object.keys(metadata).length ? {cells,metadata} : cells));
        const unchanged=previous?.fingerprint===fingerprint;
        if (unchanged && !content.has(record.key)) continue;
        if (previous) await verify(previous);
        await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
        state.pending={operation:previous ? 'update' : 'create',key:record.key,rowId:previous?.rowId ?? null};
        await persist();
        const deferred=previous ? {} : Object.fromEntries(Object.entries(record.cells)
          .filter(([field])=>internal.twoWayFields?.has(field)));
        const initial=Object.fromEntries(Object.entries(record.cells).filter(([field])=>!Object.hasOwn(deferred,field)));
        const result=unchanged ? {} : previous
          ? Object.keys(initial).length ? await executeExtended('update_database_row',{database_id:db,row_id:previous.rowId,cells:initial,
              expected_revision:previous.revision,idempotency_key:randomUUID()},context) : {}
          : await executeExtended('create_database_row',{database_id:db,cells:initial,idempotency_key:randomUUID()},context);
        const rowId=previous?.rowId ?? result.row_id;
        if (Object.keys(deferred).length) {
          // Two-way relations require an existing row and a revision. Journal its
          // identity before updating either side so an interrupted write is recoverable.
          state.pending.rowId=rowId; await persist();
          const created=await get(rowId);
          if (!created.revision) conflict();
          await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
          await executeExtended('update_database_row',{database_id:db,row_id:rowId,cells:deferred,
            expected_revision:created.revision,idempotency_key:randomUUID()},context);
        }
        if (!unchanged && Object.keys(metadata).length) {
          state.pending.rowId=rowId; await persist();
          const current=await get(rowId);
          if (!current.revision || result.revision && current.revision!==result.revision) conflict();
          const values={};
          if (Object.hasOwn(metadata,'icon')) values.icon_id=metadata.icon?.value ?? null;
          if (Object.hasOwn(metadata,'cover')) values.cover_id=metadata.cover===null ? null : JSON.stringify({
            data:metadata.cover.url,cover_type:1,...(metadata.cover.position===undefined ? {} : {offset:2*metadata.cover.position-1}),
          });
          await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
          await updateNativeRowMetadata({...native,rowId},values,current.revision,actorUid);
        }
        let bodyChanged=false;
        if (content.has(record.key)) {
          state.pending.rowId=rowId; await persist();
          const current=await get(rowId);
          if (!current.revision) conflict();
          await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
          const outcome=await syncRowContent(context,db,rowId,current.revision,content.get(record.key),
            !pageContentMarkdown.trim(),databaseAccess,listDatabases);
          bodyChanged=outcome.changed;
        }
        const row=await get(rowId);
        if (!row.revision) conflict();
        map.set(record.key,{key:record.key,rowId,revision:row.revision,fingerprint});
        state.pending=null; await persist();
        if (!previous) count.created++;
        else if (!unchanged || bodyChanged) count.updated++;
      }
      if (mode==='replace') {
        const present=new Set(records.map(r=>r.key));
        for (const [key,row] of map) {
          if (present.has(key)) continue;
          await verify(row);
          const writable=await readNativeRow({ ...native,rowId:row.rowId,write:true });
          try { if (writable.revision!==row.revision) conflict(); } finally { writable.doc.destroy(); }
          const database=await readNativeDatabase(native);
          const revision=database.revision; database.doc.destroy();
          await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
          state.pending={operation:'remove',key,rowId:row.rowId}; await persist();
          await updateRowOrders(native,[row.rowId],true,revision);
          map.delete(key); state.pending=null; await persist(); count.removed++;
        }
      }
      // Only the cycle coordinator supplies these keys. A sweep also supplies the
      // original mapping so a concurrent change cannot be deleted.
      for (const candidate of internal.remove ?? []) {
        const row=map.get(candidate.key);
        if (!row) continue;
        if (candidate.rowId && (candidate.rowId!==row.rowId || candidate.revision!==row.revision)) conflict();
        await verify(row);
        const writable=await readNativeRow({ ...native,rowId:row.rowId,write:true });
        try { if (writable.revision!==row.revision) conflict(); } finally { writable.doc.destroy(); }
        const database=await readNativeDatabase(native);
        const revision=database.revision; database.doc.destroy();
        await budgets.reserve(p.workspace,[{kind:'syncOperations'}],client);
        state.pending={operation:'remove',key:row.key,rowId:row.rowId}; await persist();
        await updateRowOrders(native,[row.rowId],true,revision);
        map.delete(row.key); state.pending=null; await persist(); count.removed++;
      }
      return count;
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]).catch(()=>{});
      if (!internal.client) client.release();
    }
  }
  async function snapshot(p,def,binding,db) {
    const row=(await pool.query(`SELECT value FROM hambaft_workers.sync_state
      WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,
      [p.workspace,p.user,def.id,binding,db])).rows[0];
    if (!row) return [];
    if (!Array.isArray(row.value?.rows) || row.value.pending) conflict();
    return row.value.rows.map(({key,rowId,revision})=>({key,rowId,revision}));
  }
  async function remove(p,def,bindings,binding,keys) {
    if (!Array.isArray(keys) || keys.length>20) invalid();
    return reconcile(p,def,bindings,{ binding,records:[],mode:'incremental' },{ remove:keys });
  }
  async function status(p,workerId) {
    return (await pool.query(`SELECT binding,database_id,value FROM hambaft_workers.sync_state
      WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3`,[p.workspace,p.user,workerId])).rows;
  }
  // A human must inspect Cloud and explicitly select the row to retain or forget.
  async function recover(p,def,bindings,input) {
    if (def.manifest.managedDatabases?.[input.binding])
      return managed.withBinding(p,def,input.binding,bindings[input.binding],(_row,_targets,client)=>recoverRaw(p,def,bindings,input,client));
    return managed.withUnmanagedWrite(p,bindings[input.binding],client=>recoverRaw(p,def,bindings,input,client));
  }
  async function recoverRaw(p,def,bindings,input,providedClient) {
    if (input.confirm!==true || !isName(input.binding) || !bindings[input.binding] ||
        !['keep','forget'].includes(input.action) || typeof input.key!=='string') invalid();
    const db=bindings[input.binding], token=await auth.workspace(p);
    await databaseAccess(auth.cloud,token,'/api/workspace/' + p.workspace,db,true);
    const keys=[p.workspace,p.user,def.id,input.binding,db], client=providedClient ?? await pool.connect();
    const lock=JSON.stringify(keys); let held=false;
    try {
      held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',[lock])).rows[0].locked;
      if (!held) conflict();
      const row=(await client.query(`SELECT value FROM hambaft_workers.sync_state
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,keys)).rows[0];
      if (!row?.value?.pending || row.value.pending.key!==input.key) conflict();
      const map=new Map(row.value.rows.map(r=>[r.key,r]));
      if (input.action==='keep') {
        const current=await executeExtended('get_database_row',{database_id:db,row_id:input.rowId,include_revision:true},
          {cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'write'});
        if (!current.revision) conflict();
        map.set(input.key,{key:input.key,rowId:input.rowId,revision:current.revision,fingerprint:''});
      } else map.delete(input.key);
      await client.query(`UPDATE hambaft_workers.sync_state SET value=$6
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,
        [...keys,JSON.stringify({rows:[...map.values()],pending:null})]);
      return {ok:true};
    } finally {
      if (held) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]).catch(()=>{});
      if (!providedClient) client.release();
    }
  }
  return { reconcile,snapshot,remove,status,recover };
}
