import assert from 'node:assert/strict';
import test from 'node:test';
import { compactToolDefinitions } from './compact-tools.js';
import { MANAGEMENT_TOOLS } from './tool-profiles.js';
import { executeExtended, extendedDefinitions, validateSchema } from './workspace-tools.js';

const workspace='12345678-1234-4234-8234-123456789abc';
const database='12345678-1234-4234-8234-123456789bbb';
const templateId='template_12345678';
const names=['list_database_print_templates','get_database_print_template','create_database_print_template',
  'update_database_print_template','delete_database_print_template'];

test('print-template tools appear in full, management and compact MCP inventories',()=>{
  const full=new Set(extendedDefinitions.map(item=>item.name));
  const compact=compactToolDefinitions(extendedDefinitions);
  for (const name of names) {
    assert.ok(full.has(name),name+' missing from full MCP');
    assert.ok(MANAGEMENT_TOOLS.includes(name),name+' missing from management MCP');
    assert.ok(compact.operations.has(name),name+' missing from compact MCP');
  }
  assert.throws(()=>validateSchema(extendedDefinitions.find(item=>item.name==='create_database_print_template').inputSchema,
    {database_id:database,name:'Invoice',template:{basePdf:{},schemas:[[]]},idempotency_key:'missing'}));
});

test('MCP print tools call the authenticated Agent route and return stored template metadata',async()=>{
  const calls=[];
  const context={workspaceId:workspace,userId:'user',token:'opaque-access-token',agentsUrl:'http://hambaft_agents:8030',
    agentsFetch:async(url,options)=>{
      calls.push({url:new URL(url),options});
      return new Response(JSON.stringify({id:templateId,revision:1,name:'Invoice',createdAt:100,updatedAt:100,
        template:{basePdf:{width:210,height:297,padding:[12,12,12,12]},schemas:[[]]}}),{status:200});
    }};
  const result=await executeExtended('get_database_print_template',{database_id:database,template_id:templateId},context);
  assert.equal(result.id,templateId);
  assert.equal(calls[0].url.pathname,`/agent-api/w/${workspace}/workers/print-templates/${database}/${templateId}`);
  assert.equal(calls[0].options.headers.authorization,'Bearer opaque-access-token');
  assert.equal(calls[0].options.redirect,'error');
  await executeExtended('create_database_print_template',{database_id:database,name:'Invoice',
    template:{basePdf:{width:210,height:297,padding:[12,12,12,12]},schemas:[[]]},idempotency_key:'print-operation-0001'},context);
  assert.equal(JSON.parse(calls[1].options.body).idempotencyKey,'print-operation-0001');
});

test('MCP print-template failures map to safe errors without returning upstream payloads',async()=>{
  const context={workspaceId:workspace,userId:'user',token:'opaque-access-token',agentsUrl:'http://hambaft_agents:8030',
    agentsFetch:async()=>new Response(JSON.stringify({error:'print_template_missing',token:'must-not-escape'}),{status:404})};
  await assert.rejects(executeExtended('get_database_print_template',{database_id:database,template_id:templateId},context),
    error=>error.code==='RESOURCE_NOT_FOUND' && !JSON.stringify(error).includes('must-not-escape'));
});
