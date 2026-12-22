import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';

import { managedFieldTypes, validManagedName, type ManagedDatabase, type ManagedField,
  type ManagedFieldType, type ProjectCapability } from './project-editor';

type Labels = (key:string) => string;
type FieldEditorProps = {
  initialName:string; initial:ManagedField; bindings:string[]; reserved:string[]; titleAllowed:boolean; l:Labels;
  onSave:(name:string,field:ManagedField)=>void; onCancel:()=>void;
};

function FieldEditor({initialName,initial,bindings,reserved,titleAllowed,l,onSave,onCancel}:FieldEditorProps) {
  const [name,setName]=useState(initialName), [field,setField]=useState<ManagedField>(structuredClone(initial));
  const [option,setOption]=useState('');
  const valid=validManagedName(name) && !reserved.includes(name) && (!['select','multi_select'].includes(field.type) ||
    Array.isArray(field.options)) && (field.type!=='relation' || !!field.target && bindings.includes(field.target) &&
      (!field.twoWay || validManagedName(field.relatedPropertyName)));
  function changeType(type:ManagedFieldType) {
    setField({type,...(['select','multi_select'].includes(type) ? {options:[]} : {}),
      ...(type==='relation' && bindings[0] ? {target:bindings[0]} : {})});
  }
  return <VStack gap={2}>
    <TextInput label={l('managedFieldName')} value={name} onChange={setName} />
    <Selector label={l('propertyType')} value={field.type}
      options={managedFieldTypes.filter(type=>titleAllowed ? type==='title' : type!=='title').map(type=>({value:type,label:l('managedType_' + type)}))}
      onChange={value=>{if (value) changeType(value as ManagedFieldType);}} />
    {['select','multi_select'].includes(field.type) && <>
      {(field.options ?? []).map((item,index)=><HStack key={item.name} gap={2}>
        <Text><bdi dir='auto'>{item.name}</bdi></Text>
        <Button variant='secondary' label={l('removeSetting')} onClick={()=>setField({...field,
          options:field.options?.filter((_,i)=>i!==index)})} />
      </HStack>)}
      <TextInput label={l('managedOption')} value={option} onChange={setOption} />
      <Button variant='secondary' label={l('addSetting')} isDisabled={!validManagedName(option) ||
        (field.options ?? []).some(item=>item.name===option) || (field.options?.length ?? 0)>=100}
        onClick={()=>{setField({...field,options:[...(field.options ?? []),{name:option}]});setOption('');}} />
    </>}
    {field.type==='person' && <CheckboxInput label={l('managedSinglePerson')} value={field.singlePerson===true}
      onChange={singlePerson=>setField({...field,singlePerson})} />}
    {field.type==='relation' && <>
      <Selector label={l('managedTarget')} value={field.target ?? ''} options={bindings.map(value=>({value,label:value}))}
        placeholder={l('selectSetting')} emptyText={l('selectSetting')} emptySearchText={l('selectSetting')}
        onChange={target=>{if (target) setField({...field,target});}} />
      <CheckboxInput label={l('managedTwoWay')} value={field.twoWay===true} onChange={twoWay=>{
        const {relatedPropertyName:ignored,twoWay:old,...rest}=field;
        setField({...rest,...(twoWay ? {twoWay:true,relatedPropertyName:''} : {})});
      }} />
      {field.twoWay && <TextInput label={l('managedRelatedName')} value={field.relatedPropertyName ?? ''}
        onChange={relatedPropertyName=>setField({...field,relatedPropertyName})} />}
    </>}
    <HStack gap={2}>
      <Button label={l('saveSetting')} isDisabled={!valid} onClick={()=>onSave(name,field)} />
      <Button variant='secondary' label={l('cancel')} onClick={onCancel} />
    </HStack>
  </VStack>;
}

function DatabaseSettings({value,bindings,onChange,l}:{
  value:ManagedDatabase;bindings:string[];onChange:(value:ManagedDatabase)=>void;l:Labels;
}) {
  const [editing,setEditing]=useState<string|null>(null);
  const properties=value.schema.properties, names=Object.keys(properties);
  const update=(next:Record<string,ManagedField>,primaryKeyProperty=value.primaryKeyProperty)=>
    onChange({...value,primaryKeyProperty,schema:{properties:next}});
  function save(old:string|null,name:string,field:ManagedField) {
    if (Object.hasOwn(properties,name) && name!==old) return false;
    const next:Record<string,ManagedField>={};
    for (const [key,item] of Object.entries(properties)) next[key===old ? name : key]=key===old ? field : item;
    if (old===null) next[name]=field;
    update(next,old===value.primaryKeyProperty ? name : value.primaryKeyProperty);
    setEditing(null); return true;
  }
  return <VStack gap={3}>
    <Selector label={l('managedMode')} value={value.type} options={['managed','attached'].map(type=>({
      value:type,label:l('managedMode_' + type)}))} onChange={type=>{
        if (type==='managed' || type==='attached') onChange({...value,type});
      }} />
    <TextInput label={l('managedTitle')} value={value.initialTitle}
      onChange={initialTitle=>onChange({...value,initialTitle})} />
    <Selector label={l('managedPrimary')} value={value.primaryKeyProperty}
      options={names.filter(name=>['title','text'].includes(properties[name].type)).map(value=>({value,label:value}))}
      onChange={primaryKeyProperty=>{if (primaryKeyProperty) onChange({...value,primaryKeyProperty});}} />
    <Heading level={3}>{l('managedFields')}</Heading>
    <Text>{l('managedSchemaNotice')}</Text>
    {names.map(name=><Card key={name}><VStack gap={2}>
      {editing===name ? <FieldEditor initialName={name} initial={properties[name]} bindings={bindings}
        reserved={names.filter(item=>item!==name)} l={l}
        titleAllowed={properties[name].type==='title'} onCancel={()=>setEditing(null)}
        onSave={(next,field)=>{if (next!==name && Object.hasOwn(properties,next)) return; save(name,next,field);}} /> : <>
        <Text><bdi dir='auto'>{name}</bdi> · {l('managedType_' + properties[name].type)}</Text>
        <HStack gap={2}>
          <Button variant='secondary' label={l('editSetting')} onClick={()=>setEditing(name)} />
          <Button variant='secondary' label={l('removeSetting')}
            isDisabled={properties[name].type==='title' || name===value.primaryKeyProperty}
            onClick={()=>{
              if (!window.confirm(l('managedRemoveFieldNotice'))) return;
              const next={...properties}; delete next[name]; update(next);
            }} />
        </HStack>
      </>}
    </VStack></Card>)}
    {editing==='' ? <FieldEditor initialName='' initial={{type:'text'}} bindings={bindings} reserved={names} titleAllowed={false} l={l}
      onCancel={()=>setEditing(null)} onSave={(name,field)=>{if (!Object.hasOwn(properties,name)) save(null,name,field);}} /> :
      <Button variant='secondary' label={l('managedAddField')} isDisabled={editing!==null || names.length>=20}
        onClick={()=>setEditing('')} />}
  </VStack>;
}

export function ManagedSettings({value,onChange,l}:{
  value:ProjectCapability;onChange:(value:ProjectCapability)=>void;l:Labels;
}) {
  const [binding,setBinding]=useState('');
  const declarations=value.managedDatabases ?? {};
  const available=Object.entries(value.databases ?? {}).filter(([key,access])=>access==='write' && !Object.hasOwn(declarations,key))
    .map(([key])=>key);
  function update(next:Record<string,ManagedDatabase>) {onChange({...value,managedDatabases:next});}
  return <VStack gap={3}>
    <Text>{l('managedSettingsNotice')}</Text>
    <CollapsibleGroup type='multiple' hasDividers>
      {Object.entries(declarations).map(([key,decl])=><Collapsible key={key} value={key} trigger={key}>
        <DatabaseSettings value={decl} bindings={Object.keys(declarations)} l={l}
          onChange={next=>update({...declarations,[key]:next})} />
        <Button variant='secondary' label={l('removeSetting')} onClick={()=>{
          if (Object.entries(declarations).some(([other,d])=>other!==key &&
            Object.values(d.schema.properties).some(field=>field.type==='relation' && field.target===key))) {
            window.alert(l('managedBindingInUse')); return;
          }
          if (!window.confirm(l('managedRemoveNotice'))) return;
          const next={...declarations}; delete next[key]; update(next);
        }} />
      </Collapsible>)}
    </CollapsibleGroup>
    <Selector label={l('bindingName')} value={binding} options={available.map(value=>({value,label:value}))}
      placeholder={l('selectSetting')} emptyText={l('selectSetting')} emptySearchText={l('selectSetting')}
      onChange={v=>setBinding(v ?? '')} />
    <Button variant='secondary' label={l('managedAddDatabase')} isDisabled={!available.includes(binding)}
      onClick={()=>{
        update({...declarations,[binding]:{type:'managed',initialTitle:binding,primaryKeyProperty:l('managedDefaultId'),
          schema:{properties:{[l('managedDefaultName')]:{type:'title'},[l('managedDefaultId')]:{type:'text'}}}}}); setBinding('');
      }} />
  </VStack>;
}
