import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';

import { validCapabilityKey, type ProjectCapability } from './project-editor';

const initial = () => ({ratePerMinute:60,retrySafe:false});

export function WebhookSettings({ value,onChange,l }: {
  value:ProjectCapability; onChange:(value:ProjectCapability)=>void; l:(key:string)=>string;
}) {
  const config=value.webhook, signature=config?.signature;
  const [newSecret,setNewSecret]=useState('');
  const update=(webhook:NonNullable<ProjectCapability['webhook']>)=>onChange({...value,webhook});
  const enableSignature=(enabled:boolean)=>{
    if (!config) return;
    if (!enabled) {
      if (!window.confirm(l('webhookVerifyDisableNotice'))) return;
      const {signature:old,...rest}=config; update(rest); return;
    }
    if (config.verify && !window.confirm(l('webhookReplaceVerifyNotice'))) return;
    const {verify:oldVerify,...rest}=config;
    const secrets=[...(value.secrets ?? [])];
    let secret='webhookSigning', suffix=2;
    while (secrets.includes(secret) && suffix<=20) secret='webhookSigning'+suffix++;
    if (secrets.length>=20) return;
    onChange({...value,secrets:[...secrets,secret],webhook:{...rest,signature:{header:'x-hub-signature-256',secret,prefix:'sha256='}}});
  };
  return <VStack gap={2}>
    <Heading level={3}>{l('webhookSettings')}</Heading>
    <CheckboxInput label={l('webhookManaged')} value={Boolean(config)} onChange={enabled=>{
      if (enabled) update(initial());
      else if (window.confirm(l('webhookLegacyNotice'))) {
        const {webhook:old,...rest}=value; onChange(rest);
      }
    }} />
    {config && <>
      <Selector label={l('webhookRate')} value={String(config.ratePerMinute)}
        options={[...new Set([10,30,60,120,300,600,config.ratePerMinute])].sort((a,b)=>a-b)
          .map(n=>({value:String(n),label:new Intl.NumberFormat().format(n)}))}
        onChange={v=>{const rate=Number(v); if (Number.isSafeInteger(rate) && rate>=1 && rate<=600) update({...config,ratePerMinute:rate});}} />
      <CheckboxInput label={l('webhookRetrySafe')} value={config.retrySafe} onChange={retrySafe=>{
        if (!retrySafe || window.confirm(l('webhookRetryNotice'))) update({...config,retrySafe});
      }} />
      <CheckboxInput label={l('webhookDedupe')} value={config.dedupeHeader!==undefined} onChange={enabled=>{
        const {dedupeHeader:old,...rest}=config;
        update(enabled ? {...rest,dedupeHeader:'x-github-delivery'} : rest);
      }} />
      {config.dedupeHeader!==undefined && <>
        <TextInput label={l('webhookDedupeHeader')} value={config.dedupeHeader}
          onChange={dedupeHeader=>update({...config,dedupeHeader})} />
        <Text>{l('webhookDedupeNotice')}</Text>
      </>}
      <CheckboxInput label={l('webhookSigned')} value={Boolean(signature)} onChange={enableSignature}
        isDisabled={!signature && (value.secrets?.length ?? 0)>=20} />
      {signature && <>
        <TextInput label={l('webhookHeader')} value={signature.header} onChange={header=>update({...config,signature:{...signature,header}})} />
        <Selector label={l('webhookSecret')} value={signature.secret}
          options={(value.secrets ?? []).map(secret=>({value:secret,label:secret}))}
          onChange={secret=>{if (secret) update({...config,signature:{...signature,secret}});}} />
        <Selector label={l('webhookPrefix')} value={signature.prefix || 'plain'} options={[
          {value:'sha256=',label:'sha256='},{value:'plain',label:l('webhookNoPrefix')}
        ]} onChange={prefix=>{if (prefix) update({...config,signature:{...signature,prefix:prefix==='plain' ? '' : 'sha256='}});}} />
        <Text>{l('webhookSecretNotice')}</Text>
      </>}
      <CheckboxInput label={l('webhookCustomVerify')} value={Boolean(config.verify)} onChange={enabled=>{
        if (enabled) {
          if (signature && !window.confirm(l('webhookReplaceVerifyNotice'))) return;
          const {signature:old,...rest}=config;
          update({...rest,verify:{secrets:signature ? [signature.secret] : []}});
        } else if (window.confirm(l('webhookVerifyDisableNotice'))) {
          const {verify:old,...rest}=config; update(rest);
        }
      }} />
      {config.verify && <>
        <Text>{l('webhookCustomVerifyNotice')}</Text>
        {(value.secrets ?? []).map(secret=><CheckboxInput key={secret} label={secret}
          value={config.verify!.secrets.includes(secret)} onChange={checked=>{
            const secrets=checked ? [...config.verify!.secrets,secret] : config.verify!.secrets.filter(s=>s!==secret);
            update({...config,verify:{secrets}});
          }} />)}
        <TextInput label={l('webhookSecret')} value={newSecret} onChange={setNewSecret} />
        <Button variant='secondary' label={l('addSetting')}
          isDisabled={!validCapabilityKey(newSecret.trim()) || (value.secrets?.length ?? 0)>=20 ||
            (value.secrets ?? []).includes(newSecret.trim())} onClick={()=>{
            const name=newSecret.trim();
            onChange({...value,secrets:[...(value.secrets ?? []),name],
              webhook:{...config,verify:{secrets:[...config.verify!.secrets,name]}}});
            setNewSecret('');
          }} />
      </>}
      <Text>{l('webhookPayloadNotice')}</Text>
    </>}
  </VStack>;
}
