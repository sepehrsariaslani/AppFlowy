import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';

import { browserKind, validCapabilityKey, type PageAction, type ProjectCapability } from './project-editor';
import { SyncSettings } from './sync-settings';
import { ToolSettings } from './tool-settings';
import { WebhookSettings } from './webhook-settings';
import { OAuthSettings } from './oauth-settings';
import { ManagedSettings } from './managed-settings';

type Labels = (key:string) => string;
type Props = { value:ProjectCapability; onChange:(value:ProjectCapability) => void; l:Labels; platform:Labels; project?:boolean };
const placements = ['block','view','page','row'];
const defaults:Record<string,string> = {customBlock:'block',customView:'view',customPage:'page'};
const accessOptions = (l:Labels) => ['read','write'].map(value => ({value,label:l(value)}));
const originValid = (value:string) => {
  try { const url = new URL(value); return url.protocol === 'https:' && url.origin === value && !url.username && !url.password; }
  catch { return false; }
};

function Bindings({ title, value = {}, onChange, l }: {
  title?:string; value?:Record<string,string>; onChange:(value:Record<string,string>) => void; l:Labels;
}) {
  const [name,setName] = useState(''), [access,setAccess] = useState('read');
  const key = name.trim(), valid = validCapabilityKey(key) && !Object.hasOwn(value,key);
  return <VStack gap={2}>
    {title && <Heading level={3}>{title}</Heading>}
    {Object.entries(value).map(([key,level]) => <HStack key={key} gap={2}>
      <Text><bdi dir='auto'>{key}</bdi></Text>
      <Selector label={l('accessLevel')} value={level} options={accessOptions(l)}
        onChange={v => { if (v) onChange({...value,[key]:v}); }} />
      <Button variant='secondary' label={l('removeSetting')} onClick={() => {
        const next = {...value}; delete next[key]; onChange(next);
      }} />
    </HStack>)}
    <TextInput label={l('bindingName')} value={name} onChange={setName} />
    <Selector label={l('accessLevel')} value={access} options={accessOptions(l)} onChange={v => { if (v) setAccess(v); }} />
    <Button variant='secondary' label={l('addSetting')} isDisabled={!valid || Object.keys(value).length >= 20}
      onClick={() => { onChange({...value,[key]:access}); setName(''); }} />
  </VStack>;
}

function StringList({ title, value = [], onChange, l, origin = false, limit = 20 }: {
  title?:string; value?:string[]; onChange:(value:string[]) => void; l:Labels; origin?:boolean; limit?:number;
}) {
  const [input,setInput] = useState('');
  const item = input.trim(), valid = (origin ? originValid(item) : validCapabilityKey(item)) && !value.includes(item);
  return <VStack gap={2}>
    {title && <Heading level={3}>{title}</Heading>}
    {value.map(item => <HStack key={item} gap={2}><Text><bdi dir='auto'>{item}</bdi></Text>
      <Button variant='secondary' label={l('removeSetting')} onClick={() => onChange(value.filter(x => x !== item))} />
    </HStack>)}
    <TextInput label={origin ? l('origin') : l('settingName')} value={input} onChange={setInput} />
    <Button variant='secondary' label={l('addSetting')} isDisabled={!valid || value.length >= limit}
      onClick={() => { onChange([...value,item]); setInput(''); }} />
  </VStack>;
}

function Pacers({ value = {}, origins = [], onChange, l }: {
  value?:ProjectCapability['pacers']; origins?:string[]; onChange:(value:NonNullable<ProjectCapability['pacers']>) => void; l:Labels;
}) {
  const [name,setName] = useState(''), [origin,setOrigin] = useState(''), [interval,setInterval] = useState('1000');
  const key = name.trim(), ms = Number(interval);
  const valid = validCapabilityKey(key) && !Object.hasOwn(value,key) && origins.includes(origin) &&
    !Object.values(value).some(p => p.origin === origin) && Number.isSafeInteger(ms) && ms >= 100 && ms <= 60000;
  return <VStack gap={2}>
    {Object.entries(value).map(([key,pacer]) => <HStack key={key} gap={2}>
      <Text><bdi dir='auto'>{key + ' · ' + pacer.origin + ' · ' + pacer.intervalMs}</bdi></Text>
      <Button variant='secondary' label={l('removeSetting')} onClick={() => {
        const next = {...value}; delete next[key]; onChange(next);
      }} />
    </HStack>)}
    <TextInput label={l('settingName')} value={name} onChange={setName} />
    <Selector label={l('origin')} value={origin} options={origins.map(value => ({value,label:value}))}
      placeholder={l('selectSetting')} emptyText={l('selectSetting')} emptySearchText={l('selectSetting')}
      onChange={v => setOrigin(v ?? '')} />
    <TextInput label={l('intervalMs')} value={interval} onChange={setInterval} />
    <Button variant='secondary' label={l('addSetting')} isDisabled={!valid || Object.keys(value).length >= 20}
      onClick={() => { onChange({...value,[key]:{origin,intervalMs:ms}}); setName(''); setOrigin(''); }} />
  </VStack>;
}

function Properties({ value = {}, databases = {}, onChange, l }: {
  value?:ProjectCapability['properties']; databases?:Record<string,string>;
  onChange:(value:NonNullable<ProjectCapability['properties']>) => void; l:Labels;
}) {
  const [binding,setBinding] = useState(''), [key,setKey] = useState(''), [name,setName] = useState(''), [type,setType] = useState('');
  const valid = Object.hasOwn(databases,binding) && validCapabilityKey(key.trim()) &&
    !Object.hasOwn(value[binding] ?? {},key.trim()) && Boolean(name.trim()) && /^[a-zA-Z]{1,32}$/.test(type);
  return <VStack gap={2}>
    <Heading level={3}>{l('properties')}</Heading>
    {Object.entries(value).flatMap(([binding,fields]) => Object.entries(fields).map(([key,field]) =>
      <HStack key={binding + ':' + key} gap={2}><Text><bdi dir='auto'>{binding + ' · ' + key + ' · ' + field.name + ' · ' + field.type}</bdi></Text>
        <Button variant='secondary' label={l('removeSetting')} onClick={() => {
          const next = {...value,[binding]:{...value[binding]}}; delete next[binding][key];
          if (!Object.keys(next[binding]).length) delete next[binding]; onChange(next);
        }} />
      </HStack>))}
    <Selector label={l('bindingName')} value={binding} options={Object.keys(databases).map(value => ({value,label:value}))}
      placeholder={l('selectSetting')} emptyText={l('selectSetting')} emptySearchText={l('selectSetting')}
      onChange={v => setBinding(v ?? '')} />
    <TextInput label={l('propertyKey')} value={key} onChange={setKey} />
    <TextInput label={l('propertyName')} value={name} onChange={setName} />
    <TextInput label={l('propertyType')} value={type} onChange={setType} />
    <Button variant='secondary' label={l('addSetting')} isDisabled={!valid || Object.keys(value[binding] ?? {}).length >= 50}
      onClick={() => {
        onChange({...value,[binding]:{...value[binding],[key.trim()]:{name:name.trim(),type}}});
        setKey(''); setName(''); setType('');
      }} />
  </VStack>;
}

export function ProjectCapabilitySettings({ value, onChange, l, platform, project }: Props) {
  const browser = browserKind(value.kind);
  const selected = value.placements ?? (defaults[value.kind] ? [defaults[value.kind]] : []);
  return <Card><VStack gap={3}>
    {!browser && <>
      {value.kind === 'sync' && <SyncSettings value={value} onChange={onChange} l={l} project={project} />}
      {value.kind === 'tool' && <ToolSettings value={value} onChange={onChange} l={l} />}
      {value.kind === 'webhook' && <WebhookSettings value={value} onChange={onChange} l={l} />}
    </>}
    <CollapsibleGroup type='multiple' hasDividers>
    <Collapsible value='databases' trigger={platform('database')}>
    <Bindings value={value.databases} l={l}
      onChange={databases => {
        const properties = {...value.properties};
        const managedDatabases={...value.managedDatabases};
        const removedManaged=Object.keys(managedDatabases).filter(key=>databases[key]!=='write');
        if (Object.entries(managedDatabases).some(([key,decl])=>!removedManaged.includes(key) &&
          Object.values(decl.schema.properties).some(field=>field.type==='relation' && removedManaged.includes(field.target ?? '')))) {
          window.alert(l('managedBindingInUse')); return;
        }
        if (removedManaged.length && !window.confirm(l('managedRemoveNotice'))) return;
        for (const key of removedManaged) delete managedDatabases[key];
        const removed = Object.keys(properties).some(key => !Object.hasOwn(databases,key));
        const removeSync = Boolean(value.sync && databases[value.sync.binding]!=='write');
        if ((removed || removeSync) && !window.confirm(l('removeBindingNotice'))) return;
        for (const key of Object.keys(properties)) if (!Object.hasOwn(databases,key)) delete properties[key];
        const next={...value,databases,...(browser ? {properties} : {managedDatabases})};
        const databasePages={...value.databasePages};
        for (const [key,level] of Object.entries(databasePages)) {
          if (!Object.hasOwn(databases,key)) delete databasePages[key];
          else if (level==='write' && databases[key]!=='write') databasePages[key]='read';
        }
        if (browser) next.databasePages=databasePages;
        if (removeSync) { delete next.sync; next.allowReplace=false; }
        onChange(next);
      }} />
    </Collapsible>
    {['database','sync'].includes(value.kind) && <Collapsible value='managed' trigger={l('managedSettings')}>
      <ManagedSettings value={value} onChange={onChange} l={l} />
    </Collapsible>}
    {browser ? <>
      {value.kind==='customBlock' && selected.includes('block') && <Collapsible value='blockMenu' trigger={l('blockSettings')}>
        <VStack gap={2}>
          <CheckboxInput label={l('blockEnable')} value={Boolean(value.block)} onChange={enabled=>{
            const {block,...rest}=value;
            onChange(enabled ? {...rest,block:block ?? {name:''}} : rest);
          }} />
          {value.block && <>
            <TextInput label={l('blockName')} value={value.block.name} onChange={name=>onChange({...value,block:{...value.block!,name}})} />
            <TextInput label={l('blockDescription')} value={value.block.description ?? ''} onChange={description=>
              onChange({...value,block:{...value.block!,description:description || undefined}})} />
            <TextInput label={l('blockIcon')} value={value.block.icon ?? ''} onChange={icon=>
              onChange({...value,block:{...value.block!,icon:icon || undefined}})} />
            <TextInput label={l('blockSlashCommand')} description={l('blockSlashHelp')} value={value.block.slashCommand ?? ''}
              onChange={slashCommand=>onChange({...value,block:{...value.block!,slashCommand:slashCommand || undefined}})} />
          </>}
        </VStack>
      </Collapsible>}
      <Collapsible value='databasePages' trigger={l('databasePageTitle')}>
        <VStack gap={2}>
          {Object.entries(value.databases ?? {}).map(([binding,access])=><VStack key={binding} gap={1}>
            <Text><bdi dir='auto'>{binding}</bdi></Text>
            <CheckboxInput label={l('databasePageRead')} value={Boolean(value.databasePages?.[binding])} onChange={enabled=>{
              if (enabled && !window.confirm(l('databasePageReadNotice'))) return;
              const databasePages={...value.databasePages};
              if (enabled) databasePages[binding]='read'; else delete databasePages[binding];
              onChange({...value,databasePages});
            }} />
            {access==='write' && Boolean(value.databasePages?.[binding]) &&
              <CheckboxInput label={l('databasePageWrite')} value={value.databasePages?.[binding]==='write'} onChange={enabled=>{
                if (enabled && !window.confirm(l('databasePageWriteNotice'))) return;
                onChange({...value,databasePages:{...value.databasePages,[binding]:enabled ? 'write' : 'read'}});
              }} />}
          </VStack>)}
        </VStack>
      </Collapsible>
      <Bindings title={l('pageBindings')} value={value.pages} l={l} onChange={pages => {
        const pageActions:Record<string,PageAction[]>={};
        for (const [key,actions] of Object.entries(value.pageActions ?? {})) {
          const retained=pages[key]==='write' ? actions : pages[key]==='read' ? actions.filter(a=>a==='descendants') : [];
          if (retained.length) pageActions[key]=retained;
        }
        onChange({...value,pages,pageActions});
      }} />
      <Collapsible value='pageActions' trigger={l('pageActionTitle')}>
        <VStack gap={2}>
          {Object.entries(value.pages ?? {}).map(([binding,access])=><VStack key={binding} gap={1}>
            <Text><bdi dir='auto'>{binding}</bdi></Text>
            {(['insert','archive','metadata','content','descendants','editDescendants'] as const).filter(action=>access==='write' || action==='descendants').map(action=><CheckboxInput key={action}
              label={l({insert:'pageActionInsert',archive:'pageActionArchive',metadata:'pageActionMetadata',content:'pageActionContent',descendants:'pageActionDescendants',editDescendants:'pageActionEditDescendants'}[action])}
              value={value.pageActions?.[binding]?.includes(action) ?? false} onChange={enabled=>{
                const notice={insert:'pageActionInsertNotice',archive:'pageActionArchiveNotice',metadata:'pageActionMetadataNotice',content:'pageActionContentNotice',descendants:'pageActionDescendantsNotice',
                  editDescendants:'pageActionEditDescendantsNotice'}[action];
                if (enabled && !window.confirm(l(notice))) return;
                const pageActions={...value.pageActions};
                const selected=new Set(pageActions[binding] ?? []);
                if (enabled) selected.add(action); else selected.delete(action);
                if (enabled && action==='editDescendants') selected.add('descendants');
                if (!enabled && action==='descendants') selected.delete('editDescendants');
                const actions=(['insert','archive','metadata','content','descendants','editDescendants'] as const).filter(a=>selected.has(a));
                if (actions.length) pageActions[binding]=actions; else delete pageActions[binding];
                onChange({...value,pageActions});
              }} />)}
          </VStack>)}
        </VStack>
      </Collapsible>
      <Properties value={value.properties} databases={value.databases} l={l} onChange={properties => onChange({...value,properties})} />
      <Collapsible value='users' trigger={l('workerUsers')}>
        <VStack gap={2}>
          <Selector label={l('workerUserScope')} value={value.users?.scope ?? 'none'}
            options={['none','viewer','workspace'].map(scope=>({value:scope,label:l('workerUserScope_' + scope)}))}
            onChange={scope=>{
              if (!scope) return;
              const {users:old,...rest}=value;
              if (scope==='none') onChange(rest);
              else if (scope==='viewer' || scope==='workspace') onChange({...rest,users:{scope,...(old?.email ? {email:true} : {})}});
            }} />
          {value.users && <CheckboxInput label={l('workerUserEmail')} value={value.users.email===true} onChange={email=>{
            if (!email || window.confirm(l('workerUserEmailNotice'))) onChange({...value,users:{...value.users!,email}});
          }} />}
        </VStack>
      </Collapsible>
      <Collapsible value='navigationOrigins' trigger={l('workerNavigationOrigins')}>
        <StringList value={value.navigationOrigins} l={l} origin onChange={navigationOrigins=>onChange({...value,navigationOrigins})} />
        <Text>{l('workerNavigationHelp')}</Text>
      </Collapsible>
      <Heading level={3}>{l('placements')}</Heading>
      {placements.map(place => <CheckboxInput key={place} label={platform(place)} value={selected.includes(place)}
        isDisabled={selected.length === 1 && selected.includes(place)} onChange={checked => {
          const next = checked ? [...selected,place] : selected.filter(p => p !== place);
          const { rowAccess,block, ...rest } = value;
          onChange({...rest,placements:next,...(next.includes('block') && block ? {block} : {}),
            ...(next.includes('row') ? {rowAccess:rowAccess ?? 'read'} : {})});
        }} />)}
      {selected.includes('row') && <Selector label={l('rowAccess')} value={value.rowAccess ?? 'read'}
        options={accessOptions(l)} onChange={v => { if (v) onChange({...value,rowAccess:v}); }} />}
    </> : <>
      <Collapsible value='secrets' trigger={l('secretReferences')}>
      <StringList value={value.secrets} l={l} onChange={secrets => {
        if (value.webhook?.verify && value.webhook.verify.secrets.some(secret=>!secrets.includes(secret))) {
          if (!window.confirm(l('webhookRemoveVerifySecretNotice'))) return;
          onChange({...value,secrets,webhook:{...value.webhook,verify:{secrets:value.webhook.verify.secrets.filter(s=>secrets.includes(s))}}});
          return;
        }
        if (value.webhook?.signature && !secrets.includes(value.webhook.signature.secret)) {
          if (!window.confirm(l('webhookRemoveSecretNotice'))) return;
          const {signature:old,...webhook}=value.webhook;
          onChange({...value,secrets,webhook});
        } else onChange({...value,secrets});
      }} />
      </Collapsible>
      <Collapsible value='origins' trigger={l('origins')}>
      <StringList value={value.origins} l={l} origin onChange={origins => {
        const pacers = Object.fromEntries(Object.entries(value.pacers ?? {}).filter(([,p]) => origins.includes(p.origin)));
        const providers=Object.entries(value.oauthProviders ?? {}).filter(([,p])=>p.resourceOrigins.some(o=>!origins.includes(o)));
        if (Object.keys(pacers).length !== Object.keys(value.pacers ?? {}).length &&
            !window.confirm(l('removeOriginNotice'))) return;
        if (providers.length && !window.confirm(l('oauthRemoveOriginNotice'))) return;
        const oauthProviders={...value.oauthProviders};
        for (const [name] of providers) delete oauthProviders[name];
        onChange({...value,origins,pacers,oauthProviders,
          oauth:(value.oauth ?? []).filter(name=>!providers.some(([key])=>key===name))});
      }} />
      </Collapsible>
      <Collapsible value='oauth' trigger={platform('oauth')}>
      <StringList value={value.oauth} l={l} limit={10} onChange={oauth => {
        const removed=Object.keys(value.oauthProviders ?? {}).filter(name=>!oauth.includes(name));
        if (removed.length && !window.confirm(l('oauthRemoveNotice'))) return;
        const oauthProviders={...value.oauthProviders};
        for (const name of removed) delete oauthProviders[name];
        onChange({...value,oauth,oauthProviders});
      }} />
      <OAuthSettings value={value} onChange={onChange} l={l} />
      </Collapsible>
      <Collapsible value='pacers' trigger={l('rateLimits')}>
      <Pacers value={value.pacers} origins={value.origins} l={l} onChange={pacers => onChange({...value,pacers})} />
      </Collapsible>
    </>}
    </CollapsibleGroup>
  </VStack></Card>;
}
