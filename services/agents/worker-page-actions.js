import { Problem, hash, requireId, uuid } from './security.js';
import { pageRevision as revision, updateWorkerPageMetadata } from './worker-page-metadata.js';

const denied = () => { throw new Problem(403,'worker_denied'); };
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const uncertain = () => { throw new Problem(409,'worker_operation_uncertain'); };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const writableView = (view,id) => view?.view_id===id && view.is_locked!==true &&
  (view.access_level===undefined || [30,50].includes(view.access_level));

// Actions are scoped to a declared page binding. Cloud remains the authority for access and locks.
export function makeWorkerPageActions({pool,access,cloud,target,budgets,references,executeExtended}) {
  return async function run(p,manifest,configuration,method,args,confirmed=false) {
    const action = method === 'page.create' ? 'insert' :
      ['page.appendBlocks','page.insertBlocks'].includes(method) ? 'content' :
        method === 'page.metadata' ? 'metadata' :
      ['page.archivePreview','page.archive','page.restorePreview','page.restore'].includes(method) ? 'archive' : null;
    if (!action || !record(args) || typeof args.binding !== 'string') denied();
    const binding=args.binding, root=configuration.pages?.[binding];
    if (!uuid(root) || !Object.hasOwn(manifest.pages ?? {},binding) || manifest.pages[binding] !== 'write' ||
        !Array.isArray(manifest.pageActions?.[binding]) || !manifest.pageActions[binding].includes(action)) denied();
    const allowed = method === 'page.create' ? ['binding','title','requestId','pageId'] :
      method === 'page.appendBlocks' ? ['binding','pageId','blocks','revision','requestId'] :
        method === 'page.insertBlocks' ? ['binding','pageId','blocks','revision','requestId','afterBlockId','parentBlockId'] :
      method === 'page.metadata' ? ['binding','pageId','changes','revision'] :
      method.endsWith('Preview') ? ['binding','pageId'] : ['binding','revision','pageId'];
    if (Object.keys(args).some(key=>!allowed.includes(key))) invalid();
    const hasReference=Object.hasOwn(args,'pageId'), restoring=method.startsWith('page.restore');
    const id=hasReference ? args.pageId : root;
    if (hasReference && !uuid(id)) invalid();
    if (hasReference && !restoring) await references(p,manifest,configuration,binding,id,true);
    const token=await access(p), base='/api/workspace/'+p.workspace;
    if (method==='page.metadata')
      return updateWorkerPageMetadata({p,id,changes:args.changes,revision:args.revision,token,cloud,target,budgets});
    const writable = async () => {
      await target(p,'page',id,true);
      const view=await cloud(base+'/folder?'+new URLSearchParams({root_view_id:id,depth:'1'}),token);
      if (!writableView(view,id)) denied();
      return view;
    };
    if (method === 'page.appendBlocks' || method === 'page.insertBlocks') {
      if (typeof args.revision !== 'string' || !/^[a-f0-9]{64}$/.test(args.revision) ||
          !Array.isArray(args.blocks) || !args.blocks.length || args.blocks.length > 100 ||
          method === 'page.insertBlocks' && (args.afterBlockId !== undefined &&
            (typeof args.afterBlockId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(args.afterBlockId)) ||
            args.parentBlockId !== undefined && (typeof args.parentBlockId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(args.parentBlockId)))) invalid();
      const requestId=requireId(args.requestId);
      await writable();
      const operation=method === 'page.appendBlocks' ? 'page.blocks.append' : 'page.blocks.insert';
      const request={id,revision:args.revision,blocks:args.blocks,
        ...(args.afterBlockId ? {afterBlockId:args.afterBlockId} : {}),
        ...(args.parentBlockId ? {parentBlockId:args.parentBlockId} : {})};
      let serialized;
      try { serialized=JSON.stringify(request,(_key,value)=>value && typeof value==='object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value); }
      catch { invalid(); }
      if (serialized.length>65536) invalid();
      const digest=hash(serialized);
      const claim=await pool.query(`INSERT INTO hambaft_workers.idempotency
        (workspace_id,owner_id,operation,operation_key,request_hash,result)
        VALUES($1,$2,$3,$4,$5,'{"state":"pending"}'::jsonb)
        ON CONFLICT DO NOTHING RETURNING operation_key`,[p.workspace,p.user,operation,requestId,digest]);
      if (!claim.rowCount) {
        const row=(await pool.query(`SELECT request_hash,result FROM hambaft_workers.idempotency
          WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4`,
        [p.workspace,p.user,operation,requestId])).rows[0];
        if (!row || row.request_hash!==digest) throw new Problem(409,'worker_conflict');
        if (row.result?.state!=='complete') uncertain();
        return row.result.value;
      }
      try {
        await budgets.reserve(p.workspace,[{kind:'pageMutation'}]);
      } catch (error) {
        await pool.query(`DELETE FROM hambaft_workers.idempotency
          WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4
            AND request_hash=$5 AND result->>'state'='pending'`,[p.workspace,p.user,operation,requestId,digest]);
        throw error;
      }
      try {
        const context={cloud,token,workspaceId:p.workspace,userId:p.user,scope:'write',workerPlacement:p.placementOnly===true};
        const toolArgs={page_id:id,blocks:args.blocks,expected_revision:args.revision,
          ...(method==='page.insertBlocks' && args.afterBlockId ? {after_block_id:args.afterBlockId} : {}),
          ...(method==='page.insertBlocks' && args.parentBlockId ? {parent_block_id:args.parentBlockId} : {})};
        const value=await executeExtended(method==='page.appendBlocks' ? 'append_blocks' : 'insert_blocks',toolArgs,context);
        const saved=await pool.query(`UPDATE hambaft_workers.idempotency SET result=$5::jsonb
          WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4 AND request_hash=$6`,
        [p.workspace,p.user,operation,requestId,JSON.stringify({state:'complete',value}),digest]);
        if (saved.rowCount!==1) uncertain();
        return value;
      } catch (error) {
        if (['VALIDATION_ERROR','VERSION_CONFLICT','PERMISSION_DENIED','RESOURCE_NOT_FOUND','UNSUPPORTED_CAPABILITY','INVALID_FIELD_TYPE'].includes(error?.code)) {
          await pool.query(`DELETE FROM hambaft_workers.idempotency
            WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4
              AND request_hash=$5 AND result->>'state'='pending'`,[p.workspace,p.user,operation,requestId,digest]);
          if (error.code==='VERSION_CONFLICT') throw new Problem(409,'worker_conflict');
          if (error.code==='PERMISSION_DENIED') denied();
          if (error.code==='RESOURCE_NOT_FOUND') throw new Problem(404,'worker_missing');
          invalid();
        }
        uncertain();
      }
    }
    if (method === 'page.create') {
      if (typeof args.title !== 'string' || !args.title.trim() || args.title.length>200) invalid();
      const key=requireId(args.requestId), title=args.title.trim();
      await writable();
      const digest=hash(JSON.stringify([id,title]));
      // Persist the intent before contacting Cloud. An interrupted write is never repeated automatically.
      const claim=await pool.query(`INSERT INTO hambaft_workers.idempotency
        (workspace_id,owner_id,operation,operation_key,request_hash,result)
        VALUES($1,$2,'page.create',$3,$4,'{"state":"pending"}'::jsonb)
        ON CONFLICT DO NOTHING RETURNING operation_key`,[p.workspace,p.user,key,digest]);
      if (!claim.rowCount) {
        const row=(await pool.query(`SELECT request_hash,result FROM hambaft_workers.idempotency
          WHERE workspace_id=$1 AND owner_id=$2 AND operation='page.create' AND operation_key=$3`,
        [p.workspace,p.user,key])).rows[0];
        if (!row || row.request_hash!==digest) throw new Problem(409,'worker_conflict');
        if (row.result?.state!=='complete') uncertain();
        return row.result.page;
      }
      try {
        await budgets.reserve(p.workspace,[{kind:'pageMutation'}]);
      } catch (error) {
        // No Cloud request has been sent yet, so this intent can safely be retried.
        await pool.query(`DELETE FROM hambaft_workers.idempotency
          WHERE workspace_id=$1 AND owner_id=$2 AND operation='page.create' AND operation_key=$3
            AND request_hash=$4 AND result->>'state'='pending'`,[p.workspace,p.user,key,digest]);
        throw error;
      }
      try {
        const created=await cloud(base+'/page-view',token,{method:'POST',body:{parent_view_id:id,name:title,layout:0}});
        if (!uuid(created?.view_id)) uncertain();
        const page={id:created.view_id,name:title,icon:created.icon ?? null};
        const saved=await pool.query(`UPDATE hambaft_workers.idempotency SET result=$5::jsonb
          WHERE workspace_id=$1 AND owner_id=$2 AND operation='page.create' AND operation_key=$3 AND request_hash=$4`,
        [p.workspace,p.user,key,digest,JSON.stringify({state:'complete',page})]);
        if (saved.rowCount!==1) uncertain();
        return page;
      } catch { uncertain(); }
    }
    let view;
    if (restoring) {
      // Trashed pages are absent from the folder tree. Require a current trash listing and write permission.
      const trash=await cloud(base+'/trash',token);
      const matches=Array.isArray(trash?.views) ? trash.views.filter(item=>item?.view_id===id) : [];
      if (matches.length!==1 || !writableView(matches[0],id)) denied();
      const permission=await cloud(base+'/collab/'+id+'/permission?collab_type=0',token);
      if (permission?.object_id!==id || permission.collab_type!==0 || permission.can_read!==true || permission.can_write!==true) denied();
      view=matches[0];
      if (hasReference) await references(p,manifest,configuration,binding,id,true,view);
    } else {
      view=await writable();
    }
    const current=revision(view);
    if (method.endsWith('Preview')) return {id,name:typeof view.name==='string' ? view.name.slice(0,200) : '',revision:current};
    if (!confirmed || typeof args.revision!=='string' || args.revision!==current) throw new Problem(409,'worker_conflict');
    await budgets.reserve(p.workspace,[{kind:'pageMutation'}]);
    await cloud(base+'/page-view/'+id+(restoring ? '/restore-from-trash' : '/move-to-trash'),token,{method:'POST'});
    return {id,archived:!restoring};
  };
}
