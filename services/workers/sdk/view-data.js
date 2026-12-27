import { databases } from './index.js';

// View components can read a field by its ID, configured key, or unique display name.
function fieldAliases(schema) {
  if (!Array.isArray(schema?.fields)) throw new Error('worker_database_schema_invalid');
  const ids=new Set(schema.fields.map(field=>field.id)), names=new Map();
  for (const {id,name} of schema.fields) {
    if (typeof name==='string' && name) names.set(name,names.has(name) ? null : id);
  }
  return new Map([
    ...[...names].filter(([,id])=>id!==null),
    ...Object.entries(schema.properties ?? {}).filter(([,id])=>ids.has(id)),
    ...[...ids].map(id=>[id,id]),
  ]);
}

export function viewQueryOptions(options, aliases) {
  const field=id=>{
    if (!aliases.has(id)) throw new Error('worker_property_missing');
    return aliases.get(id);
  };
  return {...options,
    ...(options.filters ? {filters:{...options.filters,conditions:options.filters.conditions.map(
      condition=>({...condition,field_id:field(condition.field_id)}))}} : {}),
    ...(options.sorts ? {sorts:options.sorts.map(sort=>({...sort,field_id:field(sort.field_id)}))} : {})};
}

export function viewRows(result, aliases) {
  if (!Array.isArray(result?.rows)) throw new Error('worker_database_rows_invalid');
  return {...result,rows:result.rows.map(row=>{
    const cells=row?.cells;
    if (!cells || typeof cells!=='object' || Array.isArray(cells)) throw new Error('worker_database_cells_invalid');
    const named=Object.fromEntries([...aliases].filter(([,id])=>Object.hasOwn(cells,id)).map(([key,id])=>[key,cells[id]]));
    // Preserve row metadata even if a field has the same name.
    return {...named,...row,cells:{...named,...cells}};
  })};
}

// The default view includes every page. An explicit limit or cursor keeps query semantics.
async function readViewDatabase(binding,options,aliases,isStopped) {
  const query=viewQueryOptions(options,aliases);
  let page=viewRows(await databases.query(binding,query),aliases);
  if (isStopped()) return;
  if (options.limit!==undefined || options.cursor!==undefined) return page;
  const rows=[...page.rows], seen=new Set();
  while (page.next_cursor) {
    if (seen.has(page.next_cursor) || seen.size>=1000) throw new Error('worker_database_cursor_invalid');
    seen.add(page.next_cursor);
    page=viewRows(await databases.query(binding,{...query,limit:100,cursor:page.next_cursor}),aliases);
    if (isStopped()) return;
    rows.push(...page.rows);
  }
  if (page.has_more) throw new Error('worker_database_cursor_invalid');
  return {...page,rows};
}

export function subscribeViewDatabase(binding,options,listener,onError=()=>{}) {
  let stopped=false,previous,timer,running=false,requested=false;
  const poll=async()=>{
    if (stopped) return;
    if (running) {requested=true;return;}
    running=true;
    clearTimeout(timer);
    try {
      const aliases=fieldAliases(await databases.schema(binding));
      if (stopped) return;
      const result=await readViewDatabase(binding,options,aliases,()=>stopped);
      if (stopped) return;
      const signature=JSON.stringify(result);
      if (!stopped && signature!==previous) {previous=signature;listener(result);}
    } catch (error) {if (!stopped) onError(error);}
    finally {
      running=false;
      if (!stopped && requested) {requested=false;void poll();}
      else if (!stopped) timer=setTimeout(poll,15000);
    }
  };
  const refresh=event=>{if (!event.detail || event.detail===binding) void poll();};
  globalThis.addEventListener?.('hambaft:database-changed',refresh);
  void poll();
  return ()=>{stopped=true;clearTimeout(timer);globalThis.removeEventListener?.('hambaft:database-changed',refresh);};
}
