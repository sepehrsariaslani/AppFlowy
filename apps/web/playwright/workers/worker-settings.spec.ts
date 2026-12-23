import { expect, test, type Page } from '@playwright/test';

const workerId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const toolId = '33333333-3333-4333-8333-333333333333';
const webhookId = '44444444-4444-4444-8444-444444444444';
const syncId = '55555555-5555-4555-8555-555555555555';
const databaseId = '66666666-6666-4666-8666-666666666666';
const deliveryId = '88888888-8888-4888-8888-888888888888';
const jobId = '99999999-9999-4999-8999-999999999999';

async function openSettings(page: Page, language: 'fa'|'en', mode: 'light'|'dark', sharing?:'owner'|'connect',legacySecrets=false,customOAuth=false,definitionFailure=false,rateLimited=false,managedFixture=false,typeChangeFixture=false,removalFixture=false,shell=false,typeDataFixture:false|'url'|'number'|'checkbox'|'date'|'select'|'multi_select'=false,publishFixture=false,publicationFailure=false,restoreFailure=false,conversionSource?:'number'|'checkbox'|'url') {
  const projectRequests:Array<{path:string;body:unknown}> = [];
  const workerRestoreRequests:Array<unknown> = [];
  let workerVersion=2, failWorkerRestore=restoreFailure;
  const publishRequests:Array<{method:string;body:unknown}> = [];
  let publishCredential:{id:string;name:string;created_at:string;expires_at:string;revoked_at:string|null}|undefined;
  const syncRequests:Array<{path:string;body:unknown}> = [];
  const sharingRequests:Array<{path:string;body:unknown}> = [];
  const secretRequests:Array<{path:string;method:string;body:unknown}> = [];
  const oauthRequests:Array<{path:string;body:unknown}> = [];
  const managedRequests:Array<{path:string;body:unknown}> = [];
  let failOlderPublication=publicationFailure;
  let failProjectRestore=restoreFailure, fixtureProjectVersion=publishFixture ? 2 : 1;
  const managedCapability={kind:'sync',entry:'sync.ts',databases:{source:'write'},
    sync:{binding:'source',mode:'incremental'},managedDatabases:{source:{type:'managed',initialTitle:'Contacts',
      primaryKeyProperty:'ID',schema:{properties:{Name:{type:'title'},ID:{type:'text'},Status:{type:typeDataFixture || 'checkbox',
        ...(['select','multi_select'].includes(typeDataFixture || '') ? {options:[{name:'Open',color:'Blue'}]} : {})}}}}}};
  let managedRows:Array<Record<string,unknown>>=typeChangeFixture || removalFixture || typeDataFixture ? [{binding:'source',database_id:databaseId,
    view_id:workerId,status:'ready',controlled:true,properties:{Name:'title',ID:'key',Status:'status',...(removalFixture ? {Note:'note'} : {})},
    declaration:{...managedCapability.managedDatabases.source,schema:{properties:{Name:{type:'title'},ID:{type:'text'},Status:{type:conversionSource || (typeChangeFixture || typeDataFixture ? 'text' : 'checkbox')},
      ...(removalFixture ? {Note:{type:'text'}} : {})}}}}] : [];
  let connected=false, backedUpRows=0;
  const memberId='77777777-7777-4777-8777-777777777777';
  let grants:unknown[]=[], shareRevision=0;
  let customVerification=false, verificationEnabled=true, verificationBlocked=true;
  let signingRequired=false, secretSaved=false;
  let created: {name:string;kind:string}|undefined;
  let failDefinition = definitionFailure;
  const secretNames=new Map<string,string[]>(), migrated=new Set<string>();
  let project: { manifest:unknown;files:unknown } | undefined=managedFixture ? {
    manifest:{schemaVersion:2,name:'CRM',capabilities:{sync:managedCapability}},files:{'sync.ts':'export default () => null;'},
  } : undefined;
  const capabilities = managedFixture ? {sync:{id:syncId,version:1,kind:'sync'}}
    : { tool:{id:toolId,version:1,kind:'tool'},webhook:{id:webhookId,version:1,kind:'webhook'} };
  await page.addInitScript(() => {
    localStorage.setItem('token', JSON.stringify({
      access_token:'test-access', refresh_token:'test-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user:{ id:'test-user' },
    }));
  });
  // Keep the isolated fixture stable while the Vite server watches source files.
  await page.route('**/@vite/client*', route => route.fulfill({
    contentType:'text/javascript', body:`
      export const createHotContext = () => ({ accept() {}, dispose() {}, prune() {}, on() {}, off() {},
        send() {}, invalidate() {}, decline() {}, data: {} });
      export function updateStyle(id, css) {
        let style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
        if (!style) { style = document.createElement('style'); style.setAttribute('data-vite-dev-id', id); document.head.append(style); }
        style.textContent = css;
      }
      export function removeStyle(id) {
        document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]')?.remove();
      }
      export const injectQuery = url => url;
    `,
  }));
  await page.route('**/worker-settings-test-host*', route => route.fulfill({
    contentType:'text/html',
    body:`<!doctype html><html><head><script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      </script></head>
      <body id="body"><div id="root"></div><script type="module" src="/playwright/workers/worker-settings-harness.tsx"></script></body></html>`,
  }));
  if (process.env.WORKER_STUDIO_DEV_URL) await page.route('**/worker-studio/**',async route=>{
    const url=new URL(route.request().url());
    const response=await route.fetch({url:process.env.WORKER_STUDIO_DEV_URL+url.pathname+url.search});
    await route.fulfill({response});
  });
  await page.route('**/agent-api/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/').slice(4).join('/');
    if (failOlderPublication && path==='workers/definitions/'+workerId+'/publications' && url.searchParams.has('before')) {
      failOlderPublication=false;
      await route.fulfill({status:503,json:{error:'unavailable'}});
      return;
    }
    let body: unknown = [];
    if (path === 'workers/catalog') body=[{id:databaseId,name:'Contacts'}];
    if (path === 'workers/definitions' && route.request().method() === 'GET') body = [
      { id:workerId, name:'Alpha', kind:'tool', current_version:workerVersion, can_manage:sharing!=='connect', shared:false, source_shared:false,
        is_owner:sharing!=='connect',can_read_source:sharing!=='connect' },
      ...(created ? [{id:syncId,name:created.name,kind:created.kind,current_version:1,can_manage:true,is_owner:true}] : []),
      ...(managedFixture ? [{id:syncId,name:'CRM · sync',kind:'sync',current_version:1,can_manage:true,is_owner:true,
        can_read_source:true,project_id:projectId,project_name:'CRM',project_version:1,
        has_controlled_databases:managedRows.some(row=>row.controlled),manifest:managedCapability}] : []),
    ];
    if (path === 'workers/definitions/' + workerId + '/publications') body = url.searchParams.has('before')
      ? {events:[{id:'1',actor_id:workerId,action:'publish',version:2,previous_version:1,
        digest:'b'.repeat(64),created_at:'2026-12-21T00:00:00Z'}],nextCursor:null}
      : {events:[{id:'2',actor_id:workerId,action:'restore',version:1,previous_version:2,
        digest:'a'.repeat(64),created_at:'2026-12-22T00:00:00Z'}],nextCursor:'2'};
    if (managedFixture && path.startsWith('workers/managed/'+syncId+'/')) {
      const action=path.split('/').at(-1);
      if (action==='status') body=managedRows;
      else {
        const input=route.request().postDataJSON() as Record<string,unknown>;
        managedRequests.push({path,body:input});
        if (action==='provision') {
          managedRows=[{binding:'source',database_id:databaseId,view_id:workerId,status:'unconfigured',controlled:true}];
          body={database_id:databaseId,view_id:workerId,status:'unconfigured'};
        } else if (action==='plan') body={revision:'a'.repeat(64),planHash:'b'.repeat(64),
          additions:typeChangeFixture || removalFixture || typeDataFixture ? [] : [{property:'Name'}],renames:[],
          typeChanges:input.typeChanges && Object.keys(input.typeChanges).length ?
            [{property:'Status',from:conversionSource || 'text',to:typeDataFixture || 'checkbox',alreadyApplied:false,
              ...(input.backupTypeData ? {dataRows:2} : {})}] : [],
          removals:input.removeFields && Object.keys(input.removeFields).length ?
            [{property:'Note',...(input.backupFieldData ? {dataRows:2,dataRevision:'c'.repeat(64)} : {})}] : [],
          optionUpdates:[],conflicts:[],fields:[]};
        else if (action==='migrate') {
          backedUpRows=input.backupFieldData ? 2 : 0;
          managedRows=[{...managedRows[0],status:'ready',declaration:managedCapability.managedDatabases.source,
            properties:{Name:'title',ID:'key',...(typeDataFixture ? {Status:'status'} : {})},...(removalFixture ? {backups:[{id:jobId,property:'Note',field_type:'text',status:'deleted'}]} : {}),
            ...(typeDataFixture ? {backups:[{id:jobId,property:'Status',field_type:'text',status:'converted'}]} : {})}]; body={status:'ready'};
        } else if (action==='restore-plan') {
          body={backupId:jobId,property:'Note',revision:'a'.repeat(64),planHash:'b'.repeat(64),
            ...(backedUpRows ? {dataRows:backedUpRows} : {}),...(typeDataFixture ? {kind:'type_change',dataRows:2,property:'Status'} : {})};
        } else if (action==='restore') {
          managedRows=[{...managedRows[0],backups:[]}];body={status:'restored'};
        } else if (action==='detach') {
          managedRows=[{...managedRows[0],status:'detached',controlled:true}]; body={status:'detached'};
        } else body={ok:true};
      }
    }
    if (path === 'workers/definitions/' + workerId + '/members') {
      if (route.request().method()==='POST') {
        const input=route.request().postDataJSON() as {grants:unknown[]};
        sharingRequests.push({path,body:input}); grants=input.grants; shareRevision++;
        body={revision:shareRevision};
      } else body={revision:shareRevision,grants,members:[{id:memberId,name:'Bob',owner:false}]};
    }
    if (path === 'workers/run/' + workerId) {
      if (rateLimited) return route.fulfill({status:429,json:{error:'worker_rate_limited',retryAfterSeconds:42}});
      sharingRequests.push({path,body:route.request().postDataJSON()}); body={result:'ok'};
    }
    if (path === 'workers/definitions' && route.request().method() === 'POST') {
      const input=route.request().postDataJSON() as {manifest?:{name:string;kind:string;webhook?:{verify?:unknown;signature?:unknown}}};
      if (input.manifest) created={name:input.manifest.name,kind:input.manifest.kind};
      customVerification=Boolean(input.manifest?.webhook?.verify);
      signingRequired=Boolean(input.manifest?.webhook?.signature);
      syncRequests.push({path,body:input}); body={id:syncId,version:1};
    }
    if (path==='workers/jobs' && route.request().method()==='POST') {
      if (signingRequired && !secretSaved) return route.fulfill({status:409,json:{error:'webhook_secret_missing'}});
      syncRequests.push({path,body:route.request().postDataJSON()});
      body={id:jobId,hookUrl:'https://example.test/agent-api/worker-hooks/'+jobId+'/private'};
    }
    if (path.startsWith('workers/secret-scopes/')) {
      const parts=path.split('/'), scope=parts.slice(0,4).join('/'), name=parts[4];
      const method=route.request().method();
      if (method!=='GET') secretRequests.push({path,method,body:route.request().postDataJSON()});
      if (!name && method==='GET') body={mode:legacySecrets && !migrated.has(scope) ? 'legacy' : 'scoped',
        names:secretNames.get(scope) ?? []};
      else if (name==='migrate' && method==='POST') { migrated.add(scope); body={ok:true}; }
      else if (name && method==='PUT') {
        secretSaved=true; secretNames.set(scope,[...new Set([...(secretNames.get(scope) ?? []),name])]);
        syncRequests.push({path,body:route.request().postDataJSON()}); body={ok:true};
      } else if (name && method==='DELETE') {
        secretNames.set(scope,(secretNames.get(scope) ?? []).filter(item=>item!==name)); body={ok:true};
      }
    }
    if (path==='workers/webhook-deliveries/'+jobId)
      body=[{id:deliveryId,status:'uncertain',attempts:1,created_at:'2026-12-22T00:00:00Z'}];
    if (path==='workers/webhook-deliveries/'+jobId+'/verification') {
      if (!customVerification) return route.fulfill({status:409,json:{error:'worker_conflict'}});
      if (route.request().method()==='POST') {
        const input=route.request().postDataJSON() as {enabled:boolean};
        syncRequests.push({path,body:input}); verificationEnabled=input.enabled; verificationBlocked=false;
      }
      body={enabled:verificationEnabled,failures:verificationBlocked ? 5 : 0,blocked:verificationBlocked};
    }
    if (path==='workers/webhook-deliveries/'+jobId+'/'+deliveryId+'/retry') {
      syncRequests.push({path,body:route.request().postDataJSON()}); body={ok:true};
    }
    if (path.startsWith('workers/sync/' + syncId + '/')) {
      if (path.endsWith('/cycles')) body=[{binding:'source',database_id:databaseId,phase:'pages',pages:'2',version:'1',updated_at:'2026-12-22T00:00:00Z'}];
      else { syncRequests.push({path,body:route.request().postDataJSON()}); body={ok:true}; }
    }
    if (path === 'workers/definitions/' + workerId + '/rollback') {
      const input=route.request().postDataJSON() as {version:number};

      workerRestoreRequests.push(input);
      if (failWorkerRestore) {
        failWorkerRestore=false;
        return route.fulfill({status:503,json:{error:'unavailable'}});
      }
      workerVersion=input.version; body={id:workerId,version:workerVersion};
    }
    if (path === 'workers/definitions/' + workerId) {
      if (route.request().method()==='GET' && failDefinition) {
        failDefinition=false;
        return route.fulfill({status:503,json:{error:'unavailable'}});
      }
      if (route.request().method()==='PUT') {
        oauthRequests.push({path,body:route.request().postDataJSON()}); body={id:workerId,version:3};
      } else body = {
        version:workerVersion, canManage:true, manifest:{ name:workerVersion===1 ? 'Restored Alpha' : 'Alpha', kind:'tool', entry:'index.ts', databases:{}, secrets:[],
          origins:customOAuth ? ['https://api.example.com'] : [], oauth:customOAuth ? ['example'] : [],
          ...(customOAuth ? {oauthProviders:{example:{authorizationUrl:'https://identity.example.com/authorize',
            tokenUrl:'https://identity.example.com/token',clientIdSecret:'CLIENT_ID',clientSecret:'CLIENT_SECRET',
            scopes:['read'],resourceOrigins:['https://api.example.com']}}} : {}) },
        files:{ 'index.ts':'export default async function run() { return 1; }' },
      };
    }
    if (/^workers\/definitions\/[^/]+\/secret-access\/[0-9]+$/.test(path))
      body={revision:'test-revision',names:[],members:[],grants:[]};
    if (managedFixture && path==='workers/definitions/'+syncId)
      body={id:syncId,version:1,canManage:true,projectId,manifest:managedCapability,files:{'sync.ts':'export default () => null;'}};
    if (path==='workers/oauth/connections') body=connected ? ['example'] : [];
    if (path==='workers/oauth/connect/example') {
      oauthRequests.push({path,body:route.request().postDataJSON()});
      body={url:'https://identity.example.com/authorize?state=test'};
    }
    if (path==='workers/oauth/disconnect/example') {
      oauthRequests.push({path,body:route.request().postDataJSON()}); connected=false; body={ok:true};
    }
    if (path === 'workers/workspace-admin/access') body = { allowed:true };
    if (path === 'workers/creation-access') body = { canCreate:true };
    if (path === 'workers/projects' && route.request().method() === 'POST') {
      const input = route.request().postDataJSON() as { manifest:unknown;files:unknown };
      project = { manifest:input.manifest,files:input.files };
      projectRequests.push({path,body:input});
      body = { id:projectId,version:1,capabilities };
    } else if (path === 'workers/projects') {
      body = project ? [{id:projectId,name:'CRM',current_version:fixtureProjectVersion,is_owner:true,can_manage:publishFixture}] : [];
    }
    if (publishFixture && path.startsWith('workers/projects/'+projectId+'/publish-credentials')) {
      const method=route.request().method();
      const input=method==='GET' ? null : route.request().postDataJSON();

      publishRequests.push({method,body:input});
      if (method==='POST') {
        publishCredential={id:jobId,name:input.name,created_at:'2026-12-22T00:00:00Z',
          expires_at:'2099-01-01T00:00:00Z',revoked_at:null};
        body={credential:publishCredential,token:'hbf_ci_'+'a'.repeat(43)};
      } else if (method==='DELETE') {
        if (publishCredential) publishCredential.revoked_at='2026-12-22T00:00:00Z';
        body={revoked:true};
      } else {
        const event=(version:number,digest:string)=>({credential_id:null,actor_id:workerId,channel:'session',version,
          digest:digest.repeat(64),created_at:'2026-12-22T00:00:00Z',
          action:version===1 ? null : version===2 ? 'publish' : 'restore',restored_from_version:version>2 ? 1 : null});
        const older=url.searchParams.has('before');

        body={credentials:publishCredential ? [publishCredential] : [],
          events:older ? [event(1,'b')] : [...(fixtureProjectVersion>2 ? [event(fixtureProjectVersion,'c')] : []),event(2,'a')],
          nextCursor:older ? null : '2'};
      }
    }
    if (path==='workers/projects/'+projectId+'/restore') {
      const input=route.request().postDataJSON() as Record<string,unknown>;

      projectRequests.push({path,body:input});
      if (failProjectRestore) {
        failProjectRestore=false;
        return route.fulfill({status:503,json:{error:'unavailable'}});
      }
      fixtureProjectVersion++;
      project={manifest:{schemaVersion:2,name:'Restored CRM',capabilities:{sync:managedCapability}},
        files:{'sync.ts':'export default () => null;'}};
      body={id:projectId,version:fixtureProjectVersion,capabilities};
    }
    if (path === 'workers/projects/' + projectId && project)
      body = { id:projectId,version:fixtureProjectVersion,currentVersion:fixtureProjectVersion,capabilities,...project };
    if (path === 'workers/run/' + webhookId) {
      projectRequests.push({path,body:route.request().postDataJSON()});
      body = { result:'ok' };
    }
    if (path === 'status') body = { activeChatgptId:null, connections:[] };
    if (path === 'models') body = [{ id:'model', name:'Model' }];
    if (path === 'workers/workspace-admin') body = {
      enabled:true, definitions:[], runs:[], jobs:{ enabled:0, paused:0 },
    };
    if (path === 'workers/workspace-admin/jobs') body = { jobs:[], next:null };
    if (path === 'workers/workspace-admin/creation-access') body = { restricted:false, revision:0, userIds:[], members:[] };
    await route.fulfill({ json:body });
  });
  await page.goto('/worker-settings-test-host?lang=' + language + '&mode=' + mode + (shell ? '&shell=1' : ''),{waitUntil:'commit'});
  // Retry an empty live preview host once before testing the settings UI.
  if (!shell) {
    try {
      await page.locator('#root > *').first().waitFor({state:'attached',timeout:30000});
    } catch {
      await page.reload({waitUntil:'commit'});
      await page.locator('#root > *').first().waitFor({state:'attached',timeout:60000});
    }
  }
    return { projectRequests,workerRestoreRequests,publishRequests,syncRequests,sharingRequests,secretRequests,oauthRequests,managedRequests,
    completeOAuth:()=>{connected=true;} };
}

for (const scenario of [
  {language:'en' as const, mode:'light' as const, width:1280, height:800, menu:'Workers', settings:'Settings for Alpha', back:'Back to workers'},
  {language:'fa' as const, mode:'dark' as const, width:390, height:800, menu:'ورکرها', settings:'تنظیمات Alpha', back:'بازگشت به ورکرها'},
]) test('opens a full settings page for a worker in ' + scenario.language, async ({page}, testInfo)=>{
  test.setTimeout(300000);

  await page.setViewportSize({width:scenario.width,height:scenario.height});
  await openSettings(page,scenario.language,scenario.mode,undefined,false,false,false,false,false,false,false,true);
  await page.getByTestId('settings-menu-workers').click({timeout:180000});
  await expect(page.locator('html')).toHaveAttribute('dir',scenario.language==='fa' ? 'rtl' : 'ltr');
  await page.getByRole('button',{name:scenario.settings}).click({timeout:60000});

  const dialog=page.getByTestId('settings-dialog');

  await expect(dialog).toHaveClass(/!h-\[100dvh\]/);
  await expect(page.getByTestId('settings-menu-workers')).toBeHidden();

  const bounds=await dialog.boundingBox();

  expect(bounds?.width).toBeGreaterThanOrEqual(scenario.width-1);
  expect(bounds?.height).toBeGreaterThanOrEqual(scenario.height-1);

  const frame=page.frameLocator('iframe:visible');

  await expect(frame.getByRole('textbox',{name:scenario.language==='fa' ? 'نام ورکر' : 'Worker name'}))
    .toHaveValue('Alpha',{timeout:60000});
  await expect(frame.getByRole('heading',{name:scenario.language==='fa' ? 'اجرا و کارها' : 'Execution and jobs'})).toBeAttached();
  await page.screenshot({path:testInfo.outputPath('worker-full-page-' + scenario.language + '.png')});
  await page.getByRole('button',{name:scenario.back}).click();
  if (scenario.width>768) await expect(page.getByTestId('settings-menu-workers')).toBeVisible();
  else await expect(page.getByRole('button',{name:'تنظیمات',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:scenario.settings})).toBeFocused();
});

test('retries a failed worker load without exposing an empty editor', async ({page}) => {
  await openSettings(page,'en','light',undefined,false,false,true);
  await page.getByRole('button',{name:'Settings for Alpha'}).click({timeout:60000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await expect(frame.getByRole('button',{name:'Retry'})).toBeVisible({timeout:60000});
  await expect(frame.getByRole('button',{name:'Publish'})).toHaveCount(0);
  await frame.getByRole('button',{name:'Retry'}).click();
  await expect(frame.getByRole('textbox',{name:'Worker name'})).toHaveValue('Alpha',{timeout:60000});
});

test('shows the Persian rate limit and retry time in worker settings', async ({page}) => {
  await openSettings(page,'fa','dark',undefined,false,false,false,true);
  await page.getByRole('button',{name:/تنظیمات.*Alpha/}).click({timeout:60000});
  const frame=page.frameLocator('iframe[title="استودیوی ورکر"]:visible');
  await frame.getByRole('link',{name:'اجرا و کارها'}).click({timeout:60000});
  await frame.getByRole('button',{name:'اجرا',exact:true}).click({timeout:60000});
  await expect(frame.getByText(/به سقف نرخ ورکرهای فضای کاری رسیدید/).first()).toBeVisible();
  await expect(frame.getByText(/زمان تلاش مجدد \(ثانیه\) ۴۲/).first()).toBeVisible();
});

test('configures and connects a custom OAuth provider in worker settings',async ({page})=>{
  test.setTimeout(180_000);
  const {oauthRequests,completeOAuth}=await openSettings(page,'en','light',undefined,false,true);
  await page.getByRole('button',{name:'Settings for Alpha'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('button',{name:'OAuth',exact:true}).click();
  await expect(frame.getByRole('heading',{name:'Custom OAuth providers'})).toBeVisible({timeout:120000});
  await frame.getByRole('button',{name:'Edit',exact:true}).click();
  await frame.getByRole('textbox',{name:'HTTPS token URL'}).fill('https://identity.example.com/new-token');
  await frame.getByRole('button',{name:'Add parameter'}).click();
  await frame.getByRole('textbox',{name:'Name',exact:true}).last().fill('prompt');
  await frame.getByRole('textbox',{name:'Parameter value'}).fill('consent');
  await frame.getByRole('button',{name:'Save setting'}).click();
  await frame.getByRole('link',{name:'Connections'}).click();
  await frame.getByRole('combobox',{name:'Provider name'}).click();
  await frame.getByRole('option',{name:'example'}).click();
  await expect(frame.getByRole('button',{name:'Connect account'})).toBeDisabled();
  await frame.getByRole('link',{name:'Settings'}).click();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>oauthRequests.length).toBe(1);
  expect(oauthRequests[0].body).toMatchObject({manifest:{oauthProviders:{example:{
    tokenUrl:'https://identity.example.com/new-token',clientIdSecret:'CLIENT_ID',authorizationParams:{prompt:'consent'},
  }}}});
  await frame.getByRole('link',{name:'Connections'}).click();
  await frame.getByRole('combobox',{name:'Provider name'}).click();
  await frame.getByRole('option',{name:'example'}).click();
  await frame.getByRole('button',{name:'Connect account'}).click();
  await expect(frame.getByRole('link',{name:'Continue'})).toHaveAttribute('href',/identity\.example\.com/);
  expect(oauthRequests[1]).toMatchObject({path:'workers/oauth/connect/example',body:{workerId}});
  completeOAuth();
  await page.evaluate(()=>{
    const channel=new BroadcastChannel('hambaft-worker-oauth');
    channel.postMessage({type:'worker-oauth-complete',ok:true}); channel.close();
  });
  await expect(frame.getByRole('button',{name:'Disconnect'})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Disconnect'}).click();
  await expect.poll(()=>oauthRequests.length).toBe(3);
  expect(oauthRequests[2]).toMatchObject({path:'workers/oauth/disconnect/example',body:{workerId}});
});

test('moves legacy secrets and manages scoped values inside settings',async ({page})=>{
  test.setTimeout(180_000);
  const {secretRequests}=await openSettings(page,'en','light',undefined,true);
  await page.getByRole('button',{name:'Settings for Alpha'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('link',{name:'Connections'}).click();
  await expect(frame.getByText('This worker uses personal secrets.',{exact:false})).toBeVisible();
  await frame.getByRole('button',{name:'Move secrets to this scope'}).click();
  await frame.getByRole('alertdialog').getByRole('button',{name:'Move secrets to this scope'}).click();
  await frame.getByLabel('Secret name').fill('apiKey');
  await frame.getByLabel('Secret value').fill('private value');
  await frame.getByRole('button',{name:'Save secret'}).click();
  await expect(frame.getByText('Secret settings updated.')).toBeVisible();
  await expect(frame.getByText('private value')).toHaveCount(0);
  await frame.getByRole('button',{name:'Delete secret'}).click();
  await frame.getByRole('alertdialog').getByRole('button',{name:'Delete secret'}).click();
  await expect.poll(()=>secretRequests.length).toBe(3);
  expect(secretRequests.map(item=>[item.method,item.path])).toEqual([
    ['POST','workers/secret-scopes/worker/'+workerId+'/migrate'],
    ['PUT','workers/secret-scopes/worker/'+workerId+'/apiKey'],
    ['DELETE','workers/secret-scopes/worker/'+workerId+'/apiKey'],
  ]);
});

test('worker editing and workspace controls stay inside settings', async ({ page }, testInfo) => {
  await openSettings(page, 'en', 'light');
  await page.getByRole('button', { name:'Settings for Alpha' }).click({ timeout:60000 });
  const frame = page.frameLocator('iframe[title="Worker Studio"]:visible');
  await expect(frame.getByRole('link', { name:'Settings' })).toBeVisible({ timeout:60000 });
  await expect(page.getByRole('heading',{name:'Settings for Alpha'})).toBeVisible();
  await expect(frame.getByRole('textbox', { name:'Worker name' })).toHaveValue('Alpha', { timeout:60000 });
  await expect(frame.getByRole('textbox', { name:'Worker package (JSON)' })).toHaveCount(0);
  await page.screenshot({ path:testInfo.outputPath('worker-settings-desktop.png') });
  await frame.getByRole('textbox', { name:'Worker name' }).fill('Updated Alpha');
  await expect(frame.getByRole('button',{name:'Edit full JSON'})).toHaveCount(0);
  await expect(frame.getByRole('button',{name:'Show code'})).toHaveCount(0);
  await frame.getByRole('link', { name:'Execution and jobs' }).click();
  await expect(frame.getByRole('button', { name:'Run', exact:true })).toBeVisible();
  await frame.getByRole('link', { name:'Connections' }).click();
  await expect(frame.getByRole('heading', { name:'OAuth connections' })).toBeVisible();
  await page.getByRole('button', { name:'Back to workers' }).click();
  await page.getByRole('button', { name:'Workspace controls' }).click();
  await expect(page.frameLocator('iframe[title="Worker Studio"]:visible').getByRole('heading', { name:'Workspace worker administration' }))
    .toBeVisible();
  await page.getByRole('button',{name:'Back to workers'}).click();
  await page.getByRole('button',{name:'Settings for Alpha'}).click();
  await expect(frame.getByRole('link', { name:'Connections' })).toHaveAttribute('aria-current', 'location');
  await frame.getByRole('link', { name:'Settings' }).click();
  await expect(frame.getByRole('textbox', { name:'Worker name' })).toHaveValue('Updated Alpha');
  expect(page.context().pages()).toHaveLength(1);
});

test('Persian settings and studio fit a narrow dark screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width:390, height:800 });
  await openSettings(page, 'fa', 'dark');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name:'ساخت ورکر' }).click({ timeout:60000 });
  const frame = page.frameLocator('iframe[title="استودیوی ورکر"]');
  await expect(frame.getByRole('link', { name:'تنظیمات', exact:true })).toBeVisible({ timeout:60000 });
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
  const size = await page.locator('iframe[title="استودیوی ورکر"]').boundingBox();
  expect(size?.width).toBeGreaterThan(350);
  expect(size?.height).toBeGreaterThan(400);
  await frame.getByRole('link', { name:'اجرا و کارها' }).click();
  await expect(frame.getByRole('button', { name:'کارها', exact:true })).toBeVisible();
  await page.screenshot({ path:testInfo.outputPath('worker-settings-persian-dark.png') });
});

test('publishes a project and runs the selected named capability', async ({ page }) => {
  const { projectRequests } = await openSettings(page,'en','light');
  await page.getByRole('button', {name:'Create worker'}).click({timeout:60000});
  const frame = page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('combobox', {name:'Component'}).click();
  await frame.getByRole('option', {name:'New worker project'}).click();
  await frame.getByRole('textbox', {name:'Worker name'}).fill('CRM');
  await expect(frame.getByRole('combobox', {name:'Capability'})).toBeVisible();
  await expect(frame.getByRole('button', {name:'Hide capability settings'})).toBeVisible();
  await frame.getByRole('button',{name:'Database',exact:true}).click();
  await frame.getByRole('textbox', {name:'Binding name'}).fill('contacts');
  await frame.getByRole('button', {name:'Add',exact:true}).first().click();
  await frame.getByRole('checkbox',{name:'Make this worker available as an agent tool'}).check();
  await frame.getByRole('textbox',{name:'Tool title'}).fill('Find contacts');
  await frame.getByRole('textbox',{name:'When should the agent use this tool?'}).fill('Search contacts');
  await frame.getByRole('checkbox',{name:'Read-only tool'}).check();
  await frame.getByRole('button', {name:'Hide capability settings'}).click();
  await frame.getByRole('button', {name:'Publish version'}).click();
  await expect.poll(() => projectRequests.length).toBe(1);
  expect(projectRequests[0].body).toMatchObject({manifest:{schemaVersion:2,name:'CRM',
    capabilities:{tool:{kind:'tool',databases:{contacts:'read'},tool:{title:'Find contacts',readOnlyHint:true}},webhook:{kind:'webhook'}}}});
  await frame.getByRole('combobox', {name:'Capability'}).click();
  await frame.getByRole('option', {name:'webhook'}).click();
  await frame.getByRole('link', {name:'Execution and jobs'}).click();
  await frame.getByRole('button', {name:'Run',exact:true}).click();
  await expect.poll(() => projectRequests.length).toBe(2);
  expect(projectRequests[1]).toMatchObject({path:'workers/run/' + webhookId,body:{version:1}});
});

test('renames, retires and reactivates a published project capability',async({page})=>{
  test.setTimeout(300000);
  const updates:Record<string,unknown>[]=[];
  await openSettings(page,'en','light');
  await page.route('**/agent-api/**/workers/projects/'+projectId,async route=>{
    if (route.request().method()!=='PUT') return route.fallback();
    const body=route.request().postDataJSON() as Record<string,unknown>;
    updates.push(body);
    const version=updates.length+1;
    const capabilities=version===2
      ? {search:{id:toolId,version:2,kind:'tool'},webhook:{id:webhookId,version:2,kind:'webhook'}}
      : version===3 ? {search:{id:toolId,version:3,kind:'tool'}}
      : {search:{id:toolId,version:4,kind:'tool'},webhook:{id:webhookId,version:3,kind:'webhook'}};
    await route.fulfill({json:{id:projectId,version,capabilities}});
  });
  await page.route('**/agent-api/**/workers/definitions/'+webhookId,route=>route.fulfill({json:{
    id:webhookId,version:2,manifest:{name:'CRM · webhook',kind:'webhook',entry:'webhook.ts',
      webhook:{ratePerMinute:60,retrySafe:false},secrets:[]},files:{'webhook.ts':'export default () => null;'},
  }}));
  page.on('dialog',dialog=>void dialog.accept());
  await page.getByRole('button',{name:'Create worker'}).click({timeout:240000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('combobox',{name:'Component'}).click();
  await frame.getByRole('option',{name:'New worker project'}).click();
  await frame.getByRole('textbox',{name:'Worker name'}).fill('CRM');
  await frame.getByRole('button',{name:'Publish version'}).click();
  await frame.getByRole('button',{name:'Rename published capability'}).click();
  await frame.getByRole('textbox',{name:'Capability name'}).fill('search');
  await frame.getByRole('button',{name:'Rename published capability'}).click();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>updates.length).toBe(1);
  expect(updates[0]).toMatchObject({expectedVersion:1,capabilityRenames:{tool:'search'}});
  await frame.getByRole('combobox',{name:'Capability'}).click();
  await frame.getByRole('option',{name:'webhook'}).click();
  await frame.getByRole('button',{name:'Retire published capability'}).click();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>updates.length).toBe(2);
  expect(updates[1]).toMatchObject({expectedVersion:2,retireCapabilities:['webhook'],confirmRetirement:true});
  await frame.getByRole('button',{name:'Reactivate capability'}).click();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>updates.length).toBe(3);
  expect(updates[2]).toMatchObject({expectedVersion:3,reactivateCapabilities:['webhook'],confirmReactivation:true});
});

for (const locale of ['en','fa'] as const) test('grants versioned secret access in '+locale,async({page})=>{
  test.setTimeout(300000);
  const fa=locale==='fa', member='77777777-7777-4777-8777-777777777777';
  const writes:unknown[]=[];
  await openSettings(page,locale,fa ? 'dark' : 'light');
  await page.route('**/agent-api/**/workers/definitions/'+workerId+'/secret-access/2',async route=>{
    if (route.request().method()==='POST') {
      writes.push(route.request().postDataJSON());
      return route.fulfill({json:{revision:'updated'}});
    }
    return route.fulfill({json:{revision:'initial',names:['apiKey'],members:[{id:member,name:'Ada'}],grants:[]}});
  });
  await page.getByRole('button',{name:fa ? 'تنظیمات Alpha' : 'Settings for Alpha'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');
  await frame.getByRole('link',{name:fa ? 'اتصالات' : 'Connections'}).click();
  const selector=frame.getByRole('button',{name:fa ? 'دسترسی به رازهای این نسخه' : 'Secret access for this version'});
  await selector.click();
  await frame.getByRole('option',{name:'Ada'}).click();
  await frame.getByRole('button',{name:fa ? 'ذخیرهٔ دسترسی' : 'Save access'}).last().click();
  await frame.getByRole('button',{name:fa ? 'انصراف' : 'Cancel',exact:true}).click();
  expect(writes).toHaveLength(0);
  await frame.getByRole('button',{name:fa ? 'ذخیرهٔ دسترسی' : 'Save access'}).last().click();
  await frame.getByRole('button',{name:fa ? 'ذخیرهٔ دسترسی' : 'Save access'}).last().click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({revision:'initial',users:[member],confirm:true});
});

for (const locale of ['en','fa'] as const) test('explains unavailable worker builds and preserves the draft in '+locale,async({page})=>{
  test.setTimeout(420_000);
  const fa=locale==='fa';
  const {syncRequests}=await openSettings(page,locale,fa ? 'dark' : 'light');
  let fail=true;

  await page.route('**/agent-api/**/workers/definitions',async route=>{
    if (fail && route.request().method()==='POST') {
      fail=false;
      await route.fulfill({status:503,json:{error:'worker_runner_unavailable'}});
    } else await route.fallback();
  });
  await page.getByRole('button',{name:fa ? 'ساخت ورکر' : 'Create worker'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');
  const name=frame.getByRole('textbox',{name:fa ? 'نام ورکر' : 'Worker name'});

  await name.fill('Draft worker');
  await frame.getByRole('button',{name:fa ? 'انتشار نسخه' : 'Publish version'}).click();
  await expect(frame.getByText(fa ? /سرویس ساخت و اجرای ورکر در دسترس نیست/ : /The worker build and execution service is unavailable/).first()).toBeVisible();
  await expect(name).toHaveValue('Draft worker');
  expect(syncRequests).toHaveLength(0);
  await frame.getByRole('button',{name:fa ? 'انتشار نسخه' : 'Publish version'}).click();
  await expect.poll(()=>syncRequests.length).toBe(1);
  expect(syncRequests[0].body).toMatchObject({manifest:{name:'Draft worker'}});
});

test('configures a shared sync group in a project',async ({page})=>{
  test.setTimeout(180_000);
  const {projectRequests}=await openSettings(page,'en','light');
  await page.getByRole('button',{name:'Create worker'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('combobox',{name:'Component'}).click();
  await frame.getByRole('option',{name:'New worker project'}).click();
  await frame.getByRole('textbox',{name:'Worker name'}).fill('CRM');
  await frame.getByRole('button',{name:'Add capability'}).click();
  await frame.getByRole('textbox',{name:'Capability name'}).fill('backfill');
  await frame.getByRole('combobox',{name:'Capability type'}).click();
  await frame.getByRole('option',{name:'Sync',exact:true}).click();
  await frame.getByRole('button',{name:'Add capability'}).click();
  await frame.getByRole('textbox',{name:'Shared sync group'}).fill('orders');
  page.once('dialog',dialog=>dialog.dismiss());
  await frame.getByRole('button',{name:'Set group'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Set group'}).click();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>projectRequests.length).toBe(1);
  expect(projectRequests[0].body).toMatchObject({manifest:{capabilities:{
    backfill:{kind:'sync',sync:{binding:'source',mode:'incremental',group:'orders'}},
  }}});
});

test('configures paginated sync and previews or resets from settings', async ({page})=>{
  test.setTimeout(180_000);
  const {syncRequests}=await openSettings(page,'en','light');
  await page.getByRole('button',{name:'Create worker'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('textbox',{name:'Worker name'}).fill('Contacts sync');
  await frame.getByRole('combobox',{name:'Type'}).click();
  await frame.getByRole('option',{name:'Sync',exact:true}).click();
  await expect(frame.getByRole('combobox',{name:'Sync mode'})).toBeVisible();
  await frame.getByRole('combobox',{name:'Sync mode'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('option',{name:'Full replacement'}).click();
  page.once('dialog',dialog=>dialog.dismiss());
  await frame.getByRole('checkbox',{name:'Allow replacing row page content'}).click();
  await expect(frame.getByRole('checkbox',{name:'Allow replacing row page content'})).not.toBeChecked();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('checkbox',{name:'Allow replacing row page content'}).check();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>syncRequests.length).toBe(1);
  expect(syncRequests[0].body).toMatchObject({manifest:{kind:'sync',allowReplace:true,
    sync:{binding:'source',mode:'replace',allowPageContent:true}}});
  await frame.getByRole('link',{name:'Execution and jobs'}).click();
  await frame.getByRole('combobox',{name:'source',exact:true}).click();
  await frame.getByRole('option',{name:'Contacts'}).click();
  await frame.getByRole('button',{name:'Sync progress'}).click();
  await expect(frame.getByText('Reading pages')).toBeVisible();
  await frame.getByRole('button',{name:'Preview next page without writing'}).click();
  await expect.poll(()=>syncRequests.length).toBe(2);
  expect(syncRequests[1].path).toBe('workers/sync/'+syncId+'/preview');
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Reset sync cursor'}).click();
  await expect.poll(()=>syncRequests.length).toBe(3);
  expect(syncRequests[2].body).toMatchObject({binding:'source',databaseId,confirm:true});
});

test('configures signed webhooks and retries a delivery inside settings',async ({page})=>{
  test.setTimeout(180_000);
  const {syncRequests}=await openSettings(page,'en','light');
  await page.getByRole('button',{name:'Create worker'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('textbox',{name:'Worker name'}).fill('Events');
  await frame.getByRole('combobox',{name:'Type'}).click();
  await frame.getByRole('option',{name:'Webhook',exact:true}).click();
  await frame.getByRole('checkbox',{name:'Verify the request signature'}).check();
  await frame.getByRole('checkbox',{name:'Deduplicate provider retries'}).check();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>syncRequests.length).toBe(1);
  expect(syncRequests[0].body).toMatchObject({manifest:{kind:'webhook',secrets:['webhookSigning'],
    webhook:{dedupeHeader:'x-github-delivery',signature:{header:'x-hub-signature-256',secret:'webhookSigning'}}}});
  await frame.getByRole('link',{name:'Execution and jobs'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Create webhook'}).click();
  await expect(frame.getByText('Save every required verification secret before creating a webhook.')).toBeVisible();
  const execution=frame.locator('#worker-execution-panel');
  await execution.getByLabel('Secret value').fill('private signing value');
  await execution.getByRole('button',{name:'Save secret'}).click();
  await expect.poll(()=>syncRequests.length).toBe(2);
  expect(syncRequests[1]).toMatchObject({path:'workers/secret-scopes/worker/'+syncId+'/webhookSigning',body:{value:'private signing value'}});
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Create webhook'}).click();
  await expect(frame.getByRole('textbox',{name:'Webhook URL'})).toBeVisible();
  await frame.getByRole('button',{name:'Delivery history'}).click();
  await expect(frame.getByText('Outcome uncertain')).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Retry delivery'}).click();
  await expect.poll(()=>syncRequests.length).toBe(4);
  expect(syncRequests[3]).toMatchObject({path:'workers/webhook-deliveries/'+jobId+'/'+deliveryId+'/retry',body:{confirm:true}});
});

test('configures and resets custom webhook verification inside settings',async ({page})=>{
  test.setTimeout(180_000);
  const {syncRequests}=await openSettings(page,'en','light');
  await page.getByRole('button',{name:'Create worker'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('textbox',{name:'Worker name'}).fill('Custom events');
  await frame.getByRole('combobox',{name:'Type'}).click();
  await frame.getByRole('option',{name:'Webhook',exact:true}).click();
  await frame.getByRole('checkbox',{name:'Use a custom verification function'}).check();
  await frame.getByRole('button',{name:'Publish version'}).click();
  await expect.poll(()=>syncRequests.length).toBe(1);
  expect(syncRequests[0].body).toMatchObject({manifest:{webhook:{verify:{secrets:[]}}}});
  await frame.getByRole('link',{name:'Execution and jobs'}).click();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Create webhook'}).click();
  await expect(frame.getByRole('textbox',{name:'Webhook URL'})).toBeVisible();
  await frame.getByRole('button',{name:'Delivery history'}).click();
  await expect(frame.getByRole('button',{name:'Reset verification'})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Reset verification'}).click();
  await expect(frame.getByText('Verification is enabled.')).toBeVisible();
  expect(syncRequests.at(-1)).toMatchObject({path:'workers/webhook-deliveries/'+jobId+'/verification',
    body:{enabled:true,confirm:true}});
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('button',{name:'Change verification status'}).click();
  await expect(frame.getByText(/Verification is disabled/)).toBeVisible();
  expect(syncRequests.at(-1)).toMatchObject({body:{enabled:false,confirm:true}});
});

test('owners grant and revoke member access inside settings',async ({page})=>{
  test.setTimeout(180_000);
  const {sharingRequests}=await openSettings(page,'en','light','owner');
  await page.getByRole('button',{name:'Settings for Alpha'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await expect(frame.getByRole('heading',{name:'Workspace member access'})).toBeVisible();
  await frame.getByRole('combobox',{name:'Add a member'}).click();
  await frame.getByRole('option',{name:'Bob'}).click();
  await frame.getByRole('combobox',{name:'Access level'}).click();
  await frame.getByRole('option',{name:'Manage and deploy'}).click();
  await frame.getByRole('checkbox',{name:'Allow reading source code'}).check();
  await frame.getByRole('button',{name:'Save access'}).click();
  await frame.getByRole('button',{name:'Save access'}).last().click();
  await expect.poll(()=>sharingRequests.length).toBe(1);
  expect(sharingRequests[0].body).toMatchObject({revision:0,confirm:true,grants:[
    {user_id:'77777777-7777-4777-8777-777777777777',level:'manage',source_access:true}]});
  await frame.getByRole('button',{name:'Remove access'}).click();
  await frame.getByRole('button',{name:'Save access'}).click();
  await frame.getByRole('button',{name:'Save access'}).last().click();
  await expect.poll(()=>sharingRequests.length).toBe(2);
  expect(sharingRequests[1].body).toMatchObject({revision:1,grants:[]});
});

test('connected members can run without opening source or the editor',async ({page})=>{
  test.setTimeout(180_000);
  const {sharingRequests}=await openSettings(page,'fa','dark','connect');
  await page.getByRole('button',{name:'باز کردن Alpha'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="استودیوی ورکر"]:visible');
  await expect(frame.getByRole('link',{name:'اجرا و کارها'})).toHaveAttribute('aria-current','location');
  await expect(frame.getByRole('link',{name:'تنظیمات',exact:true})).toHaveCount(0);
  await expect(frame.getByRole('button',{name:'نمایش کد'})).toHaveCount(0);
  await frame.getByRole('textbox',{name:'نام فیلد'}).last().fill('name');
  await frame.getByRole('button',{name:'افزودن فیلد ورودی'}).last().click();
  await frame.getByRole('textbox',{name:'متن',exact:true}).fill('مشتری');
  await frame.getByRole('button',{name:'اجرا',exact:true}).click();
  await expect.poll(()=>sharingRequests.length).toBe(1);
  expect(sharingRequests[0].path).toBe('workers/run/'+workerId);
  expect(sharingRequests[0].body).toMatchObject({input:{name:'مشتری'}});
});

test('publishes an agent tool contract from the same worker settings',async ({page})=>{
  test.setTimeout(180_000);
  const {syncRequests}=await openSettings(page,'en','light');
  await page.getByRole('button',{name:'Create worker'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('textbox',{name:'Worker name'}).fill('Customer lookup');
  await frame.getByRole('checkbox',{name:'Make this worker available as an agent tool'}).check();
  const publish=frame.getByRole('button',{name:'Publish version'});
  await expect(publish).toBeDisabled();
  await frame.getByRole('textbox',{name:'Tool title'}).fill('Find customer');
  await frame.getByRole('textbox',{name:'When should the agent use this tool?'}).fill('Find a customer by name.');
  await frame.getByRole('checkbox',{name:'Read-only tool'}).check();
  await frame.getByRole('textbox',{name:'Field name'}).fill('name');
  await frame.getByRole('button',{name:'Add input field'}).click();
  await expect(frame.getByRole('textbox',{name:'Field description'}).last()).toBeVisible();
  await frame.getByText('Restrictions',{exact:true}).click();
  await frame.getByRole('checkbox',{name:'Restrict to choices'}).check();
  await frame.getByRole('textbox',{name:'Choice',exact:true}).fill('Alice');
  await frame.getByRole('button',{name:'Add choice'}).click();
  await frame.getByRole('textbox',{name:'Choice',exact:true}).last().fill('Bob');
  await expect(frame.getByRole('button',{name:'Edit input schema as JSON'})).toHaveCount(0);
  await expect(frame.getByRole('textbox',{name:'Input schema (JSON)'})).toHaveCount(0);
  const schema={type:'object',properties:{name:{type:'string',enum:['Alice','Bob']}},required:['name'],additionalProperties:false};
  await frame.getByRole('checkbox',{name:'Validate the output schema'}).check();
  await frame.getByRole('combobox',{name:'Field type'}).last().click();
  page.once('dialog',dialog=>dialog.accept());
  await frame.getByRole('option',{name:'Text',exact:true}).click();
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect.poll(()=>syncRequests.length).toBe(1);
  expect(syncRequests[0].body).toMatchObject({manifest:{kind:'tool',tool:{
    title:'Find customer',description:'Find a customer by name.',readOnlyHint:true,inputSchema:schema,outputSchema:{type:'string'},
  }}});
});

test('reviews managed database changes in the same settings page',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true);
  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await expect(page.getByRole('heading',{name:'Settings for CRM'})).toBeVisible();
  await frame.getByRole('button',{name:'Managed databases',exact:true}).first().click();
  await frame.getByRole('button',{name:'source',exact:true}).first().click();
  if (process.env.WORKER_TEST_SCREENSHOT) await page.screenshot({path:process.env.WORKER_TEST_SCREENSHOT});
  await frame.getByRole('button',{name:'Add property'}).click();
  await expect(frame.getByRole('textbox',{name:'Property name'})).toBeVisible();
  await frame.getByRole('button',{name:'Cancel',exact:true}).click();
  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await frame.getByRole('textbox',{name:'Parent page or space ID'}).fill(projectId);
  await frame.getByRole('button',{name:'Create database'}).click();
  await expect.poll(()=>managedRequests.length).toBe(1);
  expect(managedRequests[0].body).toMatchObject({binding:'source',parentId:projectId,confirm:true});
  await frame.getByRole('button',{name:'Review changes'}).click();
  await expect(frame.getByRole('heading',{name:'Schema change plan'})).toBeVisible();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(3);
  expect(managedRequests[2].body).toMatchObject({binding:'source',confirm:true,revision:'a'.repeat(64),planHash:'b'.repeat(64)});
  await frame.getByRole('button',{name:'Detach database'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(4);
  expect(managedRequests[3].path).toBe('workers/managed/'+syncId+'/detach');
});

test('shows managed database settings in Persian and dark mode',async ({page})=>{
  test.setTimeout(180_000);
  await openSettings(page,'fa','dark',undefined,false,false,false,false,true);
  await page.getByRole('button',{name:'تنظیمات CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="استودیوی ورکر"]:visible');
  await frame.getByRole('button',{name:'پایگاه‌های مدیریت‌شده',exact:true}).first().click();
  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await expect(frame.getByRole('textbox',{name:'شناسهٔ صفحه یا فضای والد'})).toBeVisible();
});

test('reviews an explicit empty property conversion in place',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true,true);
  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('button',{name:'Managed databases',exact:true}).first().click();
  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await frame.getByRole('checkbox',{name:/Convert empty property.*Status.*Checkbox/}).check();
  await frame.getByRole('button',{name:'Review changes'}).click();
  await expect(frame.getByRole('heading',{name:'Schema change plan'})).toBeVisible();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(2);
  expect(managedRequests[0].body).toMatchObject({typeChanges:{Status:true}});
  expect(managedRequests[1].body).toMatchObject({typeChanges:{Status:true},confirm:true});
});

test('reviews removal and restores a property backup in place',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true,false,true);
  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');
  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await frame.getByRole('checkbox',{name:/Remove empty property.*Note/}).check();
  await frame.getByRole('button',{name:'Review changes'}).click();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(2);
  expect(managedRequests[1].body).toMatchObject({removeFields:{Note:true},confirm:true});
  await frame.getByRole('button',{name:'Review restoration'}).click();
  await frame.getByRole('button',{name:'Restore property'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(4);
  expect(managedRequests[3].body).toMatchObject({backupId:jobId,confirm:true,revision:'a'.repeat(64)});
});

test('backs up row values before removing and restoring a property',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true,false,true);

  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');

  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await frame.getByRole('checkbox',{name:/Remove empty property.*Note/}).check();
  await frame.getByRole('checkbox',{name:'Include row values in the backup'}).check();
  await frame.getByRole('button',{name:'Review changes'}).click();
  await expect(frame.getByText(/Rows with saved values.*2/)).toBeVisible();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(2);
  expect(managedRequests[0].body).toMatchObject({removeFields:{Note:true},backupFieldData:true});
  expect(managedRequests[1].body).toMatchObject({removeFields:{Note:true},backupFieldData:true,confirm:true});
  await frame.getByRole('button',{name:'Review restoration'}).click();
  await expect(frame.getByText(/Rows with saved values.*2/)).toBeVisible();
  await frame.getByRole('button',{name:'Restore property'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(4);
  expect(managedRequests[3].body).toMatchObject({backupId:jobId,confirm:true});
});

test('reviews a number to select conversion with a backup',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true,false,false,false,
    'select',false,false,false,'number');

  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');

  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await expect(frame.getByRole('checkbox',{name:/Status.*[Ss]elect/})).toBeDisabled();
  await frame.getByRole('checkbox',{name:'Convert supported values with a backup'}).check();
  await frame.getByRole('checkbox',{name:/Convert property.*Status/}).check();
  await frame.getByRole('button',{name:'Review changes'}).click();
  await expect(frame.getByText(/Rows with saved values.*2/)).toBeVisible();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(2);
  expect(managedRequests[1].body).toMatchObject({typeChanges:{Status:true},backupTypeData:true,confirm:true});
});

for (const type of ['url','number','checkbox','date','select','multi_select'] as const) test('reviews a backed-up '+type+' conversion and restores its previous type',async ({page})=>{
  test.setTimeout(180_000);
  const {managedRequests}=await openSettings(page,'en','light',undefined,false,false,false,false,true,false,false,false,type);

  await page.getByRole('button',{name:'Settings for CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="Worker Studio"]:visible');

  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  if (['date','select','multi_select'].includes(type)) {
    await expect(frame.getByRole('checkbox',{name:/Status.*(Date|[Ss]elect)/})).toBeDisabled();
  }

  await frame.getByRole('checkbox',{name:'Convert supported values with a backup'}).check();
  await frame.getByRole('checkbox',{name:/Convert property.*Status/}).check();
  await frame.getByRole('button',{name:'Review changes'}).click();
  await expect(frame.getByText(/Rows with saved values.*2/)).toBeVisible();
  await frame.getByRole('button',{name:'Apply changes'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(2);
  expect(managedRequests[1].body).toMatchObject({typeChanges:{Status:true},backupTypeData:true,confirm:true});
  await frame.getByRole('button',{name:'Review previous type'}).click();
  await frame.getByRole('button',{name:'Restore previous type'}).click();
  await frame.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>managedRequests.length).toBe(4);
  expect(managedRequests[3].body).toMatchObject({backupId:jobId,confirm:true});
});

test('shows the scalar conversion guidance in Persian and dark mode',async ({page})=>{
  test.setTimeout(180_000);
  await openSettings(page,'fa','dark',undefined,false,false,false,false,true,false,false,false,'number');
  await page.getByRole('button',{name:'تنظیمات CRM'}).click({timeout:120000});
  const frame=page.frameLocator('iframe[title="استودیوی ورکر"]:visible');
  await frame.getByRole('button',{name:'پایگاه‌های مدیریت‌شده',exact:true}).first().click();
  await frame.getByRole('button',{name:'source',exact:true}).last().click();
  await frame.getByRole('checkbox',{name:'تبدیل مقدارهای پشتیبانی‌شده با پشتیبان'}).check();
  await expect(frame.getByText(/تاریخ ISO یا زمان UTC/)).toBeVisible();
  await frame.getByRole('checkbox',{name:/تغییر نوع ویژگی.*Status/}).check();
  await frame.getByRole('button',{name:'پیش‌نمایش تغییرات'}).click();
  await expect(frame.getByText(/ردیف.*۲/)).toBeVisible();
});

for (const locale of ['en','fa'] as const) test('manages scoped CI publishing credentials in '+locale,async({page})=>{
  test.setTimeout(420_000);
  const fa=locale==='fa';
  const {publishRequests}=await openSettings(page,locale,fa ? 'dark' : 'light',undefined,false,false,false,false,true,
    false,false,false,false,true);
  await page.getByRole('button',{name:fa ? 'تنظیمات CRM' : 'Settings for CRM'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');
  await frame.getByRole('link',{name:fa ? 'اتصالات' : 'Connections'}).click();
  await expect(frame.getByRole('heading',{name:fa ? 'اعتبارنامه‌های انتشار CI' : 'CI publishing credentials'})).toBeVisible();
  await expect(frame.getByRole('heading',{name:fa ? 'تاریخچهٔ انتشار پروژه' : 'Project publication history'})).toBeVisible();
  await expect(frame.getByText(fa ? 'شناسهٔ منتشرکننده' : 'Published by',{exact:false})).toBeVisible();
  await frame.getByRole('button',{name:fa ? 'نمایش رویدادهای قدیمی‌تر' : 'Load older entries'}).click();
  await expect(frame.getByText('b'.repeat(64))).toBeVisible();
  await frame.getByRole('textbox',{name:fa ? 'نام اعتبارنامه' : 'Credential name'}).fill('Release CI');
  await frame.getByRole('button',{name:fa ? 'ساخت اعتبارنامهٔ انتشار' : 'Create publishing credential'}).click();
  await frame.getByRole('button',{name:fa ? 'تأیید' : 'Confirm',exact:true}).click();
  const token=frame.getByRole('textbox',{name:fa ? 'اعتبارنامهٔ انتشار' : 'Publishing credential'});
  await expect(token).toHaveValue('hbf_ci_'+'a'.repeat(43));
  await frame.getByRole('button',{name:fa ? 'پنهان کردن اعتبارنامه' : 'Hide credential'}).click();
  await expect(token).toHaveCount(0);
  await frame.getByRole('button',{name:fa ? 'لغو اعتبارنامه' : 'Revoke credential'}).click();
  await frame.getByRole('button',{name:fa ? 'تأیید' : 'Confirm',exact:true}).click();
  await expect.poll(()=>publishRequests.filter(item=>item.method!=='GET').length).toBe(2);
  expect(publishRequests.find(item=>item.method==='POST')?.body).toMatchObject({name:'Release CI',days:7,confirm:true});
  expect(publishRequests.find(item=>item.method==='DELETE')?.body).toMatchObject({confirm:true});
});

for (const locale of ['en','fa'] as const) test('shows worker publication history in '+locale,async({page})=>{
  test.setTimeout(420_000);
  const fa=locale==='fa';

  await openSettings(page,locale,fa ? 'dark' : 'light',undefined,false,false,false,false,false,false,false,false,false,false,fa);
  await page.getByRole('button',{name:fa ? 'تنظیمات Alpha' : 'Settings for Alpha'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');

  await frame.getByRole('link',{name:fa ? 'اجرا و کارها' : 'Execution and jobs'}).click();
  await expect(frame.getByRole('heading',{name:fa ? 'تاریخچهٔ انتشار ورکر' : 'Worker publication history'})).toBeVisible();
  await expect(frame.getByText(fa ? 'بازگردانی شد' : 'Restored',{exact:false})).toBeVisible();
  await expect(frame.getByText(fa ? 'شناسهٔ انجام‌دهنده' : 'Performed by',{exact:false})).toBeVisible();
  await frame.getByRole('button',{name:fa ? 'نمایش رویدادهای قدیمی‌تر' : 'Load older entries'}).click();
  if (fa) {
    await expect(frame.getByText('بارگیری رویدادهای قدیمی‌تر ممکن نشد. دوباره تلاش کنید.')).toBeVisible();
    await expect(frame.getByText('بازگردانی شد',{exact:false})).toBeVisible();
    await frame.getByRole('button',{name:'نمایش رویدادهای قدیمی‌تر'}).click();
  }
  await expect(frame.getByText(fa ? /^منتشر شد/ : /^Published/)).toBeVisible();
});

for (const locale of ['en','fa'] as const) test('restores a project release from history in '+locale,async({page})=>{
  test.setTimeout(420_000);
  const fa=locale==='fa';
  const {projectRequests}=await openSettings(page,locale,fa ? 'dark' : 'light',undefined,
    false,false,false,false,true,false,false,false,false,true,false,fa);

  await page.getByRole('button',{name:fa ? 'تنظیمات CRM' : 'Settings for CRM'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');
  const draft=frame.getByRole('textbox',{name:fa ? 'نام ورکر' : 'Worker name'});

  if (fa) await draft.fill('CRM draft');
  await frame.getByRole('link',{name:fa ? 'اتصالات' : 'Connections'}).click();
  await frame.getByRole('button',{name:fa ? 'نمایش رویدادهای قدیمی‌تر' : 'Load older entries'}).click();
  const restore=frame.getByRole('button',{name:fa ? /بازگردانی نسخه · ۱/ : /Restore version · 1/});
  const confirm=frame.getByRole('button',{name:fa ? 'تأیید' : 'Confirm',exact:true});

  await restore.click();
  await frame.getByRole('button',{name:fa ? 'انصراف' : 'Cancel',exact:true}).click();
  expect(projectRequests).toHaveLength(0);
  await restore.click();await confirm.click();
  if (fa) {
    await expect(frame.getByText('بازگردانی این نسخه ممکن نشد.',{exact:false})).toBeVisible();
    await restore.click();await confirm.click();
  }
  await expect(frame.getByText(fa ? 'انتشار انتخاب‌شده به‌عنوان نسخهٔ تازه منتشر شد.'
    : 'The selected release was published as a new version.')).toBeVisible();
  await expect(frame.getByText(fa ? 'بازگردانی از نسخهٔ · ۱' : 'Restored from version · 1')).toBeVisible();
  await frame.getByRole('button',{name:fa ? 'نمایش رویدادهای قدیمی‌تر' : 'Load older entries'}).click();
  await expect(frame.getByText(fa ? 'نوع عملیات ثبت نشده است' : 'Action was not recorded')).toBeVisible();
  expect(projectRequests).toHaveLength(fa ? 2 : 1);
  expect(projectRequests[0].body).toMatchObject({version:1,expectedVersion:2});
  if (fa) expect(projectRequests[1].body).toEqual(projectRequests[0].body);
  await frame.getByRole('link',{name:fa ? 'تنظیمات' : 'Settings',exact:true}).click();
  await expect(draft).toHaveValue(fa ? 'CRM draft' : 'Restored CRM');
});

for (const locale of ['en','fa'] as const) test('restores a standalone worker from history in '+locale,async({page})=>{
  test.setTimeout(420_000);
  const fa=locale==='fa';
  const {workerRestoreRequests}=await openSettings(page,locale,fa ? 'dark' : 'light',undefined,
    false,false,false,false,false,false,false,false,false,false,false,fa);

  await page.getByRole('button',{name:fa ? 'تنظیمات Alpha' : 'Settings for Alpha'}).click({timeout:240000});
  const frame=page.frameLocator(fa ? 'iframe[title="استودیوی ورکر"]:visible' : 'iframe[title="Worker Studio"]:visible');
  const draft=frame.getByRole('textbox',{name:fa ? 'نام ورکر' : 'Worker name'});

  if (fa) await draft.fill('Alpha draft');
  await frame.getByRole('link',{name:fa ? 'اجرا و کارها' : 'Execution and jobs'}).click();
  const restore=frame.getByRole('button',{name:fa ? /بازگردانی نسخه · ۱/ : /Restore version · 1/});
  const confirm=frame.getByRole('button',{name:fa ? 'تأیید' : 'Confirm',exact:true});

  await restore.click();
  await frame.getByRole('button',{name:fa ? 'انصراف' : 'Cancel',exact:true}).click();
  expect(workerRestoreRequests).toHaveLength(0);
  await restore.click();await confirm.click();
  if (fa) {
    await expect(frame.getByText('بازگردانی ورکر ممکن نشد.',{exact:false})).toBeVisible();
    await restore.click();await confirm.click();
  }
  await expect(frame.getByText(fa ? 'نسخهٔ انتخاب‌شده فعال شد.' : 'The selected version is now active.')).toBeVisible();
  expect(workerRestoreRequests).toHaveLength(fa ? 2 : 1);
  expect(workerRestoreRequests[0]).toMatchObject({version:1,expectedVersion:2,idempotencyKey:expect.any(String)});
  if (fa) expect(workerRestoreRequests[1]).toEqual(workerRestoreRequests[0]);
  await frame.getByRole('link',{name:fa ? 'تنظیمات' : 'Settings',exact:true}).click();
  await expect(draft).toHaveValue(fa ? 'Alpha draft' : 'Restored Alpha');
});
