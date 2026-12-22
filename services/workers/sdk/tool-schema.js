import { isIP } from 'node:net';

const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const forbidden=new Set(['__proto__','constructor','prototype']);
const formats=new Set(['email','uuid','date','time','date-time','uri','hostname','ipv4','ipv6','duration']);
const common=['description'];
const keysByType={
  object:['type','properties','required','additionalProperties'],
  array:['type','items','minItems','maxItems'],
  string:['type','enum','format','minLength','maxLength'],
  number:['type','enum','minimum','maximum'],
  integer:['type','enum','minimum','maximum'],
  boolean:['type','enum'],
  null:['type','enum'],
};
const fail=()=>{ throw new TypeError('invalid_tool_schema'); };
const integer=(value,max)=>Number.isSafeInteger(value) && value>=0 && value<=max;
const keysAllowed=(value,keys)=>Object.keys(value).every(key=>keys.includes(key));
const scalar=(type,value)=>type==='object' ? record(value) : type==='array' ? Array.isArray(value) :
  type==='null' ? value===null : type==='integer' ? Number.isSafeInteger(value) :
  type==='number' ? typeof value==='number' && Number.isFinite(value) : typeof value===type;

// Accept a bounded JSON Schema subset suitable for tool inputs and outputs.
// Only bounded local references are supported. Regular expressions are unsupported.
export function validateToolSchema(schema,{objectRoot=false}={}) {
  let bytes;
  try { bytes=new TextEncoder().encode(JSON.stringify(schema)).length; } catch { return fail(); }
  if (!bytes || bytes>32768 || objectRoot && schema?.type!=='object') fail();
  let nodes=0;
  const defs=schema?.$defs;
  if (defs!==undefined && (!record(defs) || Object.keys(defs).length>64 ||
      Object.keys(defs).some(key=>!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) || forbidden.has(key)))) fail();
  function visit(node,depth,refs=new Set()) {
    if (!record(node) || depth>10 || ++nodes>256 ||
        node.description!==undefined && (typeof node.description!=='string' || node.description.length>1000)) fail();
    const rootKeys=depth===0 && defs!==undefined ? ['$defs'] : [];
    if (node.$ref!==undefined) {
      const match=typeof node.$ref==='string' && /^#\/\$defs\/([a-zA-Z][a-zA-Z0-9_]{0,63})$/.exec(node.$ref);
      if (!keysAllowed(node,[...common,'$ref',...rootKeys]) || !match || !defs ||
          !Object.hasOwn(defs,match[1]) || refs.has(match[1])) fail();
      visit(defs[match[1]],depth+1,new Set([...refs,match[1]])); return;
    }
    if (node.anyOf!==undefined) {
      if (!keysAllowed(node,[...common,'anyOf',...rootKeys]) || !Array.isArray(node.anyOf) ||
          node.anyOf.length<2 || node.anyOf.length>10) fail();
      node.anyOf.forEach(child=>visit(child,depth+1,refs)); return;
    }
    if (typeof node.type!=='string' || !Object.hasOwn(keysByType,node.type)) fail();
    const keys=keysByType[node.type];
    if (!keysAllowed(node,[...common,...keys,...rootKeys])) fail();
    if (node.type==='object') {
      if (!record(node.properties) || Object.keys(node.properties).length>64 || !Array.isArray(node.required) ||
          node.required.length>64 || new Set(node.required).size!==node.required.length ||
          node.required.some(key=>typeof key!=='string' || !Object.hasOwn(node.properties,key)) ||
          node.additionalProperties!==false) fail();
      for (const [key,child] of Object.entries(node.properties)) {
        if (!key || key.length>128 || forbidden.has(key)) fail();
        visit(child,depth+1,refs);
      }
    } else if (node.type==='array') {
      if (node.minItems!==undefined && !integer(node.minItems,1000) ||
          node.maxItems!==undefined && !integer(node.maxItems,1000) ||
          node.minItems!==undefined && node.maxItems!==undefined && node.minItems>node.maxItems) fail();
      visit(node.items,depth+1,refs);
    } else {
      if (node.enum!==undefined && (!Array.isArray(node.enum) || !node.enum.length || node.enum.length>100 ||
          node.enum.some(value=>!scalar(node.type,value) || typeof value==='string' && value.length>32768) ||
          new Set(node.enum).size!==node.enum.length)) fail();
      if (node.type==='string' && (node.format!==undefined && !formats.has(node.format) ||
          node.minLength!==undefined && !integer(node.minLength,32768) ||
          node.maxLength!==undefined && !integer(node.maxLength,32768) ||
          node.minLength!==undefined && node.maxLength!==undefined && node.minLength>node.maxLength)) fail();
      if (['number','integer'].includes(node.type) && (
          node.minimum!==undefined && !Number.isFinite(node.minimum) ||
          node.maximum!==undefined && !Number.isFinite(node.maximum) ||
          node.minimum!==undefined && node.maximum!==undefined && node.minimum>node.maximum)) fail();
    }
  }
  visit(schema,0);
  if (defs) for (const [name,child] of Object.entries(defs)) visit(child,1,new Set([name]));
  return schema;
}

function validFormat(format,value) {
  const date=/^\d{4}-\d{2}-\d{2}$/;
  const validDate=s=>date.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
  switch (format) {
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case 'uuid': return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    case 'date': return validDate(value);
    case 'time': return /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value);
    case 'date-time': return /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) &&
      validDate(value.slice(0,10)) && !Number.isNaN(Date.parse(value));
    case 'uri': try { return Boolean(new URL(value).protocol); } catch { return false; }
    case 'hostname': return value.length<=253 && value.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
    case 'ipv4': return isIP(value)===4;
    case 'ipv6': return isIP(value)===6;
    case 'duration': return /^P(?=\d|T\d)(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?$/.test(value);
    default: return true;
  }
}

// Call validateToolSchema before validating values from a published descriptor.
export function matchesToolSchema(schema,value,root=schema) {
  if (schema.$ref) return matchesToolSchema(root.$defs[schema.$ref.slice('#/$defs/'.length)],value,root);
  if (schema.anyOf) return schema.anyOf.some(child=>matchesToolSchema(child,value,root));
  if (!scalar(schema.type,value)) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type==='object') {
    if (!record(value) || schema.required.some(key=>!Object.hasOwn(value,key))) return false;
    return Object.entries(value).every(([key,item])=>Object.hasOwn(schema.properties,key) &&
      matchesToolSchema(schema.properties[key],item,root));
  }
  if (schema.type==='array') return Array.isArray(value) &&
    (schema.minItems===undefined || value.length>=schema.minItems) &&
    (schema.maxItems===undefined || value.length<=schema.maxItems) && value.every(item=>matchesToolSchema(schema.items,item,root));
  if (schema.type==='string') return (schema.minLength===undefined || [...value].length>=schema.minLength) &&
    (schema.maxLength===undefined || [...value].length<=schema.maxLength) && (!schema.format || validFormat(schema.format,value));
  if (['number','integer'].includes(schema.type)) return (schema.minimum===undefined || value>=schema.minimum) &&
    (schema.maximum===undefined || value<=schema.maximum);
  return true;
}

export function validateToolDescriptor(tool) {
  if (!record(tool) || !keysAllowed(tool,['title','description','inputSchema','outputSchema','readOnlyHint']) ||
      typeof tool.title!=='string' || !tool.title.trim() || tool.title.length>100 ||
      typeof tool.description!=='string' || !tool.description.trim() || tool.description.length>1000 ||
      tool.readOnlyHint!==undefined && typeof tool.readOnlyHint!=='boolean') fail();
  validateToolSchema(tool.inputSchema,{objectRoot:true});
  if (tool.outputSchema!==undefined) validateToolSchema(tool.outputSchema);
  return tool;
}
