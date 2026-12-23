#!/usr/bin/env node
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { capabilityPackage, isName, validatePackage, validateProject } from '../sdk/contract.js';
import { previewHost } from './preview.js';
import { cliText, cliError, formatCliError } from './messages.js';

const { values, positionals } = parseArgs({ allowPositionals:true, options:{
  kind:{type:'string',default:'tool'}, example:{type:'string'}, id:{type:'string'}, version:{type:'string'},
  'target-type':{type:'string'}, 'target-id':{type:'string'}, placement:{type:'string'}, 'row-id':{type:'string'}, port:{type:'string',default:'8041'},
  members:{type:'boolean'}, project:{type:'boolean'}, grants:{type:'string'},
  shared:{type:'boolean'}, private:{type:'boolean'}, bundle:{type:'boolean'}, json:{type:'boolean'}, from:{type:'string'}, to:{type:'string'},
  input:{type:'string'}, body:{type:'string'}, 'body-file':{type:'string'}, workspace:{type:'string'}, url:{type:'string'},
  capability:{type:'string'}, 'capability-renames':{type:'string'}, 'retire-capabilities':{type:'string'},
  'reactivate-capabilities':{type:'string'},
  bindings:{type:'string'}, binding:{type:'string'}, database:{type:'string'}, job:{type:'string'}, delivery:{type:'string'},
  parent:{type:'string'}, view:{type:'string'}, renames:{type:'string'}, adopt:{type:'string'}, 'type-changes':{type:'string'},
  'remove-fields':{type:'string'}, 'backup-field-data':{type:'boolean'}, 'backup-type-data':{type:'boolean'}, backup:{type:'string'}, 'plan-file':{type:'string'},
  interval:{type:'string'}, confirm:{type:'boolean'}, enable:{type:'boolean'}, disable:{type:'boolean'},
  name:{type:'string'}, 'value-file':{type:'string'},
} });
const [command,location='.',target] = positionals;
const dir = path.resolve(location);
const pretty = value => JSON.stringify(value,null,2);
const print = value => console.log(values.json ? JSON.stringify(value) : pretty(value));
const event = (name, data={}) => values.json ? print({ event:name, ...data }) : console.log(cliText(name) + (data.url ? ' ' + data.url : ''));
const read = async file => JSON.parse(await readFile(path.join(dir,file),'utf8'));
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function configuration(publishOnly=false) {
  const workspace = values.workspace ?? process.env.HAMBAFT_WORKSPACE_ID;
  const token = publishOnly ? process.env.HAMBAFT_PUBLISH_TOKEN : process.env.HAMBAFT_ACCESS_TOKEN;
  const url = new URL(values.url ?? process.env.HAMBAFT_URL ?? 'http://127.0.0.1:8003');
  if (!validId(workspace) || !token || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))
    throw cliError('configuration');
  const request = async (route,method='GET',body) => {
    const managed=route.includes('/workers/managed/');
    const mutation=managed && /\/(provision|attach|migrate|detach|recover|restore)$/.test(route);
    const projectWrite=route.startsWith('/agent-api/worker-publish/') ||
      /\/workers\/projects(?:\/[0-9a-f-]+)?$/i.test(route) && ['POST','PUT'].includes(method);
    let response;
    try {
      response=await fetch(url.origin + route,{
        method,redirect:'error',headers:{ authorization:'Bearer ' + token,'content-type':'application/json' },
        ...(body === undefined ? {} : {body:JSON.stringify(body)}),signal:AbortSignal.timeout(managed || projectWrite ? 300000 : 60000),
      });
    } catch (error) {if (mutation) throw cliError('managedUncertain');throw error;}
    let data;
    try { data=response.status===204 ? {ok:true} : await response.json(); }
    catch { if (mutation) throw cliError('managedUncertain'); data={ error:'invalid_response' }; }
    if (!response.ok) {
      const error=new Error(data.error ?? 'worker_request_failed');
      if (Number.isSafeInteger(data.retryAfterSeconds) && data.retryAfterSeconds>0 && data.retryAfterSeconds<=86401)
        error.retryAfterSeconds=data.retryAfterSeconds;
      throw error;
    }
    return data;
  };
  const api = (route,method='GET',body) => request('/agent-api/w/' + workspace + '/workers/' + route,method,body);
  api.native = (route,method='GET',body) => request('/agent-api/w/' + workspace + '/' + route,method,body);
  api.cloud = (route,method='GET',body) => request(route,method,body);
  api.publish = (id,body) => request('/agent-api/worker-publish/' + workspace + '/' + id,'POST',body);
  api.workspace = workspace;
  return api;
}
async function project() {
  const manifest=await read('manifest.json'), files={};
  async function visit(root,relative='') {
    for (const entry of await readdir(root,{withFileTypes:true})) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.')) continue;
      const name=relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) await visit(path.join(root,entry.name),name);
      else if (/\.(ts|tsx|js|jsx|mjs|css)$/.test(entry.name)) files[name]=await readFile(path.join(root,entry.name),'utf8');
    }
  }
  await visit(path.join(dir,'src'));
  const multi=manifest.schemaVersion===2;
  const pkg=multi ? validateProject({manifest,files}) : validatePackage({manifest,files});
  if (values.bundle) {
    const { bundleProject }=await import('./bundle.js');
    if (multi) {
      const bundled=structuredClone(pkg);
      for (const [key,cap] of Object.entries(pkg.manifest.capabilities)) {
        if (!['customBlock','customView','customPage'].includes(cap.kind)) continue;
        const result=await bundleProject(dir,{...cap,name:pkg.manifest.name});
        const entry='bundle_' + key + '.js', css='bundle_' + key + '.css';
        if (Object.hasOwn(bundled.files,entry) || Object.hasOwn(bundled.files,css)) throw cliError('bundleCollision');
        bundled.files[entry]=result.files['index.js'].replace("import './style.css';","import './" + css + "';");
        if (result.files['style.css']) bundled.files[css]=result.files['style.css'];
        bundled.manifest.capabilities[key].entry=entry;
      }
      return validateProject(bundled);
    }
    return bundleProject(dir,pkg.manifest);
  }
  return pkg;
}
async function init() {
  if (values.example) {
    if (!['habit-tracker','org-chart','whiteboard','task-planning','sync','movie-carousel','diary-book','image-map'].includes(values.example))
      throw cliError('example');
    await cp(new URL('../examples/' + values.example + '/',import.meta.url),dir,{recursive:true,errorOnExist:true,force:false});
    return values.json ? print({ directory:dir }) : console.log(dir);
  }
  const kind=values.kind;
  const multi=kind==='project';
  const browser=['customBlock','customView','customPage'].includes(kind);
  const manifest=multi ? {schemaVersion:2,name:path.basename(dir),capabilities:{
    tool:{kind:'tool',entry:'tool.ts'},webhook:{kind:'webhook',entry:'webhook.ts',webhook:{ratePerMinute:60,retrySafe:false}},
  }} : {name:path.basename(dir),kind,entry:'index.ts',databases:browser ? { source:'read' } : kind==='sync' ? {source:'write'} : {},
    ...(kind==='sync' ? {sync:{binding:'source',mode:'incremental'}} : {}),
    ...(kind==='webhook' ? {webhook:{ratePerMinute:60,retrySafe:false}} : {}),
    secrets:[],origins:[],oauth:[]};
  const webhookSource="import type { WebhookEvent, WebhookVerificationRequest, WebhookVerificationResponse } from '@hambaft/workers';\n\nexport function verify(request: WebhookVerificationRequest): WebhookVerificationResponse {\n  return { status: 401, deliver: false };\n}\n\nexport default async function run({ input }: { input: WebhookEvent[] }) {\n  return { received: input.length };\n}\n";
  const source=kind==='webhook' ? webhookSource : kind==='sync' ? "export default async function run({ state }: { state: unknown }) {\n  return { changes: [], hasMore: false };\n}\n" : browser ?
    "import { databases } from '@hambaft/workers';\nexport default function mount(root: HTMLElement) {\n  return databases.subscribe('source', {}, data => {\n    root.textContent = JSON.stringify(data.rows, null, 2);\n  });\n}\n" :
    "export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n";
  const files=multi ? {'tool.ts':source,'webhook.ts':webhookSource} : {'index.ts':source};
  if (multi) validateProject({manifest,files}); else validatePackage({manifest,files});
  // Never overwrite an existing project.
  await mkdir(dir,{recursive:false});
  await mkdir(path.join(dir,'src')); await mkdir(path.join(dir,'types'));
  await writeFile(path.join(dir,'manifest.json'),pretty(manifest) + '\n',{flag:'wx'});
  for (const [file,contents] of Object.entries(files)) await writeFile(path.join(dir,'src',file),contents,{flag:'wx'});
  await writeFile(path.join(dir,'bindings.json'),pretty(multi ? {tool:{},webhook:{}} : browser || kind==='sync' ? {source:''} : {}) + '\n',{flag:'wx'});
  const types=await readFile(new URL('../sdk/index.d.ts',import.meta.url),'utf8');
  const schemaTypes=await readFile(new URL('../sdk/schema-builder.d.ts',import.meta.url),'utf8');
  if (browser || multi) {
    const configuration={pages:{},properties:{}};
    await writeFile(path.join(dir,'configuration.json'),pretty(multi ? {tool:configuration,webhook:configuration} : configuration) + '\n',{flag:'wx'});
    const reactTypes=(await readFile(new URL('../sdk/react.d.ts',import.meta.url),'utf8'))
      .replaceAll("'./index'","'@hambaft/workers'").replaceAll("'./preferences'","'@hambaft/workers/preferences'");
    await writeFile(path.join(dir,'types/react.d.ts'),"declare module '@hambaft/workers/react' {\n" + reactTypes + '\n}\n',{flag:'wx'});
    const preferenceTypes=await readFile(new URL('../sdk/preferences.d.ts',import.meta.url),'utf8');
    await writeFile(path.join(dir,'types/preferences.d.ts'),"declare module '@hambaft/workers/preferences' {\n" + preferenceTypes + '\n}\n',{flag:'wx'});
  }
  await writeFile(path.join(dir,'types/workers.d.ts'),"declare module '@hambaft/workers' {\n" + types + '\n}\n',{flag:'wx'});
  await writeFile(path.join(dir,'types/schema-builder.d.ts'),"declare module '@hambaft/workers/schema-builder' {\n" + schemaTypes + '\n}\n',{flag:'wx'});
  await writeFile(path.join(dir,'tsconfig.json'),pretty({compilerOptions:{target:'ES2022',module:'ESNext',
    moduleResolution:'Bundler',strict:true,lib:['ES2022','DOM']},include:['src','types']}) + '\n',{flag:'wx'});
  if (values.json) print({ directory:dir });
  else console.log(dir);
}
async function metadata() { try { return await read('.hambaft.json'); } catch (e) { if (e.code==='ENOENT') return {}; throw e; } }
async function dev(api) {
  const host=previewHost({call:api,port:Number(values.port)});
  const selectedProject = async () => {
    const pkg=await project();
    if (pkg.manifest.schemaVersion!==2) {
      if (values.capability) throw cliError('projectCapability');
      return pkg;
    }
    if (!values.capability) return pkg;
    if (!Object.hasOwn(pkg.manifest.capabilities,values.capability)) throw cliError('projectCapability');
    return capabilityPackage(pkg,values.capability);
  };
  let timer,active=false,again=false,confirmedUsers;
  async function refresh() {
    if (active) { again=true; return; }
    active=true;
    try {
      const pkg=await selectedProject();
      if (pkg.manifest.schemaVersion===2) {
        await api('projects/build','POST',pkg); event('buildVerified');
      } else if (['customBlock','customView','customPage'].includes(pkg.manifest.kind)) {
        if (!values['target-type'] || !validId(values['target-id'])) throw cliError('previewTarget');
        if (pkg.manifest.users && (!values.confirm || JSON.stringify(pkg.manifest.users)!==confirmedUsers))
          throw cliError('previewUsersConfirm');
        const allBindings=await read('bindings.json');
        const bindings=values.capability ? allBindings[values.capability] ?? {} : allBindings;
        let configuration;
        try { configuration=await read('configuration.json'); } catch (e) { if (e.code!=='ENOENT') throw e; }
        if (values.capability) configuration=configuration?.[values.capability];
        if (values.placement==='row' && !validId(values['row-id'])) throw cliError('previewTarget');
        const result=await api('previews','POST',{package:pkg,targetType:values['target-type'],targetId:values['target-id'],
          placement:values.placement,bindings,configuration,confirmUsers:!!pkg.manifest.users && values.confirm===true});
        const asset=await api('previews/' + result.id);
        host.update(result.id,asset.kind,asset.bundle,asset.context,values['row-id']);
        event('previewUpdated');
      } else {
        await api('build','POST',pkg); event('buildVerified');
      }
    } catch (e) {
      if (values.json) console.error(JSON.stringify({ error:e?.cliKey ?? e?.code ?? e?.message ?? 'unavailable', message:formatCliError(e) }));
      else console.error(formatCliError(e));
    }
    finally { active=false; if (again) { again=false; void refresh(); } }
  }
  const pkg=await selectedProject();
  confirmedUsers=JSON.stringify(pkg.manifest.users ?? null);
  if (['customBlock','customView','customPage'].includes(pkg.manifest.kind)) {
    await host.listen(); event('preview',{ url:'http://127.0.0.1:' + values.port });
  }
  await refresh();
  const watcher=watch(dir,{recursive:true},(_,file) => {
    if (file && (String(file).startsWith('.') || String(file).includes('node_modules'))) return;
    clearTimeout(timer); timer=setTimeout(()=>void refresh(),300);
  });
  const close=()=>{clearTimeout(timer);watcher.close();host.close();};
  process.once('SIGINT',close); process.once('SIGTERM',close);
}
async function main() {
  if (command==='init') return init();
  if (!['dev','deploy','list','projects','run','logs','share','rollback','skills','api','sync','webhook','env','databases'].includes(command))
    throw cliError('usage');
  const publishOnly=command==='deploy' && Boolean(process.env.HAMBAFT_PUBLISH_TOKEN);
  const api=configuration(publishOnly);
  if (command==='env') {
    if (!['list','set','delete','migrate'].includes(location) || !validId(values.id)) throw cliError('secretScope');
    const route='secret-scopes/'+(values.project ? 'project' : 'worker')+'/'+values.id;
    if (location==='list') return print(await api(route));
    if (location==='migrate') {
      if (!values.confirm) throw cliError('secretScope');
      return print(await api(route+'/migrate','POST',{confirm:true}));
    }
    if (!isName(values.name)) throw cliError('secretScope');
    if (location==='delete') {
      if (!values.confirm) throw cliError('secretScope');
      return print(await api(route+'/'+values.name,'DELETE',{}));
    }
    const file=values['value-file'];
    if (!file || file==='-' && process.stdin.isTTY) throw cliError('secretScope');
    const stream=file==='-' ? process.stdin : createReadStream(file);
    const chunks=[]; let size=0;
    for await (const chunk of stream) {
      const bytes=Buffer.from(chunk); size+=bytes.length;
      if (size>64000) throw cliError('secretScope');
      chunks.push(bytes);
    }
    const value=Buffer.concat(chunks).toString('utf8');
    if (!value || value.length>16000) throw cliError('secretScope');
    return print(await api(route+'/'+values.name,'PUT',{value}));
  }
  if (command==='api') {
    const method=location.toUpperCase();
    if (!['GET','POST','PUT','PATCH','DELETE'].includes(method)) throw cliError('apiMethod');
    if (typeof target!=='string' || !target.startsWith('/') || target.startsWith('//') || target.includes('#')) throw cliError('apiPath');
    const requested=new URL(target,'https://hambaft.invalid');
    const allowedRoots=[
      '/api/workspace/' + api.workspace,
      '/api/search/' + api.workspace,
      '/api/file_storage/' + api.workspace,
      '/api/hambaft-file-explorer/' + api.workspace,
    ];
    const scoped=allowedRoots.some(root => requested.pathname===root || requested.pathname.startsWith(root + '/'));
    if (requested.origin!=='https://hambaft.invalid' || !scoped ||
        /%(?:2f|5c|2e)/i.test(requested.pathname)) throw cliError('apiPath');
    let body;
    if (values.body!==undefined && values['body-file']!==undefined) throw cliError('apiBodySource');
    if (values.body!==undefined || values['body-file']!==undefined) {
      let raw=values.body;
      if (values['body-file']!==undefined) {
        try {
          if (values['body-file']==='-') {
            raw='';
            for await (const chunk of process.stdin) raw+=chunk;
          } else raw=await readFile(path.resolve(values['body-file']),'utf8');
        } catch { throw cliError('apiBodySource'); }
      }
      try { body=JSON.parse(raw); } catch { throw cliError('apiBody'); }
    }
    return print(await api.cloud(requested.pathname + requested.search,method,body));
  }
  if (command==='skills') {
    if (location!=='analytics') throw cliError('usage');
    const query=new URLSearchParams();
    if (values.from) query.set('from',values.from);
    if (values.to) query.set('to',values.to);
    return print(await api.native('skills/analytics' + (query.size ? '?' + query.toString() : '')));
  }
  if (command==='dev') return dev(api);
  if (command==='list') return print(await api('definitions'));
  if (command==='projects') return print(await api('projects'));
  if (command==='logs') return print(await api('runs'));
  if (command==='webhook') {
    if (location==='create') {
      if (!validId(values.id) || !values.confirm) throw cliError('webhookConfirm');
      const version=values.version===undefined ? undefined : Number(values.version);
      if (version!==undefined && (!Number.isSafeInteger(version) || version<1)) throw cliError('invalid_worker');
      let bindings;
      try { bindings=JSON.parse(values.bindings ?? '{}'); } catch { throw cliError('apiBody'); }
      return print(await api('jobs','POST',{workerId:values.id,version,kind:'webhook',bindings,consent:true}));
    }
    if (!validId(values.job)) throw cliError('webhookConfirm');
    if (location==='status') return print(await api('webhook-deliveries/' + values.job));
    if (location==='verification') return print(await api('webhook-deliveries/' + values.job + '/verification'));
    if (location==='verify' && values.confirm && Boolean(values.enable)!==Boolean(values.disable))
      return print(await api('webhook-deliveries/' + values.job + '/verification','POST',
        {enabled:Boolean(values.enable),confirm:true}));
    if (location==='retry' && validId(values.delivery) && values.confirm)
      return print(await api('webhook-deliveries/' + values.job + '/' + values.delivery + '/retry','POST',{confirm:true}));
    throw cliError('webhookConfirm');
  }
  const meta=await metadata(), id=values.id ?? meta.id, version=Number(values.version ?? meta.version);
  if (command==='databases') {
    if (!validId(id)) throw cliError('workerId');
    const action=location;
    if (action==='status') return print(await api('managed/' + id + '/status'));
    if (!['plan','provision','attach','migrate','detach','recover','restore-plan','restore'].includes(action) ||
        !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(values.binding ?? '')) throw cliError('managedOptions');
    if (!['plan','restore-plan'].includes(action) && !values.confirm) throw cliError('managedConfirm');
    const body={binding:values.binding,...(['plan','restore-plan'].includes(action) ? {} : {confirm:true})};
    if (action==='provision') {
      if (!validId(values.parent)) throw cliError('managedOptions');
      body.parentId=values.parent;
    }
    if (action==='attach') {
      if (!validId(values.database) || values.view && !validId(values.view)) throw cliError('managedOptions');
      body.databaseId=values.database;
      if (values.view) body.viewId=values.view;
    }
    if (action==='plan') {
      try {
        if (values.renames) body.renames=JSON.parse(values.renames);
        if (values.adopt) body.adopt=JSON.parse(values.adopt);
        if (values['type-changes']) body.typeChanges=JSON.parse(values['type-changes']);
        if (values['remove-fields']) body.removeFields=JSON.parse(values['remove-fields']);
        if (values['backup-field-data']) {
          if (!Object.keys(body.removeFields ?? {}).length) throw cliError('managedOptions');
          body.backupFieldData=true;
        }
        if (values['backup-type-data']) {
          if (!Object.keys(body.typeChanges ?? {}).length) throw cliError('managedOptions');
          body.backupTypeData=true;
        }
      } catch { throw cliError('managedOptions'); }
    }
    if (action==='restore-plan') {
      if (!validId(values.backup)) throw cliError('managedOptions');
      body.backupId=values.backup;
    }
    if (['migrate','restore'].includes(action)) {
      if (!values['plan-file']) throw cliError('managedOptions');
      let plan;
      try { plan=JSON.parse(await readFile(values['plan-file'],'utf8')); } catch { throw cliError('managedOptions'); }
      if (!/^[a-f0-9]{64}$/.test(plan.planHash ?? '') || !/^[a-f0-9]{64}$/.test(plan.revision ?? '')) throw cliError('managedOptions');
      body.planHash=plan.planHash; body.revision=plan.revision;
      if (action==='restore') {
        if (!validId(plan.backupId)) throw cliError('managedOptions');
        body.backupId=plan.backupId;
      } else {
        if (!Array.isArray(plan.renames) || !Array.isArray(plan.typeChanges) || !Array.isArray(plan.removals) ||
            !plan.adopted || typeof plan.adopted!=='object') throw cliError('managedOptions');
        body.adopt=plan.adopted;
        body.renames=Object.fromEntries(plan.renames.map(item=>[item.from,item.to]));
        body.typeChanges=Object.fromEntries(plan.typeChanges.map(item=>[item.property,true]));
        body.removeFields=Object.fromEntries(plan.removals.map(item=>[item.property,true]));
        if (plan.removals.some(item=>typeof item.dataRevision==='string')) body.backupFieldData=true;
        if (plan.typeChanges.some(item=>typeof item.dataRevision==='string')) body.backupTypeData=true;
      }
    }
    return print(await api('managed/' + id + '/' + action,'POST',body));
  }
  if (command==='sync') {
    if (!validId(id)) throw cliError('workerId');
    const syncVersion=values.version === undefined ? (meta.id===id && meta.type!=='project' ? meta.version : undefined) : Number(values.version);
    if (syncVersion!==undefined && (!Number.isSafeInteger(syncVersion) || syncVersion<1)) throw cliError('invalid_worker');
    const action=location;
    if (action==='status') {
      const cycles=await api('sync/' + id + '/cycles');
      const jobs=(await api('jobs')).filter(job => job.worker_id===id);
      return print({cycles,jobs});
    }
    if (['trigger','preview','schedule'].includes(action)) {
      let bindings,input;
      try { bindings=JSON.parse(values.bindings ?? '{}'); input=JSON.parse(values.input ?? '{}'); }
      catch { throw cliError('apiBody'); }
      if (action==='preview') return print(await api('sync/' + id + '/preview','POST',{
        version:syncVersion,bindings,input }));
      if (action==='trigger') return print(await api('run/' + id,'POST',{version:syncVersion,bindings,input}));
      if (!values.confirm) throw cliError('syncConfirm');
      const intervalSeconds=Number(values.interval ?? 1800);
      if (!Number.isSafeInteger(intervalSeconds) || intervalSeconds<60 || intervalSeconds>31536000) throw cliError('syncInterval');
      return print(await api('jobs','POST',{workerId:id,version:syncVersion,kind:'schedule',
        intervalSeconds,bindings,input,consent:true}));
    }
    if (action==='reset') {
      if (!values.confirm || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(values.binding ?? '') || !validId(values.database))
        throw cliError('syncConfirm');
      return print(await api('sync/' + id + '/reset','POST',{binding:values.binding,databaseId:values.database,confirm:true}));
    }
    if (['pause','resume'].includes(action)) {
      if (!validId(values.job) || action==='resume' && !values.confirm) throw cliError('syncConfirm');
      const job=(await api('jobs')).find(item => item.id===values.job && item.worker_id===id &&
        (item.kind==='schedule' || action==='pause' && item.kind==='sync_run'));
      if (!job) throw cliError('syncConfirm');
      return print(await api('jobs/' + values.job,'POST',{enabled:action==='resume',consent:values.confirm===true}));
    }
    throw cliError('usage');
  }
  if (command==='deploy') {
    const pkg=await project();
    if (publishOnly && (pkg.manifest.schemaVersion!==2 || !validId(values.id) ||
        !Number.isSafeInteger(Number(values.version)) || Number(values.version)<1 ||
        !/^hbf_ci_[A-Za-z0-9_-]{43}$/.test(process.env.HAMBAFT_PUBLISH_TOKEN ?? ''))) throw cliError('publishCredential');
    if (pkg.manifest.schemaVersion===2) {
      if (meta.id && meta.type!=='project') throw cliError('projectType');
      let capabilityRenames;
      if (values['capability-renames']!==undefined) {
        try { capabilityRenames=JSON.parse(values['capability-renames']); } catch { throw cliError('projectRenames'); }
        if (!id || !Number.isSafeInteger(version) || version<1 || !capabilityRenames ||
            typeof capabilityRenames!=='object' || Array.isArray(capabilityRenames) ||
            !Object.keys(capabilityRenames).length || Object.keys(capabilityRenames).length>8 ||
            Object.entries(capabilityRenames).some(([from,to])=>!isName(from) || !isName(to) || from===to) ||
            new Set(Object.values(capabilityRenames)).size!==Object.keys(capabilityRenames).length) throw cliError('projectRenames');
      }
      const capabilityList=(option,error)=>{
        if (values[option]===undefined) return undefined;
        let list;
        try { list=JSON.parse(values[option]); } catch { throw cliError(error); }
        if (!id || !Number.isSafeInteger(version) || version<1 || !values.confirm ||
            !Array.isArray(list) || !list.length || list.length>8 ||
            list.some(key=>!isName(key) || capabilityRenames && Object.hasOwn(capabilityRenames,key)) ||
            new Set(list).size!==list.length) throw cliError(error);
        return list.sort();
      };
      const retireCapabilities=capabilityList('retire-capabilities','projectRetirement');
      const reactivateCapabilities=capabilityList('reactivate-capabilities','projectReactivation');
      if (retireCapabilities?.some(key=>reactivateCapabilities?.includes(key)) ||
          reactivateCapabilities?.some(key=>Object.values(capabilityRenames ?? {}).includes(key))) throw cliError('projectReactivation');
      const pendingPath=path.join(dir,'.hambaft-pending.json');
      const signature=createHash('sha256').update(JSON.stringify({id:id ?? null,version:version || null,pkg,
        ...(capabilityRenames ? {capabilityRenames} : {}),...(retireCapabilities ? {retireCapabilities} : {}),
        ...(reactivateCapabilities ? {reactivateCapabilities} : {})})).digest('hex');
      let pending;
      try { pending=JSON.parse(await readFile(pendingPath,'utf8')); }
      catch (error) { if (error.code!=='ENOENT') throw error; }
      if (pending && pending.signature!==signature) throw cliError('pendingProject');
      if (!pending) {
        pending={signature,key:randomUUID()};
        await writeFile(pendingPath,pretty(pending) + '\n',{flag:'wx',mode:0o600});
      }
      const body={...pkg,...(id ? {expectedVersion:version} : {}),
        ...(capabilityRenames ? {capabilityRenames} : {}),
        ...(retireCapabilities ? {retireCapabilities,confirmRetirement:true} : {}),
        ...(reactivateCapabilities ? {reactivateCapabilities,confirmReactivation:true} : {}),idempotencyKey:pending.key};
      const result=publishOnly ? await api.publish(id,body) :
        await api('projects' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',body);
      await writeFile(path.join(dir,'.hambaft.json'),pretty({...result,type:'project'}) + '\n');
      await rm(pendingPath);
      return print(result);
    }
    if (values['capability-renames']!==undefined) throw cliError('projectRenames');
    if (values['retire-capabilities']!==undefined) throw cliError('projectRetirement');
    if (values['reactivate-capabilities']!==undefined) throw cliError('projectReactivation');
    if (meta.type==='project') throw cliError('projectType');
    const result=await api('definitions' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',
      {...pkg,...(id ? {expectedVersion:version} : {})});
    await writeFile(path.join(dir,'.hambaft.json'),pretty(result) + '\n');
    return print(result);
  }
  if (!validId(id)) throw cliError('workerId');
  if (command==='share' && values.members) {
    const route=(values.project || meta.type==='project' ? 'projects/' : 'definitions/') + id + '/members';
    if (values.grants===undefined) return print(await api(route));
    if (!values.confirm) throw cliError('memberSharing');
    let data;
    try { data=JSON.parse(await readFile(path.resolve(values.grants),'utf8')); } catch { throw cliError('memberSharing'); }
    if (!Number.isSafeInteger(data?.revision) || data.revision<0 || !Array.isArray(data.grants) || data.grants.length>500 ||
        data.grants.some(g=>!validId(g?.user_id) || !['connect','manage'].includes(g.level) || typeof g.source_access!=='boolean'))
      throw cliError('memberSharing');
    return print(await api(route,'POST',{revision:data.revision,grants:data.grants,confirm:true}));
  }
  if (meta.type==='project' || values.capability) {
    if (command==='rollback') {
      const current=await api('projects/' + id + '/summary');
      const result=await api('projects/' + id + '/restore','POST',{
        version:Number(values.version),expectedVersion:current.version,idempotencyKey:randomUUID(),
      });
      if (meta.id===id) await writeFile(path.join(dir,'.hambaft.json'),pretty({...result,type:'project'}) + '\n');
      return print(result);
    }
    const current=await api('projects/' + id + '/summary');
    const cap=current.capabilities[values.capability];
    if (!values.capability || !cap) throw cliError('projectCapability');
    if (command==='run') {
      const bindings=await read('bindings.json');
      return print(await api('run/' + cap.id,'POST',{version:cap.version,bindings:bindings[values.capability] ?? {},
        input:values.input ? JSON.parse(values.input) : {}}));
    }
    if (command==='share') {
      if (Boolean(values.shared)===Boolean(values.private)) throw cliError('sharing');
      return print(await api('definitions/' + cap.id + '/share','POST',{shared:Boolean(values.shared)}));
    }
    throw cliError('projectCapability');
  }
  if (command==='run') return print(await api('run/' + id,'POST',{
    version:version || undefined,bindings:await read('bindings.json'),input:values.input ? JSON.parse(values.input) : {},
  }));
  if (command==='share') {
    if (Boolean(values.shared)===Boolean(values.private)) throw cliError('sharing');
    return print(await api('definitions/' + id + '/share','POST',{shared:Boolean(values.shared)}));
  }
  if (command==='rollback') {
    const currentVersion=meta.id===id ? meta.version : (await api('definitions')).find(worker=>worker.id===id)?.current_version;
    if (!Number.isSafeInteger(currentVersion) || currentVersion<1) throw cliError('workerId');
    const result=await api('definitions/' + id + '/rollback','POST',{
      version:Number(values.version),expectedVersion:currentVersion,
    });
    if (meta.id===id) await writeFile(path.join(dir,'.hambaft.json'),pretty(result) + '\n');
    return print(result);
  }
}
main().catch(error=>{
  if (values.json) console.error(JSON.stringify({ error:error?.cliKey ?? error?.code ?? error?.message ?? 'unavailable', message:formatCliError(error),
    ...(error?.retryAfterSeconds ? {retryAfterSeconds:error.retryAfterSeconds} : {}) }));
  else console.error(formatCliError(error));
  process.exitCode=1;
});
