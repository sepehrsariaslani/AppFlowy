import { randomUUID } from 'node:crypto';
import { Problem, hash } from './security.js';
import { syncMetadata } from '../workers/sdk/sync-metadata.js';
import { parseSyncPageContent } from '../local-mcp/sync-row-content.js';
import { encodePageIcon } from '../local-mcp/page-icons.js';
import { upstreamTime } from './worker-sync-namespace.js';

const invalid = () => { throw new Problem(400,'invalid_worker'); };
const conflict = () => { throw new Problem(409,'worker_sync_conflict'); };
const keyValid = key => typeof key === 'string' && key.trim().length > 0 && key.length <= 200 && !/[\0-\x1f]/.test(key);
const candidateValid = row => row && keyValid(row.key) && typeof row.rowId === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.rowId) &&
  typeof row.revision === 'string' && row.revision.length > 0;
const json = value => JSON.stringify(value,(_key,item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);

// Validate the whole page before any Cloud writes. Unsupported metadata is rejected.
export function syncPage(value, mode, allowDelete, allowPageContent=false, shared=false) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['changes','hasMore','nextState'].includes(key)) ||
      typeof value.hasMore !== 'boolean' || !Array.isArray(value.changes) || value.changes.length > 20 ||
      value.hasMore && (value.nextState === undefined || value.nextState === null)) invalid();
  const cursor = value.nextState ?? null;
  if (Buffer.byteLength(json(cursor)) > 16384) invalid();
  const upserts = [], deletes = [], keys = new Set();
  for (const change of value.changes) {
    if (!change || !keyValid(change.key) || keys.has(change.key)) invalid();
    keys.add(change.key);
    let timestamp;
    if (shared || Object.hasOwn(change,'upstreamUpdatedAt')) {
      try {timestamp=upstreamTime(change.upstreamUpdatedAt);} catch {invalid();}
    }
    const time=timestamp ? {upstreamUpdatedAt:timestamp} : {};
    if (change.type === 'upsert') {
      if (Object.keys(change).some(key => !['type','key','properties','icon','cover','pageContentMarkdown','upstreamUpdatedAt'].includes(key)) ||
          !change.properties || typeof change.properties !== 'object' || Array.isArray(change.properties) ||
          Object.keys(change.properties).length > 100) invalid();
      let metadata;
      try {
        metadata=syncMetadata(change);
        if (metadata.icon?.type==='icon') encodePageIcon(metadata.icon);
      } catch {invalid();}
      if (Object.hasOwn(change,'pageContentMarkdown')) {
        if (!allowPageContent) invalid();
        try {parseSyncPageContent(change.pageContentMarkdown);} catch {invalid();}
        metadata.pageContentMarkdown=change.pageContentMarkdown;
      }
      upserts.push({ key:change.key,cells:change.properties,...metadata,...time });
    } else if (change.type === 'delete') {
      if (mode !== 'incremental' || !allowDelete || Object.keys(change).some(key => !['type','key','upstreamUpdatedAt'].includes(key))) invalid();
      deletes.push({ key:change.key,...time });
    } else invalid();
  }
  return { upserts,deletes,hasMore:value.hasMore,cursor };
}

// One durable step at a time. A failed page never advances its cursor or starts a sweep.
export async function advanceSyncCycle({ state, mode, allowDelete, allowPageContent, shared, execute, upsert, remove, snapshot, save }) {
  if (!['incremental','replace'].includes(mode)) invalid();
  let fresh=false;
  if (!state || state.phase === 'idle') {
    state = { phase:'pages',id:randomUUID(),mode,cursor:mode === 'incremental' ? state?.cursor ?? null : null,
      pages:0,hashes:[],seen:[],candidates:mode === 'replace' ? await snapshot() : [] };
    fresh=true;
  }
  if (state.mode !== mode || !['pages','sweep'].includes(state.phase) || !Array.isArray(state.candidates) ||
      !Array.isArray(state.seen) || !Array.isArray(state.hashes)) conflict();
  if (state.candidates.length > 10000 || state.candidates.some(row => !candidateValid(row)) ||
      new Set(state.candidates.map(row=>row.key)).size !== state.candidates.length) conflict();
  if (fresh) await save(state);
  if (state.phase === 'sweep') {
    const seen = new Set(state.seen);
    const remaining = state.candidates.filter(row => !seen.has(row.key));
    const batch = remaining.slice(0,20);
    if (batch.length) await remove(batch);
    const consumed = new Set(batch.map(row => row.key));
    const candidates = state.candidates.filter(row => !consumed.has(row.key));
    if (remaining.length > batch.length) {
      await save({ ...state,candidates });
      return { hasMore:true,removed:batch.length };
    }
    await save({ phase:'idle',mode,cursor:null,pages:state.pages,finishedAt:new Date().toISOString() });
    return { hasMore:false,removed:batch.length };
  }
  if (!Number.isSafeInteger(state.pages) || state.pages >= 1000) conflict();
  const page = syncPage(await execute(state.cursor),mode,allowDelete,allowPageContent,shared);
  const cursorHash = hash(json(page.cursor));
  if (page.hasMore && (state.hashes.includes(cursorHash) || cursorHash === hash(json(state.cursor)))) conflict();
  const seen = new Set(state.seen);
  if (mode === 'replace') for (const row of page.upserts) seen.add(row.key);
  if (seen.size > 10000) invalid();
  const counts = await upsert(page.upserts);
  if (page.deletes.length) await remove(page.deletes);
  const next = { ...state,cursor:page.cursor,pages:state.pages+1,
    hashes:page.hasMore ? [...state.hashes,cursorHash] : state.hashes,seen:[...seen] };
  if (page.hasMore) await save(next);
  else if (mode === 'replace') await save({ ...next,phase:'sweep' });
  else await save({ phase:'idle',mode,cursor:page.cursor,pages:next.pages,finishedAt:new Date().toISOString() });
  return { ...counts,hasMore:page.hasMore || mode === 'replace' };
}
