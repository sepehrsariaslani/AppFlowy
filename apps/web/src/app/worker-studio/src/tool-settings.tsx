import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';

import { type ProjectCapability, validCapabilityKey, validToolDraft } from './project-editor';

type Schema=Record<string,unknown>|string;
type SchemaType='object'|'array'|'string'|'number'|'integer'|'boolean'|'null';
type Labels=(key:string)=>string;
const types:SchemaType[]=['object','array','string','number','integer','boolean','null'];
const record=(value:unknown):value is Record<string,unknown>=>Boolean(value && typeof value==='object' && !Array.isArray(value));
const formats=['email','uuid','date','time','date-time','uri','hostname','ipv4','ipv6','duration'];
const makeSchema=(type:SchemaType):Record<string,unknown>=>type==='object'
  ? {type,properties:{},required:[],additionalProperties:false}
  : type==='array' ? {type,items:{type:'string'}} : {type};

function SchemaFields({schema,onChange,l,depth,definitions}:{
  schema:Record<string,unknown>;onChange:(value:Record<string,unknown>)=>void;l:Labels;depth:number;definitions?:Record<string,unknown>;
}) {
  const [name,setName]=useState('');
  const properties=record(schema.properties) ? schema.properties : {};
  const required=Array.isArray(schema.required) ? schema.required.filter((v):v is string=>typeof v==='string') : [];
  const key=name.trim();
  const update=(next:Record<string,unknown>,req=required)=>onChange({...schema,properties:next,required:req,additionalProperties:false});
  return <VStack gap={2}>
    {Object.entries(properties).map(([field,child])=><VStack key={field} gap={1}>
      <HStack gap={2}>
        <Text><bdi dir='auto'>{field}</bdi></Text>
        <Button variant='secondary' label={l('removeSetting')} onClick={()=>{
          const next={...properties}; delete next[field]; update(next,required.filter(v=>v!==field));
        }} />
      </HStack>
      <CheckboxInput label={l('toolFieldRequired')} value={required.includes(field)}
        onChange={checked=>update(properties,checked ? [...required,field] : required.filter(v=>v!==field))} />
      <SchemaNode value={child} onChange={next=>update({...properties,[field]:next})} l={l} depth={depth+1} definitions={definitions} />
    </VStack>)}
    <TextInput label={l('toolFieldName')} value={name} onChange={setName} />
    <Button variant='secondary' label={l('toolAddField')}
      isDisabled={!validCapabilityKey(key) || Object.hasOwn(properties,key) || Object.keys(properties).length>=64}
      onClick={()=>{update({...properties,[key]:makeSchema('string')},[...required,key]);setName('');}} />
  </VStack>;
}

function Limit({label,value,onChange,integer=false}:{
  label:string;value:unknown;onChange:(value:number|undefined)=>void;integer?:boolean;
}) {
  const [text,setText]=useState(value===undefined ? '' : String(value));
  const valid=(s:string)=>s.trim()==='' || Number.isFinite(Number(s)) &&
    (!integer || Number.isSafeInteger(Number(s)) && Number(s)>=0);
  return <TextInput label={label} value={text} onChange={next=>{
    setText(next);if (valid(next)) onChange(next.trim()==='' ? undefined : Number(next));
  }} />;
}

function SchemaOptions({schema,type,onChange,l}:{
  schema:Record<string,unknown>;type:SchemaType;onChange:(value:Record<string,unknown>)=>void;l:Labels;
}) {
  const update=(key:string,value:unknown)=>{
    const next={...schema};if (value===undefined) delete next[key];else next[key]=value;onChange(next);
  };
  const bounds=type==='array' ? ['minItems','maxItems'] : type==='string' ? ['minLength','maxLength'] :
    ['number','integer'].includes(type) ? ['minimum','maximum'] : [];
  const choices=Array.isArray(schema.enum) ? schema.enum : undefined;
  const initial=type==='string' ? '' : type==='boolean' ? false : 0;
  const choice=(index:number,value:unknown)=>update('enum',choices!.map((v,i)=>i===index ? value : v));
  return <VStack gap={2}>
    {bounds.map((key,index)=><Limit key={key} label={l(index ? 'toolMaximum' : 'toolMinimum')}
      value={schema[key]} integer={['array','string'].includes(type)} onChange={value=>update(key,value)} />)}
    {type==='string' && <Selector label={l('toolFormat')} value={typeof schema.format==='string' ? schema.format : ''}
      options={[{value:'',label:l('toolNoRestriction')},...formats.map(format=>({value:format,label:l('toolFormat_'+format)}))]}
      onChange={format=>update('format',format || undefined)} />}
    {!['object','array','null'].includes(type) && <>
      <CheckboxInput label={l('toolChoices')} value={Boolean(choices)}
        onChange={enabled=>update('enum',enabled ? [initial] : undefined)} />
      {choices?.map((item,index)=><HStack key={index} gap={2}>
        {type==='boolean' ? <CheckboxInput label={l('toolType_boolean')} value={Boolean(item)}
          onChange={value=>choice(index,value)} /> :
          <TextInput label={l('toolChoice')} value={String(item)} onChange={text=>{
            if (type==='string') choice(index,text);
            else if (text.trim() && Number.isFinite(Number(text)) &&
              (type!=='integer' || Number.isSafeInteger(Number(text)))) choice(index,Number(text));
          }} />}
        <Button variant='secondary' label={l('removeSetting')} isDisabled={choices.length<=1}
          onClick={()=>update('enum',choices.filter((_,i)=>i!==index))} />
      </HStack>)}
      {choices && <Button variant='secondary' label={l('toolAddChoice')}
        isDisabled={choices.length>=100 || choices.includes(initial)}
        onClick={()=>update('enum',[...choices,initial])} />}
    </>}
  </VStack>;
}

function SchemaNode({value,onChange,l,depth=0,objectRoot=false,definitions={}}:{
  value:unknown;onChange:(value:Record<string,unknown>)=>void;l:Labels;depth?:number;objectRoot?:boolean;
  definitions?:Record<string,unknown>;
}) {
  const wrapper=record(value) && Array.isArray(value.anyOf) && value.anyOf.length===2 &&
    record(value.anyOf[0]) && record(value.anyOf[1]) && value.anyOf[1].type==='null' &&
    types.includes(value.anyOf[0].type as SchemaType) &&
    Object.keys(value).every(key=>['anyOf','description'].includes(key)) ? value : undefined;
  const schema=wrapper ? (wrapper.anyOf as Record<string,unknown>[])[0] : value;
  const type=record(schema) && types.includes(schema.type as SchemaType) ? schema.type as SchemaType : undefined;
  const save=(next:Record<string,unknown>,nullable=Boolean(wrapper))=>onChange(nullable
    ? {...(wrapper?.description ? {description:wrapper.description} : {}),anyOf:[next,{type:'null'}]} : next);
  const replace=()=>{if (window.confirm(l('toolReplaceSchemaNotice'))) onChange(makeSchema(objectRoot ? 'object' : 'string'));};
  if (!objectRoot && depth<=10 && record(value) && typeof value.$ref==='string') {
    return <VStack gap={2}>
      <Selector label={l('toolReference')} value={value.$ref}
        options={Object.keys(definitions).map(name=>({value:'#/$defs/'+name,label:name}))}
        onChange={ref=>{if (ref) onChange({...value,$ref:ref});}} />
      <Button variant='secondary' label={l('toolReplaceSchema')} onClick={replace} />
    </VStack>;
  }
  if (!objectRoot && depth<=10 && record(value) && Array.isArray(value.anyOf) && !wrapper) {
    const alternatives=value.anyOf;
    return <VStack gap={2}>
      <Text>{l('toolAlternatives')}</Text>
      {alternatives.map((item,index)=><VStack key={index} gap={1}>
        <SchemaNode value={item} l={l} depth={depth+1} definitions={definitions}
          onChange={next=>onChange({...value,anyOf:alternatives.map((v,i)=>i===index ? next : v)})} />
        <Button variant='secondary' label={l('removeSetting')} isDisabled={alternatives.length<=2}
          onClick={()=>onChange({...value,anyOf:alternatives.filter((_,i)=>i!==index)})} />
      </VStack>)}
      <Button variant='secondary' label={l('toolAddAlternative')} isDisabled={alternatives.length>=10}
        onClick={()=>onChange({...value,anyOf:[...alternatives,makeSchema('string')]})} />
      <Button variant='secondary' label={l('toolReplaceSchema')} onClick={replace} />
    </VStack>;
  }
  if (!type || !record(schema) || depth>10 || objectRoot && type!=='object') {
    return <VStack gap={1}>
      <Text>{l('toolSchemaPreserved')}</Text>
      <Button variant='secondary' label={l('toolReplaceSchema')} onClick={replace} />
    </VStack>;
  }
  return <VStack gap={2}>
    {!objectRoot && <Selector label={l('toolFieldType')} value={type} options={types.map(t=>({value:t,label:l('toolType_'+t)}))}
      onChange={next=>{
        if (next && types.includes(next as SchemaType) && next!==type && window.confirm(l('toolReplaceSchemaNotice')))
          save(makeSchema(next as SchemaType),false);
      }} />}
    {!objectRoot && type!=='null' && <CheckboxInput label={l('toolFieldNullable')} value={Boolean(wrapper)}
      onChange={nullable=>save(schema,nullable)} />}
    {!objectRoot && <Button variant='secondary' label={l('toolAddAlternative')} onClick={()=>
      onChange({anyOf:[...(wrapper ? wrapper.anyOf as unknown[] : [schema]),makeSchema('string')]})} />}
    {!objectRoot && Object.keys(definitions).length>0 && <Button variant='secondary' label={l('toolUseReference')}
      onClick={()=>{if (window.confirm(l('toolReplaceSchemaNotice')))
        onChange({$ref:'#/$defs/'+Object.keys(definitions)[0]});}} />}
    <TextInput label={l('toolFieldDescription')} value={typeof schema.description==='string' ? schema.description : ''}
      onChange={description=>save({...schema,...(description ? {description} : {description:undefined})})} />
    {type==='object' && <SchemaFields schema={schema} onChange={save} l={l} depth={depth} definitions={definitions} />}
    {type==='array' && <VStack gap={1}>
      <Text>{l('toolArrayItems')}</Text>
      <SchemaNode value={schema.items} onChange={items=>save({...schema,items})} l={l} depth={depth+1} definitions={definitions} />
    </VStack>}
    {type!=='object' && type!=='null' && <details>
      <summary>{l('toolRestrictions')}</summary>
      <SchemaOptions schema={schema} type={type} onChange={save} l={l} />
    </details>}
  </VStack>;
}

function SchemaEditor({value,onChange,l,objectRoot=false}:{
  value:Schema;onChange:(value:Record<string,unknown>)=>void;l:Labels;objectRoot?:boolean;
}) {
  const [name,setName]=useState('');
  const definitions=record(value) && record(value.$defs) ? value.$defs : {};
  const body=record(value) ? Object.fromEntries(Object.entries(value).filter(([key])=>key!=='$defs')) : value;
  const update=(next:Record<string,unknown>,defs=definitions)=>onChange({
    ...next,...(Object.keys(defs).length ? {$defs:defs} : {})
  });
  const key=name.trim();
  return <VStack gap={2}>
    <SchemaNode value={body} onChange={next=>update(next)} l={l} objectRoot={objectRoot} definitions={definitions} />
    <details>
      <summary>{l('toolDefinitions')}</summary>
      <VStack gap={2}>
        {Object.entries(definitions).map(([field,node])=><VStack key={field} gap={1}>
          <Text><bdi dir='auto'>{field}</bdi></Text>
          <SchemaNode value={node} l={l} definitions={definitions} onChange={next=>{
            if (record(body)) update(body,{...definitions,[field]:next});
          }} />
          <Button variant='secondary' label={l('removeSetting')}
            isDisabled={JSON.stringify([body,definitions]).includes(JSON.stringify('#/$defs/'+field))}
            onClick={()=>{if (record(body)) {const next={...definitions};delete next[field];update(body,next);}}} />
        </VStack>)}
        <TextInput label={l('toolFieldName')} value={name} onChange={setName} />
        <Button variant='secondary' label={l('toolAddDefinition')}
          isDisabled={!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) || !validCapabilityKey(key) ||
            Object.hasOwn(definitions,key) || Object.keys(definitions).length>=64}
          onClick={()=>{if (record(body)) {update(body,{...definitions,[key]:makeSchema('string')});setName('');}}} />
      </VStack>
    </details>
  </VStack>;
}

export function ToolSettings({value,onChange,l}: {
  value:ProjectCapability;onChange:(value:ProjectCapability)=>void;l:Labels;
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
      if (enabled) update({title:'',description:'',readOnlyHint:false,inputSchema:makeSchema('object')});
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
      <Heading level={4}>{l('toolInputSchema')}</Heading>
      <SchemaEditor value={tool.inputSchema} objectRoot onChange={inputSchema=>update({...tool,inputSchema})} l={l} />
      <CheckboxInput label={l('toolOutputEnabled')} value={tool.outputSchema!==undefined} onChange={enabled=>{
        if (enabled) update({...tool,outputSchema:makeSchema('object')});
        else { const {outputSchema:old,...rest}=tool; update(rest); }
      }} />
      {tool.outputSchema!==undefined && <>
        <Heading level={4}>{l('toolOutputSchema')}</Heading>
        <SchemaEditor value={tool.outputSchema} onChange={outputSchema=>update({...tool,outputSchema})} l={l} />
      </>}
      {!validToolDraft(tool) && <Text>{l('toolSchemaInvalid')}</Text>}
    </>}
  </VStack>;
}
