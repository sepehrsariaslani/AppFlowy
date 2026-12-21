#!/usr/bin/env node
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { validatePackage } from '../sdk/contract.js';
import { previewHost } from './preview.js';
import { cliText, cliError, formatCliError } from './messages.js';

const { values, positionals } = parseArgs({ allowPositionals:true, options:{
  kind:{type:'string',default:'tool'}, example:{type:'string'}, id:{type:'string'}, version:{type:'string'},
  'target-type':{type:'string'}, 'target-id':{type:'string'}, placement:{type:'string'}, 'row-id':{type:'string'}, port:{type:'string',default:'8041'},
  shared:{type:'boolean'}, private:{type:'boolean'}, bundle:{type:'boolean'},
  input:{type:'string'}, workspace:{type:'string'}, url:{type:'string'},
} });
const [command,location='.'] = positionals;
const dir = path.resolve(location);
const pretty = value => JSON.stringify(value,null,2);
const read = async file => JSON.parse(await readFile(path.join(dir,file),'utf8'));
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function configuration() {
  const workspace = values.workspace ?? process.env.HAMBAFT_WORKSPACE_ID;
  const token = process.env.HAMBAFT_ACCESS_TOKEN;
  const url = new URL(values.url ?? process.env.HAMBAFT_URL ?? 'http://127.0.0.1:8003');
  if (!validId(workspace) || !token || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))
    throw cliError('configuration');
  return async (route,method='GET',body) => {
    const response=await fetch(url.origin + '/agent-api/w/' + workspace + '/workers/' + route,{
      method,redirect:'error',headers:{ authorization:'Bearer ' + token,'content-type':'application/json' },
      ...(body === undefined ? {} : {body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000),
    });
    const data=await response.json();
    if (!response.ok) throw new Error(data.error ?? 'worker_request_failed');
    return data;
  };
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
  const pkg=validatePackage({manifest,files});
  if (values.bundle) {
    const { bundleProject }=await import('./bundle.js');
    return bundleProject(dir,pkg.manifest);
  }
  return pkg;
}
async function init() {
  if (values.example) {
    if (!['habit-tracker','org-chart','whiteboard','task-planning','sync','movie-carousel','diary-book','image-map'].includes(values.example))
      throw cliError('example');
    await cp(new URL('../examples/' + values.example + '/',import.meta.url),dir,{recursive:true,errorOnExist:true,force:false});
    return console.log(dir);
  }
  const kind=values.kind;
  const browser=['customBlock','customView','customPage'].includes(kind);
  const manifest={name:path.basename(dir),kind,entry:'index.ts',databases:browser ? { source:'read' } : {},
    secrets:[],origins:[],oauth:[]};
  const source=browser ?
    "import { databases } from '@hambaft/workers';\nexport default function mount(root: HTMLElement) {\n  return databases.subscribe('source', {}, data => {\n    root.textContent = JSON.stringify(data.rows, null, 2);\n  });\n}\n" :
    "export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n";
  validatePackage({manifest,files:{'index.ts':source}});
  // Never overwrite an existing project.
  await mkdir(dir,{recursive:false});
  await mkdir(path.join(dir,'src')); await mkdir(path.join(dir,'types'));
  await writeFile(path.join(dir,'manifest.json'),pretty(manifest) + '\n',{flag:'wx'});
  await writeFile(path.join(dir,'src/index.ts'),source,{flag:'wx'});
  await writeFile(path.join(dir,'bindings.json'),pretty(browser ? {source:''} : {}) + '\n',{flag:'wx'});
  const types=await readFile(new URL('../sdk/index.d.ts',import.meta.url),'utf8');
  if (browser) {
    await writeFile(path.join(dir,'configuration.json'),pretty({pages:{},properties:{}}) + '\n',{flag:'wx'});
    const reactTypes=(await readFile(new URL('../sdk/react.d.ts',import.meta.url),'utf8')).replaceAll("'./index'","'@hambaft/workers'");
    await writeFile(path.join(dir,'types/react.d.ts'),"declare module '@hambaft/workers/react' {\n" + reactTypes + '\n}\n',{flag:'wx'});
  }
  await writeFile(path.join(dir,'types/workers.d.ts'),"declare module '@hambaft/workers' {\n" + types + '\n}\n',{flag:'wx'});
  await writeFile(path.join(dir,'tsconfig.json'),pretty({compilerOptions:{target:'ES2022',module:'ESNext',
    moduleResolution:'Bundler',strict:true,lib:['ES2022','DOM']},include:['src','types']}) + '\n',{flag:'wx'});
  console.log(dir);
}
async function metadata() { try { return await read('.hambaft.json'); } catch (e) { if (e.code==='ENOENT') return {}; throw e; } }
async function dev(api) {
  const host=previewHost({call:api,port:Number(values.port)});
  let timer,active=false,again=false;
  async function refresh() {
    if (active) { again=true; return; }
    active=true;
    try {
      const pkg=await project();
      if (['customBlock','customView','customPage'].includes(pkg.manifest.kind)) {
        if (!values['target-type'] || !validId(values['target-id'])) throw cliError('previewTarget');
        const bindings=await read('bindings.json');
        let configuration;
        try { configuration=await read('configuration.json'); } catch (e) { if (e.code!=='ENOENT') throw e; }
        if (values.placement==='row' && !validId(values['row-id'])) throw cliError('previewTarget');
        const result=await api('previews','POST',{package:pkg,targetType:values['target-type'],targetId:values['target-id'],
          placement:values.placement,bindings,configuration});
        const asset=await api('previews/' + result.id);
        host.update(result.id,asset.kind,asset.bundle,asset.context,values['row-id']);
        console.log(cliText('previewUpdated'));
      } else {
        await api('build','POST',pkg); console.log(cliText('buildVerified'));
      }
    } catch (e) { console.error(formatCliError(e)); }
    finally { active=false; if (again) { again=false; void refresh(); } }
  }
  const pkg=await project();
  if (['customBlock','customView','customPage'].includes(pkg.manifest.kind)) {
    await host.listen(); console.log(cliText('preview') + ' http://127.0.0.1:' + values.port);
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
  if (!['dev','deploy','list','run','logs','share','rollback'].includes(command))
    throw cliError('usage');
  const api=configuration();
  if (command==='dev') return dev(api);
  if (command==='list') return console.log(pretty(await api('definitions')));
  if (command==='logs') return console.log(pretty(await api('runs')));
  const meta=await metadata(), id=values.id ?? meta.id, version=Number(values.version ?? meta.version);
  if (command==='deploy') {
    const pkg=await project();
    const result=await api('definitions' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',
      {...pkg,...(id ? {expectedVersion:version} : {})});
    await writeFile(path.join(dir,'.hambaft.json'),pretty(result) + '\n');
    return console.log(pretty(result));
  }
  if (!validId(id)) throw cliError('workerId');
  if (command==='run') return console.log(pretty(await api('run/' + id,'POST',{
    version:version || undefined,bindings:await read('bindings.json'),input:values.input ? JSON.parse(values.input) : {},
  })));
  if (command==='share') {
    if (Boolean(values.shared)===Boolean(values.private)) throw cliError('sharing');
    return console.log(pretty(await api('definitions/' + id + '/share','POST',{shared:Boolean(values.shared)})));
  }
  if (command==='rollback') {
    const currentVersion=meta.id===id ? meta.version : (await api('definitions/' + id)).version;
    const result=await api('definitions/' + id + '/rollback','POST',{
      version:Number(values.version),expectedVersion:currentVersion,
    });
    if (meta.id===id) await writeFile(path.join(dir,'.hambaft.json'),pretty(result) + '\n');
    return console.log(pretty(result));
  }
}
main().catch(error=>{console.error(formatCliError(error));process.exitCode=1;});
