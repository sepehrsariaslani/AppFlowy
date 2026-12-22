// Runs only inside the network-disabled, disposable gVisor container.
import { chromium } from 'playwright';
import { createInterface } from 'node:readline';

const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const pending=new Map();
let sequence=0, browser, context, page, mode, origins=[], redactions=[], targets=new Map(), ready=false;
const origin=value=>{ try { const u=new URL(value); return u.protocol==='https:' ? u.origin : ''; } catch { return ''; } };
function request(frame) {
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error());},25000);
    pending.set(id,{resolve,reject,timer});
    send({type:'request',id,...frame});
  });
}
async function initialize(msg) {
  mode=msg.mode; origins=msg.origins;
  if (!['login','agent'].includes(mode) || !Array.isArray(origins) || !origins.includes(msg.site)) throw new Error();
  redactions=Array.isArray(msg.state?.redactions)
    ? msg.state.redactions.filter(v=>typeof v==='string' && v.length>0 && v.length<=2000).slice(0,100) : [];
  browser=await chromium.launch({headless:true,...(process.env.AGENT_BROWSER_CHROMIUM ? {executablePath:process.env.AGENT_BROWSER_CHROMIUM} : {}),args:['--disable-background-networking','--disable-sync','--disable-extensions']});
  context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'block',acceptDownloads:false,
    ...(msg.state ? {storageState:{cookies:msg.state.cookies,origins:msg.state.origins}} : {})});
  await context.route('**/*',async route=>{
    const req=route.request();
    if (!origins.includes(origin(req.url()))) { await route.abort().catch(()=>{}); return; }
    try {
      const data=req.postDataBuffer();
      const response=await request({url:req.url(),method:req.method(),headers:await req.allHeaders(),
        ...(data ? {body:data.toString('base64')} : {})});
      await route.fulfill({status:response.status,headers:response.headers,body:Buffer.from(response.body,'base64')});
    } catch { await route.abort().catch(()=>{}); }
  });
  await context.routeWebSocket('**/*',socket=>socket.close());
  page=await context.newPage();
  context.on('page',p=>{ if (p!==page) void p.close().catch(()=>{}); });
  await page.goto(msg.site,{waitUntil:'domcontentloaded',timeout:20000});
  ready=true;
}
const secretSelector='input[type=password],input[autocomplete*=password i],input[autocomplete*=cc- i],input[autocomplete=one-time-code i],input[name*=password i],input[name*=token i],input[name*=secret i],input[name*=card i]';
async function snapshot() {
  const state=await context.storageState();
  const fieldSecrets=await page.locator(secretSelector).evaluateAll(fields=>fields.map(field=>field.value).filter(Boolean));
  const secrets=[...redactions,...fieldSecrets,...state.cookies.map(c=>c.value),...state.origins.flatMap(o=>o.localStorage.map(v=>v.value))]
    .filter(v=>typeof v==='string' && v.length>0).sort((a,b)=>b.length-a.length);
  const redact=value=>{
    let text=String(value ?? '');
    for (const secret of secrets) text=text.split(secret).join('[redacted]');
    return text.replace(/(?:sk-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~-]{12,}|eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/gi,'[redacted]');
  };
  targets.clear();
  const handles=await page.locator('a,button,input:not([type=hidden]),textarea,select,[role=button]').elementHandles();
  const items=[];
  for (const handle of handles.slice(0,200)) {
    if (items.length>=100) break;
    try {
      if (!await handle.isVisible() || await handle.evaluate((el,sel)=>el.matches(sel),secretSelector)) continue;
      const label=await handle.evaluate(el=>el.getAttribute('aria-label') || el.getAttribute('placeholder') ||
        el.getAttribute('title') || (el.tagName==='INPUT' ? el.getAttribute('type') || 'input' : el.innerText) || el.tagName);
      const id=String(items.length+1);
      targets.set(id,handle); items.push({id,label:redact(label).slice(0,200)});
    } catch { /* The page may have changed. */ }
  }
  const text=await page.evaluate(sel=>{
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    const parts=[]; let length=0;
    for (let node=walker.nextNode();node && length<30000;node=walker.nextNode()) {
      const el=node.parentElement;
      if (!el || el.closest(sel+',input,textarea,select,script,style,[contenteditable=true],[hidden],[aria-hidden=true]')) continue;
      const style=getComputedStyle(el);
      if (style.visibility==='hidden' || style.display==='none' || !el.getClientRects().length) continue;
      const text=node.textContent ?? ''; parts.push(text); length+=text.length;
    }
    return parts.join(' ');
  },secretSelector);
  return {text:redact(text).slice(0,20000),targets:items};
}
async function action(msg) {
  if (!ready) throw new Error();
  if (msg.type==='frame' && mode==='login') return {frame:'data:image/png;base64,'+(await page.screenshot({type:'png'})).toString('base64')};
  if ((msg.type==='state' && mode==='login') || (msg.type==='checkpoint' && mode==='agent')) {
    const state=await context.storageState();
    state.origins=state.origins.filter(o=>origins.includes(o.origin));
    state.cookies=state.cookies.filter(c=>origins.some(o=>new URL(o).hostname===c.domain.replace(/^\./,'')));
    return {...state,redactions};
  }
  if (msg.type==='input' && mode==='login') {
    if (msg.typeOf==='click') await page.mouse.click(msg.x,msg.y);
    else if (msg.typeOf==='text') {
      if (typeof msg.text!=='string' || msg.text.length>2000 || redactions.length>=100) throw new Error();
      if (msg.text && !redactions.includes(msg.text)) redactions.push(msg.text);
      await page.keyboard.insertText(msg.text);
    }
    else if (msg.typeOf==='key') await page.keyboard.press(msg.text);
    else throw new Error();
    return {ok:true};
  }
  if (msg.type==='action' && mode==='agent') {
    if (msg.action==='open') {
      const url=new URL(msg.target || origins[0],origins[0]);
      if (!origins.includes(origin(url.href))) throw new Error();
      await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});
    } else if (msg.action!=='read') {
      const handle=targets.get(msg.target);
      if (!handle || await handle.evaluate((el,sel)=>el.matches(sel),secretSelector)) throw new Error();
      if (msg.action==='click') await handle.click({timeout:5000});
      else if (msg.action==='fill') {
        if (typeof msg.text!=='string' || msg.text.length>4000) throw new Error();
        await handle.fill(msg.text,{timeout:5000});
      } else if (msg.action==='press' && ['Enter','Tab','Escape','ArrowUp','ArrowDown'].includes(msg.text))
        await handle.press(msg.text,{timeout:5000});
      else throw new Error();
    }
    return await snapshot();
  }
  throw new Error();
}
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
let queue=Promise.resolve();
lines.on('line',line=>{
  let msg;
  try { msg=JSON.parse(line); } catch { process.exit(1); }
  if (msg.type==='network') {
    const item=pending.get(msg.id);
    if (!item) return;
    pending.delete(msg.id); clearTimeout(item.timer);
    msg.error ? item.reject(new Error()) : item.resolve(msg.result);
    return;
  }
  queue=queue.then(async()=>{
    try {
      if (msg.type==='init') { await initialize(msg); send({type:'ready'}); }
      else send({type:'result',id:msg.id,result:await action(msg)});
    } catch { send({type:'failure',id:msg.id}); }
  });
});
lines.on('close',()=>{ void browser?.close().finally(()=>process.exit()); });
