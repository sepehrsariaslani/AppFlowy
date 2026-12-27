export type OAuthProviderConfig = {
  authorizationUrl:string; tokenUrl:string; clientIdSecret:string; clientSecret?:string;
  scopes:string[]; resourceOrigins:string[]; authorizationParams?:Record<string,string>; accessTokenExpireMs?:number;
};
export type ManagedFieldType = 'title'|'text'|'number'|'date'|'checkbox'|'url'|'select'|'multi_select'|'person'|'relation';
export type ManagedField = {type:ManagedFieldType;options?:{name:string;color?:string}[];
  target?:string;twoWay?:boolean;relatedPropertyName?:string;singlePerson?:boolean};
export type ManagedDatabase = {type:'managed'|'attached';initialTitle:string;primaryKeyProperty:string;
  schema:{properties:Record<string,ManagedField>}};
export type ProjectCapability = {
  kind: string;
  entry: string;
  block?: {name:string;description?:string;icon?:string;slashCommand?:string};
  placements?: string[];
  databases?: Record<string,string>;
  databasePages?: Record<string,'read'|'write'>;
  managedDatabases?: Record<string,ManagedDatabase>;
  pages?: Record<string,string>;
  pageActions?: Record<string,PageAction[]>;
  properties?: Record<string,Record<string,{ name:string; type:string }>>;
  secrets?: string[];
  origins?: string[];
  oauth?: string[];
  oauthProviders?: Record<string,OAuthProviderConfig>;
  pacers?: Record<string,{origin:string;intervalMs:number}>;
  rowAccess?: string;
  users?: {scope:'viewer'|'workspace';email?:boolean};
  navigationOrigins?:string[];
  allowReplace?: boolean;
  sync?: { binding:string; mode:'incremental'|'replace'; allowDelete?:boolean; allowPageContent?:boolean; group?:string };
  webhook?: { ratePerMinute:number; retrySafe:boolean; dedupeHeader?:string;
    signature?: { header:string; secret:string; prefix:''|'sha256=' }; verify?: {secrets:string[]} };
  tool?: { title:string; description:string; readOnlyHint?:boolean;
    inputSchema:Record<string,unknown>|string; outputSchema?:Record<string,unknown>|string };
};
export type ProjectManifest = { schemaVersion:2; name:string; capabilities:Record<string,ProjectCapability> };
export type PublishedCapability = { id:string; version:number; kind:string };
export type ProjectResult = {
  id:string; version:number; manifest:ProjectManifest; files:Record<string,string>;
  capabilities:Record<string,PublishedCapability>;
  retiredCapabilities?:Record<string,PublishedCapability>;
};
export type ProjectPublication = Pick<ProjectResult,'id'|'version'|'capabilities'>;

const record = (value:unknown): value is Record<string,unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
export const managedFieldTypes:ManagedFieldType[] = ['title','text','number','date','checkbox','url','select','multi_select','person','relation'];
export const validManagedName = (value:unknown):value is string => typeof value==='string' && value===value.trim() && value.length>0 && value.length<=100 &&
  !/[\u0000-\u001f\u007f]/.test(value) && !['constructor','prototype','__proto__'].includes(value);
export function validManagedDraft(cap:ProjectCapability) {
  const declarations=cap.managedDatabases ?? {};
  if (!record(declarations) || Object.keys(declarations).length>20 ||
      Object.keys(declarations).length && !['database','sync'].includes(cap.kind)) return false;
  return Object.entries(declarations).every(([binding,decl])=>{
    if (!validCapabilityKey(binding) || cap.databases?.[binding]!=='write' || !record(decl) ||
        !['managed','attached'].includes(decl.type) || !validManagedName(decl.initialTitle) ||
        !validManagedName(decl.primaryKeyProperty) || !record(decl.schema) || !record(decl.schema.properties)) return false;
    const entries=Object.entries(decl.schema.properties);
    if (!entries.length || entries.length>20 || entries.filter(([,f])=>f?.type==='title').length!==1 ||
        !['title','text'].includes(decl.schema.properties[decl.primaryKeyProperty]?.type)) return false;
    return entries.every(([name,field])=>validManagedName(name) && record(field) && managedFieldTypes.includes(field.type) &&
      (['select','multi_select'].includes(field.type) ? Array.isArray(field.options) && field.options.length<=100 &&
        field.options.every(option=>record(option) && validManagedName(option.name) && (option.color===undefined || typeof option.color==='string')) &&
        new Set(field.options.map(option=>option.name)).size===field.options.length : field.options===undefined) &&
      (field.type==='relation' ? typeof field.target==='string' && Object.hasOwn(declarations,field.target) &&
        (field.twoWay===undefined || typeof field.twoWay==='boolean') &&
        (field.twoWay ? typeof field.relatedPropertyName==='string' && validManagedName(field.relatedPropertyName) : field.relatedPropertyName===undefined)
        : field.target===undefined && field.twoWay===undefined && field.relatedPropertyName===undefined) &&
      (field.singlePerson===undefined || field.type==='person' && typeof field.singlePerson==='boolean'));
  });
}
const managedStructure = (value:unknown) => record(value) && Object.values(value).every(decl=>
  record(decl) && ['managed','attached'].includes(String(decl.type)) && typeof decl.initialTitle==='string' &&
  typeof decl.primaryKeyProperty==='string' && record(decl.schema) && record(decl.schema.properties) &&
  Object.values(decl.schema.properties).every(field=>record(field) && managedFieldTypes.includes(field.type as ManagedFieldType) &&
    (field.options===undefined || Array.isArray(field.options) && field.options.every(option=>
      record(option) && typeof option.name==='string' && (option.color===undefined || typeof option.color==='string'))) &&
    (field.target===undefined || typeof field.target==='string') &&
    (field.twoWay===undefined || typeof field.twoWay==='boolean') &&
    (field.relatedPropertyName===undefined || typeof field.relatedPropertyName==='string') &&
    (field.singlePerson===undefined || typeof field.singlePerson==='boolean')));

export type PageAction = 'insert'|'archive'|'metadata'|'content'|'descendants'|'editDescendants';
export function validBlockDraft(cap:ProjectCapability) {
  const b=cap.block;
  return b===undefined || Boolean(cap.kind==='customBlock' && (cap.placements ?? ['block']).includes('block') &&
    record(b) && typeof b.name==='string' && b.name.trim() && b.name.length<=128 &&
    (b.description===undefined || typeof b.description==='string' && b.description.trim() && b.description.length<=1024) &&
    (b.icon===undefined || typeof b.icon==='string' && b.icon.length<=32 && /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(b.icon)) &&
    (b.slashCommand===undefined || typeof b.slashCommand==='string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(b.slashCommand)));
}
const pageActionStructure = (value:unknown,pages:unknown) => record(value) && record(pages) &&
  Object.entries(value).every(([key,actions])=>['read','write'].includes(String(pages[key])) && Array.isArray(actions) && actions.length>0 &&
    actions.length<=6 && actions.every(action=>['insert','archive','metadata','content','descendants','editDescendants'].includes(action) &&
      (pages[key]==='write' || action==='descendants')) && new Set(actions).size===actions.length &&
    (!actions.includes('editDescendants') || actions.includes('descendants')));

export function projectManifest(source:string): ProjectManifest | undefined {
  try {
    const parsed = JSON.parse(source) as {manifest?:unknown;files?:unknown};
    const value = parsed?.manifest;
    if (!record(value) || value.schemaVersion !== 2 || typeof value.name !== 'string' || !record(value.capabilities))
      return undefined;
    if (!record(parsed.files) || Object.values(parsed.files).some(file => typeof file !== 'string')) return undefined;
    const strings = (v:unknown) => Array.isArray(v) && v.every(item => typeof item === 'string');
    const stringMap = (v:unknown) => record(v) && Object.values(v).every(item => typeof item === 'string');
    if (Object.entries(value.capabilities).some(([key,cap]) => !validCapabilityKey(key) || !record(cap) ||
        typeof cap.kind !== 'string' || typeof cap.entry !== 'string' ||
        cap.managedDatabases !== undefined && !managedStructure(cap.managedDatabases) ||
        ['placements','secrets','origins','oauth','navigationOrigins'].some(k => cap[k] !== undefined && !strings(cap[k])) ||
        cap.users !== undefined && (!record(cap.users) || !['viewer','workspace'].includes(String(cap.users.scope)) ||
          cap.users.email!==undefined && typeof cap.users.email!=='boolean') ||
        ['databases','pages'].some(k => cap[k] !== undefined && !stringMap(cap[k])) ||
        cap.pageActions !== undefined && !pageActionStructure(cap.pageActions,cap.pages) ||
        cap.databasePages !== undefined && (!record(cap.databasePages) || Object.entries(cap.databasePages).some(([key,level])=>
          !['read','write'].includes(String(level)) || !['read','write'].includes(String((cap.databases as Record<string,unknown> | undefined)?.[key])) ||
          level==='write' && (cap.databases as Record<string,unknown> | undefined)?.[key]!=='write')) ||
        cap.rowAccess !== undefined && typeof cap.rowAccess !== 'string' ||
        cap.allowReplace !== undefined && typeof cap.allowReplace !== 'boolean' ||
        cap.tool !== undefined && (!record(cap.tool) || typeof cap.tool.title !== 'string' ||
          typeof cap.tool.description !== 'string' || cap.tool.readOnlyHint!==undefined && typeof cap.tool.readOnlyHint !== 'boolean' ||
          !(record(cap.tool.inputSchema) || typeof cap.tool.inputSchema === 'string') ||
          cap.tool.outputSchema!==undefined && !(record(cap.tool.outputSchema) || typeof cap.tool.outputSchema === 'string')) ||
        cap.sync !== undefined && (!record(cap.sync) || typeof cap.sync.binding !== 'string' ||
          !['incremental','replace'].includes(String(cap.sync.mode)) ||
          cap.sync.allowDelete !== undefined && typeof cap.sync.allowDelete !== 'boolean' ||
          cap.sync.allowPageContent !== undefined && typeof cap.sync.allowPageContent !== 'boolean' ||
          cap.sync.group !== undefined && (typeof cap.sync.group !== 'string' || !validCapabilityKey(cap.sync.group))) ||
        cap.webhook !== undefined && (!record(cap.webhook) || !Number.isSafeInteger(cap.webhook.ratePerMinute) ||
          typeof cap.webhook.retrySafe !== 'boolean' || cap.webhook.dedupeHeader !== undefined &&
          typeof cap.webhook.dedupeHeader !== 'string' || cap.webhook.signature !== undefined &&
          (!record(cap.webhook.signature) || typeof cap.webhook.signature.header !== 'string' ||
            typeof cap.webhook.signature.secret !== 'string' || !['','sha256='].includes(String(cap.webhook.signature.prefix))) ||
          cap.webhook.verify !== undefined && (!record(cap.webhook.verify) || !strings(cap.webhook.verify.secrets))) ||
        cap.oauthProviders !== undefined && (!record(cap.oauthProviders) || Object.values(cap.oauthProviders).some(p =>
          !record(p) || typeof p.authorizationUrl!=='string' || typeof p.tokenUrl!=='string' ||
          typeof p.clientIdSecret!=='string' || p.clientSecret!==undefined && typeof p.clientSecret!=='string' ||
          !strings(p.scopes) || !strings(p.resourceOrigins) ||
          p.authorizationParams!==undefined && !stringMap(p.authorizationParams) ||
          p.accessTokenExpireMs!==undefined && typeof p.accessTokenExpireMs!=='number')) ||
        cap.pacers !== undefined && (!record(cap.pacers) || Object.values(cap.pacers).some(p =>
          !record(p) || typeof p.origin !== 'string' || typeof p.intervalMs !== 'number')) ||
        cap.properties !== undefined && (!record(cap.properties) || Object.values(cap.properties).some(fields =>
          !record(fields) || Object.values(fields).some(field => !record(field) ||
            typeof field.name !== 'string' || typeof field.type !== 'string')))))
      return undefined;
    return value as ProjectManifest;
  } catch { return undefined; }
}

export function projectStarter() {
  return {
    manifest:{ schemaVersion:2, name:'', capabilities:{
      tool:{ kind:'tool', entry:'tool.ts' },
      webhook:{ kind:'webhook', entry:'webhook.ts',webhook:{ratePerMinute:60,retrySafe:false} },
    } },
    files:{
      'tool.ts':"export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n",
      'webhook.ts':capabilitySource('webhook'),
    },
  };
}

export function projectCapabilityPackage(source:string,key:string) {
  const manifest = projectManifest(source);
  if (!manifest || !Object.hasOwn(manifest.capabilities,key)) throw new Error('invalid_worker');
  const suffix = ' · ' + key;
  return { manifest:{ ...manifest.capabilities[key], name:manifest.name.slice(0,100-suffix.length) + suffix },
    files:(JSON.parse(source) as { files:Record<string,string> }).files };
}

export function projectFiles(source:string): Record<string,string> {
  try {
    const files = (JSON.parse(source) as { files?:unknown }).files;
    if (!record(files) || Object.values(files).some(value => typeof value !== 'string')) return {};
    return files as Record<string,string>;
  } catch { return {}; }
}

export function editProject(source:string, change:(project:{
  manifest:ProjectManifest; files:Record<string,string>;
}) => void): string {
  const manifest = projectManifest(source);
  if (!manifest) throw new Error('invalid_worker');
  const parsed = JSON.parse(source) as { manifest:ProjectManifest; files:Record<string,string> };
  if (!record(parsed.files)) throw new Error('invalid_worker');
  change(parsed);
  return JSON.stringify(parsed,null,2);
}

export const validCapabilityKey = (value:string) => /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
export const validProjectFile = (value:string) =>
  /^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(ts|tsx|js|jsx|mjs|css)$/.test(value);
export const browserKind = (kind:string) => ['customBlock','customView','customPage'].includes(kind);
const schemaDraft=(value:unknown,objectRoot=false):boolean=>{
  if (!record(value) || objectRoot && value.type!=='object') return false;
  if (new TextEncoder().encode(JSON.stringify(value)).length>32768) return false;
  const defs=value.$defs;
  const safeName=(key:string)=>/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) && !['constructor','prototype'].includes(key);
  if (defs!==undefined && (!record(defs) || Object.keys(defs).length>64 || !Object.keys(defs).every(safeName))) return false;
  const formats=['email','uuid','date','time','date-time','uri','hostname','ipv4','ipv6','duration'];
  const integer=(n:unknown,max:number)=>n===undefined || Number.isSafeInteger(n) && Number(n)>=0 && Number(n)<=max;
  const number=(n:unknown)=>n===undefined || typeof n==='number' && Number.isFinite(n);
  let count=0;
  const visit=(node:unknown,depth:number,refs:Set<string>,root=false):boolean=>{
    if (!record(node) || depth>10 || ++count>256 ||
        node.description!==undefined && (typeof node.description!=='string' || node.description.length>1000)) return false;
    const only=(keys:string[])=>Object.keys(node).every(key=>['description',...(root ? ['$defs'] : []),...keys].includes(key));
    if (node.$ref!==undefined) {
      const match=typeof node.$ref==='string' && /^#\/\$defs\/([a-zA-Z][a-zA-Z0-9_]{0,63})$/.exec(node.$ref);
      return Boolean(only(['$ref']) && match && record(defs) && Object.hasOwn(defs,match[1]) &&
        !refs.has(match[1]) && visit(defs[match[1]],depth+1,new Set([...refs,match[1]])));
    }
    if (node.anyOf!==undefined) return only(['anyOf']) && Array.isArray(node.anyOf) &&
      node.anyOf.length>=2 && node.anyOf.length<=10 && node.anyOf.every(child=>visit(child,depth+1,refs));
    if (node.type==='object') {
      const props=node.properties, required=node.required;
      return only(['type','properties','required','additionalProperties']) && record(props) &&
        Object.keys(props).length<=64 && Array.isArray(required) && new Set(required).size===required.length &&
        required.every(key=>typeof key==='string' && Object.hasOwn(props,key)) && node.additionalProperties===false &&
        Object.entries(props).every(([key,child])=>Boolean(key) && key.length<=128 &&
          !['__proto__','constructor','prototype'].includes(key) && visit(child,depth+1,refs));
    }
    if (node.type==='array') return only(['type','items','minItems','maxItems']) &&
      integer(node.minItems,1000) && integer(node.maxItems,1000) &&
      (node.minItems===undefined || node.maxItems===undefined || Number(node.minItems)<=Number(node.maxItems)) &&
      visit(node.items,depth+1,refs);
    const type=String(node.type);
    if (!['string','number','integer','boolean','null'].includes(type)) return false;
    const extra=type==='string' ? ['format','minLength','maxLength'] :
      ['number','integer'].includes(type) ? ['minimum','maximum'] : [];
    if (!only(['type','enum',...extra])) return false;
    if (node.enum!==undefined && (!Array.isArray(node.enum) || !node.enum.length || node.enum.length>100 ||
        new Set(node.enum).size!==node.enum.length || node.enum.some(v=>type==='null' ? v!==null :
          type==='integer' ? !Number.isSafeInteger(v) : typeof v!==type ||
          type==='number' && !Number.isFinite(v) || type==='string' && String(v).length>32768))) return false;
    if (type==='string') return (node.format===undefined || formats.includes(String(node.format))) &&
      integer(node.minLength,32768) && integer(node.maxLength,32768) &&
      (node.minLength===undefined || node.maxLength===undefined || Number(node.minLength)<=Number(node.maxLength));
    if (['number','integer'].includes(type)) return number(node.minimum) && number(node.maximum) &&
      (node.minimum===undefined || node.maximum===undefined || Number(node.minimum)<=Number(node.maximum));
    return true;
  };
  return visit(value,0,new Set(),true) && (!record(defs) ||
    Object.entries(defs).every(([key,node])=>visit(node,1,new Set([key]))));
};
export const validToolDraft = (value:unknown) => value===undefined || Boolean(record(value) &&
  typeof value.title==='string' && value.title.trim() && value.title.length<=100 &&
  typeof value.description==='string' && value.description.trim() && value.description.length<=1000 &&
  (value.readOnlyHint===undefined || typeof value.readOnlyHint==='boolean') &&
  schemaDraft(value.inputSchema,true) && (value.outputSchema===undefined || schemaDraft(value.outputSchema)));
export function capabilitySource(kind:string) {
  if (kind==='sync') return "export default async function run({ state }: { state: unknown }) {\n  return { changes: [], hasMore: false };\n}\n";
  if (kind==='webhook') return "import type { WebhookEvent, WebhookVerificationRequest, WebhookVerificationResponse } from '@hambaft/workers';\n\nexport function verify(request: WebhookVerificationRequest): WebhookVerificationResponse {\n  return { status: 401, deliver: false };\n}\n\nexport default async function run({ input }: { input: WebhookEvent[] }) {\n  return { received: input.length };\n}\n";
  return browserKind(kind)
    ? "export default function mount(root: HTMLElement) {\n  return () => { root.replaceChildren(); };\n}\n"
    : "export default async function run({ input }: { input: unknown }) {\n  return { input };\n}\n";
}
