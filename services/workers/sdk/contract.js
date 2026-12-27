import { validateToolDescriptor } from './tool-schema.js';
import { validateOAuthProviders } from './oauth-config.js';
import { validateManagedDatabases } from './managed-schema.js';

export const KINDS = ['database', 'sync', 'tool', 'webhook', 'oauth', 'pacer', 'customBlock', 'customView', 'customPage'];
export const isWebhookHeader = value => typeof value==='string' && /^[a-z][a-z0-9-]{0,63}$/.test(value) &&
  !/(^|-)(authorization|cookie|cookies|token|tokens|secret|password|key|forwarded|proxy|connection|host|transfer-encoding)(-|$)/.test(value) &&
  !['constructor','prototype','sec','content-length'].includes(value) && !value.startsWith('sec-');
export const PLACEMENTS = ['block', 'view', 'page', 'row'];
const defaultPlacement = { customBlock:'block', customView:'view', customPage:'page' };
export const placementsFor = manifest => manifest.placements ?? (defaultPlacement[manifest.kind] ? [defaultPlacement[manifest.kind]] : []);
export const isName = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = () => { throw new TypeError('invalid_worker'); };
const httpsOrigin = value => {
  try { const url=new URL(value); return url.protocol==='https:' && url.origin===value && !url.username && !url.password; }
  catch { return false; }
};
const blockText = (value, limit) => typeof value==='string' && value.trim().length>0 &&
  value.length<=limit && !/[\u0000-\u001f\u007f]/.test(value);
const blockIcon = value => typeof value==='string' && value.length<=32 &&
  /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(value) &&
  [...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)].length===1;
function validateBlock(block,kind,placements) {
  if (!record(block) || kind!=='customBlock' || !placements.includes('block') ||
      Object.keys(block).some(key=>!['name','description','icon','slashCommand'].includes(key)) ||
      !blockText(block.name,128) ||
      block.description!==undefined && !blockText(block.description,1024) ||
      block.icon!==undefined && !blockIcon(block.icon) ||
      block.slashCommand!==undefined && (typeof block.slashCommand!=='string' ||
        !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(block.slashCommand))) fail();
  return {name:block.name.trim(),...(block.description ? {description:block.description.trim()} : {}),
    ...(block.icon ? {icon:block.icon} : {}),...(block.slashCommand ? {slashCommand:block.slashCommand} : {})};
}

export function validatePackage(input) {
  if (!record(input) || !record(input.manifest) || !record(input.files)) fail();
  const m = input.manifest;
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 100 || !KINDS.includes(m.kind) ||
      typeof m.entry !== 'string' || !/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(ts|tsx|js|jsx|mjs)$/.test(m.entry)) fail();
  const files = Object.entries(input.files);
  if (!files.length || files.length > 64 || !Object.hasOwn(input.files,m.entry)) fail();
  let bytes = 0;
  for (const [path, source] of files) {
    if (!/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(ts|tsx|js|jsx|mjs|css)$/.test(path) ||
        typeof source !== 'string') fail();
    bytes += new TextEncoder().encode(source).length;
  }
  if (bytes > 512 * 1024) fail();
  const databases = m.databases ?? {}, secrets = m.secrets ?? [], origins = m.origins ?? [], oauth = m.oauth ?? [];
  const pacers = m.pacers ?? {};
  const pages = m.pages ?? {}, properties = m.properties ?? {}, pageActions=m.pageActions ?? {}, databasePages=m.databasePages ?? {};
  const browser = Object.hasOwn(defaultPlacement,m.kind);
  const navigationOrigins=m.navigationOrigins ?? [], users=m.users;
  if (!Array.isArray(navigationOrigins) || navigationOrigins.length>20 || navigationOrigins.some(o=>!httpsOrigin(o)) ||
      new Set(navigationOrigins).size!==navigationOrigins.length || !browser && (navigationOrigins.length || users!==undefined) ||
      users!==undefined && (!record(users) || Object.keys(users).some(k=>!['scope','email'].includes(k)) ||
        !['viewer','workspace'].includes(users.scope) || users.email!==undefined && typeof users.email!=='boolean')) fail();
  if (!record(pages) || Object.keys(pages).length > 20 ||
      !record(databasePages) || Object.keys(databasePages).length>20 ||
      Object.entries(databasePages).some(([key,level])=>!['read','write'].includes(level) ||
        !['read','write'].includes(databases[key]) || level==='write' && databases[key]!=='write') ||
      Object.entries(pages).some(([key,access]) => !isName(key) || !['read','write'].includes(access)) ||
      !record(pageActions) || Object.keys(pageActions).length>20 ||
      Object.entries(pageActions).some(([key,actions])=>!['read','write'].includes(pages[key]) || !Array.isArray(actions) ||
        !actions.length || actions.length>6 || actions.some(a=>!['insert','archive','metadata','content','descendants','editDescendants'].includes(a)) ||
        pages[key]!=='write' && actions.some(a=>a!=='descendants') ||
        actions.includes('editDescendants') && !actions.includes('descendants') ||
        new Set(actions).size!==actions.length) ||
      !record(properties) || Object.keys(properties).length > 20 ||
      Object.entries(properties).some(([binding,fields]) => !Object.hasOwn(databases,binding) ||
        !record(fields) || Object.keys(fields).length > 50 ||
        Object.entries(fields).some(([key,field]) => !isName(key) || !record(field) ||
          typeof field.name !== 'string' || !field.name.trim() || field.name.length > 100 ||
          typeof field.type !== 'string' || !/^[a-zA-Z]{1,32}$/.test(field.type)))) fail();
  if (m.placements !== undefined && (!browser || !Array.isArray(m.placements) || !m.placements.length ||
      m.placements.some(p => !PLACEMENTS.includes(p)) || new Set(m.placements).size !== m.placements.length)) fail();
  if (m.rowAccess !== undefined && (!browser || !['read','write'].includes(m.rowAccess) ||
      !(m.placements ?? []).includes('row'))) fail();
  const block=m.block===undefined ? undefined : validateBlock(m.block,m.kind,placementsFor(m));
  if (!browser && (Object.keys(pages).length || Object.keys(properties).length || Object.keys(pageActions).length || Object.keys(databasePages).length)) fail();
  if (!record(databases) || Object.keys(databases).length > 20 ||
      Object.entries(databases).some(([key, value]) => !isName(key) || !['read','write'].includes(value)) ||
      !Array.isArray(secrets) || secrets.length > 20 || secrets.some(s => !isName(s)) ||
      !Array.isArray(oauth) || oauth.length > 10 || oauth.some(s => !isName(s)) ||
      !Array.isArray(origins) || origins.length > 20 || origins.some(origin => !httpsOrigin(origin))) fail();
  let oauthProviders;
  let managedDatabases;
  if (m.managedDatabases !== undefined) {
    try { managedDatabases=validateManagedDatabases(m.managedDatabases,databases,m.kind); } catch { fail(); }
  }
  if (m.oauthProviders !== undefined) {
    try { oauthProviders=validateOAuthProviders(m.oauthProviders,oauth,origins); } catch { fail(); }
  }
  if (!record(pacers) || Object.keys(pacers).length > 20 || Object.entries(pacers).some(([name,p]) =>
    !isName(name) || !record(p) || !origins.includes(p.origin) || !Number.isSafeInteger(p.intervalMs) ||
    p.intervalMs < 100 || p.intervalMs > 60000) || new Set(Object.values(pacers).map(p=>p.origin)).size !== Object.keys(pacers).length) fail();
  if (m.webhook !== undefined) {
    const w=m.webhook, sig=w?.signature;
    if (m.kind!=='webhook' || !record(w) || Object.keys(w).some(k=>!['ratePerMinute','retrySafe','signature','dedupeHeader','verify'].includes(k)) ||
        !Number.isSafeInteger(w.ratePerMinute) || w.ratePerMinute<1 || w.ratePerMinute>600 ||
        typeof w.retrySafe!=='boolean' || w.dedupeHeader!==undefined && (!isWebhookHeader(w.dedupeHeader) || w.dedupeHeader===sig?.header) ||
        w.verify!==undefined && (!record(w.verify) || Object.keys(w.verify).some(k=>k!=='secrets') || sig!==undefined ||
          !Array.isArray(w.verify.secrets) || w.verify.secrets.length>20 ||
          w.verify.secrets.some(name=>!isName(name) || !secrets.includes(name)) ||
          new Set(w.verify.secrets).size!==w.verify.secrets.length) ||
        sig!==undefined && (!record(sig) ||
          Object.keys(sig).some(k=>!['header','secret','prefix'].includes(k)) ||
          !isWebhookHeader(sig.header) ||
          !isName(sig.secret) || !secrets.includes(sig.secret) || !['','sha256='].includes(sig.prefix))) fail();
  }
  if (m.sync !== undefined && (m.kind !== 'sync' || !record(m.sync) ||
      Object.keys(m.sync).some(key => !['binding','mode','allowDelete','allowPageContent','group'].includes(key)) ||
      !isName(m.sync.binding) || databases[m.sync.binding] !== 'write' ||
      !['incremental','replace'].includes(m.sync.mode) ||
      m.sync.allowDelete !== undefined && typeof m.sync.allowDelete !== 'boolean' ||
      m.sync.allowPageContent !== undefined && typeof m.sync.allowPageContent !== 'boolean' ||
      m.sync.group !== undefined && !isName(m.sync.group) ||
      m.sync.mode === 'replace' && (m.allowReplace !== true || m.sync.allowDelete === true))) fail();
  if (m.tool!==undefined) {
    if (m.kind!=='tool') fail();
    try { validateToolDescriptor(m.tool); } catch { fail(); }
  }
  if (['customBlock','customView','customPage'].includes(m.kind) && (secrets.length || origins.length || oauth.length || Object.keys(pacers).length)) fail();
  return { manifest: { name:m.name.trim(), kind:m.kind, entry:m.entry, databases,
    ...(block ? {block} : {}),
    ...(managedDatabases && Object.keys(managedDatabases).length ? {managedDatabases} : {}),
    ...(browser ? { placements:m.placements ?? [defaultPlacement[m.kind]],
      ...((m.placements ?? []).includes('row') ? { rowAccess:m.rowAccess ?? 'read' } : {}), pages, properties,
      ...(Object.keys(databasePages).length ? {databasePages:{...databasePages}} : {}),
      ...(Object.keys(pageActions).length ? {pageActions:Object.fromEntries(Object.entries(pageActions)
        .map(([key,actions])=>[key,['insert','archive','metadata','descendants','editDescendants'].filter(a=>actions.includes(a))]))} : {}),
      ...(navigationOrigins.length ? {navigationOrigins:[...navigationOrigins]} : {}),
      ...(users ? {users:{scope:users.scope,...(users.email ? {email:true} : {})}} : {}) } : {}),
    secrets:[...new Set(secrets)], origins:[...new Set(origins)], oauth:[...new Set(oauth)], pacers,
    ...(oauthProviders && Object.keys(oauthProviders).length ? {oauthProviders} : {}),
    allowReplace:m.kind === 'sync' && m.allowReplace === true,
    ...(m.tool!==undefined ? {tool:{...structuredClone(m.tool),title:m.tool.title.trim(),
      description:m.tool.description.trim(),readOnlyHint:m.tool.readOnlyHint===true}} : {}),
    ...(m.webhook !== undefined ? { webhook:{ ratePerMinute:m.webhook.ratePerMinute,retrySafe:m.webhook.retrySafe,
      ...(m.webhook.dedupeHeader ? {dedupeHeader:m.webhook.dedupeHeader} : {}),
      ...(m.webhook.verify ? {verify:{secrets:[...m.webhook.verify.secrets]}} : {}),
      ...(m.webhook.signature ? {signature:{...m.webhook.signature}} : {}) } } : {}),
    ...(m.sync !== undefined ? { sync:{ binding:m.sync.binding,mode:m.sync.mode,
      ...(m.sync.allowPageContent === true ? {allowPageContent:true} : {}),
      ...(m.sync.group !== undefined ? {group:m.sync.group} : {}),
      ...(m.sync.mode === 'incremental' ? { allowDelete:m.sync.allowDelete === true } : {}) } } : {}) }, files: { ...input.files } };
}

// A project keeps independently authorized capabilities in one versioned source package.
export function capabilityPackage(project, key) {
  const capability = project.manifest.capabilities[key];
  if (!Object.hasOwn(project.manifest.capabilities,key) || !capability) fail();
  const suffix = ' · ' + key;
  return validatePackage({ manifest:{ ...capability,
    name:project.manifest.name.slice(0,100-suffix.length) + suffix }, files:project.files });
}

export function validateProject(input) {
  if (!record(input) || !record(input.manifest) || !record(input.files)) fail();
  const { schemaVersion, name, capabilities } = input.manifest;
  if (schemaVersion !== 2 || typeof name !== 'string' || !name.trim() || name.length > 100 ||
      !record(capabilities) || !Object.keys(capabilities).length || Object.keys(capabilities).length > 8) fail();
  const normalized = {};
  const providers = new Map();
  const commands = new Set();
  for (const [key, value] of Object.entries(capabilities)) {
    if (!isName(key) || !record(value)) fail();
    const { name:ignored, ...capability } = capabilityPackage({
      manifest:{ name:name.trim(), capabilities }, files:input.files,
    },key).manifest;
    if (capability.block?.slashCommand) {
      if (commands.has(capability.block.slashCommand)) fail();
      commands.add(capability.block.slashCommand);
    }
    for (const [provider,config] of Object.entries(capability.oauthProviders ?? {})) {
      const serialized=JSON.stringify(config);
      if (providers.has(provider) && providers.get(provider)!==serialized) fail();
      providers.set(provider,serialized);
    }
    normalized[key] = capability;
  }
  return { manifest:{ schemaVersion:2, name:name.trim(), capabilities:normalized }, files:{ ...input.files } };
}

// Field IDs are opaque AppFlowy identifiers, including short IDs.
export function validateConfiguration(manifest, value = {}) {
  if (!record(value) || Object.keys(value).some(key => !['pages','properties'].includes(key))) fail();
  const pages = value.pages ?? {}, properties = value.properties ?? {};
  if (!record(pages) || Object.keys(pages).length !== Object.keys(manifest.pages ?? {}).length ||
      Object.keys(pages).some(key => !Object.hasOwn(manifest.pages ?? {},key) ||
        typeof pages[key] !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pages[key])) ||
      !record(properties) || Object.keys(properties).length !== Object.keys(manifest.properties ?? {}).length) fail();
  for (const [binding,fields] of Object.entries(manifest.properties ?? {})) {
    const mapping = properties[binding];
    if (!record(mapping) || Object.keys(mapping).length !== Object.keys(fields).length ||
        Object.keys(fields).some(key => !Object.hasOwn(mapping,key) || typeof mapping[key] !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(mapping[key])) ||
        new Set(Object.values(mapping)).size !== Object.keys(mapping).length) fail();
  }
  return { pages:{ ...pages }, properties:{ ...properties } };
}

export function validateBindings(manifest, value = {}) {
  if (!record(value) || Object.keys(value).length !== Object.keys(manifest.databases).length) fail();
  for (const name of Object.keys(manifest.databases)) {
    if (typeof value[name] !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value[name])) fail();
  }
  return { ...value };
}
