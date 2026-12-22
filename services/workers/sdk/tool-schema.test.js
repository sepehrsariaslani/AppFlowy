import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesToolSchema, validateToolDescriptor, validateToolSchema } from './tool-schema.js';
import { j } from './schema-builder.js';

const schema={type:'object',properties:{
  email:{type:'string',format:'email',description:'Customer email'},
  limit:{anyOf:[{type:'integer',minimum:1,maximum:100},{type:'null'}]},
  statuses:{type:'array',items:{type:'string',enum:['open','closed']},maxItems:5},
},required:['email','limit','statuses'],additionalProperties:false};

test('validates bounded structured tool inputs and outputs',()=>{
  const tool={title:'Find customer',description:'Find a customer by email.',inputSchema:schema,
    outputSchema:{type:'boolean'},readOnlyHint:true};
  assert.equal(validateToolDescriptor(tool),tool);
  assert.equal(matchesToolSchema(schema,{email:'a@example.com',limit:null,statuses:['open']}),true);
  for (const value of [
    {email:'bad',limit:1,statuses:[]},{email:'a@example.com',limit:101,statuses:[]},
    {email:'a@example.com',limit:1,statuses:['unknown']},{email:'a@example.com',statuses:[]},
    {email:'a@example.com',limit:1,statuses:[],extra:true},null,
  ]) assert.equal(matchesToolSchema(schema,value),false);
  assert.equal(matchesToolSchema({type:'string',format:'date' },'2026-02-28'),true);
  assert.equal(matchesToolSchema({type:'string',format:'date' },'2026-02-31'),false);
  assert.equal(matchesToolSchema({type:'string',format:'ipv6'},'::1'),true);
});

test('rejects unsupported, unsafe and excessive schemas',()=>{
  const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
  for (const value of [
    {$ref:'https://example.com/schema'}, {type:'string',pattern:'(a+)+$'}, {type:'object',properties:{}},
    {type:'array'}, {type:'number',minimum:10,maximum:1}, {type:'string',format:'unknown'},
    {type:'constructor'}, {anyOf:[{type:'string'}]},
    object(Object.fromEntries([['__proto__',{type:'string'}]])),
    {...object({a:{type:'string'}}),required:['missing']},
  ]) assert.throws(()=>validateToolSchema(value),/invalid_tool_schema/);
  let deep={type:'string'};
  for (let i=0;i<12;i++) deep={type:'array',items:deep};
  assert.throws(()=>validateToolSchema(deep),/invalid_tool_schema/);
  assert.throws(()=>validateToolSchema({type:'string'},{objectRoot:true}),/invalid_tool_schema/);
});
test('resolves bounded local definitions and rejects cycles and remote references',()=>{
  const schema={type:'object',properties:{customer:{$ref:'#/$defs/customer'}},required:['customer'],
    additionalProperties:false,$defs:{customer:{type:'object',properties:{name:{type:'string'}},
      required:['name'],additionalProperties:false}}};
  validateToolSchema(schema,{objectRoot:true});
  assert.equal(matchesToolSchema(schema,{customer:{name:'Ada'}}),true);
  assert.equal(matchesToolSchema(schema,{customer:{name:2}}),false);
  const cyclic=structuredClone(schema); cyclic.$defs.customer.properties.name={$ref:'#/$defs/customer'};
  assert.throws(()=>validateToolSchema(cyclic),/invalid_tool_schema/);
  const external=structuredClone(schema); external.properties.customer={$ref:'https://example.com/schema'};
  assert.throws(()=>validateToolSchema(external),/invalid_tool_schema/);
});
test('schema builders produce independently serializable contracts',()=>{
  const customer=j.object({email:j.email().describe('Customer email'),
    limit:j.integer().nullable(),statuses:j.array(j.enum('open','closed'),{maxItems:5})});
  const schema=JSON.parse(JSON.stringify(customer));
  validateToolSchema(schema,{objectRoot:true});
  assert.deepEqual(schema.required,['email','limit','statuses']);
  assert.equal(matchesToolSchema(schema,{email:'a@example.com',limit:null,statuses:['open']}),true);
  assert.equal(matchesToolSchema(schema,{email:'wrong',limit:null,statuses:[]}),false);
  const copy=customer.toJSON(); copy.properties.email.type='number';
  assert.equal(customer.toJSON().properties.email.type,'string');
  assert.throws(()=>j.object({bad:'string'}),/invalid_tool_schema/);
});
