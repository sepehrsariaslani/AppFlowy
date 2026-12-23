import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

type Kind='object'|'array'|'string'|'number'|'boolean'|'null';
type Labels=(key:string)=>string;
const kinds:Kind[]=['object','array','string','number','boolean','null'];
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v && typeof v==='object' && !Array.isArray(v));
const kindOf=(v:unknown):Kind=>Array.isArray(v) ? 'array' : record(v) ? 'object' :
  typeof v==='string' ? 'string' : typeof v==='number' ? 'number' : typeof v==='boolean' ? 'boolean' : 'null';
const empty=(kind:Kind):unknown=>kind==='object' ? {} : kind==='array' ? [] : kind==='string' ? '' :
  kind==='number' ? 0 : kind==='boolean' ? false : null;

function NumberInput({value,onChange,l}:{value:number;onChange:(value:number)=>void;l:Labels}) {
  const [text,setText]=useState(String(value));
  useEffect(()=>setText(String(value)),[value]);
  return <TextInput label={l('toolType_number')} value={text} onChange={next=>{
    setText(next);
    if (next.trim() && Number.isFinite(Number(next))) onChange(Number(next));
  }} />;
}

export function ValueSettings({value,onChange,l,depth=0,allowType=false}:{
  value:unknown;onChange:(value:unknown)=>void;l:Labels;depth?:number;allowType?:boolean;
}) {
  const [name,setName]=useState('');
  const kind=kindOf(value);
  const object=record(value) ? value : {};
  const array=Array.isArray(value) ? value : [];
  const key=name.trim();
  return <VStack gap={2}>
    {(depth>0 || allowType) && <Selector label={l('toolFieldType')} value={kind}
      options={kinds.map(t=>({value:t,label:l('valueType_'+t)}))}
      onChange={next=>{if (kinds.includes(next as Kind)) onChange(empty(next as Kind));}} />}
    {depth>=10 ? <Text>{l('valueDepthNotice')}</Text> : kind==='object' ? <>
      {Object.entries(object).map(([field,item])=><VStack key={field} gap={1}>
        <HStack gap={2}><Text><bdi dir='auto'>{field}</bdi></Text>
          <Button variant='secondary' label={l('removeSetting')} onClick={()=>{
            const next={...object};delete next[field];onChange(next);
          }} /></HStack>
        <ValueSettings value={item} onChange={next=>onChange({...object,[field]:next})} l={l} depth={depth+1} />
      </VStack>)}
      <TextInput label={l('toolFieldName')} value={name} onChange={setName} />
      <Button variant='secondary' label={l('toolAddField')}
        isDisabled={!key || key.length>128 || ['__proto__','constructor','prototype'].includes(key) ||
          Object.hasOwn(object,key) || Object.keys(object).length>=64}
        onClick={()=>{onChange({...object,[key]:''});setName('');}} />
    </> : kind==='array' ? <>
      {array.map((item,index)=><VStack key={index} gap={1}>
        <HStack gap={2}><Text>{l('valueItem')} {index+1}</Text>
          <Button variant='secondary' label={l('removeSetting')} onClick={()=>onChange(array.filter((_,i)=>i!==index))} />
        </HStack>
        <ValueSettings value={item} onChange={next=>onChange(array.map((v,i)=>i===index ? next : v))} l={l} depth={depth+1} />
      </VStack>)}
      <Button variant='secondary' label={l('valueAddItem')} isDisabled={array.length>=100} onClick={()=>onChange([...array,''])} />
    </> : kind==='string' ? <TextInput label={l('valueType_string')} value={String(value)} onChange={onChange} />
      : kind==='number' ? <NumberInput value={Number(value)} onChange={onChange} l={l} />
      : kind==='boolean' ? <CheckboxInput label={l('valueType_boolean')} value={Boolean(value)} onChange={onChange} />
      : <Text>{l('valueType_null')}</Text>}
  </VStack>;
}

export function ValueResult({value,depth=0}:{value:unknown;depth?:number}) {
  if (depth>=10) return null;
  if (Array.isArray(value)) return <VStack gap={1}>
    {value.slice(0,100).map((item,i)=><ValueResult key={i} value={item} depth={depth+1} />)}
  </VStack>;
  if (record(value)) return <VStack gap={2}>
    {Object.entries(value).filter(([key])=>!['files','source','sourceCode','bundle','code','script'].includes(key))
      .slice(0,100).map(([key,item])=><VStack key={key} gap={1}>
        <Text><bdi dir='auto'>{key}</bdi></Text><ValueResult value={item} depth={depth+1} />
      </VStack>)}
  </VStack>;
  return <Text><bdi dir='auto'>{value===null ? '—' : String(value)}</bdi></Text>;
}
