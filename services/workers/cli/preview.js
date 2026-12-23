import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { cliText } from './messages.js';

const escapeScript = value => JSON.stringify(value).replaceAll('<','\\u003c');
function documentFor(bundle) {
  const script = bundle.replace(/<\/script/gi,'<\\/script');
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'">
<div id="root"></div><script>
addEventListener('message',function init(e){
 if(e.source!==parent||e.data?.type!=='init'||!e.ports[0])return;
 removeEventListener('message',init);const port=e.ports[0],pending=new Map();let seq=0;
 globalThis.__hambaftWorkerContext=e.data.context;
 const applyTheme=theme=>{globalThis.__hambaftWorkerTheme=theme;document.documentElement.style.colorScheme=theme.dark?'dark':'light';
  dispatchEvent(new Event('hambaft:theme'));};
 applyTheme(e.data.theme);
 document.documentElement.lang=e.data.lang;document.documentElement.dir=e.data.lang==='fa'?'rtl':'ltr';
 globalThis.__hambaftWorkerBridge=(method,args)=>new Promise((resolve,reject)=>{
  const id=++seq;pending.set(id,{resolve,reject});port.postMessage({id,method,args});
 });
 port.onmessage=({data})=>{if(data.type==='theme'){applyTheme(data.theme);return;}const p=pending.get(data.id);if(!p)return;pending.delete(data.id);data.error?p.reject(new Error('denied')):p.resolve(data.result)};
 try{Promise.resolve(HambaftExtension.default(document.getElementById('root'),{kind:e.data.kind,...e.data.context})).catch(()=>{});}catch{}
});</script><script>${script}</script>`;
}
export function previewHost({ call, port=8041 }) {
  const nonce = randomBytes(32).toString('base64url');
  let current;
  const server = createServer(async (req,res) => {
    const host = '127.0.0.1:' + port;
    const reply = (status,value,type='application/json') => {
      res.writeHead(status,{ 'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff',
        'referrer-policy':'no-referrer','x-frame-options':'DENY' });
      res.end(type === 'application/json' ? JSON.stringify(value) : value);
    };
    if (req.headers.host !== host) return reply(403,{});
    if (req.method === 'GET' && req.url === '/') {
      const html = `<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Hambaft</title><body><iframe id="preview" sandbox="allow-scripts" style="border:0;width:100%;height:90vh"></iframe>
<script>
const nonce=${escapeScript(nonce)};
const navigationNotice=()=>navigator.language.startsWith('fa')?${escapeScript(cliText('externalNavigationNotice','fa'))}:${escapeScript(cliText('externalNavigationNotice','en'))};
let version,channel,externalPending=false,blockedUntil=0,declines=[];
const themeMedia=['(prefers-color-scheme: dark)','(prefers-contrast: more)','(forced-colors: active)'].map(q=>matchMedia(q));
const theme=()=>({dark:themeMedia[0].matches,contrast:themeMedia[1].matches||themeMedia[2].matches?'high':'standard'});
themeMedia.forEach(m=>m.addEventListener('change',()=>channel?.postMessage({type:'theme',theme:theme()})));
async function refresh(){
 try{const r=await fetch('/state',{headers:{'x-worker-preview':nonce}});if(!r.ok)return;const s=await r.json();if(!s||s.id===version)return;
 version=s.id;channel?.close();const frame=document.getElementById('preview');
 frame.onload=()=>{const p=new MessageChannel(),port=p.port1;channel=port;port.onmessage=async({data})=>{
  if(!data||!Number.isSafeInteger(data.id)||!['database.schema','database.query','database.get','database.create','database.update',
    'page.get','page.content','page.rename','page.updateBlock','row.get','row.update','navigation.open','user.get','user.list','user.avatar'].includes(data.method))return;
  const external=data.method==='navigation.open'&&data.args?.resource==='external';
  if(external&&(externalPending||Date.now()<blockedUntil)){port.postMessage({id:data.id,result:{status:'error',error:{code:'navigation_unavailable'}}});return;}
  if(external)externalPending=true;
  try{const r=await fetch('/call',{method:'POST',headers:{'content-type':'application/json','x-worker-preview':nonce},
   body:JSON.stringify({previewId:version,method:data.method,args:data.args})});if(!r.ok)throw 0;
   let result=await r.json();
   if(external&&result.type==='external'){
    const url=new URL(result.url);if(url.protocol!=='https:'||url.username||url.password||url.href.length>2048)throw 0;
    if(confirm(navigationNotice()+'\\n'+url.href)){
     const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';document.body.appendChild(a);a.click();a.remove();result={status:'success'};
    }else{const now=Date.now();declines=[...declines.filter(t=>now-t<10000),now];if(declines.length>=3){blockedUntil=now+60000;declines=[];}
     result={status:'error',error:{code:'user_decline'}};}
   }
   port.postMessage({id:data.id,result});}catch{port.postMessage({id:data.id,error:true});}finally{if(external)externalPending=false;}
 };frame.contentWindow.postMessage({type:'init',kind:s.kind,context:s.context,theme:theme(),lang:navigator.language.startsWith('fa')?'fa':'en'},'*',[p.port2]);};frame.srcdoc=s.document;
 }catch{}
}void refresh();setInterval(refresh,2000);
</script></body></html>`;
      return reply(200,html,'text/html; charset=utf-8');
    }
    if (req.headers['x-worker-preview'] !== nonce || req.headers.origin && req.headers.origin !== 'http://' + host) return reply(403,{});
    if (req.method === 'GET' && req.url === '/state') return reply(200,current ? {
      id:current.id,kind:current.kind,context:current.context,document:documentFor(current.bundle),
    } : null);
    if (req.method !== 'POST' || req.url !== '/call') return reply(404,{});
    try {
      let size=0; const chunks=[];
      for await (const chunk of req) { if ((size+=chunk.length)>65536) throw new Error(); chunks.push(chunk); }
      const data=JSON.parse(Buffer.concat(chunks).toString());
      if (!current || data.previewId!==current.id || !['database.schema','database.query','database.get','database.create','database.update',
        'page.get','page.content','page.rename','page.updateBlock','row.get','row.update','user.get','user.list','user.avatar'].includes(data.method) &&
        !(data.method==='navigation.open' && data.args?.resource==='external'))
        throw new Error();
      return reply(200,await call('previews/' + current.id + '/call','POST',{method:data.method,args:data.args,rowId:current.rowId}));
    } catch { return reply(403,{}); }
  });
  return {
    listen:() => new Promise((resolve,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',resolve); }),
    update:(id,kind,bundle,context,rowId) => { current={id,kind,bundle,context,rowId}; },
    close:() => server.close(),
  };
}
