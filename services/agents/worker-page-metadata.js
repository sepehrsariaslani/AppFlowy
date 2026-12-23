import { isDeepStrictEqual } from 'node:util';
import { encodePageIcon } from '../local-mcp/page-icons.js';
import { syncMetadata } from '../workers/sdk/sync-metadata.js';
import { Problem, hash } from './security.js';

const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const invalid=()=>{throw new Problem(400,'invalid_worker');};
const denied=()=>{throw new Problem(403,'worker_denied');};
const conflict=()=>{throw new Problem(409,'worker_conflict');};
const uncertain=()=>{throw new Problem(409,'worker_operation_uncertain');};

export const pageRevision=view=>hash(JSON.stringify([view.view_id,view.parent_view_id,view.name,view.icon,
  view.is_locked,view.extra,view.version,view.last_edited_time]));

function extraOf(view) {
  let extra=view.extra ?? {};
  if (typeof extra==='string') {
    try {extra=JSON.parse(extra);} catch {conflict();}
  }
  if (!record(extra)) conflict();
  return extra;
}

export function pageSnapshot(view) {
  const extra=extraOf(view);
  return {id:view.view_id,name:typeof view.name==='string' ? view.name : '',icon:view.icon?.value ? view.icon : null,
    cover:extra.cover ?? null,revision:pageRevision(view)};
}

function iconValue(icon) {
  if (icon===null) return {ty:0,value:''}; // The web editor clears icons this way.
  return encodePageIcon(icon.type==='image' ? {type:'url',value:icon.url} : icon);
}

function coverValue(cover) {
  return cover===null ? {type:'none',value:''} : {type:'custom',value:cover.url,
    ...(cover.position===undefined ? {} : {offset:2*cover.position-1})};
}

function sameIcon(a,b) {
  if (isDeepStrictEqual(a,b)) return true;
  if (a?.ty!==2 || b?.ty!==2) return false;
  try {return isDeepStrictEqual(JSON.parse(a.value),JSON.parse(b.value));} catch {return false;}
}

// Each write is checked against the current Cloud view. Older Cloud versions
// lack the atomic extra endpoint and have a short read/write race.
export async function updateWorkerPageMetadata({p,id,changes,revision,token,cloud,target,budgets}) {
  if (!record(changes) || !Object.keys(changes).length ||
      Object.keys(changes).some(key=>!['icon','cover'].includes(key)) ||
      typeof revision!=='string' || !/^[a-f0-9]{64}$/.test(revision)) invalid();
  let normalized,icon,cover;
  try {
    normalized=syncMetadata(changes);
    if (Object.hasOwn(normalized,'icon')) icon=iconValue(normalized.icon);
    if (Object.hasOwn(normalized,'cover')) cover=coverValue(normalized.cover);
  } catch {invalid();}
  const base='/api/workspace/'+p.workspace+'/page-view/'+id;
  const read=async()=>{
    await target(p,'page',id,true);
    const response=await cloud(base,token), view=response?.view ?? response;
    if (view?.view_id!==id || view.is_locked===true ||
        view.access_level!==undefined && ![30,50].includes(view.access_level)) denied();
    return view;
  };
  let view=await read();
  if (pageRevision(view)!==revision) conflict();
  const originalIcon=view.icon, originalName=view.name, originalParent=view.parent_view_id;
  const originalExtra=extraOf(view);
  const nextExtra=cover===undefined ? undefined : {...originalExtra,cover};
  await budgets.reserve(p.workspace,Array.from({length:Number(icon!==undefined)+Number(cover!==undefined)},
    ()=>({kind:'pageMutation'})));
  let sent=false;
  try {
    if (cover!==undefined && !isDeepStrictEqual(originalExtra,nextExtra)) {
      try {
        sent=true;
        await cloud(base+'/update-extra-if-unchanged',token,{method:'POST',
          body:{expected_extra:originalExtra,extra:nextExtra},notFoundCode:'worker_metadata_route_unavailable'});
      } catch (error) {
        if (error?.code!=='worker_metadata_route_unavailable') throw error;
        sent=false;
        const latest=await read();
        if (pageRevision(latest)!==pageRevision(view)) conflict();
        sent=true;
        await cloud(base+'/update-extra',token,{method:'POST',body:{extra:JSON.stringify(nextExtra)}});
      }
      view=await read();
      if (!isDeepStrictEqual(extraOf(view),nextExtra) || !sameIcon(view.icon,originalIcon) ||
          view.name!==originalName || view.parent_view_id!==originalParent) uncertain();
    }
    if (icon!==undefined && !sameIcon(view.icon,icon)) {
      const latest=await read();
      if (pageRevision(latest)!==pageRevision(view)) {
        if (sent) uncertain();
        conflict();
      }
      sent=true;
      await cloud(base+'/update-icon',token,{method:'POST',body:{icon}});
      view=await read();
      if (!sameIcon(view.icon,icon)) uncertain();
    }
    return pageSnapshot(view);
  } catch (error) {
    if (sent) uncertain();
    throw error;
  }
}
