import { Problem, requireId, textValue } from './security.js';

const string = {type:'string'};
const schema = properties => ({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const definitions = [
  ['search_pages','Search accessible pages.',{query:string},false],
  ['list_databases','List accessible workspace databases.',{},false],
  ['database_fields','Read database fields.',{database_id:string},false],
  ['query_database','Read up to 100 database rows.',{database_id:string},false],
  ['create_database_row','Create a database row. Cells are a JSON object encoded as a string.',{database_id:string,cells_json:string},true],
  ['read_page','Read an accessible page.',{page_id:string},false],
  ['create_page','Create a page under a parent with text content.',{parent_id:string,name:string,body:string},true],
  ['append_text','Append paragraphs to a page.',{page_id:string,body:string},true],
  ['rename_page','Rename a page.',{page_id:string,name:string},true],
  ['propose_skill','Propose a reusable skill for user review.',{name:string,instructions:string},true],
];
export const toolCatalog = definitions.map(([name,description,props,write]) => ({name,description,parameters:schema(props),write}));
export function validateArgs(tool,args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Problem(400,'invalid_arguments');
  const keys=Object.keys(tool.parameters.properties);
  if (Object.keys(args).length!==keys.length || keys.some(k=>typeof args[k]!=='string' || args[k].length>20000)) throw new Problem(400,'invalid_arguments');
  for (const k of keys) if (k.endsWith('_id')) requireId(args[k]);
  return args;
}
export async function readDocument(auth,base,id,token) {
  // The page endpoint checks folder access and the collab endpoint checks
  // document access using the same user's credentials.
  const page=await auth.cloud(base+'/page-view/'+id,token);
  const document=await auth.cloud('/api/workspace/v1/'+base.split('/').pop()+'/collab/'+id+'/json?collab_type=0',token);
  return {view:page.view,collab:document.collab};
}
const paragraphs=body=>body.split('\n').map(line=>({type:'paragraph',data:{delta:[{insert:line}]}}));
export async function executeTool(name,args,p,auth,store) {
  const tool=toolCatalog.find(t=>t.name===name);
  if (!tool) throw new Problem(403,'tool_denied');
  validateArgs(tool,args);
  const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
  const call=(path,options)=>auth.cloud(base+path,token,options);
  if (name==='search_pages') {
    // Search names in the permission-filtered folder without invoking a
    // separate embedding provider or generating additional model charges.
    const folder=await call('/folder?depth=10'), query=args.query.toLocaleLowerCase();
    const found=[];
    const visit=views=>{ for (const v of views ?? []) {
      if (typeof v.name==='string' && v.name.toLocaleLowerCase().includes(query)) found.push({id:v.view_id ?? v.id,name:v.name});
      visit(v.children);
    }};
    visit(Array.isArray(folder) ? folder : folder?.children ?? folder?.outline);
    return found.slice(0,100);
  }
  if (name==='list_databases') return await call('/database');
  if (name==='database_fields') return await call('/database/'+args.database_id+'/fields');
  if (name==='query_database') {
    const refs=await call('/database/'+args.database_id+'/row');
    if (!Array.isArray(refs)) throw new Problem(502,'cloud_unavailable');
    const ids=refs.slice(0,100).map(r=>r.id).filter(x=>typeof x==='string');
    if (!ids.length) return {rows:[],truncated:false};
    const q=new URLSearchParams({ids:ids.join(','),with_doc:'false'});
    return {rows:await call('/database/'+args.database_id+'/row/detail?'+q),truncated:refs.length>ids.length};
  }
  if (name==='create_database_row') {
    let cells;
    try { cells=JSON.parse(args.cells_json); } catch { throw new Problem(400,'invalid_arguments'); }
    if (!cells || Array.isArray(cells) || typeof cells!=='object') throw new Problem(400,'invalid_arguments');
    const fields=await call('/database/'+args.database_id+'/fields');
    const byId=new Map(fields.map(f=>[f.id,f]));
    for (const id of Object.keys(cells)) if (!byId.has(id) || /relation|formula|rollup|created.?time|last.?edited/i.test(String(byId.get(id).field_type))) throw new Problem(400,'invalid_arguments');
    return await call('/database/'+args.database_id+'/row',{method:'POST',body:{cells,document:null}});
  }
  if (name==='read_page') return await readDocument(auth,base,args.page_id,token);
  if (name==='create_page') return await call('/page-view',{method:'POST',body:{parent_view_id:args.parent_id,layout:0,name:textValue(args.name,160),page_data:{type:'page',children:paragraphs(args.body)}}});
  if (name==='append_text') return await call('/page-view/'+args.page_id+'/append-block',{method:'POST',body:{blocks:paragraphs(args.body)}});
  if (name==='rename_page') return await call('/page-view/'+args.page_id+'/update-name',{method:'POST',body:{name:textValue(args.name,160)}});
  if (name==='propose_skill') return await store.save(p,'skill',{name:args.name,instructions:args.instructions});
}
