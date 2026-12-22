import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

import { type ProjectCapability, validCapabilityKey, validToolDraft } from './project-editor';

type Schema=Record<string,unknown>|string;
const emptySchema=()=>({type:'object',properties:{},required:[],additionalProperties:false});
const parse=(text:string):Schema=>{
  try {
    const value:unknown=JSON.parse(text);
    if (value && typeof value==='object' && !Array.isArray(value)) return value as Record<string,unknown>;
  } catch {}
  return text;
};
const format=(value:Schema)=>typeof value==='string' ? value : JSON.stringify(value,null,2);

function SchemaInput({label,value,onChange}: {label:string;value:Schema;onChange:(value:Schema)=>void}) {
  const [text,setText]=useState(()=>format(value));
  useEffect(()=>{
    if (JSON.stringify(parse(text))!==JSON.stringify(value)) setText(format(value));
  },[text,value]);
  return <TextArea label={label} value={text} onChange={next=>{
    setText(next); onChange(parse(next));
  }} rows={8} />;
}

const fieldTypes=['string','number','integer','boolean'] as const;
type FieldType=typeof fieldTypes[number];
type SimpleField={name:string;type:FieldType;description:string;required:boolean;nullable:boolean};
const record=(value:unknown):value is Record<string,unknown>=>Boolean(value && typeof value==='object' && !Array.isArray(value));
const only=(value:Record<string,unknown>,keys:string[])=>Object.keys(value).every(key=>keys.includes(key));

function simpleFields(value:Schema):SimpleField[]|undefined {
  if (!record(value) || !only(value,['type','properties','required','additionalProperties']) ||
      value.type!=='object' || !record(value.properties) || !Array.isArray(value.required) ||
      value.additionalProperties!==false || value.required.some(key=>typeof key!=='string' || !Object.hasOwn(value.properties as object,key)))
    return undefined;
  const fields:SimpleField[]=[];
  for (const [name,node] of Object.entries(value.properties)) {
    if (!record(node) || !only(node,['type','description','anyOf']) ||
        node.description!==undefined && typeof node.description!=='string') return undefined;
    const nullable=Array.isArray(node.anyOf);
    let type=node.type;
    if (nullable) {
      const variants=node.anyOf as unknown[];
      if (type!==undefined || variants.length!==2 || !record(variants[0]) || !only(variants[0],['type']) ||
          !record(variants[1]) || variants[1].type!=='null' || !only(variants[1],['type'])) return undefined;
      type=variants[0].type;
    }
    if (!fieldTypes.includes(type as FieldType)) return undefined;
    fields.push({name,type:type as FieldType,description:typeof node.description==='string' ? node.description : '',
      required:value.required.includes(name),nullable});
  }
  return fields;
}

function fieldSchema(fields:SimpleField[]):Record<string,unknown> {
  return {type:'object',properties:Object.fromEntries(fields.map(field=>[field.name,{
    ...(field.nullable ? {anyOf:[{type:field.type},{type:'null'}]} : {type:field.type}),
    ...(field.description ? {description:field.description} : {}),
  }])),required:fields.filter(field=>field.required).map(field=>field.name),additionalProperties:false};
}

function InputSchemaSettings({value,onChange,l}: {value:Schema;onChange:(value:Schema)=>void;l:(key:string)=>string}) {
  const fields=simpleFields(value);
  const [advanced,setAdvanced]=useState(false);
  const [name,setName]=useState('');
  const [type,setType]=useState<FieldType>('string');
  const key=name.trim();
  const canAdd=validCapabilityKey(key) && !fields?.some(field=>field.name===key);
  const update=(index:number,change:Partial<SimpleField>)=>{
    if (fields) onChange(fieldSchema(fields.map((field,i)=>i===index ? {...field,...change} : field)));
  };
  return <VStack gap={2}>
    <HStack gap={2}>
      <Heading level={4}>{l('toolInputFields')}</Heading>
      <Button variant='secondary' label={advanced || !fields ? l('toolVisualSchema') : l('toolJsonSchema')}
        isDisabled={Boolean((advanced || !fields) && !fields)} onClick={()=>setAdvanced(value=>!value)} />
    </HStack>
    {advanced || !fields ? <SchemaInput label={l('toolInputSchema')} value={value} onChange={onChange} /> : <>
      {fields.map((field,index)=><VStack key={field.name} gap={1}>
        <HStack gap={2}><Text><bdi dir='auto'>{field.name}</bdi></Text>
          <Selector label={l('toolFieldType')} value={field.type} options={fieldTypes.map(value=>({value,label:l('toolType_'+value)}))}
            onChange={value=>{ if (fieldTypes.includes(value as FieldType)) update(index,{type:value as FieldType}); }} />
          <Button variant='secondary' label={l('removeSetting')} onClick={()=>onChange(fieldSchema(fields.filter((_,i)=>i!==index)))} />
        </HStack>
        <TextInput label={l('toolFieldDescription')} value={field.description} onChange={description=>update(index,{description})} />
        <CheckboxInput label={l('toolFieldRequired')} value={field.required} onChange={required=>update(index,{required})} />
        <CheckboxInput label={l('toolFieldNullable')} value={field.nullable} onChange={nullable=>update(index,{nullable})} />
      </VStack>)}
      <TextInput label={l('toolFieldName')} value={name} onChange={setName} />
      <Selector label={l('toolFieldType')} value={type} options={fieldTypes.map(value=>({value,label:l('toolType_'+value)}))}
        onChange={value=>{ if (fieldTypes.includes(value as FieldType)) setType(value as FieldType); }} />
      <Button variant='secondary' label={l('toolAddField')} isDisabled={!canAdd || fields.length>=64} onClick={()=>{
        onChange(fieldSchema([...fields,{name:key,type,description:'',required:true,nullable:false}])); setName('');
      }} />
    </>}
  </VStack>;
}

export function ToolSettings({value,onChange,l}: {
  value:ProjectCapability;onChange:(value:ProjectCapability)=>void;l:(key:string)=>string;
}) {
  const tool=value.tool;
  const update=(next:NonNullable<ProjectCapability['tool']>)=>onChange({...value,tool:next});
  if (tool!==undefined && (!record(tool) || typeof tool.title!=='string' || typeof tool.description!=='string' ||
      !(record(tool.inputSchema) || typeof tool.inputSchema==='string') ||
      tool.outputSchema!==undefined && !(record(tool.outputSchema) || typeof tool.outputSchema==='string'))) {
    return <VStack gap={2}><Text>{l('toolSchemaInvalid')}</Text>
      <Button variant='secondary' label={l('removeSetting')} onClick={()=>{
        const {tool:old,...rest}=value; onChange(rest);
      }} />
    </VStack>;
  }
  return <VStack gap={2}>
    <Heading level={3}>{l('toolSettings')}</Heading>
    <CheckboxInput label={l('toolExpose')} value={Boolean(tool)} onChange={enabled=>{
      if (enabled) update({title:'',description:'',readOnlyHint:false,inputSchema:emptySchema()});
      else if (window.confirm(l('toolRemoveNotice'))) {
        const {tool:old,...rest}=value; onChange(rest);
      }
    }} />
    {tool && <>
      <TextInput label={l('toolTitle')} value={tool.title} onChange={title=>update({...tool,title})} />
      <TextArea label={l('toolDescription')} value={tool.description} onChange={description=>update({...tool,description})} />
      <CheckboxInput label={l('toolReadOnly')} value={Boolean(tool.readOnlyHint)}
        onChange={readOnlyHint=>update({...tool,readOnlyHint})} />
      <Text>{l('toolReadOnlyNotice')}</Text>
      <Text>{l('toolSchemaNotice')}</Text>
      <InputSchemaSettings l={l} value={tool.inputSchema}
        onChange={inputSchema=>update({...tool,inputSchema})} />
      <CheckboxInput label={l('toolOutputEnabled')} value={tool.outputSchema!==undefined} onChange={enabled=>{
        if (enabled) update({...tool,outputSchema:emptySchema()});
        else { const {outputSchema:old,...rest}=tool; update(rest); }
      }} />
      {tool.outputSchema!==undefined && <SchemaInput label={l('toolOutputSchema')} value={tool.outputSchema}
        onChange={outputSchema=>update({...tool,outputSchema})} />}
      {!validToolDraft(tool) && <Text>{l('toolSchemaInvalid')}</Text>}
    </>}
  </VStack>;
}
