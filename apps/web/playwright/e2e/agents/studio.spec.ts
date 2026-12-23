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

for (const language of ['fa','en'] as const) {
  test('agent configuration and real test flow in '+language,async({page})=>{
    await page.addInitScript(({language})=>{
      const agent={id:'11111111-1111-4111-8111-111111111111',version:1,data:{
        name:'Research',description:'Research tasks',instructions:'Work',model:'test',skills:[],connections:[],tools:[],
        sources:[],workspaceAccess:true,allTools:false,approvalMode:'ask',autoSkills:false,memory:'',memoryEnabled:false,
      }};
      const source='33333333-3333-4333-8333-333333333333';
      const worker='worker_44444444444444444444444444444444';
      const run={id:'55555555-5555-4555-8555-555555555555',status:'approval',prompt:'Review',
        pending:{name:'update',args:{page_id:source},digest:'digest'}};
      addEventListener('message',event=>{
        if (event.source!==window || event.origin!==location.origin) return;
        const m=event.data;
        if (m?.type==='agent-studio-ready') postMessage({type:'agent-studio-init',language,mode:language==='fa'?'dark':'light'},location.origin);
        if (m?.type!=='agent-studio-request') return;
        let result:unknown;
        switch (m.operation) {
          case 'agentList': result=[agent]; break;
          case 'status': result={tools:[{name:worker,title:'Sales worker',workerId:'worker',write:false,databases:{sales:'read'}}],connections:[]}; break;
          case 'models': result=[{id:'test',name:'Test'}]; break;
          case 'skills': result=[]; break;
          case 'sourceList': result=[{id:source,name:'Sales database'}]; break;
          case 'databaseCatalog': result=[{id:source,name:'Sales database'}]; break;
          case 'agentSave':
            Object.assign(agent,{version:agent.version+1,data:m.value.data});
            Reflect.set(window,'__savedAgent',agent); result=agent; break;
          case 'runStart': Reflect.set(window,'__testRequest',m.value); result={id:run.id}; break;
          case 'runGet': result={...run}; break;
          case 'runEvents': result={events:[{seq:'1',data:{type:'delta',text:'Result'}}]}; break;
          case 'runApproval': run.status='completed'; result={ok:true}; break;
          case 'navigate': result=true; break;
        }
        postMessage({type:'agent-studio-response',id:m.id,result},location.origin);
      });
    },{language});
    const fa=language==='fa';
    const label=(en:string,translated:string)=>fa?translated:en;
    await page.goto(base+'/agent-studio/index.html');
    await page.getByRole('button',{name:label('List view','نمای فهرست')}).click();
    await page.getByRole('button',{name:label('Details: Research','جزئیات: Research')}).click();
    await page.getByRole('textbox',{name:label('Name','نام'),exact:true}).fill('Research updated');
    await page.getByRole('tab',{name:label('Tools & access','ابزارها و دسترسی')}).click();
    await page.getByRole('checkbox',{name:label('Allow workspace access','اجازه دسترسی به فضای کاری')}).uncheck();
    await page.getByRole('checkbox',{name:'Sales database'}).check();
    await page.getByRole('checkbox',{name:'Sales worker'}).check();
    await expect(page.getByText(label('Select an allowed database for each worker binding before saving.',
      'پیش از ذخیره، برای هر اتصال ورکر یک پایگاه داده مجاز انتخاب کنید.'))).toBeVisible();
    await expect(page.getByRole('button',{name:label('Save','ذخیره'),exact:true})).toBeDisabled();
    await page.getByRole('textbox',{name:label('Database binding','پایگاه داده متصل')+' · sales · '+label('Read only','فقط خواندن')})
      .fill('33333333-3333-4333-8333-333333333333');
    await page.getByRole('tab',{name:label('Knowledge','دانش')}).click();
    await page.getByRole('checkbox',{name:label('Use saved memory','استفاده از حافظه ذخیره‌شده')}).check();
    await page.getByRole('textbox',{name:label('Memory','حافظه')}).fill('Approved context');
    await page.getByRole('tab',{name:label('Parameters','پارامترها')}).click();
    await expect(page.getByRole('textbox',{name:label('Name','نام'),exact:true})).toHaveValue('Research updated');
    await page.getByRole('button',{name:label('Test agent','آزمایش ایجنت')}).click();
    await expect(page.getByText(label('Save your changes before testing.','پیش از آزمایش، تغییرات را ذخیره کنید.'))).toBeVisible();
    await page.getByRole('button',{name:label('Save','ذخیره'),exact:true}).click();
    await expect(page.getByText(label('Saved','ذخیره‌شده'),{exact:true})).toBeVisible();
    const saved=await page.evaluate(()=>Reflect.get(window,'__savedAgent'));
    expect(saved.data).toMatchObject({name:'Research updated',workspaceAccess:false,allTools:false,
      sources:['33333333-3333-4333-8333-333333333333'],memory:'Approved context',
      workerBindings:{worker_44444444444444444444444444444444:{sales:'33333333-3333-4333-8333-333333333333'}}});
    await page.getByRole('textbox',{name:label('Enter a task for this agent','کاری برای این ایجنت بنویسید')}).fill('Review');
    await page.getByRole('button',{name:label('Run test','اجرای آزمایش')}).click();
    await page.getByRole('button',{name:label('Approve','تأیید')}).click();
    await expect(page.getByText(label('Completed','تکمیل‌شده'),{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>Reflect.get(window,'__testRequest'))).toMatchObject({agentId:'11111111-1111-4111-8111-111111111111',prompt:'Review'});
  });
}
