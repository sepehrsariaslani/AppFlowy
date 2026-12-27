export type WorkerFrameCall = { method: string; args: Record<string, unknown> };
export type WorkerPreviewCall = { method: string; binding?: string; requestId: number; status: 'success'|'error';
  code?: string; requiredAccess?: 'read'|'write'; rows?: number; total?: number; hasMore?: boolean; fields?: number };

export function workerPreviewCall(method: string,args: Record<string,unknown>,requestId: number,result?: unknown,
  errorCode?: string): WorkerPreviewCall | undefined {
  if (!method.startsWith('database.')) return undefined;
  const binding=typeof args.binding==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(args.binding) ? args.binding : undefined;
  const write=['database.create','database.update','database.pageAppend','database.pageUpdateBlock'].includes(method);
  const rawCode=typeof errorCode==='string' ? errorCode.toLowerCase() : '';
  const denied=['worker_denied','worker_operation_denied','access_denied','permission_denied'].includes(rawCode);
  const code=denied ? 'worker_denied' : /^[a-z0-9_]{1,48}$/.test(rawCode) ? rawCode : 'worker_call_failed';
  const value=result && typeof result==='object' ? result as Record<string,unknown> : {};
  const rows=Array.isArray(value.rows) ? value.rows.length : method==='database.get' && value.id ? 1 : undefined;
  const total=Number.isSafeInteger(value.total) && (value.total as number)>=0 ? value.total as number : undefined;
  const fields=Array.isArray(value.fields) ? value.fields.length : undefined;
  return {method,...(binding ? {binding} : {}),requestId,status:errorCode ? 'error' : 'success',
    ...(errorCode ? {code} : {}),...(rows===undefined ? {} : {rows}),...(total===undefined ? {} : {total}),
    ...(typeof value.has_more==='boolean' ? {hasMore:value.has_more} : {}),...(fields===undefined ? {} : {fields}),
    ...(errorCode ? {requiredAccess:write ? 'write' : 'read'} : {})};
}

// Worker labels are selected from validated manifests or local state at runtime.
export function workerLabel(translate: (key: never) => unknown, key: string): string {
  return String(translate(key as never));
}

export function confirmWorkerProfilePreview(users: unknown, translate: (key:string)=>string): boolean {
  if (!users || typeof users!=='object' || !('scope' in users) || !['viewer','workspace'].includes(String(users.scope))) return true;
  const details=[translate('workerPlatform.previewUsersNotice'),translate('workerPlatform.users_' + users.scope)];
  if ('email' in users && users.email===true) details.push(translate('workerPlatform.userEmail'));
  return window.confirm(details.join('\n'));
}

export function workerFrameDocument(bundle: string): string {
  // The bundle is compiled by the isolated runner. Escape HTML script terminators.
  const script = bundle.replace(/<\/script/gi, '<\\/script');

  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<style>html,body{margin:0;min-height:0;color:var(--worker-text,CanvasText);background:var(--worker-bg,Canvas);font-family:Peyda,system-ui,sans-serif}*{box-sizing:border-box}#root{display:flow-root}</style>
</head><body><div id="root"></div><script>
addEventListener('message',function init(event){
  if(event.source!==parent || event.data?.type!=='hambaft:init' || !event.ports[0]) return;
  removeEventListener('message',init);
  const port=event.ports[0], pending=new Map();let seq=0;
  let reported=false;
  const report=error=>{
    if(reported)return;
    reported=true;
    const name=typeof error?.name==='string' && /^(TypeError|ReferenceError|SyntaxError|RangeError|Error)$/.test(error.name) ? error.name : 'Error';
    const message=typeof error?.message==='string' ? error.message.split('\\n')[0] : '';
    const safe=/^[A-Za-z_$][A-Za-z0-9_$.]{0,80} is not a function$/.test(message) ? message :
      message.startsWith('Cannot read properties of undefined') ? 'Cannot read properties of undefined' :
      message.startsWith('Cannot read properties of null') ? 'Cannot read properties of null' : 'Component failed';
    port.postMessage({type:'runtimeError',diagnostic:name+': '+safe});
  };
  addEventListener('error',event=>report(event.error));
  addEventListener('unhandledrejection',event=>report(event.reason));
  document.documentElement.dir=event.data.dir==='rtl'?'rtl':'ltr';
  document.documentElement.lang=event.data.lang==='fa'?'fa':'en';
  document.documentElement.style.colorScheme=event.data.dark?'dark':'light';
  globalThis.__hambaftWorkerContext=event.data.context ?? null;
  globalThis.__hambaftWorkerBridge=(method,args)=>new Promise((resolve,reject)=>{
    const id=++seq;
    const binding=typeof args?.binding==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(args.binding) ? args.binding : undefined;
    pending.set(id,{resolve,reject,method,binding});port.postMessage({type:'call',id,method,args});
  });
  const applyTheme=data=>{
      const style=document.documentElement.style;
      if(typeof data.bg==='string') style.setProperty('--worker-bg',data.bg);
      if(typeof data.text==='string') style.setProperty('--worker-text',data.text);
      if(typeof data.border==='string') style.setProperty('--worker-border',data.border);
      if(typeof data.dark==='boolean') style.colorScheme=data.dark?'dark':'light';
      if(typeof data.bg==='string'||typeof data.text==='string'||typeof data.border==='string'||typeof data.dark==='boolean'||typeof data.contrast==='string') {
        globalThis.__hambaftWorkerTheme={...(globalThis.__hambaftWorkerTheme||{}),
          ...(typeof data.bg==='string'?{bg:data.bg}:{}),...(typeof data.text==='string'?{text:data.text}:{}),
          ...(typeof data.border==='string'?{border:data.border}:{}),...(typeof data.dark==='boolean'?{dark:data.dark}:{}),
          ...(data.contrast==='high'||data.contrast==='standard'?{contrast:data.contrast}:{})};
        dispatchEvent(new Event('hambaft:theme'));
      }
      if(typeof data.font==='string' && data.font.startsWith('data:font/')) {
        const face=new FontFace('Peyda','url('+data.font+')');
        face.load().then(font=>document.fonts.add(font)).catch(()=>{});
      }
  };
  applyTheme(event.data.theme??{dark:event.data.dark,contrast:'standard'});
  port.onmessage=({data})=>{
    if(data.type==='theme') {applyTheme(data);return;}
    if(data.type==='access') {
      globalThis.__hambaftWorkerContext={...(globalThis.__hambaftWorkerContext||{}),readOnly:!!data.readOnly};
      dispatchEvent(new Event('hambaft:access'));return;
    }
    if(data.type==='databaseChanged') {dispatchEvent(new CustomEvent('hambaft:database-changed'));return;}
    const item=pending.get(data.id);if(!item)return;
    pending.delete(data.id);
    const code=['worker_operation_uncertain','worker_conflict','worker_denied','worker_grant_required',
      'worker_rate_limited','worker_invalid_request','worker_unavailable','worker_cancelled','session_expired'].includes(data.code)
      ? data.code : 'worker_unavailable';
    if(data.error) {
      const error=new Error(code);error.code=code;error.operation=item.method;
      if(item.binding) error.binding=item.binding;
      error.stage=data.stage==='host'?'host':'runtime';
      item.reject(error);
    } else item.resolve(data.result);
  };
  port.start();
  try {
    const mount=globalThis.HambaftExtension?.default;
    if(typeof mount!=='function') throw new Error();
    Promise.resolve(mount(document.getElementById('root'),{kind:event.data.kind,...event.data.context})).catch(report);
  } catch (error) { report(error); }
  new ResizeObserver(()=>port.postMessage({type:'resize',height:document.getElementById('root').getBoundingClientRect().height}))
    .observe(document.getElementById('root'));
});
</script><script>${script}</script></body></html>`;
}

export function validWorkerCall(value: unknown): value is WorkerFrameCall & { id: number } {
  if (!value || typeof value !== 'object') return false;
  const call = value as Record<string, unknown>;

  if (call.type !== 'call' || !Number.isSafeInteger(call.id) || typeof call.method !== 'string' ||
      !['database.schema', 'database.query', 'database.get', 'database.create', 'database.update',
        'database.pageContent', 'database.pageAppend', 'database.pageUpdateBlock',
        'page.get', 'page.content', 'page.rename', 'page.updateBlock', 'page.appendBlocks', 'page.insertBlocks',
        'page.create', 'page.metadata', 'page.archive', 'page.restore',
        'row.get', 'row.update', 'navigation.open',
        'user.get', 'user.list', 'user.avatar'].includes(call.method) ||
      !call.args || typeof call.args !== 'object' || Array.isArray(call.args)) return false;
  try { return JSON.stringify(call.args).length <= 65536; } catch { return false; }
}
