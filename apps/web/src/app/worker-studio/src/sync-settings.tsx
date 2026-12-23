import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

import { validCapabilityKey, type ProjectCapability } from './project-editor';

export type SyncProgress = { binding:string; database_id:string; phase:string; pages:string; version:string; updated_at:string };

export function SyncProgressList({ rows,l,language }: {rows:SyncProgress[];l:(key:string)=>string;language:'fa'|'en'}) {
  const numbers=new Intl.NumberFormat(language);
  const dates=new Intl.DateTimeFormat(language==='fa' ? 'fa-IR-u-ca-persian' : 'en-US',
    {dateStyle:'medium',timeStyle:'short'});
  return <VStack gap={2}>
    <Heading level={3}>{l('syncCycles')}</Heading>
    {!rows.length && <Text>{l('syncNoCycles')}</Text>}
    {rows.map(row => {
      const date=new Date(row.updated_at);
      const phase=['idle','pages','sweep'].includes(row.phase) ? row.phase : 'unknown';
      return <VStack gap={1} key={row.binding + ':' + row.database_id}>
        <Text><bdi dir='auto'>{row.binding}</bdi> · {l('syncPhase_' + phase)}</Text>
        <Text>{l('syncPages')} {numbers.format(Number(row.pages) || 0)} · {l('syncVersion')} {numbers.format(Number(row.version) || 0)}</Text>
        <Text><bdi dir='ltr'>{row.database_id}</bdi></Text>
        {!Number.isNaN(date.getTime()) && <Text>{l('syncUpdated')} {dates.format(date)}</Text>}
      </VStack>;
    })}
  </VStack>;
}

export function SyncSettings({ value,onChange,l,project }: {
  value:ProjectCapability; onChange:(value:ProjectCapability) => void; l:(key:string) => string; project?:boolean;
}) {
  const [group,setGroup]=useState(value.sync?.group ?? '');
  useEffect(()=>setGroup(value.sync?.group ?? ''),[value.sync?.group]);
  const writes=Object.entries(value.databases ?? {}).filter(([,access]) => access==='write').map(([key]) => key);
  const mode=value.sync?.mode ?? 'legacy';
  const options=['legacy','incremental','replace'].filter(v => v==='legacy' || writes.length > 0)
    .map(v => ({value:v,label:l('syncMode_' + v)}));
  return <VStack gap={2}>
    <Heading level={3}>{l('syncSettings')}</Heading>
    <Selector label={l('syncMode')} value={mode} options={options} placeholder={l('selectSetting')}
      emptyText={l('selectSetting')} emptySearchText={l('selectSetting')} onChange={v => {
        if (!v || v===mode) return;
        if (v==='replace' && !window.confirm(l('syncReplaceNotice'))) return;
        const { sync:ignored,allowReplace:old, ...rest }=value;
        if (v==='legacy') onChange({...rest,allowReplace:false});
        else if ((v==='incremental' || v==='replace') && writes[0]) {
          const previous=value.sync;
          onChange({...rest,allowReplace:v==='replace',sync:{binding:previous?.binding ?? writes[0],mode:v,
            ...(previous?.group ? {group:previous.group} : {}),
            ...(previous?.allowPageContent ? {allowPageContent:true} : {})}});
        }
      }} />
    {!writes.length && <Text>{l('syncNeedsWrite')}</Text>}
    {value.sync && <>
      <Selector label={l('bindingName')} value={value.sync.binding} options={writes.map(key => ({value:key,label:key}))}
        placeholder={l('selectSetting')} emptyText={l('selectSetting')} emptySearchText={l('selectSetting')}
        onChange={binding => { if (binding) onChange({...value,sync:{...value.sync!,binding}}); }} />
      {value.sync.mode==='incremental' && <CheckboxInput label={l('syncAllowDelete')} value={value.sync.allowDelete===true}
        onChange={allowDelete => {
          if (!allowDelete || window.confirm(l('syncDeleteNotice'))) onChange({...value,sync:{...value.sync!,allowDelete}});
        }} />}
      <CheckboxInput label={l('syncAllowPageContent')} value={value.sync.allowPageContent===true}
        onChange={allowPageContent => {
          if (!allowPageContent || window.confirm(l('syncPageContentNotice')))
            onChange({...value,sync:{...value.sync!,allowPageContent}});
        }} />
      {project && <>
        <TextInput label={l('syncGroup')} value={group} onChange={setGroup} />
        <Button variant='secondary' label={l('syncSetGroup')}
          isDisabled={group=== (value.sync.group ?? '') || Boolean(group && !validCapabilityKey(group))}
          onClick={()=>{
            if (window.confirm(l('syncGroupNotice'))) {
              const {group:previous,...sync}=value.sync!;
              onChange({...value,sync:{...sync,...(group ? {group} : {})}});
            }
          }} />
        <Text>{l('syncGroupHelp')}</Text>
      </>}
      <Text>{l('syncContractNotice')}</Text>
    </>}
    {!value.sync && <CheckboxInput label={l('allowReplace')} value={value.allowReplace===true}
      onChange={allowReplace => {
        if (!allowReplace || window.confirm(l('syncReplaceNotice'))) onChange({...value,allowReplace});
      }} />}
  </VStack>;
}
