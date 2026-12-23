import { createInterface } from 'node:readline';
import { posix } from 'node:path';
import { build } from 'esbuild';
import { validatePackage } from '../sdk/contract.js';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const pending = new Map();
let sequence = 0, started = false;
const send = message => process.stdout.write(JSON.stringify(message) + '\n');
function buildDiagnostic(error) {
  const first=error?.errors?.[0], text=typeof first?.text==='string' ? first.text : '';
  const kind=/unsupported import/i.test(text) ? 'unsupported_import' : /missing source file|could not resolve/i.test(text)
    ? 'missing_file' : /expected|unexpected|unterminated|syntax/i.test(text) ? 'syntax' : 'build';
  const file=String(first?.location?.file ?? '').replace(/^worker:/,'');
  const line=first?.location?.line;
  return {kind,...(/^(?:[\w-]+\/)*[\w-]+\.(?:tsx?|jsx?|mjs|css)$/.test(file) && file.length<=120 ? {file} : {}),
    ...(Number.isSafeInteger(line) && line>0 && line<=100000 ? {line} : {})};
}
globalThis.__hambaftWorkerBridge = (method, args) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  send({ type:'call', id, method, args });
});

async function compile(raw) {
  const { manifest, files } = validatePackage(raw);
  const sdk = await readFile(new URL('../sdk/index.js', import.meta.url), 'utf8');
  const reactSdk = await readFile(new URL('../sdk/react.js', import.meta.url), 'utf8');
  const viewData = await readFile(new URL('../sdk/view-data.js', import.meta.url), 'utf8');
  const preferences = await readFile(new URL('../sdk/preferences.js', import.meta.url), 'utf8');
  const schemaBuilder = await readFile(new URL('../sdk/schema-builder.js', import.meta.url), 'utf8');
  const browser = ['customBlock','customView','customPage'].includes(manifest.kind);
  const plugin = {
    name:'workspace-sources',
    setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (args.namespace === 'file') return undefined;
        if (manifest.kind==='webhook' && ['node:crypto','node:buffer','node:util','node:url','node:querystring'].includes(args.path))
          return {path:args.path,external:true};
        if (browser && ['react','react/jsx-runtime','react/jsx-dev-runtime','react-dom','react-dom/client'].includes(args.path))
          return { path:require.resolve(args.path), namespace:'file' };
        if (args.path === '@hambaft/workers') return { path:'sdk', namespace:'worker' };
        if (args.path === '@hambaft/workers/schema-builder') return { path:'schema-builder', namespace:'worker' };
        if (browser && args.path === '@hambaft/workers/react') return { path:'react-sdk', namespace:'worker' };
        if (browser && args.path === '@hambaft/workers/preferences') return { path:'preferences', namespace:'worker' };
        if (['react-sdk','preferences','view-data'].includes(args.importer) && args.path === './index.js') return { path:'sdk', namespace:'worker' };
        if (args.importer === 'react-sdk' && args.path === './view-data.js') return { path:'view-data', namespace:'worker' };
        if (args.importer === 'react-sdk' && args.path === './preferences.js') return { path:'preferences', namespace:'worker' };
        if (args.kind === 'entry-point') return { path:manifest.entry, namespace:'worker' };
        if (!args.path.startsWith('./') && !args.path.startsWith('../')) return { errors:[{ text:'Unsupported import' }] };
        const path = posix.normalize(posix.join(posix.dirname(args.importer), args.path));
        const found = [path, ...['.ts','.tsx','.js','.jsx','.mjs'].map(ext => path + ext)].find(p => Object.hasOwn(files,p));
        return found ? { path:found, namespace:'worker' } : { errors:[{ text:'Missing source file' }] };
      });
      build.onLoad({ filter: /.*/, namespace:'worker' }, args => {
        if (args.path === 'sdk') return { contents:sdk, loader:'js' };
        if (args.path === 'schema-builder') return { contents:schemaBuilder, loader:'js' };
        if (args.path === 'react-sdk') return { contents:reactSdk, loader:'js' };
        if (args.path === 'view-data') return { contents:viewData, loader:'js' };
        if (args.path === 'preferences') return { contents:preferences, loader:'js' };
        const ext = args.path.split('.').pop();
        if (ext === 'css' && !browser) return { errors:[{ text:'Styles are only supported in browser components' }] };
        return { contents:files[args.path], loader:ext === 'mjs' ? 'js' : ext };
      });
    }
  };
  const result = await build({ entryPoints:[manifest.entry], bundle:true, write:false, metafile:true, plugins:[plugin],
    platform:browser ? 'browser' : 'neutral', target:'es2022', jsx:'automatic', outdir:'out', format:browser ? 'iife' : 'esm',
    ...(browser ? { globalName:'HambaftExtension' } : {}), logLevel:'silent', legalComments:'none' });
  const js = result.outputFiles.find(file => file.path.endsWith('.js'))?.text;
  const css = result.outputFiles.find(file => file.path.endsWith('.css'))?.text;
  if (!js) throw new Error('missing_bundle');
  if (manifest.webhook?.verify && !Object.values(result.metafile.outputs).some(output=>output.exports?.includes('verify')))
    throw new Error('missing_verifier');
  return css ? `{const style=document.createElement('style');style.textContent=${JSON.stringify(css)};document.head.appendChild(style);}
` + js : js;
}

async function start(message) {
  if (message.mode === 'build') return { bundle:await compile(message.package) };
  if (!['execute','verify'].includes(message.mode) || typeof message.bundle !== 'string') throw new Error('invalid_request');
  const module = await import('data:text/javascript;base64,' + Buffer.from(message.bundle).toString('base64'));
  if (message.mode==='verify') {
    if (typeof module.verify!=='function') throw new Error('missing_verifier');
    return await module.verify(message.request,{secrets:message.secrets ?? {}});
  }
  if (typeof module.default !== 'function') throw new Error('missing_entry');
  return await module.default({ input:message.input, kind:message.kind, state:message.state ?? null });
}
lines.on('line', line => {
  let message;
  try { message = JSON.parse(line); } catch { send({ type:'failure' }); return; }
  if (!started) {
    started = true;
    if (message.mode==='verify' && message.handshake===true) send({type:'ready'});
    Promise.resolve().then(() => start(message)).then(
      result => send({ type:'result', result:result ?? null }),
      error => send({ type:'failure', ...(message.mode==='build' ? {reason:'build',diagnostic:buildDiagnostic(error)} : {}) })
    );
    return;
  }
  const waiter = pending.get(message.id);
  if (!waiter) return;
  pending.delete(message.id);
  if (message.error) waiter.reject(new Error('worker_operation_denied'));
  else waiter.resolve(message.result);
});
