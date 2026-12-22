import { expect, test } from '@playwright/test';

for (const kind of ['block','view'] as const)
for (const [language,mode] of [['en','light'],['fa','dark']] as const) {
  test(`builds, edits and confirms a ${kind} in the ${language} panel`, async ({page}) => {
    const pkg={manifest:{name:'Habit tracker',kind:kind==='view' ? 'customView' : 'customBlock',entry:'index.tsx',databases:{}},
      files:{'index.tsx':'export default function Block() { return null; }'}};
    const requests:Array<{path:string;body:unknown}> = [];

    await page.addInitScript(() => localStorage.setItem('token',JSON.stringify({access_token:'test-access',
      refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'test-user'}})));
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
      const path=new URL(route.request().url()).pathname.replace('/agent-api/w/test-workspace/','');
      const method=route.request().method();

      requests.push({path,body:route.request().postDataJSON() as unknown});
      const result=path==='models' ? [{id:'first',name:'First',isDefault:true},{id:'second',name:'Second'}] :
        path==='worker-generation' ? pkg : path==='workers/previews' && method==='POST' ? {id:'preview'} :
        path==='workers/previews/preview' ? {kind:kind==='view' ? 'customView' : 'customBlock',name:'Habit tracker',
          context:{placement:kind,target:{type:kind==='view' ? 'database' : 'page',id:kind==='view' ? 'test-db' : 'test-page'},viewer:{id:'test-user'}},
          bundle:'globalThis.HambaftExtension={default:(root)=>{root.textContent="Preview content";}}'} :
        path==='workers/definitions' && method==='POST' ? {id:'definition',version:1} :
        path==='workers/instances' ? {id:'instance'} : path==='workers/definitions' ? [] : null;

      await route.fulfill({json:result,status:result===null ? 404 : 200});
    });
    await page.goto(`/custom-block-test-host?lang=${language}&mode=${mode}&kind=${kind}`,{waitUntil:'commit'});
    const panel=page.getByTestId('custom-block-builder');

    await expect(panel).toHaveAttribute('dir',language==='fa' ? 'rtl' : 'ltr');
    await panel.locator('chatgpt-model-selector').getByRole('button').first().click();
    await page.getByText('Second',{exact:true}).click();
    await panel.getByPlaceholder(kind==='view' ? (language==='fa' ? 'این نما چه چیزی نشان دهد و چگونه کار کند؟' : 'What should this view show and do?') : (language==='fa' ? 'چه بلوکی می‌خواهید و چگونه کار کند؟' : 'What should the block do?')).fill('Track habits');
    await panel.getByRole('button',{name:language==='fa' ? 'ساخت با هوش مصنوعی' : 'Build with AI'}).click();
    await expect(panel.frameLocator('iframe').getByText('Preview content')).toBeVisible();
    expect(requests.find(request => request.path==='worker-generation')?.body).toMatchObject({model:'second',prompt:'Track habits'});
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
  });
}
