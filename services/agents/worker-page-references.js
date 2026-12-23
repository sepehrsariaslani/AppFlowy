import { Problem, uuid } from './security.js';

const denied = () => { throw new Problem(403,'worker_denied'); };

// Resolve an ID only through the declared page and the viewer's current access.
export function makeWorkerPageReferences({access,cloud,target}) {
  return async function resolve(p,manifest,configuration,binding,pageId,write=false,trashedView) {
    const root=configuration.pages?.[binding], grants=manifest.pageActions?.[binding];
    if (!uuid(root) || !uuid(pageId) || !Object.hasOwn(manifest.pages ?? {},binding) ||
        !Array.isArray(grants) || !grants.includes('descendants') ||
        write && (manifest.pages[binding]!=='write' || !grants.includes('editDescendants'))) denied();
    const token=await access(p), base='/api/workspace/'+p.workspace, visited=new Set();
    let id=pageId;
    for (let depth=0;depth<=32;depth++) {
      if (!uuid(id) || visited.has(id)) denied();
      visited.add(id);
      // The caller verifies the trash entry and its write permission before restoration.
      // Trashed views cannot be read from the folder tree.
      const trashed=depth===0 && trashedView!==undefined;
      if (!trashed) await target(p,'page',id,write && (id===pageId || id===root));
      const view=trashed ? trashedView :
        await cloud(base+'/folder?'+new URLSearchParams({root_view_id:id,depth:'1'}),token);
      if (view?.view_id!==id || write && view.is_locked===true) denied();
      if (id===root) return pageId;
      id=view.parent_view_id;
    }
    return denied();
  };
}
