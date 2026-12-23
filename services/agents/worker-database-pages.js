import { databaseAccess, listDatabases } from '../local-mcp/workspace-tools.js';
import { readNativeDocument, readNativeDocumentBlocks } from '../local-mcp/native-document.js';
import { resolveRowDocument } from '../local-mcp/row-document.js';
import { runRowDocumentOperations, validateRowAction } from '../local-mcp/row-document-operations.js';
import { Problem, requireId } from './security.js';

const denied=()=>{throw new Problem(403,'worker_denied');};
const invalid=()=>{throw new Problem(400,'invalid_worker');};
const methods=['database.pageContent','database.pageAppend','database.pageUpdateBlock'];

// Row documents have their own permissions and revisions in Cloud. The native
// resolver verifies the row belongs to the bound database before opening it.
export function makeWorkerDatabasePages({auth,access,target,budgets}, dependencies={}) {
  const resolve=dependencies.resolve ?? resolveRowDocument;
  const read=dependencies.read ?? readNativeDocument;
  const blocks=dependencies.blocks ?? readNativeDocumentBlocks;
  const mutate=dependencies.mutate ?? runRowDocumentOperations;
  return async function run(p,manifest,bindings,method,args) {
    if (!methods.includes(method) || !args || typeof args!=='object' || Array.isArray(args)) denied();
    const write=method!=='database.pageContent', binding=args.binding;
    if (typeof binding!=='string' || !Object.hasOwn(bindings,binding)) denied();
    const databaseId=bindings[binding];
    const level=manifest.databasePages?.[binding];
    if (!databaseId || !['read','write'].includes(level) || write && level!=='write' ||
        write && manifest.databases?.[binding]!=='write') denied();
    const allowed=method==='database.pageContent' ? ['binding','rowId'] :
      method==='database.pageAppend' ? ['binding','rowId','text','revision','requestId'] :
        ['binding','rowId','blockId','text','revision'];
    if (Object.keys(args).some(key=>!allowed.includes(key))) invalid();
    const rowId=requireId(args.rowId);
    if (write && (typeof args.revision!=='string' || !/^[a-f0-9]{64}$/.test(args.revision) ||
        typeof args.text!=='string' || args.text.length>20000)) invalid();
    if (method==='database.pageAppend' && (!args.text.trim() || !args.requestId)) invalid();
    if (method==='database.pageUpdateBlock' && (typeof args.blockId!=='string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(args.blockId))) invalid();
    const requestId=method==='database.pageAppend' ? requireId(args.requestId) : undefined;
    await target(p,'database',databaseId,write);
    const token=await access(p);
    const cloud=async(path,accessToken,options={})=>{
      if (!path.endsWith('/collab-exists')) return auth.cloud(path,accessToken,options);
      try {return await auth.cloud(path,accessToken,{...options,notFoundCode:'worker_cloud_route_missing'});}
      catch (error) {
        if (error.code==='worker_cloud_route_missing') error.upstreamStatus=404;
        throw error;
      }
    };
    const context={cloud,token,workspaceId:p.workspace,userId:p.user,scope:write ? 'write' : 'read'};
    try {
      if (!write) {
        const info=await resolve(context,databaseId,rowId,databaseAccess,listDatabases);
        if (!info.exists) return {blocks:[],revision:info.rowRevision,truncated:false};
        const state=await read(info.native);
        try {return {...blocks(state.doc),revision:state.revision};}
        finally {state.doc.destroy();}
      }
      const op=method==='database.pageAppend'
        ? {action:'append',blocks:[{type:'paragraph',text:args.text}]}
        : {action:'update',block_id:args.blockId,text:args.text};
      validateRowAction(op);
      await budgets.reserve(p.workspace,[{kind:'pageMutation'}]);
      return await mutate(context,{database_id:databaseId,row_id:rowId,expected_revision:args.revision,
        ...(requestId ? {idempotency_key:requestId} : {})},[op],databaseAccess,listDatabases);
    } catch (error) {
      if (error.code==='VERSION_CONFLICT') throw new Problem(409,'worker_conflict');
      if (error.code==='PERMISSION_DENIED') denied();
      if (error.code==='RESOURCE_NOT_FOUND') throw new Problem(404,'worker_missing');
      if (error.code==='PARTIAL_FAILURE') throw new Problem(409,'worker_operation_uncertain');
      throw error;
    }
  };
}
