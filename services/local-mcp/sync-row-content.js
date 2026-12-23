import { deleteNativeRootBlock, insertNativeRootBlocks, parseSimpleMarkdown, readNativeDocument,
  readNativeRichText, setNativeRichText, simpleNativeBlock, updateNativeBlockProperties,
  validateNativeBlocks, mutateDocument } from './native-document.js';
import { ensureRowDocument, markRowDocumentState, resolveRowDocument } from './row-document.js';
import { requireRevision, withNativeWriteLock } from './native-revision.js';
import { ToolError } from './tool-query.js';

const types=new Set(['paragraph','heading','quote','todo_list','bulleted_list','numbered_list','code','divider']);
const unsupported=()=>{throw new ToolError('UNSUPPORTED_CAPABILITY','ساختار سند برای همگام‌سازی متن پشتیبانی نمی‌شود.');};

export function parseSyncPageContent(markdown) {
  if (typeof markdown!=='string' || Buffer.byteLength(markdown)>65536) {
    throw new ToolError('VALIDATION_ERROR','متن صفحه معتبر نیست یا از سقف مجاز بیشتر است.');
  }
  // The simple editor codec cannot round-trip images, tables or HTML.
  let fenced=false;
  for (const line of markdown.replace(/\r\n?/g,'\n').split('\n')) {
    if (line==='```') {fenced=!fenced;continue;}
    if (!fenced && (/!\[[^\]]*\]\(/.test(line) || /<\/?[a-z][^>]*>/i.test(line) ||
        /^\s*\|?\s*:?-{3,}:?\s*\|/.test(line))) unsupported();
  }
  const blocks=markdown.trim() ? parseSimpleMarkdown(markdown,{inline:true}) : [{type:'paragraph',text:'',runs:[]}];
  validateNativeBlocks(blocks);
  return blocks;
}

function signature(block) {
  const runs=block.type==='divider' ? [] : block.type==='code' ? [{text:block.text ?? ''}] :
    block.runs ?? [{text:block.text ?? ''}];
  const merged=[];
  for (const run of runs) {
    if (!run.text) continue;
    const attributes=Object.fromEntries(Object.entries(run.attributes ?? {}).sort(([a],[b])=>a.localeCompare(b)));
    const previous=merged.at(-1), key=JSON.stringify(attributes);
    if (previous?.key===key) previous.text+=run.text;
    else merged.push({text:run.text,key});
  }
  return JSON.stringify([block.type,block.type==='heading' ? block.level ?? 1 :
    block.type==='todo_list' ? block.checked ?? false : null,merged]);
}

function currentBlocks(state) {
  const ids=state.rootChildren.toArray();
  if (ids.length>100) unsupported();
  return ids.map(id=>{
    const info=simpleNativeBlock(state,id,false,true);
    if (info.parent_id!==state.rootId || !types.has(info.type)) unsupported();
    const block={id,type:info.type,...(info.text===null ? {} : {text:info.text}),
      ...(info.type==='heading' ? {level:info.data.level ?? 1} : {}),
      ...(info.type==='todo_list' ? {checked:info.data.checked ?? false} : {})};
    if (!['code','divider'].includes(info.type)) block.runs=readNativeRichText(state,id);
    return block;
  });
}

// Match unchanged blocks first, then update compatible blocks in place.
export function reconcileNativeSyncBlocks(state, desired) {
  if (!Array.isArray(desired) || !desired.length || desired.length>100 || desired.some(b=>!types.has(b.type))) unsupported();
  validateNativeBlocks(desired);
  const old=currentBlocks(state), a=old.map(signature), b=desired.map(signature);
  const scores=Array.from({length:old.length+1},()=>new Uint16Array(desired.length+1));
  for (let i=old.length-1;i>=0;i--) for (let j=desired.length-1;j>=0;j--) {
    const match=old[i].type===desired[j].type ? (a[i]===b[j] ? 101 : 1)+scores[i+1][j+1] : 0;
    scores[i][j]=Math.max(match,scores[i+1][j],scores[i][j+1]);
  }
  const matched=new Map();
  for (let i=0,j=0;i<old.length && j<desired.length;) {
    const weight=a[i]===b[j] ? 101 : 1;
    if (old[i].type===desired[j].type && scores[i][j]===weight+scores[i+1][j+1]) {
      matched.set(j,i); i++; j++;
    } else if (scores[i][j]===scores[i+1][j]) i++;
    else j++;
  }
  const retained=new Set(matched.values());
  for (let i=0;i<old.length;i++) if (!retained.has(i)) deleteNativeRootBlock(state,old[i].id,false,true);
  let previous=null, changed=retained.size!==old.length;
  for (let j=0;j<desired.length;j++) {
    const index=matched.get(j), target=desired[j];
    if (index===undefined) {
      previous=insertNativeRootBlocks(state,[target],previous).block_ids[0]; changed=true;
    } else {
      const id=old[index].id;
      if (a[index]!==b[j]) {
        if (target.type==='code') updateNativeBlockProperties(state,id,{text:target.text});
        else if (target.type!=='divider') {
          setNativeRichText(state,id,target.runs ?? [{text:target.text}]);
          if (target.type==='heading') updateNativeBlockProperties(state,id,{level:target.level ?? 1});
          if (target.type==='todo_list') updateNativeBlockProperties(state,id,{checked:target.checked ?? false});
        }
        changed=true;
      }
      previous=id;
    }
  }
  return {changed};
}

export async function syncRowContent(context,databaseId,rowId,rowRevision,blocks,empty,authorizeDatabase,listDatabases) {
  return withNativeWriteLock(JSON.stringify([context.workspaceId,'row-document',rowId]),async()=>{
    const info=await resolveRowDocument(context,databaseId,rowId,authorizeDatabase,listDatabases,true);
    requireRevision(info.rowRevision,rowRevision,'ردیف پس از خواندن تغییر کرده است.');
    if (!info.exists && empty) return {changed:false};
    let revision;
    if (info.exists) {
      const state=await readNativeDocument({...info.native,write:true});
      let same;
      try {
        revision=state.revision;
        same=JSON.stringify(currentBlocks(state).map(signature))===JSON.stringify(blocks.map(signature));
      } finally {state.doc.destroy();}
      if (same) {
        await markRowDocumentState(context,databaseId,rowId,empty);
        return {changed:false};
      }
    } else {
      const created=await ensureRowDocument(context,{database_id:databaseId,row_id:rowId,
        expected_revision:rowRevision,idempotency_key:'worker-sync-content'},authorizeDatabase,listDatabases);
      revision=created.document_revision;
    }
    const result=await mutateDocument(info.native,revision,state=>reconcileNativeSyncBlocks(state,blocks));
    const saved=await readNativeDocument(info.native);
    try {
      if (JSON.stringify(currentBlocks(saved).map(signature))!==JSON.stringify(blocks.map(signature)))
        throw new ToolError('PARTIAL_FAILURE','ذخیره متن صفحه تأیید نشد.');
    } finally {saved.doc.destroy();}
    await markRowDocumentState(context,databaseId,rowId,empty);
    return result;
  });
}
