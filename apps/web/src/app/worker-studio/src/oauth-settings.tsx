import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';

import { validCapabilityKey, type OAuthProviderConfig, type ProjectCapability } from './project-editor';

type Draft={name:string;authorizationUrl:string;tokenUrl:string;clientIdSecret:string;clientSecret:string;
  scopes:string;resourceOrigins:string[];params:string;expiry:string;editing:boolean};
const empty=():Draft=>({name:'',authorizationUrl:'',tokenUrl:'',clientIdSecret:'',clientSecret:'',
  scopes:'',resourceOrigins:[],params:'',expiry:'',editing:false});
const endpoint=(value:string)=>{
  try {
    const u=new URL(value);
    return value.length<=2048 && u.protocol==='https:' && !u.username && !u.password && !u.port && !u.search && !u.hash &&
      u.hostname.includes('.') && !u.hostname.startsWith('[') && !/^[\d.]+$/.test(u.hostname) &&
      !/(^|\.)(localhost|local|internal|home|lan)$/.test(u.hostname) && !u.hostname.endsWith('.');
  } catch { return false; }
};
const reserved=new Set(['response_type','client_id','client_secret','redirect_uri','scope','state',
  'code_challenge','code_challenge_method','code_verifier','grant_type','code','refresh_token']);

function configFrom(d:Draft,origins:string[]):OAuthProviderConfig|undefined {
  const scopes=d.scopes.trim() ? d.scopes.trim().split(/\s+/) : [];
  if (!validCapabilityKey(d.name) || !endpoint(d.authorizationUrl) || !endpoint(d.tokenUrl) ||
      !validCapabilityKey(d.clientIdSecret) || d.clientSecret && (!validCapabilityKey(d.clientSecret) || d.clientSecret===d.clientIdSecret) ||
      scopes.length>64 || scopes.some(s=>!/^[a-zA-Z0-9._:/-]{1,200}$/.test(s)) ||
      !d.resourceOrigins.length || d.resourceOrigins.some(o=>!origins.includes(o))) return;
  let params:Record<string,string>={};
  try {
    const parsed:unknown=d.params.trim() ? JSON.parse(d.params) : {};
    if (!parsed || typeof parsed!=='object' || Array.isArray(parsed) || Object.keys(parsed).length>20 ||
        Object.entries(parsed).some(([k,v])=>!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(k) || reserved.has(k.toLowerCase()) ||
          typeof v!=='string' || v.length>1000 || /[\r\n\0]/.test(v))) return;
    params=parsed as Record<string,string>;
  } catch { return; }
  const expiry=d.expiry ? Number(d.expiry) : undefined;
  if (expiry!==undefined && (!Number.isSafeInteger(expiry) || expiry<1000 || expiry>31536000000)) return;
  return {authorizationUrl:d.authorizationUrl,tokenUrl:d.tokenUrl,clientIdSecret:d.clientIdSecret,
    ...(d.clientSecret ? {clientSecret:d.clientSecret} : {}),scopes:[...new Set(scopes)],
    resourceOrigins:[...new Set(d.resourceOrigins)],...(Object.keys(params).length ? {authorizationParams:params} : {}),
    ...(expiry===undefined ? {} : {accessTokenExpireMs:expiry})};
}

export function OAuthSettings({value,onChange,l}:{
  value:ProjectCapability;onChange:(value:ProjectCapability)=>void;l:(key:string)=>string;
}) {
  const [draft,setDraft]=useState<Draft>();
  const [remove,setRemove]=useState('');
  const providers=value.oauthProviders ?? {};
  const origins=value.origins ?? [];
  const update=(patch:Partial<Draft>)=>setDraft(old=>old ? {...old,...patch} : old);
  const config=draft && configFrom(draft,origins);
  const unique=Boolean(draft && (draft.editing || !(value.oauth ?? []).includes(draft.name)));
  function edit(name:string) {
    const c=providers[name];
    setDraft({...empty(),name,editing:true,authorizationUrl:c.authorizationUrl,tokenUrl:c.tokenUrl,
      clientIdSecret:c.clientIdSecret,clientSecret:c.clientSecret ?? '',scopes:c.scopes.join(' '),
      resourceOrigins:c.resourceOrigins,params:c.authorizationParams ? JSON.stringify(c.authorizationParams,null,2) : '',
      expiry:c.accessTokenExpireMs?.toString() ?? ''});
  }
  return <VStack gap={3}>
    <Heading level={3}>{l('oauthProvidersTitle')}</Heading>
    <Text>{l('oauthProvidersNotice')}</Text>
    {Object.keys(providers).map(name=><HStack key={name} gap={2}>
      <Text><bdi dir='auto'>{name}</bdi></Text>
      <Button variant='secondary' label={l('editSetting')} onClick={()=>edit(name)} />
      <Button variant='secondary' label={l('removeSetting')} onClick={()=>setRemove(name)} />
    </HStack>)}
    {draft ? <>
      <TextInput label={l('settingName')} value={draft.name} isDisabled={draft.editing} onChange={name=>update({name})} />
      <TextInput label={l('oauthAuthorizationUrl')} value={draft.authorizationUrl} onChange={authorizationUrl=>update({authorizationUrl})} />
      <TextInput label={l('oauthTokenUrl')} value={draft.tokenUrl} onChange={tokenUrl=>update({tokenUrl})} />
      <TextInput label={l('oauthClientIdSecret')} value={draft.clientIdSecret} onChange={clientIdSecret=>update({clientIdSecret})} />
      <TextInput label={l('oauthClientSecret')} value={draft.clientSecret} onChange={clientSecret=>update({clientSecret})} />
      <TextInput label={l('oauthScopes')} value={draft.scopes} onChange={scopes=>update({scopes})} />
      <Text>{l('oauthResourceOrigins')}</Text>
      {origins.length ? origins.map(origin=><CheckboxInput key={origin} label={origin}
        value={draft.resourceOrigins.includes(origin)} onChange={checked=>update({resourceOrigins:checked
          ? [...draft.resourceOrigins,origin] : draft.resourceOrigins.filter(o=>o!==origin)})} />)
        : <Text>{l('oauthOriginsEmpty')}</Text>}
      <TextArea label={l('oauthAuthorizationParams')} value={draft.params} onChange={params=>update({params})} rows={3} />
      <TextInput label={l('oauthExpiry')} value={draft.expiry} onChange={expiry=>update({expiry})} />
      <HStack gap={2}>
        <Button label={l('saveSetting')} isDisabled={!config || !unique} onClick={()=>{
          if (!draft || !config || !unique) return;
          onChange({...value,oauth:[...new Set([...(value.oauth ?? []),draft.name])],
            oauthProviders:{...providers,[draft.name]:config}}); setDraft(undefined);
        }} />
        <Button variant='secondary' label={l('cancel')} onClick={()=>setDraft(undefined)} />
      </HStack>
    </> : <Button variant='secondary' label={l('oauthAddProvider')} isDisabled={Object.keys(providers).length>=10}
      onClick={()=>setDraft(empty())} />}
    <AlertDialog isOpen={Boolean(remove)} onOpenChange={open=>{if (!open) setRemove('');}}
      title={l('removeSetting')} description={l('oauthRemoveNotice')} cancelLabel={l('cancel')} actionLabel={l('removeSetting')}
      onAction={()=>{
        const next={...providers}; delete next[remove];
        onChange({...value,oauth:(value.oauth ?? []).filter(n=>n!==remove),oauthProviders:next});
        setRemove(''); if (draft?.name===remove) setDraft(undefined);
      }} />
  </VStack>;
}
