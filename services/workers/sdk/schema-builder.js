// Builders serialize directly to JSON Schema for a tool's published contract.
class SchemaBuilder {
  #schema;
  constructor(schema) { this.#schema=structuredClone(schema); }
  describe(description) {
    if (typeof description!=='string') throw new TypeError('invalid_tool_schema');
    return new SchemaBuilder({...this.#schema,description});
  }
  nullable() { return new SchemaBuilder({anyOf:[this.toJSON(),{type:'null'}]}); }
  toJSON() { return structuredClone(this.#schema); }
}
const schema=value=>{
  if (!(value instanceof SchemaBuilder)) throw new TypeError('invalid_tool_schema');
  return value.toJSON();
};
const primitive=type=>()=>new SchemaBuilder({type});
const format=name=>()=>new SchemaBuilder({type:'string',format:name});
export const j=Object.freeze({
  object(properties) {
    if (!properties || typeof properties!=='object' || Array.isArray(properties)) throw new TypeError('invalid_tool_schema');
    return new SchemaBuilder({type:'object',properties:Object.fromEntries(Object.entries(properties)
      .map(([key,value])=>[key,schema(value)])),required:Object.keys(properties),additionalProperties:false});
  },
  array(item,options={}) {
    return new SchemaBuilder({type:'array',items:schema(item),
      ...(options.minItems===undefined ? {} : {minItems:options.minItems}),
      ...(options.maxItems===undefined ? {} : {maxItems:options.maxItems})});
  },
  string:primitive('string'), number:primitive('number'), integer:primitive('integer'),
  boolean:primitive('boolean'), datetime:format('date-time'), date:format('date'), time:format('time'),
  duration:format('duration'), email:format('email'), hostname:format('hostname'),
  ipv4:format('ipv4'), ipv6:format('ipv6'), uuid:format('uuid'), uri:format('uri'),
  enum(...values) {
    if (!values.length || !['string','number'].includes(typeof values[0]) ||
        values.some(value=>typeof value!==typeof values[0])) throw new TypeError('invalid_tool_schema');
    return new SchemaBuilder({type:typeof values[0],enum:values});
  },
  anyOf(...values) {
    if (values.length<2) throw new TypeError('invalid_tool_schema');
    return new SchemaBuilder({anyOf:values.map(schema)});
  },
  ref(path) { return new SchemaBuilder({$ref:path}); },
});
