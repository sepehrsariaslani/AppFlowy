import { databaseAccess } from '../local-mcp/workspace-tools.js';
import { Problem, requireId } from './security.js';

export function parsePageContext(value) {
  if (value == null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key=>!['pageId','databaseId'].includes(key))) throw new Problem(400,'invalid_context');
  const result={};
  if (value.pageId) result.pageId=requireId(value.pageId);
  if (value.databaseId) result.databaseId=requireId(value.databaseId);
  return Object.keys(result).length ? result : undefined;
}

// Navigation IDs are hints from the browser. Check them again when a queued
// run starts, since access may have changed while the panel was closed.
export async function authorizedPageContext(auth,p,value) {
  const context=parsePageContext(value);
  if (!context) return undefined;
  const token=await auth.workspace(p), base='/api/workspace/'+p.workspace, result={};
  if (context.pageId) {
    try {
      const view=await auth.cloud(base+'/folder?'+new URLSearchParams({root_view_id:context.pageId,depth:'1'}),token);
      if (view?.view_id===context.pageId) result.pageId=context.pageId;
    } catch { /* Navigation is optional; never use an unverified page. */ }
    if (result.pageId) {
      try {
        const databases=await auth.cloud(base+'/database',token);
        const current=Array.isArray(databases) && databases.find(db=>Array.isArray(db.views) && db.views.some(view=>view.view_id===context.pageId));
        if (current) context.databaseId=requireId(current.id);
        else delete context.databaseId;
      } catch { delete context.databaseId; }
    } else delete context.databaseId;
  }
  if (context.databaseId) {
    try {
      await databaseAccess(auth.cloud,token,base,context.databaseId);
      result.databaseId=context.databaseId;
    } catch { /* A database without a verified permission is not included. */ }
  }
  return Object.keys(result).length ? result : undefined;
}
