import { expect, test } from '@playwright/test';

for (const kind of ['block','view','page'] as const)
for (const [language,mode] of [['en','light'],['fa','dark']] as const) {
  test(`builds a ${kind} in the ${language} chat panel`, async ({page}) => {
    test.setTimeout(300000);
    const chatId=kind==='view' && language==='fa' ? 'existing-chat' : 'chat-1';
    const pkg={manifest:{name:'Habit tracker',kind:kind==='view' ? 'customView' : kind==='page' ? 'customPage' : 'customBlock',
      entry:'index.tsx',databases:kind==='view' ? {source:'read'} : {}},
      files:{'index.tsx':'export default function Block() { return null; }'}};
    const requests:Array<{path:string;body:unknown}> = [];
    let created=false;
    let runId='run-1';
    let saved:{revision:number;data:unknown} | null = null;
    let finishRun!:() => void;
    const finished=new Promise<void>(resolve => { finishRun=resolve; });
    let completed=false;

    const pageErrors:Error[]=[];
    page.on('pageerror',error => pageErrors.push(error));
    await page.addInitScript(() => {
      if (window.top === window) localStorage.setItem('token',JSON.stringify({access_token:'test-access',
        refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'test-user'}}));
    });
    await page.route('**/@vite/client*', route => route.fulfill({contentType:'text/javascript',body:`
      export const createHotContext=()=>({accept(){},dispose(){},prune(){},on(){},off(){},send(){},invalidate(){},decline(){},data:{}});
      export function updateStyle(id,css) { let s=document.querySelector('style[data-vite-dev-id="'+CSS.escape(id)+'"]');
        if (!s) { s=document.createElement('style'); s.setAttribute('data-vite-dev-id',id); document.head.append(s); } s.textContent=css; }
      export function removeStyle(id) { document.querySelector('style[data-vite-dev-id="'+CSS.escape(id)+'"]')?.remove(); }
      export const injectQuery=url=>url;
    `}));
    await page.route('**/custom-block-test-host*', route => route.fulfill({contentType:'text/html',body:`
      <!doctype html><html><head><script type="module">
      import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      </script></head><body><div id="root"></div><script type="module" src="/playwright/workers/custom-block-builder-harness.tsx"></script></body></html>`}));
    await page.route('**/agent-api/**', async route => {
      const url=new URL(route.request().url());
      const path=url.pathname.replace('/agent-api/w/test-workspace/','');
      const method=route.request().method();

      const body=route.request().postDataJSON() as {requestId?:string;data?:unknown} | null;
      requests.push({path,body});
      if (path==='runs/' + runId + '/events') {
        await finished;
        await route.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'completed',text:'Draft ready'})+'\n\n'});
        return;
      }
      if (path==='chats/' + chatId + '/component-draft') { created=true; }
      if (path==='chats/chat-1/page-draft') { created=true; runId=body!.requestId!; }
      if (path==='workers/page-drafts/test-page') {
        if (method==='PUT') saved={revision:(saved?.revision ?? 0)+1,data:body!.data};
        await route.fulfill({json:saved});
        return;
      }
      if (kind==='page' && /^runs\/[^/]+$/.test(path)) {
        await route.fulfill(created ? {json:{id:runId,status:completed ? 'completed' : 'running'}} :
          {status:404,json:{error:'not_found'}});
        return;
      }
      const result=path==='status' ? {activeChatgptId:'account'} :
        path==='models' ? [{id:'first',name:'First',isDefault:true},{id:'second',name:'Second'}] :
        path==='objects/chat' && method==='POST' ? {id:'chat-1',data:{name:'Test'}} :
        path==='chats/' + chatId + '/component-draft' || path==='chats/chat-1/page-draft' ? {id:runId,status:'running'} :
        path==='runs' ? (created ? [{id:runId,prompt:'Track habits',status:completed ? 'completed' : 'running'}] : []) :
        path==='runs/' + runId + '/page-draft' ? {package:pkg,message:'Draft ready'} :
        path==='workers/previews' && method==='POST' ? {id:'preview'} :
        path==='workers/previews/preview' ? {kind:kind==='view' ? 'customView' : 'customBlock',name:'Habit tracker',
          context:{placement:kind,target:{type:kind==='view' ? 'database' : 'page',id:kind==='view' ? 'test-db' : 'test-page'},viewer:{id:'test-user'}},
          bundle:'globalThis.HambaftExtension={default:(root)=>{root.textContent="Preview content";}}'} :
        path==='workers/definitions' && method==='POST' ? {id:'definition',version:1} :
        path==='workers/instances' ? {id:'instance'} :
        path==='workers/definitions' || path==='workers/catalog' || path==='objects/settings' || path==='objects/skill' ? [] : null;
      await route.fulfill({json:result,status:result===null ? 404 : 200});
    });
    try {
      await page.goto(`/custom-block-test-host?lang=${language}&mode=${mode}&kind=${kind}${chatId==='existing-chat' ? '&existing=1' : ''}`,
        {waitUntil:'commit'});
      const panel=page.getByTestId(kind==='page' ? 'custom-page-builder' : 'custom-block-builder');

      await expect(panel).toHaveAttribute('dir',language==='fa' ? 'rtl' : 'ltr',{timeout:180000});
      await panel.locator('chatgpt-model-selector').getByRole('button').first().click();
      await page.getByText('Second',{exact:true}).click();
      await panel.getByRole('textbox',{name:language==='fa' ? 'پیام' : 'Message'}).fill('Track habits');
      await panel.getByRole('button',{name:language==='fa' ? 'ارسال' : 'Send',exact:true}).click();
      await expect(panel.getByText(language==='fa' ? 'در حال فکر کردن…' : 'Thinking…')).toBeVisible();
      completed=true; finishRun();
      if (kind==='page') {
        await panel.getByRole('button',{name:language==='fa' ? 'پیش‌نمایش پیش‌نویس' : 'Preview draft'}).click();
        await expect(page.locator('body')).toHaveAttribute('data-preview','preview');
        expect(requests.find(request => request.path==='chats/chat-1/page-draft')?.body)
          .toMatchObject({model:'second',prompt:'Track habits'});
        expect(pageErrors).toEqual([]);
        return;
      }
      await expect(panel.frameLocator('iframe').getByText('Preview content')).toBeVisible();
      expect(requests.find(request => request.path==='chats/' + chatId + '/component-draft')?.body)
        .toMatchObject({model:'second',prompt:'Track habits',kind:kind==='view' ? 'customView' : 'customBlock'});
      if (chatId==='existing-chat') expect(requests.some(request => request.path==='objects/chat')).toBe(false);
      if (kind==='view') expect(requests.find(request => request.path==='workers/previews')?.body)
        .toMatchObject({bindings:{source:'test-db'},targetId:'test-db'});
      await panel.getByText(language==='fa' ? 'مرور و ویرایش کد تولیدشده' : 'Review and edit generated code').click();
      await panel.getByLabel(language==='fa' ? 'مرور و ویرایش کد تولیدشده' : 'Review and edit generated code').fill(
        'export default function Block() { return "Edited"; }');
      await expect(panel.frameLocator('iframe').getByText('Preview content')).toHaveCount(0);
      await panel.getByRole('button',{name:language==='fa' ? 'تازه‌سازی پیش‌نمایش' : 'Refresh preview'}).click();
      await expect(panel.frameLocator('iframe').getByText('Preview content')).toBeVisible();
      expect(requests.filter(request => request.path==='workers/previews')[1].body).toMatchObject({
        package:{files:{'index.tsx':'export default function Block() { return "Edited"; }'}},
      });
      await panel.getByRole('button',{name:language==='fa' ? 'انتشار و افزودن' : 'Publish and add'}).click();
      expect(requests.some(request => request.path==='workers/instances')).toBe(false);
      await panel.getByRole('button',{name:language==='fa' ? 'تأیید' : 'Confirm'}).click();
      await expect(page.locator('body')).toHaveAttribute('data-installed','instance');
      expect(pageErrors).toEqual([]);
    } finally { finishRun(); }
  });
}
