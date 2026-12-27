// The host supplies the bridge. No credentials or host APIs are exposed here.
const call = (method, args = {}) => {
  const bridge = globalThis.__hambaftWorkerBridge;
  if (!bridge) return Promise.reject(new Error('worker_bridge_unavailable'));
  return bridge(method, args);
};
async function writeDatabase(method,binding,args) {
  const result=await call(method,{binding,...args});
  globalThis.dispatchEvent?.(new CustomEvent('hambaft:database-changed',{detail:binding}));
  return result;
}

// Every refresh goes through the host bridge, which rechecks the current grant.
function subscribeSnapshot(read, listener, onError = () => {}) {
  let stopped = false, previous, timer;
  const poll = async () => {
    try {
      const value = await read(), signature = JSON.stringify(value);
      if (stopped) return;
      if (signature !== previous) { previous = signature; listener(value); }
    } catch (error) {
      if (!stopped) onError(error);
      return;
    }
    if (!stopped) timer = setTimeout(poll, 15000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
}
export const databases = {
  schema: binding => call('database.schema', { binding }),
  query: (binding, options = {}) => call('database.query', { ...options, binding }),
  async queryAll(binding, options = {}, maxPages = 100) {
    if (!options || typeof options!=='object' || Array.isArray(options) || !Number.isSafeInteger(maxPages) || maxPages<1 || maxPages>100)
      throw new TypeError('worker_database_query_options_invalid');
    const limit=options.limit ?? 100;
    if (!Number.isSafeInteger(limit) || limit<1 || limit>100) throw new TypeError('worker_database_query_options_invalid');
    let page=await databases.query(binding,{...options,limit});
    if (!Array.isArray(page?.rows)) throw new Error('worker_database_rows_invalid');
    const rows=[...page.rows], seen=new Set();
    const total=page.total;
    let pages=1;
    let cursor=page.next_cursor ?? null;
    if (cursor!==null && (typeof cursor!=='string' || !cursor || cursor.length>2048) || page.has_more===true && !cursor)
      throw new Error('worker_database_cursor_invalid');
    while (cursor) {
      if (seen.has(cursor)) throw new Error('worker_database_cursor_invalid');
      if (pages>=maxPages) return {...page,rows,total,has_more:true};
      seen.add(cursor);
      page=await databases.query(binding,{...options,limit,cursor});
      if (!Array.isArray(page?.rows)) throw new Error('worker_database_rows_invalid');
      rows.push(...page.rows);
      pages++;
      cursor=page.next_cursor ?? null;
      if (cursor!==null && (typeof cursor!=='string' || !cursor || cursor.length>2048) || page.has_more===true && !cursor)
        throw new Error('worker_database_cursor_invalid');
    }
    if (page.has_more) throw new Error('worker_database_cursor_invalid');
    return {...page,rows,total:total ?? page.total,has_more:false,next_cursor:null};
  },
  get: (binding, rowId, options = {}) => call('database.get', { ...options, binding, rowId }),
  page(binding,rowId) {
    const ref={binding,rowId};
    const content=()=>call('database.pageContent',ref);
    return {get:options=>databases.get(binding,rowId,options),content,
      subscribeContent:(listener,onError)=>subscribeSnapshot(content,listener,onError),
      appendText:(text,revision,requestId)=>writeDatabase('database.pageAppend',binding,{rowId,text,revision,requestId}),
      updateBlock:(blockId,text,revision)=>writeDatabase('database.pageUpdateBlock',binding,{rowId,blockId,text,revision}),
    };
  },
  create: (binding, cells, requestId) => writeDatabase('database.create',binding,{cells,
    ...(requestId===undefined ? {} : {requestId})}),
  update: (binding, rowId, cells, revision) => writeDatabase('database.update',binding,{rowId,cells,revision}),
};
// Resolve semantic property names once against the approved database schema.
databases.byKey = async binding => {
  const { properties = {} } = await databases.schema(binding);
  const id = key => {
    if (!Object.hasOwn(properties,key)) throw new Error('worker_property_missing');
    return properties[key];
  };
  const write = cells => Object.fromEntries(Object.entries(cells).map(([key,value]) => [id(key),value]));
  const read = row => row && ({ ...row, cells:Object.fromEntries(Object.entries(properties)
    .filter(([,field]) => Object.hasOwn(row.cells ?? {},field)).map(([key,field]) => [key,row.cells[field]])) });
  const options = input => ({ ...input,
    ...(input.filters ? { filters:{ ...input.filters,conditions:input.filters.conditions.map(c => ({ ...c,field_id:id(c.field_id) })) } } : {}),
    ...(input.sorts ? { sorts:input.sorts.map(s => ({ ...s,field_id:id(s.field_id) })) } : {}) });
  const query = async (input = {}) => {
    const result = await databases.query(binding,options(input));
    return { ...result,rows:result.rows.map(read) };
  };
  return {
    query, get:async (rowId,options) => read(await databases.get(binding,rowId,options)),
    queryAll:async (input={},maxPages) => {
      const result=await databases.queryAll(binding,options(input),maxPages);
      return {...result,rows:result.rows.map(read)};
    },
    create:(cells,requestId) => databases.create(binding,write(cells),requestId),
    update:(rowId,cells,revision) => databases.update(binding,rowId,write(cells),revision),
    subscribe(input,listener,onError = () => {}) {
      let stopped = false, previous, timer;
      const poll = async () => {
        try {
          const result = await query(input), signature = JSON.stringify(result);
          if (!stopped && signature !== previous) { previous = signature; listener(result); }
        } catch (error) { if (!stopped) onError(error); }
        if (!stopped) timer = setTimeout(poll,15000);
      };
      void poll();
      return () => { stopped = true; clearTimeout(timer); };
    },
  };
};
export const pages = {
  get: binding => call('page.get',{ binding }),
  content: binding => call('page.content',{ binding }),
  subscribe: (binding, listener, onError) => subscribeSnapshot(() => pages.get(binding), listener, onError),
  subscribeContent: (binding, listener, onError) => subscribeSnapshot(() => pages.content(binding), listener, onError),
  byId(binding,pageId) {
    const ref={binding,pageId};
    const get=()=>call('page.get',ref), content=()=>call('page.content',ref);
    return {get,content,
      subscribe:(listener,onError)=>subscribeSnapshot(get,listener,onError),
      subscribeContent:(listener,onError)=>subscribeSnapshot(content,listener,onError),
      rename:title=>call('page.rename',{...ref,title}),
      updateBlock:(blockId,changes,revision)=>call('page.updateBlock',{...ref,blockId,revision,
        ...(typeof changes==='string' ? {text:changes} : {changes})}),
      appendBlocks:(blocks,revision,requestId)=>call('page.appendBlocks',{...ref,blocks,revision,requestId}),
      insertBlocks:(blocks,options)=>call('page.insertBlocks',{...ref,blocks,...options}),
      createChild:(title,requestId)=>call('page.create',{...ref,title,requestId}),
      updateMetadata:(changes,revision)=>call('page.metadata',{...ref,changes,revision}),
      archive:()=>call('page.archive',ref),
      restore:()=>call('page.restore',ref),
    };
  },
  createChild: (binding,title,requestId) => call('page.create',{binding,title,requestId}),
  updateMetadata: (binding,changes,revision) => call('page.metadata',{binding,changes,revision}),
  archive: binding => call('page.archive',{binding}),
  restore: binding => call('page.restore',{binding}),
  rename: (binding,title) => call('page.rename',{ binding,title }),
  updateBlock: (binding,blockId,changes,revision) => call('page.updateBlock',{binding,blockId,revision,
    ...(typeof changes==='string' ? {text:changes} : {changes})}),
  appendBlocks: (binding,blocks,revision,requestId) => call('page.appendBlocks',{binding,blocks,revision,requestId}),
  insertBlocks: (binding,blocks,options) => call('page.insertBlocks',{binding,blocks,...options}),
};
export const rows = {
  current: () => call('row.get'),
  update: (cells,revision) => call('row.update',{ cells,revision }),
};
export const navigation = {
  openPage: binding => call('navigation.open',{ resource:'page',binding }),
  openDatabase: binding => call('navigation.open',{ resource:'database',binding }),
  openRow: (binding,rowId) => call('navigation.open',{ resource:'row',binding,rowId }),
  openExternalUrl: url => call('navigation.open',{ resource:'external',url }),
};
export const users = {
  viewer: (options={}) => call('user.get',{ ...options,userId:'current' }),
  get: (userId,options={}) => call('user.get',{ ...options,userId }),
  avatar: userId => call('user.avatar',{userId}),
  list: (options={}) => call('user.list',options),
};
export const getContext = () => globalThis.__hambaftWorkerContext ?? null;
export const getTheme = () => globalThis.__hambaftWorkerTheme ?? null;
export const state = {
  get: key => call('state.get', { key }),
  set: (key, value, revision) => call('state.set', { key, value, revision }),
};
export const secrets = { get: name => call('secret.get', { name }) };
export const http = { fetch: (url, options = {}) => call('http.fetch', { url, ...options }) };
export const pacer = { status: name => call('pacer.status',{ name }),
  async wait(name) {
    for (let attempt=0;attempt<100;attempt++) {
      const { retryAfterMs } = await pacer.status(name);
      if (!retryAfterMs) return;
      await new Promise(resolve=>setTimeout(resolve,Math.min(retryAfterMs,60000)));
    }
    throw new Error('worker_rate_limited');
  } };
export const oauth = { fetch: (provider, url, options = {}) => call('oauth.fetch', { ...options, provider, url }) };
export const log = (...values) => call('log', { values });
// Syncs use the same permission-checked database and versioned state APIs.
export const sync = { state, databases, reconcile: (binding, records, mode='incremental') => call('sync.reconcile', { binding, records, mode }) };
// Polling is bounded and permission-checked on every request.
databases.subscribe = (binding, options, listener, onError = () => {}) => {
  let stopped = false, previous, timer;
  const poll = async () => {
    try {
      const result = await databases.query(binding, options);
      const signature = JSON.stringify(result);
      if (!stopped && signature !== previous) { previous = signature; listener(result); }
    } catch (error) { if (!stopped) onError(error); }
    if (!stopped) timer = setTimeout(poll, 15000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
};
const textValue=value=>{
  if (typeof value!=='string' || value.length>100000) throw new TypeError('invalid_sync_value');
  return value;
};
export const Builder = {
  title: textValue, richText: textValue, text: textValue, url: textValue, email: textValue,
  phoneNumber: textValue, select: textValue, status: textValue, date: textValue, dateTime: textValue,
  number: value=>{if (!Number.isFinite(value)) throw new TypeError('invalid_sync_value'); return value;},
  checkbox: value=>{if (typeof value!=='boolean') throw new TypeError('invalid_sync_value'); return value;},
  multiSelect: (...values)=>values.map(textValue),
  dateRange: (start,end)=>({start:textValue(start),end:textValue(end),include_time:false}),
  dateTimeRange: (start,end)=>({start:textValue(start),end:textValue(end),include_time:true}),
  people: (...emails)=>({type:'people',emails:emails.map(textValue)}),
  relation: textValue,
  emojiIcon: value => ({type:'emoji',value}),
  imageIcon: url => ({type:'image',url}),
  catalogIcon: (value,color) => ({type:'icon',value,...(color===undefined ? {} : {color})}),
  imageCover: (url,position) => ({type:'image',url,...(position===undefined ? {} : {position})}),
};
export default { databases, pages, rows, navigation, users, getContext, getTheme, state, secrets, http, oauth, pacer, log, sync, Builder };
