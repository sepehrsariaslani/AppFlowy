import { signAgentRequest } from '../local-mcp/agent-bridge.js';
import { Problem } from './security.js';

const string = {type:'string'};
const tool = (name, description, properties, write=false) => ({
  name, description, write, forceApproval:write,
  parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
});

export const workspaceMcpTools = [
  tool('mcp_search','Search all built-in workspace MCP tools by name or description. Use an empty query to browse; offset is a decimal string, starting at 0.',{query:string,offset:string}),
  tool('mcp_describe','Read the input schema and safety classification of a workspace MCP tool before calling it.',{name:string}),
  tool('mcp_prepare','Prepare a private custom-component draft or read-only preview. Only generate_worker_component and preview_worker_component are allowed. arguments_json must match the described schema.',{name:string,arguments_json:string}),
  tool('mcp_read','Call a read-only workspace MCP tool. arguments_json is a JSON object matching its described schema.',{name:string,arguments_json:string}),
  tool('mcp_write','Request a workspace MCP change. Describe the tool first and supply its exact arguments as JSON. Each change requires user approval.',{name:string,arguments_json:string},true),
];

export const connectedToolGateway = [
  tool('connected_search','Search connected tools and published worker tools. Offset is a decimal string.',{query:string,offset:string}),
  tool('connected_describe','Read the input schema of a connected tool.',{name:string}),
  tool('connected_read','Call a read-only connected tool with its arguments as a JSON object.',{name:string,arguments_json:string}),
  tool('connected_write','Request approval to call a connected tool with its arguments as a JSON object.',{name:string,arguments_json:string},true),
];

export function makeWorkspaceMcp({auth,secret,url='http://appflowy_mcp:8002',fetchImpl=fetch}) {
  const origin=new URL(url);
  if (origin.protocol!=='http:' || !['appflowy_mcp','localhost','127.0.0.1'].includes(origin.hostname) ||
      origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash)
    throw new Error('Invalid internal MCP address');
  return {
    async execute(p,tool,args) {
      let payload;
      if (tool.name==='mcp_search') {
        if (!/^\d{1,8}$/.test(args.offset)) throw new Problem(400,'invalid_arguments');
        payload={action:'search',query:args.query,offset:Number(args.offset)};
      } else if (tool.name==='mcp_describe') payload={action:'describe',name:args.name};
      else {
        let value;
        try { value=JSON.parse(args.arguments_json); } catch { throw new Problem(400,'invalid_arguments'); }
        if (!value || Array.isArray(value) || typeof value!=='object') throw new Problem(400,'invalid_arguments');
        if (tool.name==='mcp_prepare' && !['generate_worker_component','preview_worker_component'].includes(args.name))
          throw new Problem(403,'access_denied');
        payload={action:tool.name==='mcp_read' ? 'read' : tool.name==='mcp_prepare' ? 'prepare' : 'write',name:args.name,arguments:value,
          approved:tool.name==='mcp_write'};
      }
      const token=await auth.workspace(p);
      const body=JSON.stringify({...payload,workspaceId:p.workspace,token});
      const timestamp=String(Date.now());
      let response;
      try {
        response=await fetchImpl(new URL('/internal/agent-tools',origin),{method:'POST',redirect:'error',
          signal:AbortSignal.timeout(payload.name==='generate_worker_component' ? 250000 : 120000),headers:{'content-type':'application/json','x-agent-time':timestamp,
            'x-agent-signature':signAgentRequest(secret,timestamp,body)},body});
      } catch { throw new Problem(503,'mcp_unavailable'); }
      let result;
      try { result=await response.json(); } catch { throw new Problem(503,'mcp_unavailable'); }
      if (!response.ok) {
        const codes=new Set(['VALIDATION_ERROR','PERMISSION_DENIED','VERSION_CONFLICT','RESOURCE_NOT_FOUND',
          'UNSUPPORTED_CAPABILITY','UPSTREAM_ERROR','RATE_LIMITED','PARTIAL_FAILURE','BUILD_FAILED']);
        if (typeof payload.name==='string' && /^(generate_worker_component|preview_worker_component|get_worker_(draft|preview|component_location|instance)|call_worker_(preview|instance)|publish_worker_component|create_custom_(database_view|view|block|page)|create_html_element|edit_custom_component|install_worker_component|remove_worker_component|read_worker_instance)$/.test(payload.name) &&
            codes.has(result?.error)) {
          const details=result.error==='PARTIAL_FAILURE' && result.details
            ? Object.fromEntries(['instance_id','page_id','worker_id'].filter(key=>
              typeof result.details[key]==='string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(result.details[key]))
              .map(key=>[key,result.details[key]]).concat(typeof result.details.version==='number' && Number.isSafeInteger(result.details.version)
                ? [['version',result.details.version]] : [],typeof result.details.cause==='string' && /^[A-Z_]{1,40}$/.test(result.details.cause)
                  ? [['cause',result.details.cause]] : []))
            : result.error==='BUILD_FAILED' && typeof result.details?.diagnostic==='string'
              ? {diagnostic:result.details.diagnostic.slice(0,200)} : undefined;
          return {error:result.error,...(details ? {details} : {})};
        }
        throw new Problem(response.status===403 ? 403 : 502,response.status===403 ? 'access_denied' : 'mcp_unavailable');
      }
      return result.result === undefined ? result : result.result;
    },
  };
}
