import { validToolDraft } from './project-editor';

const tool=(inputSchema:unknown,outputSchema?:unknown)=>({title:'Lookup',description:'Find a record',inputSchema,outputSchema});
const object=(properties:Record<string,unknown>,required:string[]=[])=>({
  type:'object',properties,required,additionalProperties:false,
});

test('accepts nested visual fields and reusable structures',()=>{
  const input={...object({contact:{$ref:'#/$defs/Contact'},tags:{type:'array',items:{type:'string',enum:['a','b']}}},['contact']),
    $defs:{Contact:object({email:{type:'string',format:'email'}},['email'])}};
  expect(validToolDraft(tool(input,{anyOf:[{type:'number',minimum:0},{type:'null'}]}))).toBe(true);
});

test('rejects invalid constraints, missing references and circular definitions',()=>{
  expect(validToolDraft(tool(object({name:{type:'string',enum:['a','a']}})))).toBe(false);
  expect(validToolDraft(tool(object({name:{type:'string',minLength:5,maxLength:2}})))).toBe(false);
  expect(validToolDraft(tool(object({name:{$ref:'#/$defs/Missing'}})))).toBe(false);
  const cyclic={...object({name:{$ref:'#/$defs/Name'}}),$defs:{Name:{$ref:'#/$defs/Name'}}};
  expect(validToolDraft(tool(cyclic))).toBe(false);
});
