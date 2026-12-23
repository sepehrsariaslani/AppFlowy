import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root=resolve(process.env.PLAYWRIGHT_AGENT_STUDIO_ROOT || resolve(process.cwd(),'public'));
let server:Server, base:string;
test.beforeAll(async()=>{
  server=createServer(async(req,res)=>{
    const file=resolve(root,'.'+new URL(req.url ?? '/','http://localhost').pathname);
    if (!file.startsWith(root+sep)) { res.writeHead(404).end(); return; }
    try {
      const content=await readFile(file);
      const types:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.json':'application/json'};
      res.writeHead(200,{'content-type':types[extname(file)] ?? 'application/octet-stream'}).end(content);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if (!address || typeof address==='string') throw new Error('No test port');
  base='http://127.0.0.1:'+address.port;
});
test.afterAll(async()=>{ await new Promise<void>(resolve=>server.close(()=>resolve())); });
if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
  test.use({launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args:['--no-sandbox','--disable-dev-shm-usage']}});
}

for (const language of ['fa','en'] as const) {
  test('agent studio '+language+' supports editing and navigation',async({page})=>{
    if (language==='fa') await page.setViewportSize({width:390,height:844});
    await page.addInitScript(({language})=>{
      const agent={id:'11111111-1111-4111-8111-111111111111',version:1,data:{
        name:'Research',description:'Research tasks',instructions:'Work',model:'test',skills:[],connections:[],tools:[],
        sources:[],workspaceAccess:false,approvalMode:'ask',autoSkills:false,memory:'',memoryEnabled:false,
      }};
      addEventListener('message',event=>{
        if (event.source!==window || event.origin!==location.origin) return;
        const data=event.data;
        if (data?.type==='agent-studio-ready') {
          postMessage({type:'agent-studio-init',language,mode:language==='fa' ? 'dark' : 'light'},location.origin);
        }
        if (data?.type!=='agent-studio-request') return;
        const results:Record<string,unknown>={agentList:[agent],status:{tools:[],connections:[]},skills:[],
          models:[{id:'test',name:'Test'}],teamList:[],runList:[],teamRunList:[],
          browserProfiles:{available:false,profiles:[]},navigate:true,agentSave:agent};
        postMessage({type:'agent-studio-response',id:data.id,result:results[data.operation]},location.origin);
      });
    },{language});
    await page.goto(base+'/agent-studio/index.html');
    await expect(page.locator('html')).toHaveAttribute('dir',language==='fa' ? 'rtl' : 'ltr');
    await expect(page.getByText('Research tasks')).toBeVisible();
    await page.getByRole('button',{name:language==='fa' ? 'جزئیات: Research' : 'Details: Research'}).click();
    await expect(page.getByText(language==='fa' ? 'دستورالعمل‌ها' : 'Instructions',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:language==='fa' ? 'بازگشت' : 'Back'}).click();
    await page.getByRole('button',{name:language==='fa' ? 'تیم‌ها' : 'Teams'}).click();
    await expect(page.getByText(language==='fa' ? 'حداکثر سه عضو انتخاب کنید.' : 'Choose up to three members.',{exact:false})).toBeVisible();
    await page.getByRole('button',{name:language==='fa' ? 'مرورگر' : 'Browser'}).click();
    await expect(page.getByText(language==='fa' ? 'دسترسی مرورگر به اجراگر خصوصی نیاز دارد.' :
      'Browser access requires a configured private runner.')).toBeVisible();
  });
}

for (const language of ['fa','en'] as const) {
  test('workflow canvas, validation, save and webhook in '+language,async({page})=>{
    await page.addInitScript(({language})=>{
      const agent={id:'11111111-1111-4111-8111-111111111111',version:1,data:{name:'Research',description:'',
        instructions:'Work',model:'test',skills:[],connections:[],tools:[],sources:[],workspaceAccess:false,
        approvalMode:'ask',autoSkills:false,memory:'',memoryEnabled:false}};
      let workflows:{id:string;version:number;data:unknown;hookEnabled?:boolean}[]=[];
      addEventListener('message',event=>{
        if (event.source!==window || event.origin!==location.origin) return;
        const m=event.data;
        if (m?.type==='agent-studio-ready') postMessage({type:'agent-studio-init',language,mode:language==='fa'?'dark':'light'},location.origin);
        if (m?.type!=='agent-studio-request') return;
        let result:unknown;
        switch (m.operation) {
          case 'agentList': result=[agent]; break;
          case 'status': result={tools:[],connections:[]}; break;
          case 'models': result=[{id:'test',name:'Test'}]; break;
          case 'skills': case 'workflowRunList': result=[]; break;
          case 'workflowList': result=workflows; break;
          case 'workflowSave': {
            const item={id:'22222222-2222-4222-8222-222222222222',version:1,data:m.value.data};
            workflows=[item];result=item;break;
          }
          case 'workflowHookRotate': result={token:'a'.repeat(43)};break;
        }
        postMessage({type:'agent-studio-response',id:m.id,result},location.origin);
      });
    },{language});
    const fa=language==='fa';
    await page.goto(base+'/agent-studio/index.html');
    await page.getByRole('button',{name:fa?'جریان‌های کاری':'Workflows'}).click();
    await page.getByRole('button',{name:fa?'جریان کاری جدید':'New workflow'}).click();
    await page.getByRole('textbox',{name:fa?'نام':'Name',exact:true}).fill('Test flow');
    await page.getByRole('button',{name:fa?'افزودن شرط':'Add condition'}).click();
    await page.getByRole('button',{name:fa?'ذخیره':'Save',exact:true}).click();
    await expect(page.getByText(fa?'پیش از ذخیره، اتصال‌ها و فیلدهای لازم را بررسی کنید.':'Check the connections and required fields before saving.')).toBeVisible();
    await page.getByRole('button',{name:fa?'حذف گره':'Delete node'}).click();
    await page.getByRole('button',{name:fa?'ذخیره':'Save',exact:true}).click();
    await expect(page.getByRole('heading',{name:fa?'وب‌هوک':'Webhook'})).toBeVisible();
    await page.getByRole('button',{name:fa?'ساخت کلید':'Create key'}).click();
    await expect(page.getByRole('textbox',{name:fa?'کلید وب‌هوک (فقط یک بار نمایش داده می‌شود)':'Webhook key (shown once)'})).toHaveValue('a'.repeat(43));
  });
}
