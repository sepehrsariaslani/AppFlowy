import { Banner } from '@astryxdesign/core/Banner';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

export type SecretScope = {kind:'worker'|'project';id:string;name:string};
type SecretList = {mode:'scoped'|'legacy';names:string[]};
type Request = (operation:string,value?:unknown)=>Promise<unknown>;

export function ScopedSecrets({scopes,preferred,request,l}: {
  scopes:SecretScope[]; preferred:string; request:Request; l:(key:string)=>string;
}) {
  const [selected,setSelected]=useState(preferred);
  const [list,setList]=useState<SecretList>();
  const [name,setName]=useState('');
  const [value,setValue]=useState('');
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [saved,setSaved]=useState(false);
  const [confirm,setConfirm]=useState<{operation:'scopeSecretMigrate'|'scopeSecretDelete';name?:string}>();
  const key=(scope:SecretScope)=>scope.kind+':'+scope.id;
  const scope=scopes.find(item=>key(item)===selected);

  useEffect(()=>{
    if (!selected && preferred) setSelected(preferred);
  },[selected,preferred]);
  useEffect(()=>{
    let active=true;
    setList(undefined); setError(false); setValue(''); setName('');
    if (scope) void request('scopeSecretList',{kind:scope.kind,id:scope.id}).then(result=>{
      if (active) setList(result as SecretList);
    },()=>{ if (active) setError(true); });
    return ()=>{ active=false; };
  },[selected,revision,request,scope?.id,scope?.kind]);

  async function change(operation:string,extra:Record<string,unknown>={}) {
    if (!scope) return;
    setBusy(true); setError(false); setSaved(false);
    try {
      await request(operation,{kind:scope.kind,id:scope.id,...extra});
      setValue(''); setName(''); setSaved(true); setRevision(n=>n+1);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  const validName=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(name) &&
    !['constructor','prototype','__proto__'].includes(name);

  return <Card><VStack gap={3}>
    <Heading level={3}>{l('scopedSecretTitle')}</Heading>
    <Text>{l('scopedSecretNotice')}</Text>
    {scopes.length ? <Selector label={l('scopedSecretScope')} placeholder={l('select')}
      emptyText={l('noResources')} emptySearchText={l('noResources')} value={scope ? selected : ''}
      options={[{value:'',label:l('select')},...scopes.map(item=>({value:key(item),label:item.name}))]}
      onChange={next=>{setSelected(next ?? ''); setValue(''); setSaved(false);}} isDisabled={busy} /> : <Text>{l('scopedSecretEmpty')}</Text>}
    {scope && list?.mode==='legacy' && <>
      <Banner title={l('scopedSecretLegacy')} status='warning' />
      <Button label={l('scopedSecretMigrate')} isDisabled={busy} onClick={()=>setConfirm({operation:'scopeSecretMigrate'})} />
    </>}
    {scope && list?.mode==='scoped' && <>
      {list.names.length ? list.names.map(item=><HStack key={item} gap={2}>
        <Text>{item}</Text>
        <Button variant='secondary' label={l('deleteSecret')} isDisabled={busy}
          onClick={()=>setConfirm({operation:'scopeSecretDelete',name:item})} />
      </HStack>) : <Text>{l('scopedSecretNoNames')}</Text>}
      <TextInput label={l('secretName')} value={name} onChange={setName} />
      <TextInput label={l('secretValue')} value={value} onChange={setValue} type='password' />
      <Button label={l('saveSecret')} isDisabled={busy || !validName || !value} onClick={()=>{
        void change('scopeSecretSet',{name,value});
      }} />
    </>}
    {error && <Banner title={l('scopedSecretError')} status='error' />}
    {saved && <Banner title={l('scopedSecretSaved')} status='success' />}
    <AlertDialog isOpen={Boolean(confirm)} onOpenChange={open=>{if (!open) setConfirm(undefined);}}
      title={l(confirm?.operation==='scopeSecretMigrate' ? 'scopedSecretMigrate' : 'deleteSecret')}
      description={l(confirm?.operation==='scopeSecretMigrate' ? 'scopedSecretMigrateNotice' : 'scopedSecretDeleteNotice')}
      cancelLabel={l('cancel')} actionLabel={l(confirm?.operation==='scopeSecretMigrate' ? 'scopedSecretMigrate' : 'deleteSecret')}
      onAction={()=>{
        if (!confirm) return;
        const action=confirm; setConfirm(undefined);
        void change(action.operation,action.operation==='scopeSecretMigrate' ? {confirm:true} : {name:action.name});
      }} />
  </VStack></Card>;
}
